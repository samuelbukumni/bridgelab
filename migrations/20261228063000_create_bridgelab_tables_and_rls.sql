-- BridgeLab core schema, indexes, grants, and Row-Level Security (RLS)
-- Target: AWS Amplify Gen 3 managed PostgreSQL 17 + Better Auth (`auth."user"`, `auth.uid()` returns `text`)
--
-- Design invariants:
-- 1. All user ID columns are `text` referencing `auth."user"(id)` because Amplify Gen 3 Better Auth
--    uses string user IDs and `auth.uid()` returns `text` (never `uuid`).
-- 2. Every table in `public` has RLS enabled, zero `anon` privileges, explicit least-privilege grants
--    for `authenticated`, and deny-by-default policies using `(select auth.uid())`.
-- 3. No `USING (true)` or `WITH CHECK (true)` policies on private data.
-- 4. Helper predicates used by RLS policies live in the non-exposed `private` schema (not served by
--    PostgREST) with `SECURITY DEFINER` and `SET search_path = ''` to avoid circular RLS recursion
--    between `sessions` and `session_members`.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Generic updated_at trigger function (kept out of `public` so PostgREST does not expose it as an RPC)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;

-- ============================================================================
-- 1. profiles
-- ============================================================================
create table public.profiles (
  id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name text not null check (pg_catalog.length(pg_catalog.btrim(display_name)) between 1 and 120),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function private.set_updated_at();

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon;
grant select, insert (id, display_name), update (display_name) on table public.profiles to authenticated;

create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ============================================================================
-- 2. sessions
-- ============================================================================
create table public.sessions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  instructor_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 160),
  description text not null default '' check (pg_catalog.length(description) <= 4000),
  join_code_hash text not null check (pg_catalog.length(join_code_hash) = 64),
  status text not null default 'active' check (status in ('active', 'ended', 'archived')),
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null
);

create index sessions_instructor_id_idx on public.sessions (instructor_id);
create unique index sessions_join_code_hash_uidx on public.sessions (join_code_hash);
create index sessions_status_expires_at_idx on public.sessions (status, expires_at);

alter table public.sessions enable row level security;
revoke all on table public.sessions from public, anon;
grant select, insert (instructor_id, title, description, join_code_hash, status, expires_at), update (title, description, status, expires_at) on table public.sessions to authenticated;

-- ============================================================================
-- 3. session_members
-- ============================================================================
create table public.session_members (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id text not null references auth."user"(id) on delete cascade,
  role text not null check (role in ('instructor', 'participant')),
  joined_at timestamptz not null default pg_catalog.now(),
  last_seen_at timestamptz not null default pg_catalog.now(),
  constraint session_members_pkey primary key (session_id, user_id)
);

create index session_members_user_id_idx on public.session_members (user_id);
create index session_members_session_last_seen_idx on public.session_members (session_id, last_seen_at desc);

alter table public.session_members enable row level security;
revoke all on table public.session_members from public, anon;
-- Membership mutations (create_session, join_session, heartbeat) happen strictly via SECURITY DEFINER RPCs
-- so participants cannot self-promote to instructor or bypass join-code/expiry checks.
grant select on table public.session_members to authenticated;

-- ============================================================================
-- Private RLS helper functions (break circular sessions <-> session_members RLS)
-- ============================================================================
create or replace function private.is_session_instructor(p_session_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions s
    where s.id = p_session_id
      and s.instructor_id = p_user_id
  );
$$;

create or replace function private.is_session_member(p_session_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_members sm
    where sm.session_id = p_session_id
      and sm.user_id = p_user_id
  );
$$;

create or replace function private.is_session_participant(p_session_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_members sm
    where sm.session_id = p_session_id
      and sm.user_id = p_user_id
      and sm.role = 'participant'
  );
$$;

revoke all on function private.is_session_instructor(uuid, text) from public, anon;
revoke all on function private.is_session_member(uuid, text) from public, anon;
revoke all on function private.is_session_participant(uuid, text) from public, anon;
grant execute on function private.is_session_instructor(uuid, text) to authenticated;
grant execute on function private.is_session_member(uuid, text) to authenticated;
grant execute on function private.is_session_participant(uuid, text) to authenticated;

-- Policies for sessions (using private helpers to avoid recursion)
create policy "sessions_select_instructor_or_member"
  on public.sessions
  for select
  to authenticated
  using (
    instructor_id = (select auth.uid())
    or private.is_session_member(id, (select auth.uid()))
  );

create policy "sessions_insert_instructor"
  on public.sessions
  for insert
  to authenticated
  with check (instructor_id = (select auth.uid()));

create policy "sessions_update_instructor"
  on public.sessions
  for update
  to authenticated
  using (instructor_id = (select auth.uid()))
  with check (instructor_id = (select auth.uid()));

-- Policies for session_members
create policy "session_members_select_self_or_instructor"
  on public.session_members
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_session_instructor(session_id, (select auth.uid()))
  );

-- ============================================================================
-- 4. tasks
-- ============================================================================
create table public.tasks (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  title text not null check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 200),
  instructions text not null default '' check (pg_catalog.length(instructions) <= 10000),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default pg_catalog.now()
);

create index tasks_session_id_sort_order_idx on public.tasks (session_id, sort_order, created_at);

alter table public.tasks enable row level security;
revoke all on table public.tasks from public, anon;
grant select, insert (session_id, title, instructions, sort_order), update (title, instructions, sort_order), delete on table public.tasks to authenticated;

create policy "tasks_select_instructor_or_member"
  on public.tasks
  for select
  to authenticated
  using (
    private.is_session_instructor(session_id, (select auth.uid()))
    or private.is_session_member(session_id, (select auth.uid()))
  );

create policy "tasks_insert_instructor"
  on public.tasks
  for insert
  to authenticated
  with check (private.is_session_instructor(session_id, (select auth.uid())));

create policy "tasks_update_instructor"
  on public.tasks
  for update
  to authenticated
  using (private.is_session_instructor(session_id, (select auth.uid())))
  with check (private.is_session_instructor(session_id, (select auth.uid())));

create policy "tasks_delete_instructor"
  on public.tasks
  for delete
  to authenticated
  using (private.is_session_instructor(session_id, (select auth.uid())));

-- Private task-level RLS helpers
create or replace function private.is_task_session_instructor(p_task_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    join public.sessions s on s.id = t.session_id
    where t.id = p_task_id
      and s.instructor_id = p_user_id
  );
$$;

create or replace function private.is_task_session_member(p_task_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    join public.session_members sm on sm.session_id = t.session_id
    where t.id = p_task_id
      and sm.user_id = p_user_id
  );
$$;

revoke all on function private.is_task_session_instructor(uuid, text) from public, anon;
revoke all on function private.is_task_session_member(uuid, text) from public, anon;
grant execute on function private.is_task_session_instructor(uuid, text) to authenticated;
grant execute on function private.is_task_session_member(uuid, text) to authenticated;

-- ============================================================================
-- 5. task_progress
-- ============================================================================
create table public.task_progress (
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'done', 'stuck')),
  note text not null default '' check (pg_catalog.length(note) <= 2000),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint task_progress_pkey primary key (task_id, user_id)
);

create index task_progress_user_id_idx on public.task_progress (user_id);
create index task_progress_task_id_status_idx on public.task_progress (task_id, status);

create trigger task_progress_set_updated_at
  before update on public.task_progress
  for each row
  execute function private.set_updated_at();

alter table public.task_progress enable row level security;
revoke all on table public.task_progress from public, anon;
grant select, insert (task_id, user_id, status, note), update (status, note) on table public.task_progress to authenticated;

create policy "task_progress_select_owner_or_instructor"
  on public.task_progress
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_task_session_instructor(task_id, (select auth.uid()))
  );

create policy "task_progress_insert_owner_member"
  on public.task_progress
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_task_session_member(task_id, (select auth.uid()))
  );

create policy "task_progress_update_owner_member"
  on public.task_progress
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and private.is_task_session_member(task_id, (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and private.is_task_session_member(task_id, (select auth.uid()))
  );

-- ============================================================================
-- 6. help_requests
-- ============================================================================
create table public.help_requests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  participant_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  task_id uuid null references public.tasks(id) on delete set null,
  message text not null check (pg_catalog.length(pg_catalog.btrim(message)) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'claimed', 'resolved')),
  created_at timestamptz not null default pg_catalog.now(),
  resolved_at timestamptz null,
  constraint help_requests_resolved_at_consistency check (
    (status = 'resolved' and resolved_at is not null)
    or (status in ('open', 'claimed') and resolved_at is null)
  )
);

create index help_requests_session_status_created_idx on public.help_requests (session_id, status, created_at desc);
create index help_requests_participant_id_idx on public.help_requests (participant_id);
create index help_requests_task_id_idx on public.help_requests (task_id) where task_id is not null;

alter table public.help_requests enable row level security;
revoke all on table public.help_requests from public, anon;
grant select, insert (session_id, participant_id, task_id, message), update (status, resolved_at) on table public.help_requests to authenticated;

create policy "help_requests_select_participant_or_instructor"
  on public.help_requests
  for select
  to authenticated
  using (
    participant_id = (select auth.uid())
    or private.is_session_instructor(session_id, (select auth.uid()))
  );

create policy "help_requests_insert_participant"
  on public.help_requests
  for insert
  to authenticated
  with check (
    participant_id = (select auth.uid())
    and private.is_session_participant(session_id, (select auth.uid()))
    and (
      task_id is null
      or exists (
        select 1
        from public.tasks t
        where t.id = help_requests.task_id
          and t.session_id = help_requests.session_id
      )
    )
  );

create policy "help_requests_update_participant_or_instructor"
  on public.help_requests
  for update
  to authenticated
  using (
    participant_id = (select auth.uid())
    or private.is_session_instructor(session_id, (select auth.uid()))
  )
  with check (
    participant_id = (select auth.uid())
    or private.is_session_instructor(session_id, (select auth.uid()))
  );

-- ============================================================================
-- 7. permission_grants
-- ============================================================================
create table public.permission_grants (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  participant_id text not null references auth."user"(id) on delete cascade,
  instructor_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  scope text not null default 'read_only' check (scope in ('read_only')),
  status text not null default 'requested' check (status in ('requested', 'approved', 'revoked', 'expired', 'denied')),
  requested_at timestamptz not null default pg_catalog.now(),
  decided_at timestamptz null,
  expires_at timestamptz null,
  constraint permission_grants_distinct_users check (participant_id <> instructor_id)
);

create index permission_grants_session_status_idx on public.permission_grants (session_id, status, requested_at desc);
create index permission_grants_participant_id_idx on public.permission_grants (participant_id, status);
create index permission_grants_instructor_id_idx on public.permission_grants (instructor_id, status);

alter table public.permission_grants enable row level security;
revoke all on table public.permission_grants from public, anon;
grant select, insert (session_id, participant_id, instructor_id, scope), update (status, decided_at, expires_at) on table public.permission_grants to authenticated;

create policy "permission_grants_select_participant_or_instructor"
  on public.permission_grants
  for select
  to authenticated
  using (
    participant_id = (select auth.uid())
    or instructor_id = (select auth.uid())
  );

create policy "permission_grants_insert_instructor"
  on public.permission_grants
  for insert
  to authenticated
  with check (
    instructor_id = (select auth.uid())
    and private.is_session_instructor(session_id, (select auth.uid()))
    and private.is_session_participant(session_id, participant_id)
    and scope = 'read_only'
    and status = 'requested'
    and decided_at is null
    and expires_at is null
  );

create policy "permission_grants_update_participant_only"
  on public.permission_grants
  for update
  to authenticated
  using (participant_id = (select auth.uid()))
  with check (
    participant_id = (select auth.uid())
    and status in ('approved', 'denied', 'revoked')
  );

-- ============================================================================
-- 8. audit_log (append-only via SECURITY DEFINER RPCs; readable by session instructor)
-- ============================================================================
create table public.audit_log (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  actor_id text not null references auth."user"(id) on delete cascade,
  action text not null check (pg_catalog.length(pg_catalog.btrim(action)) between 1 and 80),
  target_id text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now()
);

create index audit_log_session_created_idx on public.audit_log (session_id, created_at desc);
create index audit_log_actor_id_idx on public.audit_log (actor_id);

alter table public.audit_log enable row level security;
revoke all on table public.audit_log from public, anon;
-- Intentionally SELECT-only for authenticated: direct inserts/updates/deletes are denied.
-- Rows are appended exclusively inside SECURITY DEFINER RPC functions.
grant select on table public.audit_log to authenticated;

create policy "audit_log_select_session_instructor"
  on public.audit_log
  for select
  to authenticated
  using (private.is_session_instructor(session_id, (select auth.uid())));

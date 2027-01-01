-- BridgeLab: Google Meet session link, simulated practice terminal logs,
-- privacy-preserving help queue order RPC, and instructor assistance notes.
--
-- Target: AWS Amplify Gen 3 managed PostgreSQL 17 + Better Auth (`auth."user"`, `auth.uid()` returns `text`)
--
-- Security invariants preserved:
-- 1. RLS enabled on every public table; zero `anon` privileges; zero `USING (true)` policies.
-- 2. Every helper / RPC pins `SET search_path = ''` and schema-qualifies all identifiers.
-- 3. Practice terminal logs are readable by the session instructor ONLY while an active,
--    unexpired `approved` permission grant exists for that participant.
-- 4. Queue order RPC exposes anonymous queue slots (`status`, `queue_position`, `total_waiting`)
--    to participants without leaking other participants' identities, IDs, or private messages.
-- 5. Instructor assistance notes are written via SECURITY DEFINER RPC with server-side role/session
--    checks and immutable `audit_log` entries.

-- ============================================================================
-- 1. Google Meet external link on public.sessions
-- ============================================================================
alter table public.sessions
  add column if not exists meet_url text null;

alter table public.sessions
  drop constraint if exists sessions_meet_url_valid;

alter table public.sessions
  add constraint sessions_meet_url_valid check (
    meet_url is null
    or (
      pg_catalog.length(meet_url) <= 500
      and meet_url ~ '^https://meet\.google\.com/[A-Za-z0-9._/?=&%+-]+$'
    )
  );

grant update (meet_url) on table public.sessions to authenticated;

create or replace function private.audit_session_meet_url_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.meet_url is not distinct from new.meet_url then
    return new;
  end if;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    new.id,
    coalesce(auth.uid(), new.instructor_id),
    'session.meet_link_updated',
    new.id::text,
    pg_catalog.jsonb_build_object(
      'has_meet_url', new.meet_url is not null
    )
  );

  return new;
end;
$$;

revoke all on function private.audit_session_meet_url_change() from public, anon, authenticated;

drop trigger if exists sessions_audit_meet_url_change on public.sessions;
create trigger sessions_audit_meet_url_change
  after update of meet_url on public.sessions
  for each row
  execute function private.audit_session_meet_url_change();

-- ============================================================================
-- 2. Optional practice terminal auto-check rule on public.tasks
-- ============================================================================
alter table public.tasks
  add column if not exists check_command text not null default '';

alter table public.tasks
  drop constraint if exists tasks_check_command_length;

alter table public.tasks
  add constraint tasks_check_command_length check (
    pg_catalog.length(check_command) <= 300
  );

grant insert (session_id, title, instructions, sort_order, check_command),
      update (title, instructions, sort_order, check_command)
  on table public.tasks to authenticated;

-- ============================================================================
-- 3. Private RLS helper: active approved permission grant check
-- ============================================================================
create or replace function private.has_active_permission_grant(
  p_session_id uuid,
  p_participant_id text,
  p_instructor_id text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.permission_grants pg
    where pg.session_id = p_session_id
      and pg.participant_id = p_participant_id
      and pg.instructor_id = p_instructor_id
      and pg.status = 'approved'
      and pg.expires_at is not null
      and pg.expires_at > pg_catalog.now()
  );
$$;

revoke all on function private.has_active_permission_grant(uuid, text, text) from public, anon;
grant execute on function private.has_active_permission_grant(uuid, text, text) to authenticated;

-- ============================================================================
-- 4. Simulated practice terminal logs (permission-gated host read via RLS)
-- ============================================================================
create table if not exists public.practice_terminal_logs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  participant_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  task_id uuid null references public.tasks(id) on delete set null,
  cwd text not null default '/home/learner' check (pg_catalog.length(cwd) between 1 and 255),
  command text not null check (pg_catalog.length(pg_catalog.btrim(command)) between 1 and 500),
  output text not null default '' check (pg_catalog.length(output) <= 4000),
  exit_code integer not null default 0,
  auto_checked_task_id uuid null references public.tasks(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists practice_terminal_logs_session_participant_created_idx
  on public.practice_terminal_logs (session_id, participant_id, created_at desc);

alter table public.practice_terminal_logs enable row level security;
revoke all on table public.practice_terminal_logs from public, anon;
grant select,
      insert (session_id, participant_id, task_id, cwd, command, output, exit_code, auto_checked_task_id),
      delete
  on table public.practice_terminal_logs to authenticated;

drop policy if exists "practice_terminal_logs_select_owner_or_permitted_instructor"
  on public.practice_terminal_logs;
create policy "practice_terminal_logs_select_owner_or_permitted_instructor"
  on public.practice_terminal_logs
  for select
  to authenticated
  using (
    participant_id = (select auth.uid())
    or (
      private.is_session_instructor(session_id, (select auth.uid()))
      and private.has_active_permission_grant(session_id, participant_id, (select auth.uid()))
    )
  );

drop policy if exists "practice_terminal_logs_insert_participant"
  on public.practice_terminal_logs;
create policy "practice_terminal_logs_insert_participant"
  on public.practice_terminal_logs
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
        where t.id = practice_terminal_logs.task_id
          and t.session_id = practice_terminal_logs.session_id
      )
    )
    and (
      auto_checked_task_id is null
      or exists (
        select 1
        from public.tasks t
        where t.id = practice_terminal_logs.auto_checked_task_id
          and t.session_id = practice_terminal_logs.session_id
      )
    )
  );

drop policy if exists "practice_terminal_logs_delete_owner"
  on public.practice_terminal_logs;
create policy "practice_terminal_logs_delete_owner"
  on public.practice_terminal_logs
  for delete
  to authenticated
  using (participant_id = (select auth.uid()));

-- ============================================================================
-- 5. Instructor assistance notes (visible in participant workspace)
-- ============================================================================
create table if not exists public.assistance_notes (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  participant_id text not null references auth."user"(id) on delete cascade,
  instructor_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  task_id uuid null references public.tasks(id) on delete set null,
  help_request_id uuid null references public.help_requests(id) on delete set null,
  body text not null check (pg_catalog.length(pg_catalog.btrim(body)) between 1 and 2000),
  created_at timestamptz not null default pg_catalog.now(),
  constraint assistance_notes_distinct_users check (participant_id <> instructor_id)
);

create index if not exists assistance_notes_session_participant_created_idx
  on public.assistance_notes (session_id, participant_id, created_at desc);

create index if not exists assistance_notes_help_request_idx
  on public.assistance_notes (help_request_id)
  where help_request_id is not null;

alter table public.assistance_notes enable row level security;
revoke all on table public.assistance_notes from public, anon;
-- Writes happen exclusively through `public.send_assistance_note` so audit logs
-- and session/participant validation are enforced atomically server-side.
grant select on table public.assistance_notes to authenticated;

drop policy if exists "assistance_notes_select_participant_or_instructor"
  on public.assistance_notes;
create policy "assistance_notes_select_participant_or_instructor"
  on public.assistance_notes
  for select
  to authenticated
  using (
    participant_id = (select auth.uid())
    or (
      instructor_id = (select auth.uid())
      and private.is_session_instructor(session_id, (select auth.uid()))
    )
  );

create or replace function public.send_assistance_note(
  p_session_id uuid,
  p_participant_id text,
  p_body text,
  p_task_id uuid default null,
  p_help_request_id uuid default null
)
returns public.assistance_notes
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_body text := pg_catalog.btrim(coalesce(p_body, ''));
  v_note public.assistance_notes%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if pg_catalog.length(v_body) < 1 or pg_catalog.length(v_body) > 2000 then
    raise exception 'Assistance note must be between 1 and 2000 characters' using errcode = '22023';
  end if;

  if p_participant_id is null or p_participant_id = v_uid then
    raise exception 'A valid participant distinct from the instructor is required' using errcode = '22023';
  end if;

  if not private.is_session_instructor(p_session_id, v_uid) then
    raise exception 'Only the session instructor can send assistance notes' using errcode = '42501';
  end if;

  if not private.is_session_participant(p_session_id, p_participant_id) then
    raise exception 'Target user is not a participant in this session' using errcode = '22023';
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.session_id = p_session_id
  ) then
    raise exception 'Task does not belong to this session' using errcode = '22023';
  end if;

  if p_help_request_id is not null and not exists (
    select 1
    from public.help_requests hr
    where hr.id = p_help_request_id
      and hr.session_id = p_session_id
      and hr.participant_id = p_participant_id
  ) then
    raise exception 'Help request does not belong to this participant and session' using errcode = '22023';
  end if;

  insert into public.assistance_notes (
    session_id,
    participant_id,
    instructor_id,
    task_id,
    help_request_id,
    body
  )
  values (
    p_session_id,
    p_participant_id,
    v_uid,
    p_task_id,
    p_help_request_id,
    v_body
  )
  returning * into v_note;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    p_session_id,
    v_uid,
    'assistance.note_sent',
    p_participant_id,
    pg_catalog.jsonb_build_object(
      'note_id', v_note.id,
      'participant_id', p_participant_id,
      'task_id', p_task_id,
      'help_request_id', p_help_request_id
    )
  );

  return v_note;
end;
$$;

revoke all on function public.send_assistance_note(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.send_assistance_note(uuid, text, text, uuid, uuid) to authenticated;

-- ============================================================================
-- 6. Privacy-preserving live help queue order RPC
--    Returns FIFO queue slots (claimed first, then open oldest-first) so both
--    instructors and participants see exact queue order without exposing other
--    learners' identities, IDs, or private messages.
-- ============================================================================
create or replace function public.get_session_help_queue_positions(
  p_session_id uuid
)
returns table (
  help_request_id uuid,
  queue_position integer,
  total_waiting integer,
  status text,
  is_mine boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_is_instructor boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  v_is_instructor := private.is_session_instructor(p_session_id, v_uid);

  if not v_is_instructor and not private.is_session_member(p_session_id, v_uid) then
    raise exception 'You are not a member of this session' using errcode = '42501';
  end if;

  return query
  with ranked as (
    select
      hr.id,
      hr.participant_id,
      hr.status,
      (pg_catalog.row_number() over (
        order by
          case when hr.status = 'claimed' then 0 else 1 end,
          hr.created_at asc,
          hr.id asc
      ))::integer as q_pos,
      (pg_catalog.count(*) over ())::integer as q_total
    from public.help_requests hr
    where hr.session_id = p_session_id
      and hr.status in ('open', 'claimed')
  )
  select
    case when v_is_instructor or r.participant_id = v_uid then r.id else null end,
    r.q_pos,
    r.q_total,
    r.status,
    (r.participant_id = v_uid)
  from ranked r
  order by r.q_pos asc;
end;
$$;

revoke all on function public.get_session_help_queue_positions(uuid) from public, anon;
grant execute on function public.get_session_help_queue_positions(uuid) to authenticated;

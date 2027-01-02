-- BridgeLab: Account role persistence on public.profiles and backend role enforcement
-- Target: AWS Amplify Gen 3 managed PostgreSQL 17 + Better Auth (`auth."user"`, `auth.uid()` returns `text`)
--
-- Security invariants preserved:
-- 1. RLS enabled on every public table; zero `anon` privileges; zero `USING (true)` policies.
-- 2. Existing accounts without a stored role keep `profiles.role IS NULL` so they receive a safe
--    one-time role choice instead of being forced into the wrong dashboard.
-- 3. `authenticated` has zero direct INSERT/UPDATE privileges on `profiles.role`; role assignment
--    happens exclusively through `public.set_account_role`, which enforces one-time assignment
--    (`NULL -> 'instructor' | 'participant'`) and rejects reassignment once set.
-- 4. A defense-in-depth BEFORE UPDATE trigger on `public.profiles` also prevents mutating a
--    previously assigned `role`.
-- 5. All instructor-only tables, RLS policies, private helper predicates, and SECURITY DEFINER
--    RPCs enforce `private.is_instructor_account(auth.uid())` so participants cannot invoke
--    instructor controls even via direct Data API / RPC requests.
-- 6. `join_session` and `request_help` enforce `private.is_participant_account(auth.uid())` so
--    instructors are never turned into session participants or forced into participant flows.

-- ============================================================================
-- 1. Nullable account role column on public.profiles (immutable once assigned)
-- ============================================================================
alter table public.profiles
  add column if not exists role text null;

alter table public.profiles
  drop constraint if exists profiles_role_valid;

alter table public.profiles
  add constraint profiles_role_valid check (
    role is null or role in ('instructor', 'participant')
  );

create index if not exists profiles_role_idx
  on public.profiles (role)
  where role is not null;

-- Keep direct INSERT/UPDATE strictly scoped to `(id, display_name)` so authenticated users
-- cannot directly set or escalate `role` via PostgREST upsert/patch.
revoke insert, update on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, display_name), update (id, display_name) on table public.profiles to authenticated;

-- Defense-in-depth trigger preventing reassignment once a role has been stored.
create or replace function private.prevent_profile_role_reassignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.role is not null and new.role is distinct from old.role then
    raise exception 'Account role is already set and cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_profile_role_reassignment() from public, anon, authenticated;

drop trigger if exists profiles_prevent_role_reassignment on public.profiles;
create trigger profiles_prevent_role_reassignment
  before update on public.profiles
  for each row
  execute function private.prevent_profile_role_reassignment();

-- ============================================================================
-- 2. Private account-role helper predicates (never exposed via PostgREST)
-- ============================================================================
create or replace function private.has_account_role(p_user_id text, p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user_id
      and p.role = p_role
  );
$$;

create or replace function private.is_instructor_account(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_account_role(p_user_id, 'instructor');
$$;

create or replace function private.is_participant_account(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_account_role(p_user_id, 'participant');
$$;

revoke all on function private.has_account_role(text, text) from public, anon;
revoke all on function private.is_instructor_account(text) from public, anon;
revoke all on function private.is_participant_account(text) from public, anon;
grant execute on function private.has_account_role(text, text) to authenticated;
grant execute on function private.is_instructor_account(text) to authenticated;
grant execute on function private.is_participant_account(text) to authenticated;

-- ============================================================================
-- 3. SECURITY DEFINER RPC: public.set_account_role(p_role, p_display_name)
--    Creates or updates the caller's profile with their chosen role ONCE.
--    Idempotent when called again with the same role; rejects switching roles.
-- ============================================================================
create or replace function public.set_account_role(
  p_role text,
  p_display_name text default null
)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_role text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_role, '')));
  v_display_name text := pg_catalog.left(pg_catalog.btrim(coalesce(p_display_name, '')), 120);
  v_profile public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if v_role not in ('instructor', 'participant') then
    raise exception 'Account role must be either instructor or participant' using errcode = '22023';
  end if;

  select p.*
  into v_profile
  from public.profiles p
  where p.id = v_uid
  for update;

  if not found then
    begin
      insert into public.profiles (id, display_name, role)
      values (
        v_uid,
        case when pg_catalog.length(v_display_name) > 0 then v_display_name else 'BridgeLab User' end,
        v_role
      )
      returning * into v_profile;

      return v_profile;
    exception
      when unique_violation then
        select p.*
        into v_profile
        from public.profiles p
        where p.id = v_uid
        for update;
    end;
  end if;

  if v_profile.role is not null then
    if v_profile.role = v_role then
      if pg_catalog.length(v_display_name) > 0 and v_display_name <> v_profile.display_name then
        update public.profiles p
        set display_name = v_display_name
        where p.id = v_uid
        returning p.* into v_profile;
      end if;
      return v_profile;
    end if;

    raise exception 'Account role is already set and cannot be changed' using errcode = '42501';
  end if;

  update public.profiles p
  set role = v_role,
      display_name = case
        when pg_catalog.length(v_display_name) > 0 then v_display_name
        else p.display_name
      end
  where p.id = v_uid
  returning p.* into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.set_account_role(text, text) from public, anon;
grant execute on function public.set_account_role(text, text) to authenticated;

-- ============================================================================
-- 4. Tighten private instructor helpers & RLS policies to require instructor role
-- ============================================================================
create or replace function private.is_session_instructor(p_session_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_instructor_account(p_user_id)
    and exists (
      select 1
      from public.sessions s
      where s.id = p_session_id
        and s.instructor_id = p_user_id
    );
$$;

create or replace function private.is_task_session_instructor(p_task_id uuid, p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_instructor_account(p_user_id)
    and exists (
      select 1
      from public.tasks t
      join public.sessions s on s.id = t.session_id
      where t.id = p_task_id
        and s.instructor_id = p_user_id
    );
$$;

create or replace function private.can_view_profile(p_profile_id text, p_viewer_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_profile_id = p_viewer_id
    or (
      private.is_instructor_account(p_viewer_id)
      and exists (
        select 1
        from public.sessions s
        join public.session_members sm
          on sm.session_id = s.id
         and sm.user_id = p_profile_id
        where s.instructor_id = p_viewer_id
      )
    )
    or exists (
      select 1
      from public.sessions s
      join public.session_members sm
        on sm.session_id = s.id
       and sm.user_id = p_viewer_id
      where s.instructor_id = p_profile_id
    );
$$;

revoke all on function private.is_session_instructor(uuid, text) from public, anon;
revoke all on function private.is_task_session_instructor(uuid, text) from public, anon;
revoke all on function private.can_view_profile(text, text) from public, anon;
grant execute on function private.is_session_instructor(uuid, text) to authenticated;
grant execute on function private.is_task_session_instructor(uuid, text) to authenticated;
grant execute on function private.can_view_profile(text, text) to authenticated;

drop policy if exists "sessions_select_instructor_or_member" on public.sessions;
create policy "sessions_select_instructor_or_member"
  on public.sessions
  for select
  to authenticated
  using (
    (instructor_id = (select auth.uid()) and private.is_instructor_account((select auth.uid())))
    or private.is_session_member(id, (select auth.uid()))
  );

drop policy if exists "sessions_insert_instructor" on public.sessions;
create policy "sessions_insert_instructor"
  on public.sessions
  for insert
  to authenticated
  with check (
    instructor_id = (select auth.uid())
    and private.is_instructor_account((select auth.uid()))
  );

drop policy if exists "sessions_update_instructor" on public.sessions;
create policy "sessions_update_instructor"
  on public.sessions
  for update
  to authenticated
  using (
    instructor_id = (select auth.uid())
    and private.is_instructor_account((select auth.uid()))
  )
  with check (
    instructor_id = (select auth.uid())
    and private.is_instructor_account((select auth.uid()))
  );

-- ============================================================================
-- 5. Enforce account roles inside SECURITY DEFINER RPCs
-- ============================================================================
create or replace function public.create_session(
  p_title text,
  p_description text default ''
)
returns table (
  id uuid,
  instructor_id text,
  title text,
  description text,
  status text,
  join_code text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_account_role text;
  v_title text := pg_catalog.btrim(coalesce(p_title, ''));
  v_description text := coalesce(p_description, '');
  v_code text;
  v_hash text;
  v_expires_at timestamptz := pg_catalog.now() + interval '8 hours';
  v_session public.sessions%rowtype;
  v_attempts integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.role
  into v_account_role
  from public.profiles p
  where p.id = v_uid;

  if v_account_role is null then
    raise exception 'Choose your account role before creating a session' using errcode = '42501';
  end if;

  if v_account_role <> 'instructor' then
    raise exception 'Only instructor accounts can create sessions' using errcode = '42501';
  end if;

  if pg_catalog.length(v_title) < 1 or pg_catalog.length(v_title) > 160 then
    raise exception 'Session title must be between 1 and 160 characters' using errcode = '22023';
  end if;

  if pg_catalog.length(v_description) > 4000 then
    raise exception 'Session description must be at most 4000 characters' using errcode = '22023';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_code := private.generate_join_code();
    v_hash := private.hash_join_code(v_code);

    begin
      insert into public.sessions (
        instructor_id,
        title,
        description,
        join_code_hash,
        status,
        expires_at
      )
      values (
        v_uid,
        v_title,
        v_description,
        v_hash,
        'active',
        v_expires_at
      )
      returning * into v_session;

      exit;
    exception
      when unique_violation then
        if v_attempts >= 5 then
          raise exception 'Failed to allocate a unique join code; please retry' using errcode = 'P0001';
        end if;
    end;
  end loop;

  insert into public.session_members (session_id, user_id, role, joined_at, last_seen_at)
  values (v_session.id, v_uid, 'instructor', v_session.created_at, v_session.created_at);

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    v_session.id,
    v_uid,
    'session.created',
    v_session.id::text,
    pg_catalog.jsonb_build_object(
      'title', v_session.title,
      'expires_at', v_session.expires_at
    )
  );

  return query
  select
    v_session.id,
    v_session.instructor_id,
    v_session.title,
    v_session.description,
    v_session.status,
    v_code,
    v_session.created_at,
    v_session.expires_at;
end;
$$;

revoke all on function public.create_session(text, text) from public, anon;
grant execute on function public.create_session(text, text) to authenticated;

create or replace function public.join_session(
  p_code text
)
returns table (
  session_id uuid,
  title text,
  description text,
  status text,
  role text,
  joined_at timestamptz,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_account_role text;
  v_cleaned text := pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash text;
  v_session public.sessions%rowtype;
  v_member public.session_members%rowtype;
  v_now timestamptz := pg_catalog.now();
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.role
  into v_account_role
  from public.profiles p
  where p.id = v_uid;

  if v_account_role is null then
    raise exception 'Choose your account role before joining a session' using errcode = '42501';
  end if;

  if v_account_role <> 'participant' then
    raise exception 'Only participant accounts can join sessions with a join code' using errcode = '42501';
  end if;

  if pg_catalog.length(v_cleaned) < 4 or pg_catalog.length(v_cleaned) > 32 then
    raise exception 'Invalid or expired join code' using errcode = '22023';
  end if;

  v_hash := private.hash_join_code(v_cleaned);

  select s.*
  into v_session
  from public.sessions s
  where s.join_code_hash = v_hash
    and s.status = 'active'
    and s.expires_at > v_now;

  if not found then
    raise exception 'Invalid or expired join code' using errcode = 'P0002';
  end if;

  select sm.*
  into v_member
  from public.session_members sm
  where sm.session_id = v_session.id
    and sm.user_id = v_uid;

  if found then
    update public.session_members sm
    set last_seen_at = v_now
    where sm.session_id = v_session.id
      and sm.user_id = v_uid
    returning sm.* into v_member;
  else
    insert into public.session_members (session_id, user_id, role, joined_at, last_seen_at)
    values (v_session.id, v_uid, 'participant', v_now, v_now)
    returning * into v_member;

    insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
    values (
      v_session.id,
      v_uid,
      'session.joined',
      v_uid,
      pg_catalog.jsonb_build_object('role', 'participant')
    );
  end if;

  return query
  select
    v_session.id,
    v_session.title,
    v_session.description,
    v_session.status,
    v_member.role,
    v_member.joined_at,
    v_session.expires_at;
end;
$$;

revoke all on function public.join_session(text) from public, anon;
grant execute on function public.join_session(text) to authenticated;

create or replace function public.request_permission(
  p_session_id uuid,
  p_participant_id text,
  p_scope text default 'read_only'
)
returns public.permission_grants
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_expired_row record;
  v_grant public.permission_grants%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.is_instructor_account(v_uid) then
    raise exception 'Only instructor accounts can request workspace permission' using errcode = '42501';
  end if;

  if p_scope is distinct from 'read_only' then
    raise exception 'Only read_only scope is supported' using errcode = '22023';
  end if;

  if p_participant_id is null or p_participant_id = v_uid then
    raise exception 'A valid participant distinct from the instructor is required' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.sessions s
    where s.id = p_session_id
      and s.instructor_id = v_uid
      and s.status = 'active'
      and s.expires_at > v_now
  ) then
    raise exception 'Only the instructor of an active session can request permission' using errcode = '42501';
  end if;

  if not private.is_session_participant(p_session_id, p_participant_id) then
    raise exception 'Target user is not a participant in this session' using errcode = '22023';
  end if;

  for v_expired_row in
    update public.permission_grants pg
    set status = 'expired'
    where pg.session_id = p_session_id
      and pg.participant_id = p_participant_id
      and pg.status = 'approved'
      and pg.expires_at is not null
      and pg.expires_at <= v_now
    returning pg.id, pg.instructor_id, pg.scope
  loop
    insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
    values (
      p_session_id,
      v_uid,
      'permission.expired',
      v_expired_row.id::text,
      pg_catalog.jsonb_build_object(
        'participant_id', p_participant_id,
        'instructor_id', v_expired_row.instructor_id,
        'scope', v_expired_row.scope
      )
    );
  end loop;

  if exists (
    select 1
    from public.permission_grants pg
    where pg.session_id = p_session_id
      and pg.participant_id = p_participant_id
      and pg.instructor_id = v_uid
      and pg.status in ('requested', 'approved')
  ) then
    raise exception 'A pending or active permission grant already exists for this participant' using errcode = '23505';
  end if;

  insert into public.permission_grants (
    session_id,
    participant_id,
    instructor_id,
    scope,
    status
  )
  values (
    p_session_id,
    p_participant_id,
    v_uid,
    'read_only',
    'requested'
  )
  returning * into v_grant;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    p_session_id,
    v_uid,
    'permission.requested',
    v_grant.id::text,
    pg_catalog.jsonb_build_object(
      'participant_id', p_participant_id,
      'scope', v_grant.scope
    )
  );

  return v_grant;
end;
$$;

revoke all on function public.request_permission(uuid, text, text) from public, anon;
grant execute on function public.request_permission(uuid, text, text) to authenticated;

create or replace function public.request_help(
  p_session_id uuid,
  p_message text,
  p_task_id uuid default null
)
returns public.help_requests
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_now timestamptz := pg_catalog.now();
  v_help public.help_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if pg_catalog.length(v_message) < 1 or pg_catalog.length(v_message) > 2000 then
    raise exception 'Help request message must be between 1 and 2000 characters' using errcode = '22023';
  end if;

  if not private.is_participant_account(v_uid) or not exists (
    select 1
    from public.sessions s
    join public.session_members sm
      on sm.session_id = s.id
     and sm.user_id = v_uid
     and sm.role = 'participant'
    where s.id = p_session_id
      and s.status = 'active'
      and s.expires_at > v_now
  ) then
    raise exception 'Only participants of an active session can request help' using errcode = '42501';
  end if;

  if p_task_id is not null and not exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.session_id = p_session_id
  ) then
    raise exception 'Task does not belong to this session' using errcode = '22023';
  end if;

  insert into public.help_requests (
    session_id,
    participant_id,
    task_id,
    message,
    status
  )
  values (
    p_session_id,
    v_uid,
    p_task_id,
    v_message,
    'open'
  )
  returning * into v_help;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    p_session_id,
    v_uid,
    'help.requested',
    v_help.id::text,
    pg_catalog.jsonb_build_object(
      'task_id', p_task_id
    )
  );

  return v_help;
end;
$$;

revoke all on function public.request_help(uuid, text, uuid) from public, anon;
grant execute on function public.request_help(uuid, text, uuid) to authenticated;

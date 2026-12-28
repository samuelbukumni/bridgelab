-- BridgeLab SECURITY DEFINER RPC functions
-- Target: AWS Amplify Gen 3 managed PostgreSQL 17 + PostgREST Data API (`/rest/rpc/<fn>`)
--
-- Security invariants:
-- 1. Every function sets `SET search_path = ''` and schema-qualifies all references (`public.*`,
--    `private.*`, `auth.*`, `pg_catalog.*`) to prevent search-path hijacking and satisfy
--    `aws amplifygen3 db lint`.
-- 2. Every RPC checks `auth.uid()` and server-side session membership / role before mutating data.
-- 3. Join codes use CSPRNG bytes from `pg_catalog.gen_random_uuid()`, store only their SHA-256 hex
--    digest (`join_code_hash`), and return the plaintext join code once from `create_session`.
-- 4. All `public.*` RPCs explicitly revoke execute from `public, anon` and grant execute only to
--    `authenticated`.
-- 5. Help, permission, and session lifecycle actions append immutable rows to `public.audit_log`.

-- ============================================================================
-- Private cryptographic & join-code helpers (never exposed via PostgREST)
-- ============================================================================
create or replace function private.hash_join_code(p_code text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        pg_catalog.upper(pg_catalog.regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')),
        'UTF8'
      )
    ),
    'hex'
  );
$$;

create or replace function private.generate_join_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  -- 32 unambiguous Crockford-style characters (omits 0/O and 1/I) -> 5 bits/char, 40 bits total
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
  v_raw text := '';
  v_idx integer;
  v_char_pos integer;
begin
  -- Bytes 0..5, 7, 9..15 of UUIDv4 are pure CSPRNG bits; skip version byte 6 and variant byte 8.
  foreach v_idx in array array[0, 1, 2, 3, 4, 5, 7, 9] loop
    v_char_pos := (pg_catalog.get_byte(v_bytes, v_idx) & 31) + 1;
    v_raw := v_raw || pg_catalog.substr(v_alphabet, v_char_pos, 1);
  end loop;

  return pg_catalog.substr(v_raw, 1, 4) || '-' || pg_catalog.substr(v_raw, 5, 4);
end;
$$;

revoke all on function private.hash_join_code(text) from public, anon, authenticated;
revoke all on function private.generate_join_code() from public, anon, authenticated;

-- ============================================================================
-- 1. create_session(p_title, p_description)
--    Generates a human-readable join code, stores only its SHA-256 hash,
--    adds the caller as the session's instructor member, logs creation,
--    and returns the plaintext join code once.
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

-- ============================================================================
-- 2. join_session(p_code)
--    Validates join code hash, active status, and expiry; adds caller as
--    a participant (or refreshes last_seen_at if already a member).
-- ============================================================================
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
  v_cleaned text := pg_catalog.upper(pg_catalog.regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash text;
  v_session public.sessions%rowtype;
  v_member public.session_members%rowtype;
  v_now timestamptz := pg_catalog.now();
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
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

-- ============================================================================
-- 3. request_help(p_session_id, p_message, p_task_id)
--    Participant raises a help request in an active joined session.
-- ============================================================================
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

  if not exists (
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

-- ============================================================================
-- 4. resolve_help(p_help_request_id)
--    Resolves an open or claimed help request. Allowed for the requesting
--    participant or the session instructor.
-- ============================================================================
create or replace function public.resolve_help(
  p_help_request_id uuid
)
returns public.help_requests
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_now timestamptz := pg_catalog.now();
  v_help public.help_requests%rowtype;
  v_prev_status text;
  v_is_instructor boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select hr.*
  into v_help
  from public.help_requests hr
  where hr.id = p_help_request_id
  for update;

  if not found then
    raise exception 'Help request not found' using errcode = 'P0002';
  end if;

  v_is_instructor := private.is_session_instructor(v_help.session_id, v_uid);

  if v_help.participant_id <> v_uid and not v_is_instructor then
    raise exception 'Only the participant or session instructor can resolve this help request' using errcode = '42501';
  end if;

  if v_help.status = 'resolved' then
    raise exception 'Help request is already resolved' using errcode = 'P0001';
  end if;

  v_prev_status := v_help.status;

  update public.help_requests hr
  set status = 'resolved',
      resolved_at = v_now
  where hr.id = v_help.id
  returning hr.* into v_help;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    v_help.session_id,
    v_uid,
    'help.resolved',
    v_help.id::text,
    pg_catalog.jsonb_build_object(
      'previous_status', v_prev_status,
      'resolved_by_role', case when v_is_instructor then 'instructor' else 'participant' end
    )
  );

  return v_help;
end;
$$;

revoke all on function public.resolve_help(uuid) from public, anon;
grant execute on function public.resolve_help(uuid) to authenticated;

-- ============================================================================
-- 5. request_permission(p_session_id, p_participant_id, p_scope)
--    Session instructor requests scoped read_only assistance access from a
--    participant in an active session.
-- ============================================================================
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

  -- Lazily mark any elapsed approved grants as expired and audit them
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

-- ============================================================================
-- 6. decide_permission(p_grant_id, p_decision)
--    Participant approves ('approve', 15-minute expiry) or denies ('deny')
--    a pending permission request.
-- ============================================================================
create or replace function public.decide_permission(
  p_grant_id uuid,
  p_decision text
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
  v_grant public.permission_grants%rowtype;
  v_expires_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_decision not in ('approve', 'deny') then
    raise exception 'Decision must be either approve or deny' using errcode = '22023';
  end if;

  select pg.*
  into v_grant
  from public.permission_grants pg
  where pg.id = p_grant_id
  for update;

  if not found then
    raise exception 'Permission request not found' using errcode = 'P0002';
  end if;

  if v_grant.participant_id <> v_uid then
    raise exception 'Only the participant can approve or deny this permission request' using errcode = '42501';
  end if;

  if v_grant.status <> 'requested' then
    raise exception 'Only pending permission requests can be decided' using errcode = 'P0001';
  end if;

  if p_decision = 'approve' then
    if not exists (
      select 1
      from public.sessions s
      where s.id = v_grant.session_id
        and s.status = 'active'
        and s.expires_at > v_now
    ) then
      raise exception 'Cannot approve permission for an inactive or expired session' using errcode = 'P0001';
    end if;

    v_expires_at := v_now + interval '15 minutes';

    update public.permission_grants pg
    set status = 'approved',
        decided_at = v_now,
        expires_at = v_expires_at
    where pg.id = v_grant.id
    returning pg.* into v_grant;

    insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
    values (
      v_grant.session_id,
      v_uid,
      'permission.approved',
      v_grant.id::text,
      pg_catalog.jsonb_build_object(
        'instructor_id', v_grant.instructor_id,
        'scope', v_grant.scope,
        'expires_at', v_grant.expires_at
      )
    );
  else
    update public.permission_grants pg
    set status = 'denied',
        decided_at = v_now,
        expires_at = null
    where pg.id = v_grant.id
    returning pg.* into v_grant;

    insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
    values (
      v_grant.session_id,
      v_uid,
      'permission.denied',
      v_grant.id::text,
      pg_catalog.jsonb_build_object(
        'instructor_id', v_grant.instructor_id,
        'scope', v_grant.scope
      )
    );
  end if;

  return v_grant;
end;
$$;

revoke all on function public.decide_permission(uuid, text) from public, anon;
grant execute on function public.decide_permission(uuid, text) to authenticated;

-- ============================================================================
-- 7. revoke_permission(p_grant_id)
--    Participant revokes an approved or pending permission grant immediately.
-- ============================================================================
create or replace function public.revoke_permission(
  p_grant_id uuid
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
  v_grant public.permission_grants%rowtype;
  v_prev_status text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select pg.*
  into v_grant
  from public.permission_grants pg
  where pg.id = p_grant_id
  for update;

  if not found then
    raise exception 'Permission grant not found' using errcode = 'P0002';
  end if;

  if v_grant.participant_id <> v_uid then
    raise exception 'Only the participant can revoke this permission grant' using errcode = '42501';
  end if;

  if v_grant.status not in ('requested', 'approved') then
    raise exception 'Permission grant cannot be revoked in its current state' using errcode = 'P0001';
  end if;

  v_prev_status := v_grant.status;

  if v_grant.status = 'approved' and v_grant.expires_at is not null and v_grant.expires_at <= v_now then
    update public.permission_grants pg
    set status = 'expired'
    where pg.id = v_grant.id
    returning pg.* into v_grant;

    insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
    values (
      v_grant.session_id,
      v_uid,
      'permission.expired',
      v_grant.id::text,
      pg_catalog.jsonb_build_object(
        'instructor_id', v_grant.instructor_id,
        'scope', v_grant.scope
      )
    );

    return v_grant;
  end if;

  update public.permission_grants pg
  set status = 'revoked',
      decided_at = coalesce(pg.decided_at, v_now),
      expires_at = v_now
  where pg.id = v_grant.id
  returning pg.* into v_grant;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    v_grant.session_id,
    v_uid,
    'permission.revoked',
    v_grant.id::text,
    pg_catalog.jsonb_build_object(
      'previous_status', v_prev_status,
      'instructor_id', v_grant.instructor_id,
      'scope', v_grant.scope
    )
  );

  return v_grant;
end;
$$;

revoke all on function public.revoke_permission(uuid) from public, anon;
grant execute on function public.revoke_permission(uuid) to authenticated;

-- ============================================================================
-- 8. heartbeat(p_session_id)
--    Updates last_seen_at for the calling member of a session.
-- ============================================================================
create or replace function public.heartbeat(
  p_session_id uuid
)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid text := auth.uid();
  v_seen_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.session_members sm
  set last_seen_at = pg_catalog.now()
  where sm.session_id = p_session_id
    and sm.user_id = v_uid
  returning sm.last_seen_at into v_seen_at;

  if not found then
    raise exception 'You are not a member of this session' using errcode = '42501';
  end if;

  return v_seen_at;
end;
$$;

revoke all on function public.heartbeat(uuid) from public, anon;
grant execute on function public.heartbeat(uuid) to authenticated;

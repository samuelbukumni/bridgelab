-- BridgeLab Task 4: Fix PostgREST upsert column-level grants, session-scoped
-- profile visibility, and automatic `progress.updated` audit logging.
--
-- Root cause of `permission denied for table task_progress` (42501):
--   PostgREST `.upsert({ task_id, user_id, status, note }, { onConflict: 'task_id,user_id' })`
--   generates `INSERT ... ON CONFLICT (task_id, user_id) DO UPDATE SET task_id = EXCLUDED.task_id,
--   user_id = EXCLUDED.user_id, status = EXCLUDED.status, note = EXCLUDED.note`.
--   PostgreSQL checks UPDATE privileges on EVERY column in the DO UPDATE SET clause even on a
--   first-time insert. Migration 20261228063000 granted UPDATE only on `(status, note)` (omitting
--   conflict key columns `task_id` and `user_id`), causing immediate 42501 permission denied.
--
-- Same-class grant audit across all 8 public tables:
--   - `public.task_progress`: missing UPDATE on conflict columns `(task_id, user_id)` -> fixed below.
--   - `public.profiles`: missing UPDATE on conflict column `(id)` for `upsert({ id, display_name })`
--     and missing session-peer SELECT RLS policy -> fixed below.
--   - `public.sessions`: SELECT, INSERT, UPDATE (title, description, status, expires_at) match data layer.
--   - `public.session_members`: SELECT only (mutations via SECURITY DEFINER RPCs) matches data layer.
--   - `public.tasks`: SELECT, INSERT, UPDATE (title, instructions, sort_order), DELETE match data layer.
--   - `public.help_requests`: SELECT, INSERT, UPDATE (status, resolved_at) match data layer + RPCs.
--   - `public.permission_grants`: SELECT, INSERT, UPDATE (status, decided_at, expires_at) match data layer + RPCs.
--   - `public.audit_log`: SELECT only for authenticated (append-only via SECURITY DEFINER functions/triggers).
--
-- Security invariants preserved:
--   - RLS remains enabled on every public table; zero `anon` privileges; zero `USING (true)` policies.
--   - `updated_at` and `created_at` remain non-writable by `authenticated` (managed by defaults/triggers).
--   - All helper/trigger functions live in non-exposed `private` schema with `SET search_path = ''`.

-- ============================================================================
-- 1. Fix column-level UPDATE grants required by PostgREST upsert (ON CONFLICT DO UPDATE)
-- ============================================================================
-- RLS policy `task_progress_update_owner_member` still strictly enforces
-- `user_id = (select auth.uid()) and private.is_task_session_member(task_id, (select auth.uid()))`
-- on both USING and WITH CHECK.
grant update (task_id, user_id, status, note) on table public.task_progress to authenticated;

-- RLS policy `profiles_update_own` still strictly enforces
-- `id = (select auth.uid())` on both USING and WITH CHECK.
grant update (id, display_name) on table public.profiles to authenticated;

-- ============================================================================
-- 2. Session-scoped profile read visibility (no USING (true))
--    Allows users to read their own profile, instructors to read profiles of
--    members in their sessions, and participants to read their session instructor's
--    profile so dashboards display names instead of raw user IDs.
-- ============================================================================
create or replace function private.can_view_profile(p_profile_id text, p_viewer_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_profile_id = p_viewer_id
    or exists (
      select 1
      from public.sessions s
      join public.session_members sm
        on sm.session_id = s.id
       and sm.user_id = p_profile_id
      where s.instructor_id = p_viewer_id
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

revoke all on function private.can_view_profile(text, text) from public, anon;
grant execute on function private.can_view_profile(text, text) to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_select_self_or_session_peers" on public.profiles;
create policy "profiles_select_self_or_session_peers"
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or private.can_view_profile(id, (select auth.uid()))
  );

-- ============================================================================
-- 3. Append `progress.updated` audit log entries & refresh presence on progress writes
-- ============================================================================
create or replace function private.audit_task_progress_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
begin
  if tg_op = 'UPDATE'
     and old.status is not distinct from new.status
     and old.note is not distinct from new.note then
    return new;
  end if;

  select t.session_id
  into v_session_id
  from public.tasks t
  where t.id = new.task_id;

  if v_session_id is null then
    return new;
  end if;

  insert into public.audit_log (session_id, actor_id, action, target_id, metadata)
  values (
    v_session_id,
    new.user_id,
    'progress.updated',
    new.task_id::text,
    pg_catalog.jsonb_build_object(
      'task_id', new.task_id,
      'status', new.status,
      'previous_status', case when tg_op = 'UPDATE' then old.status else null end,
      'has_note', pg_catalog.length(pg_catalog.btrim(new.note)) > 0
    )
  );

  update public.session_members sm
  set last_seen_at = pg_catalog.now()
  where sm.session_id = v_session_id
    and sm.user_id = new.user_id;

  return new;
end;
$$;

revoke all on function private.audit_task_progress_change() from public, anon, authenticated;

drop trigger if exists task_progress_audit_change on public.task_progress;
create trigger task_progress_audit_change
  after insert or update on public.task_progress
  for each row
  execute function private.audit_task_progress_change();

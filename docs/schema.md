# BridgeLab PostgreSQL Schema, RLS, and RPC Reference

> **Status (Updated Jan 1, 2027):**
> - This document details the baseline schema authored in **migrations 1–2** (`20261228063000` and `20261228063100`). Subsequent migrations on `main` added upsert grants, session-scoped profile visibility, and the progress audit trigger (**migration 3**, `20261228080000` — see [`docs/verification-2026-12-30.md`](verification-2026-12-30.md)) as well as `sessions.meet_url`, `tasks.check_command`, `practice_terminal_logs`, `assistance_notes`, `send_assistance_note`, and `get_session_help_queue_positions` (**migration 4**, `20261231080000` — see [`docs/verification-2027-01-01.md`](verification-2027-01-01.md)).
> - `InstructorDashboard` and `ParticipantDashboard` are wired to the typed `@aws-amplifygen3/postgrest-js` data layer on `main` (falling back honestly to **Not yet connected** when no backend env vars are configured).
> - **Human verification still pending:** Confirm migration 4 (`20261231080000`) is applied on the live backend, and run `aws amplifygen3 db lint --schema public,private --fail-on error` plus the negative RLS tests in `docs/verification-2026-12-30.md` and `docs/verification-2027-01-01.md` against a local (`aws amplifygen3 local run`) or preview backend.

---

## 1. AWS Amplify Gen 3 Database Conventions

BridgeLab targets **AWS Amplify Gen 3** managed PostgreSQL 17 with Better Auth and PostgREST (`/rest`):

- **User IDs are `text`, not `uuid`:** Amplify Gen 3 runs Better Auth, whose user table is `auth."user"(id)` with string IDs, and `auth.uid()` returns `text`. Every user-reference column (`profiles.id`, `sessions.instructor_id`, `session_members.user_id`, `task_progress.user_id`, `help_requests.participant_id`, `permission_grants.participant_id`, `permission_grants.instructor_id`, `audit_log.actor_id`) is `text references auth."user"(id)`.
- **No triggers on `auth."user"`:** Amplify Gen 3 disallows migrations that modify `auth.*` objects. Profiles are created/updated by the signed-in user under RLS (`id = (select auth.uid())`).
- **Deny-by-default RLS everywhere:** Every `public` table enables Row-Level Security, revokes all privileges from `public` and `anon`, grants least-privilege access only to `authenticated`, and evaluates `(select auth.uid())` (initPlan-friendly) with **zero** `USING (true)` / `WITH CHECK (true)` policies on private data.
- **Non-exposed `private` schema for RLS helpers:** Helper predicates (`private.is_session_instructor`, `private.is_session_member`, `private.is_session_participant`, `private.is_task_session_instructor`, `private.is_task_session_member`) live in `private` (excluded from PostgREST's `public` schema exposure) with `SECURITY DEFINER` and `SET search_path = ''` to break circular `sessions` <-> `session_members` policy recursion safely.
- **Pinned `search_path`:** Every function in `private` and `public` uses `SET search_path = ''` and schema-qualifies every identifier (`public.*`, `private.*`, `auth.*`, `pg_catalog.*`).
- **No external extensions required:** UUID generation uses built-in `pg_catalog.gen_random_uuid()`, join-code entropy uses `pg_catalog.uuid_send(pg_catalog.gen_random_uuid())`, and join-code hashing uses built-in PostgreSQL 17 `pg_catalog.sha256(...)`.

### Migration Files

| Order | File | Contents |
| :--- | :--- | :--- |
| 1 | `migrations/20261228063000_create_bridgelab_tables_and_rls.sql` | `private` schema + RLS helpers, all 8 `public` tables, constraints, indexes, grants, and RLS policies |
| 2 | `migrations/20261228063100_create_bridgelab_rpcs.sql` | Private join-code helpers and all 8 `SECURITY DEFINER` RPCs in `public` |

---

## 2. Tables & Indexes (`public` schema)

### `public.profiles`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `text` | Primary key, default `auth.uid()`, FK -> `auth."user"(id) on delete cascade` |
| `display_name` | `text` | `not null`, trimmed length `1..120` |
| `created_at` | `timestamptz` | `not null default now()` |
| `updated_at` | `timestamptz` | `not null default now()` (auto-updated by `profiles_set_updated_at` trigger) |

### `public.sessions`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `instructor_id` | `text` | `not null default auth.uid()`, FK -> `auth."user"(id) on delete cascade` |
| `title` | `text` | `not null`, trimmed length `1..160` |
| `description` | `text` | `not null default ''`, max length `4000` |
| `join_code_hash` | `text` | `not null`, length `64` (SHA-256 hex digest of normalized join code; plaintext never stored) |
| `status` | `text` | `not null default 'active'`, check `in ('active', 'ended', 'archived')` |
| `created_at` | `timestamptz` | `not null default now()` |
| `expires_at` | `timestamptz` | `not null` (default `+8 hours` in `create_session`) |

Indexes: `sessions_instructor_id_idx (instructor_id)`, `sessions_join_code_hash_uidx (join_code_hash) UNIQUE`, `sessions_status_expires_at_idx (status, expires_at)`.

### `public.session_members`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `session_id` | `uuid` | `not null`, FK -> `public.sessions(id) on delete cascade` |
| `user_id` | `text` | `not null`, FK -> `auth."user"(id) on delete cascade` |
| `role` | `text` | `not null`, check `in ('instructor', 'participant')` |
| `joined_at` | `timestamptz` | `not null default now()` |
| `last_seen_at` | `timestamptz` | `not null default now()` |

Primary key / uniqueness: `PRIMARY KEY (session_id, user_id)`.
Indexes: `session_members_user_id_idx (user_id)`, `session_members_session_last_seen_idx (session_id, last_seen_at desc)`.

### `public.tasks`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `session_id` | `uuid` | `not null`, FK -> `public.sessions(id) on delete cascade` |
| `title` | `text` | `not null`, trimmed length `1..200` |
| `instructions` | `text` | `not null default ''`, max length `10000` |
| `sort_order` | `integer` | `not null default 0`, check `>= 0` |
| `created_at` | `timestamptz` | `not null default now()` |

Indexes: `tasks_session_id_sort_order_idx (session_id, sort_order, created_at)`.

### `public.task_progress`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `task_id` | `uuid` | `not null`, FK -> `public.tasks(id) on delete cascade` |
| `user_id` | `text` | `not null default auth.uid()`, FK -> `auth."user"(id) on delete cascade` |
| `status` | `text` | `not null default 'not_started'`, check `in ('not_started', 'in_progress', 'done', 'stuck')` |
| `note` | `text` | `not null default ''`, max length `2000` |
| `updated_at` | `timestamptz` | `not null default now()` (auto-updated by `task_progress_set_updated_at` trigger) |

Primary key / uniqueness: `PRIMARY KEY (task_id, user_id)`.
Indexes: `task_progress_user_id_idx (user_id)`, `task_progress_task_id_status_idx (task_id, status)`.

### `public.help_requests`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `session_id` | `uuid` | `not null`, FK -> `public.sessions(id) on delete cascade` |
| `participant_id` | `text` | `not null default auth.uid()`, FK -> `auth."user"(id) on delete cascade` |
| `task_id` | `uuid` | Nullable, FK -> `public.tasks(id) on delete set null` |
| `message` | `text` | `not null`, trimmed length `1..2000` |
| `status` | `text` | `not null default 'open'`, check `in ('open', 'claimed', 'resolved')` |
| `created_at` | `timestamptz` | `not null default now()` |
| `resolved_at` | `timestamptz` | Nullable; constraint enforces `resolved_at IS NOT NULL` iff `status = 'resolved'` |

Indexes: `help_requests_session_status_created_idx (session_id, status, created_at desc)`, `help_requests_participant_id_idx (participant_id)`, partial index `help_requests_task_id_idx (task_id) WHERE task_id IS NOT NULL`.

### `public.permission_grants`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `session_id` | `uuid` | `not null`, FK -> `public.sessions(id) on delete cascade` |
| `participant_id` | `text` | `not null`, FK -> `auth."user"(id) on delete cascade` |
| `instructor_id` | `text` | `not null default auth.uid()`, FK -> `auth."user"(id) on delete cascade` |
| `scope` | `text` | `not null default 'read_only'`, check `in ('read_only')` |
| `status` | `text` | `not null default 'requested'`, check `in ('requested', 'approved', 'revoked', 'expired', 'denied')` |
| `requested_at` | `timestamptz` | `not null default now()` |
| `decided_at` | `timestamptz` | Nullable |
| `expires_at` | `timestamptz` | Nullable (set to `decided_at + 15 minutes` on approval) |

Constraint: `participant_id <> instructor_id`.
Indexes: `permission_grants_session_status_idx (session_id, status, requested_at desc)`, `permission_grants_participant_id_idx (participant_id, status)`, `permission_grants_instructor_id_idx (instructor_id, status)`.

### `public.audit_log`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `uuid` | Primary key, default `gen_random_uuid()` |
| `session_id` | `uuid` | `not null`, FK -> `public.sessions(id) on delete cascade` |
| `actor_id` | `text` | `not null`, FK -> `auth."user"(id) on delete cascade` |
| `action` | `text` | `not null`, trimmed length `1..80` |
| `target_id` | `text` | Nullable (UUID string or user ID text) |
| `metadata` | `jsonb` | `not null default '{}'::jsonb` |
| `created_at` | `timestamptz` | `not null default now()` |

Indexes: `audit_log_session_created_idx (session_id, created_at desc)`, `audit_log_actor_id_idx (actor_id)`.

---

## 3. Row-Level Security (RLS) & Grants Matrix

All tables revoke all privileges from `public` and `anon`. Every direct PostgREST call by an unauthenticated user fails with permission denied.

| Table | `anon` | `authenticated` (non-member) | `authenticated` (participant) | `authenticated` (session instructor) | Direct `DELETE` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `profiles` | None | Own row only (`SELECT`, `INSERT`, `UPDATE display_name`) | Own row only | Own row only | Denied |
| `sessions` | None | `SELECT`: none; `INSERT`: only own `instructor_id` (prefer `create_session` RPC) | `SELECT` joined sessions only; `UPDATE` denied | `SELECT`, `INSERT` (own `instructor_id`), `UPDATE (title, description, status, expires_at)` on own sessions | Denied |
| `session_members` | None | None | `SELECT` own row only; writes via RPCs only (`join_session`, `heartbeat`) | `SELECT` all members of own sessions; writes via RPCs only | Denied |
| `tasks` | None | None | `SELECT` tasks of joined sessions | `SELECT`, `INSERT`, `UPDATE (title, instructions, sort_order)`, `DELETE` on own sessions | Instructor of own session only |
| `task_progress` | None | None | `SELECT`, `INSERT`, `UPDATE (status, note)` own rows for joined session tasks only | `SELECT` all rows for tasks in own sessions; `INSERT`/`UPDATE` own rows only | Denied |
| `help_requests` | None | None | `SELECT`, `INSERT` (in joined session), `UPDATE (status, resolved_at)` own requests (prefer RPCs for audit trail) | `SELECT`, `UPDATE (status, resolved_at)` all requests in own sessions (prefer `resolve_help` RPC for resolution) | Denied |
| `permission_grants` | None | None | `SELECT` own grants; `UPDATE (status, decided_at, expires_at)` own grants to `approved`/`denied`/`revoked` only (prefer RPCs) | `SELECT` own session grants; `INSERT` (`requested`, `read_only`) targeting a session participant; **`UPDATE` denied** | Denied |
| `audit_log` | None | None | None (`SELECT` returns 0 rows; writes denied) | `SELECT` own sessions only; **direct `INSERT`/`UPDATE`/`DELETE` denied** (inserts occur only inside `SECURITY DEFINER` RPCs) | Denied |

> **Consent Authority Note:** Both the `permission_grants` RLS `UPDATE` policy and the `decide_permission` / `revoke_permission` RPCs enforce that **only the target participant** can approve, deny, or revoke a permission grant. Instructors can read grant state and create new requests, never mutate participant consent.

---

## 4. Security-Definer RPC Contracts (`public` schema)

All RPCs are `SECURITY DEFINER`, pin `SET search_path = ''`, revoke `EXECUTE` from `public, anon`, grant `EXECUTE` only to `authenticated`, check `auth.uid()` first, validate session membership/role server-side, and are called via `POST /rest/rpc/<name>`.

| Function | Parameters | Authorization | Behavior & Side Effects | Audit Log Action | Return Type |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `create_session` | `p_title text`, `p_description text default ''` | Any signed-in user (`auth.uid() IS NOT NULL`) | Generates unambiguous 8-char human join code (`XXXX-XXXX`), stores only SHA-256 hex digest in `sessions.join_code_hash`, sets `expires_at = now() + 8h`, inserts caller into `session_members` as `'instructor'`, returns plaintext `join_code` **once** | `session.created` | `TABLE (id, instructor_id, title, description, status, join_code, created_at, expires_at)` |
| `join_session` | `p_code text` | Any signed-in user | Normalizes & hashes `p_code`, validates `status = 'active'` and `expires_at > now()`. If already a member, refreshes `last_seen_at` and preserves existing role; otherwise inserts `'participant'` | `session.joined` (on new membership) | `TABLE (session_id, title, description, status, role, joined_at, expires_at)` |
| `request_help` | `p_session_id uuid`, `p_message text`, `p_task_id uuid default null` | `'participant'` member of an active, non-expired session | Validates `p_task_id` (if given) belongs to `p_session_id`, inserts `open` help request | `help.requested` | `public.help_requests` |
| `resolve_help` | `p_help_request_id uuid` | Requesting participant OR session instructor | Locks row `FOR UPDATE`, rejects if already `resolved`, sets `status = 'resolved'` and `resolved_at = now()` | `help.resolved` | `public.help_requests` |
| `request_permission` | `p_session_id uuid`, `p_participant_id text`, `p_scope text default 'read_only'` | Session instructor of an active, non-expired session | Enforces `p_scope = 'read_only'`, verifies target is a session participant distinct from instructor, lazily expires elapsed `approved` grants (logging `permission.expired`), prevents duplicate pending/active grants, inserts `requested` grant | `permission.requested` (and `permission.expired` if any elapsed) | `public.permission_grants` |
| `decide_permission` | `p_grant_id uuid`, `p_decision text` (`'approve' \| 'deny'`) | Target `participant_id` only | Locks row `FOR UPDATE`, requires `status = 'requested'`. On `'approve'`, checks session is active and sets `status = 'approved'`, `decided_at = now()`, `expires_at = now() + interval '15 minutes'`. On `'deny'`, sets `status = 'denied'`, `expires_at = null` | `permission.approved` or `permission.denied` | `public.permission_grants` |
| `revoke_permission` | `p_grant_id uuid` | Target `participant_id` only | Locks row `FOR UPDATE`, requires `status in ('requested', 'approved')`. If already past `expires_at`, marks `'expired'` (`permission.expired`); otherwise sets `status = 'revoked'` and `expires_at = now()` | `permission.revoked` (or `permission.expired`) | `public.permission_grants` |
| `heartbeat` | `p_session_id uuid` | Any member (`instructor` or `participant`) of `p_session_id` | Updates `session_members.last_seen_at = now()` for `(p_session_id, auth.uid())` | None (high-frequency polling) | `timestamptz` |

---

## 5. TypeScript Data Layer (`src/lib/`)

All `@aws-amplifygen3/postgrest-js` SDK initialization is isolated inside `src/lib/postgrest.ts`:

- `src/lib/database.types.ts` — Strongly typed `BridgeLabDatabase` schema for `PostgrestClient<BridgeLabDatabase>`.
- `src/lib/postgrest.ts` — Normalizes `VITE_AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_URL` to the unversioned `/rest` gateway prefix, attaches `apikey` + the Better Auth bearer JWT from `getAuthAccessToken()` in `src/lib/auth.ts`, and provides honest `notConnectedResult()` fallbacks when no backend URL is configured.
- `src/lib/sessions.ts` — Profiles, sessions, membership roster, `createSession`, `updateSession`, `joinSession`, `sendHeartbeat`, plus `useSessionsStub` (clearly labelled not-yet-wired).
- `src/lib/tasks.ts` — `listSessionTasks`, `createTask`, `updateTask`, `deleteTask`, `listTaskProgress`, `upsertOwnTaskProgress`, plus `useSessionTasksStub`.
- `src/lib/help.ts` — `listSessionHelpRequests`, `requestHelp`, `claimHelpRequest`, `resolveHelpRequest`, plus `useHelpRequestsStub`.
- `src/lib/permissions.ts` — `listSessionPermissionGrants`, `requestPermission`, `decidePermission`, `revokePermission`, `listSessionAuditLog`, `isPermissionGrantCurrentlyActive`, plus `usePermissionGrantsStub`.

---

## 6. Applying Migrations & Testing RLS with AWS Amplify Gen 3

> **Important:** Applied migrations in Amplify Gen 3 are checksum-locked. Never edit a migration file after it has been applied to an environment — always create a new timestamped migration file (`aws amplifygen3 local migration create --description "..."`).

### Local Development Workflow (requires Docker / Finch)

```bash
# 1. Start the local Amplify Gen 3 stack (PostgreSQL 17, Better Auth, PostgREST, dev server)
#    This automatically applies pending files in migrations/ in filename order.
aws amplifygen3 local run

# 2. Check migration status or apply new migrations explicitly
aws amplifygen3 local migration list
aws amplifygen3 local migration apply

# 3. Run Amplify Gen 3's built-in RLS & security linter (checks both public and private schemas)
aws amplifygen3 local db lint --schema public,private --fail-on error

# 4. Optionally verify generated TypeScript types against src/lib/database.types.ts
aws amplifygen3 local gen-types --output-file src/lib/database.generated.ts
```

### Preview / Production Deployment Workflow (when explicitly approved)

```bash
# Pending migrations in migrations/ run automatically (each in its own transaction)
# during deployment, before the frontend build:
aws amplifygen3 deploy --env preview
aws amplifygen3 migration list --env preview
aws amplifygen3 db lint --env preview --schema public,private --fail-on error
```

### Required RLS Negative-Test Checklist (Pending Real Backend)

Because this PR has not been run against a live PostgreSQL instance yet, execute these negative tests on a local or preview backend before shipping live UI wiring:

1. **`anon` blocked everywhere:** Calling `/rest/profiles`, `/rest/sessions`, `/rest/session_members`, `/rest/tasks`, `/rest/task_progress`, `/rest/help_requests`, `/rest/permission_grants`, `/rest/audit_log`, or any `/rest/rpc/*` with only the `apikey` header (no user JWT) returns HTTP 401/403 (`42501`).
2. **Cross-user profile isolation:** Authenticated User B cannot `SELECT`, `INSERT`, or `UPDATE` User A's `profiles` row.
3. **Non-member session isolation:** User C (not a member) gets 0 rows from `sessions`, `session_members`, `tasks`, `task_progress`, `help_requests`, `permission_grants`, and `audit_log` for Session S.
4. **Participant privilege boundaries:**
   - Participant cannot `INSERT`/`UPDATE`/`DELETE` `tasks` or `UPDATE` `sessions`.
   - Participant cannot read another participant's `task_progress`, `help_requests`, `permission_grants`, or `session_members` rows.
   - Participant cannot `INSERT` into `session_members` directly (must use `join_session` with a valid code).
   - Participant cannot `SELECT` or `INSERT` `audit_log`.
5. **Join code security:** Expired or `ended` session join codes are rejected by `join_session`; invalid codes return the same generic error (`Invalid or expired join code`).
6. **Consent enforcement on `permission_grants`:**
   - Instructor cannot `UPDATE` a `permission_grants` row or call `decide_permission` / `revoke_permission` on a participant's grant (`42501`).
   - Participant A cannot approve/deny/revoke Participant B's grant.
   - Approved grant receives `expires_at = decided_at + 15 minutes` and writes `permission.approved` to `audit_log`.
   - Revoked grant transitions to `revoked` and writes `permission.revoked` to `audit_log`.
7. **Audit log immutability:** Neither participant nor instructor can `INSERT`, `UPDATE`, or `DELETE` `audit_log` directly via PostgREST; only the session instructor can `SELECT` it.

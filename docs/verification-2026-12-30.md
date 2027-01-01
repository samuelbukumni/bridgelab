# BridgeLab Post-Merge Verification & Hardening Evidence (2026-12-30)

- **Repository:** `samuelbukumni/bridgelab`
- **Base commit verified:** `main` at `40a7b2d` (incorporates merged PRs #6, #7, and #8)
- **Verification branch:** `chore/post-merge-verification`
- **Merge status (updated 2026-12-31):** Merged to `main` via PR #10 (`2a5afca`). This document remains the historical 2026-12-30 static audit record; subsequent PR #11 (`80862e8`) added the accessible motion polish pass on `main`, and PR #14 (`6e596b4`, superseding PR #12) merged the Meet link, simulated practice terminal, help queue ordering, and assistance notes.
- **Scope & honesty statement:**
  - **Executed:** Static code audit of auth flow, participant-note visibility, and SQL migrations; `npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) both before and after small hardening fixes.
  - **Not executed:** No live, preview, or local PostgreSQL/Better Auth backend tests were run in this session, and nothing was executed against production. The negative test cases in Section 5 are documented as a checklist to run against a preview or local (`aws amplifygen3 local run`) backend.
  - **Database schema/migrations:** Audited read-only; **zero** schema or migration changes were made.

---

## 1. Lint & Build Results

### Baseline (`main` @ `40a7b2d`)

- `npm run lint` (`oxlint`): **PASS (exit 0)** — `Found 0 warnings and 0 errors. Finished in 304ms on 29 files with 116 rules using 4 threads.`
- `npm run build` (`tsc -b && vite build`): **PASS (exit 0)** — `✓ 340 modules transformed`, `✓ built in 577ms` (`dist/assets/index-B84vHmLE.css` 64.18 kB / gzip 11.40 kB, `dist/assets/index-pq5P72Yy.js` 475.22 kB / gzip 134.30 kB).

### Post-Fix Verification (`chore/post-merge-verification`)

- `npm run lint` (`oxlint`): **PASS (exit 0)** — `Found 0 warnings and 0 errors. Finished in 280ms on 29 files with 116 rules using 4 threads.`
- `npm run build` (`tsc -b && vite build`): **PASS (exit 0)** — `✓ 340 modules transformed`, `✓ built in 524ms` (`dist/assets/index-B84vHmLE.css` 64.18 kB / gzip 11.40 kB, `dist/assets/index-B6jMHaRK.js` 475.43 kB / gzip 134.30 kB).

---

## 2. Auth Flow Audit & Error Mapping Table

### Files Audited

- `src/lib/auth.ts` — `classifyAuthError()`, `formatAuthError()`, `signInWithEmail()`, `signUpWithEmail()`, `signOutUser()`, `authFetchWithTimeout()`, `syncSignedInStore()`, `logSafeAuthError()`
- `src/pages/SignInPage.tsx` — client-side validation, error callout + inline `Create account` link (`#sign-in-error-create-account`), password toggle (`#sign-in-password-toggle`)
- `src/pages/SignUpPage.tsx` — client-side validation, error callout + inline `Sign in` link (`#sign-up-error-sign-in`), verification-pending notice, password toggles (`#sign-up-password-toggle`, `#sign-up-confirm-password-toggle`)
- `src/components/Icons.tsx` — `IconEye`, `IconEyeOff`
- `src/App.css` — `.password-input-wrap`, `.input--with-toggle`, `.password-toggle-btn`, `.callout__content`, `.callout__action-link`

### Small Fixes Applied in This Audit

1. **`src/lib/auth.ts` (`MSG_WRONG_PASSWORD`):** Replaced `"Wrong password for this email. Try again or reset your password."` with `"Wrong password for this email. Check your password and try again."` because no password-reset UI exists in the MVP.
2. **`src/lib/auth.ts` (`classifyAuthError`):** Added `provider_email_needs_verification` (present in `@aws-amplifygen3/auth-js`'s `ErrorCode` union) alongside `email_not_confirmed` and `email_not_verified` so all unverified-account codes map to `MSG_EMAIL_NOT_VERIFIED`.

### Password Visibility Toggle Verification (Code Audit)

| Form | Input Element | Toggle Button | Behavior & Accessibility Checked |
| :--- | :--- | :--- | :--- |
| Sign In (`src/pages/SignInPage.tsx`) | `#sign-in-password` (`type={showPassword ? 'text' : 'password'}`) | `#sign-in-password-toggle` (`type="button"`) | Toggles `showPassword` state; swaps `IconEye` / `IconEyeOff`; updates `aria-label` (`Show password` / `Hide password`), `aria-pressed`, `aria-controls="sign-in-password"`; disabled while submitting; 44×42px target with `:focus-visible` ring. |
| Sign Up — Password (`src/pages/SignUpPage.tsx`) | `#sign-up-password` (`type={showPassword ? 'text' : 'password'}`) | `#sign-up-password-toggle` (`type="button"`) | Independent `showPassword` state; swaps `IconEye` / `IconEyeOff`; dynamic `aria-label`, `aria-pressed`, `aria-controls="sign-up-password"`; disabled while submitting. |
| Sign Up — Confirm Password (`src/pages/SignUpPage.tsx`) | `#sign-up-confirm-password` (`type={showConfirmPassword ? 'text' : 'password'}`) | `#sign-up-confirm-password-toggle` (`type="button"`) | Independent `showConfirmPassword` state; swaps `IconEye` / `IconEyeOff`; dynamic `aria-label` (`Show confirm password` / `Hide confirm password`), `aria-pressed`, `aria-controls="sign-up-confirm-password"`; disabled while submitting. |

### Auth-Error Case Table

All server error codes are normalized via `(error.code ?? '').trim().toLowerCase()`, handling both Better Auth `UPPER_SNAKE_CASE` codes and lowercase codes. Console logging via `logSafeAuthError()` records only `{ name, code, status, requestId }` — never emails, passwords, or tokens.

| Case | Matched Codes / Conditions | Message Shown | Next Action |
| :--- | :--- | :--- | :--- |
| **Account not registered** | `user_not_found`, `account_not_found`, `credential_account_not_found` | `No account found with this email. Create an account first, or check the email spelling.` | Inline **Create account** button-link (`/sign-up`, preserving `?next=...`) inside the error callout on Sign In; or fix email typo. |
| **Wrong password** | `invalid_password`, `AuthInvalidCredentialsError` | `Wrong password for this email. Check your password and try again.` | Verify password (using the show/hide password toggle) and resubmit. |
| **Combined wrong password or unregistered email\*** | `invalid_email_or_password`, `invalid_credentials`, bare HTTP `401` | `Wrong password for this email, or no account exists with this email yet. Try again, or create an account first.` | Retry credentials or click inline **Create account** button-link (`/sign-up`) inside the error callout on Sign In. |
| **Network failure / timeout** | `AuthRetryableFetchError` (non-5xx / status `0`), `request_timeout`, `hook_timeout`, `hook_timeout_after_retry`, HTTP `408`/`504`, `TimeoutError` (20s `authFetchWithTimeout`), `AbortError`, fetch `TypeError` | `We could not reach BridgeLab servers. Check your connection and try again in a moment.` | Check network connectivity and retry submission. |
| **Unconfirmed / unverified account** | `email_not_confirmed`, `email_not_verified`, `provider_email_needs_verification` | `Please verify your email address before signing in. Check your inbox for the verification link.` | Open verification link from email inbox, then sign in again. |
| **Account already exists (Sign Up)** | `email_exists`, `user_already_exists`, `user_already_exists_use_another_email` | `An account with this email already exists. Sign in instead.` | Inline **Sign in** button-link (`/sign-in`, preserving `?next=...`) inside the error callout on Sign Up. |
| **Invalid email format** | Client regex check, `invalid_email`, `email_address_invalid`, `validation_failed`/`validation_error`/`bad_json` mentioning `email` | `That email address does not look complete.` | Correct the email address field and resubmit. |
| **Weak / short password** | Client `< 8` chars, `AuthWeakPasswordError`, `weak_password`, `password_too_short`, validation mentioning `password` | `Password must be at least 8 characters long.` | Enter a password of at least 8 characters and resubmit. |
| **Password too long** | `password_too_long` | `Password must be 128 characters or fewer.` | Shorten password to 128 characters or fewer and resubmit. |
| **Rate limited** | `over_request_rate_limit`, `too_many_requests`, HTTP `429` | `Too many attempts. Wait a minute and try again.` | Wait before retrying sign-in or sign-up. |
| **Browser storage / session missing** | `token_mode_unsupported`, `AuthSessionMissingError`, or sign-in returning no `session` | `Your browser could not keep the sign-in session. Make sure site storage is allowed, refresh, and try again.` | Enable cookies/site storage in the browser, refresh, and retry. |
| **Account disabled / banned** | `user_banned`, `banned_user` | `This account is currently disabled. Contact your administrator for help.` | Contact workshop/platform administrator. |
| **Email/password auth disabled** | `signup_disabled`, `email_and_password_not_enabled`, `email_provider_disabled` | `Email and password sign-in is currently turned off on this server.` | Contact administrator or enable email/password auth on backend. |
| **Security filter / WAF block** | `request_blocked` | `Your request was blocked by the security filter. Check what you entered and try again.` | Review form input and retry. |
| **Backend not configured** | `authClient === null` (`VITE_AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_URL` unset or invalid) | `Authentication backend is not connected in this environment yet. Configure VITE_AMPLIFY_BACKEND_URL (or run aws amplifygen3 local run) to enable live sign-in/sign-up.` | Configure Amplify Gen 3 backend env vars or run local stack (also surfaced via the `Not yet connected` warning callout). |
| **Two-factor required (MVP gap)** | `data.twoFactorRedirect === true` | `Two-factor authentication is enabled for this account, which is not yet wired into the BridgeLab MVP sign-in screen.` | Honest disclosure; 2FA sign-in is not yet wired in MVP. |
| **Server error / unknown fallback** | `AuthRetryableFetchError` with status `>= 500`, `database_unavailable`, `database_connection_limit`, `internal_server_error`, `unexpected_failure`, HTTP `>= 500`, or unknown error | `Something went wrong on our side. Try again; if it keeps happening, note the time.` | Retry shortly; note the timestamp if reporting an issue. |

> \* **Note on managed Better Auth:** Better Auth intentionally returns `INVALID_EMAIL_OR_PASSWORD` (HTTP `401`) for both unregistered emails and wrong passwords on `/auth/sign-in/email` to prevent unauthenticated account enumeration. Distinct `USER_NOT_FOUND` and `INVALID_PASSWORD` paths are also explicitly mapped whenever the backend emits them.

---

## 3. Participant-Note Visibility Evidence

### Files, Functions, and Policies Checked

1. **Database schema & RLS policies (`migrations/`):**
   - `migrations/20261228063000_create_bridgelab_tables_and_rls.sql`:
     - `public.task_progress` table (lines 289–296): stores `note text not null default '' check (pg_catalog.length(note) <= 2000)` and `updated_at timestamptz`, updated on every `UPDATE` by trigger `task_progress_set_updated_at` (`private.set_updated_at()`).
     - `private.is_task_session_instructor(p_task_id uuid, p_user_id text)` (lines 249–263): `SECURITY DEFINER`, `SET search_path = ''`, checks `exists (select 1 from public.tasks t join public.sessions s on s.id = t.session_id where t.id = p_task_id and s.instructor_id = p_user_id)`.
     - Policy `task_progress_select_owner_or_instructor` (lines 310–317): `FOR SELECT TO authenticated USING (user_id = (select auth.uid()) or private.is_task_session_instructor(task_id, (select auth.uid())))`. Allows the session instructor to read every participant's `task_progress` rows (including `note`) for sessions they own, allows each participant to read only their own rows, and blocks peer participants in the same session, other sessions' instructors, and `anon`.
   - `migrations/20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql`:
     - Line 34: `grant update (task_id, user_id, status, note) on table public.task_progress to authenticated;` fixes PostgREST `ON CONFLICT (task_id, user_id) DO UPDATE` permission checks so participants can save notes/status via upsert while `task_progress_update_owner_member` still enforces `user_id = (select auth.uid()) and private.is_task_session_member(task_id, (select auth.uid()))`.
     - Lines 90–143: trigger `task_progress_audit_change` (`private.audit_task_progress_change()`) logs `progress.updated` to `audit_log` with boolean `has_note` (without duplicating raw note text into audit metadata) and refreshes `session_members.last_seen_at`.
2. **Data-layer queries (`src/lib/tasks.ts`):**
   - `listTaskProgress(taskIds)` (lines 152–175): queries `task_progress` selecting `task_id, user_id, status, note, updated_at`, filtered by `.in('task_id', [...taskIds])` and ordered by `updated_at DESC`.
   - `upsertOwnTaskProgress({ taskId, userId, status, note })` (lines 181–211): upserts `{ task_id, user_id, status, note }` on conflict `task_id,user_id` and returns `task_id, user_id, status, note, updated_at`.
3. **Instructor Dashboard (`src/pages/InstructorDashboard.tsx`):**
   - `fetchSessionBundle()` (lines 214–273): polls `listSessionTasks(sessionId)` then `listTaskProgress(tasks.map((t) => t.id))` every 4s.
   - `progressByUser` (lines 407–419): maps `progressRows` by `[user_id][task_id]`.
   - Roster `Latest note` column (lines 1284, 1333–1346, 1416–1422): renders `featuredNote` (preferring the most recently updated `stuck` task with a note, otherwise the most recently updated task with a note, or `—` when none exist) with full text in the `title` tooltip.
   - Expanded per-task `Steps` drawer (lines 1462–1536): clicking `Steps` expands every task in the session showing status, `updated_at`, and each task's full `noteText` (`.task-note-text`).
   - Read-only assistance view (`src/workspace/WorkspaceBoundaryPanel.tsx`, lines 140–185): when a timed 15-minute `read_only` grant is active and inspected, renders every task's status, timestamp, and full note (`noteText` or `No note added`) alongside the participant's help messages.
4. **Participant note submission (`src/pages/ParticipantDashboard.tsx`):**
   - `handleProgressUpdate()` (lines 399–435) and note editor (lines 1293–1330): participants edit `noteDrafts[activeTask.id]` (up to 2,000 chars) and save either via **Save note** or when changing task status; saves call `upsertOwnTaskProgress()` and trigger `poll.refresh()`.

### Small Fixes Applied in This Audit

1. **`src/pages/InstructorDashboard.tsx` (`compareIsoDesc` + roster note selection):**
   - Previously, `stuckWithNote` searched `userTaskRows` in task `sort_order` rather than newest `updated_at`, and `latestWithNote` sorted with `b.updated_at.localeCompare(a.updated_at)` (which is fragile for PostgreSQL `timestamptz` strings with variable fractional-second precision).
   - Now `sortedUserTaskRows` is sorted chronologically newest-first via `compareIsoDesc()` (`Date.parse()` with `localeCompare` fallback) before selecting `stuckWithNote` and `latestWithNote`, and `progressByUser` uses the same comparator.
2. **`src/pages/ParticipantDashboard.tsx` (line 1297) & `src/workspace/WorkspaceBoundaryPanel.tsx` (line 238):**
   - Previously, the participant note field label read `"Shared only if you approve read-only access"` and the disclosure read `"Instructors can only inspect your task progress and notes after you approve a request."`, which contradicted the actual RLS policy (`task_progress_select_owner_or_instructor`) and Instructor Dashboard roster.
   - Updated the field label to `"Visible to your session instructor"` and the disclosure copy to accurately describe the timed 15-minute read-only assistance view.

---

## 4. RLS Policy Matrix (Audited from `migrations/`)

All 8 tables in `public` have `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL ... FROM public, anon`, and zero `USING (true)` / `WITH CHECK (true)` policies. Every helper function lives in the non-exposed `private` schema with `SET search_path = ''`.

| Table (`public.*`) | RLS Enabled | `anon` Access | `SELECT` (`authenticated`) | `INSERT` (`authenticated`) | `UPDATE` (`authenticated`) | `DELETE` (`authenticated`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`profiles`** | Yes | None | **Self or session peers** (`profiles_select_self_or_session_peers`, migration 3): own row (`id = auth.uid()`), instructor viewing members of owned sessions, or member viewing instructor of joined sessions (`private.can_view_profile`). Peer participants cannot read each other's profiles. | **Self only** (`profiles_insert_own`): `id = auth.uid()`. Granted on `(id, display_name)`. | **Self only** (`profiles_update_own`): `id = auth.uid()` (`USING` & `WITH CHECK`). Granted on `(id, display_name)` (migration 3). | **Denied** (no grant, no policy). |
| **`sessions`** | Yes | None | **Session instructor or joined member** (`sessions_select_instructor_or_member`): `instructor_id = auth.uid()` or `private.is_session_member(id, auth.uid())`. | **Self as instructor** (`sessions_insert_instructor`): `instructor_id = auth.uid()`. Granted on `(instructor_id, title, description, join_code_hash, status, expires_at)`. App uses `public.create_session` RPC. | **Session instructor only** (`sessions_update_instructor`): `instructor_id = auth.uid()` (`USING` & `WITH CHECK`). Granted on `(title, description, status, expires_at)`. | **Denied** (no grant, no policy). |
| **`session_members`** | Yes | None | **Self or session instructor** (`session_members_select_self_or_instructor`): `user_id = auth.uid()` or `private.is_session_instructor(session_id, auth.uid())`. Peer participants cannot see each other. | **Denied directly** (no grant, no policy). Inserts occur only via `SECURITY DEFINER` RPCs (`create_session`, `join_session`). | **Denied directly** (no grant, no policy). `last_seen_at` updated only via `SECURITY DEFINER` functions (`join_session`, `heartbeat`, `private.audit_task_progress_change`). | **Denied** (no grant, no policy). |
| **`tasks`** | Yes | None | **Session instructor or member** (`tasks_select_instructor_or_member`): `private.is_session_instructor` or `private.is_session_member`. | **Session instructor only** (`tasks_insert_instructor`). Granted on `(session_id, title, instructions, sort_order)`. | **Session instructor only** (`tasks_update_instructor`, `USING` & `WITH CHECK`). Granted on `(title, instructions, sort_order)`. | **Session instructor only** (`tasks_delete_instructor`). |
| **`task_progress`** | Yes | None | **Row owner or session instructor** (`task_progress_select_owner_or_instructor`): `user_id = auth.uid()` or `private.is_task_session_instructor(task_id, auth.uid())`. Peer participants and outsiders are blocked. | **Owner who is a session member** (`task_progress_insert_owner_member`): `user_id = auth.uid()` and `private.is_task_session_member(task_id, auth.uid())`. Granted on `(task_id, user_id, status, note)`. | **Owner who is a session member** (`task_progress_update_owner_member`, `USING` & `WITH CHECK`). Granted on `(task_id, user_id, status, note)` (migration 3). | **Denied** (no grant, no policy). |
| **`help_requests`** | Yes | None | **Requesting participant or session instructor** (`help_requests_select_participant_or_instructor`): `participant_id = auth.uid()` or `private.is_session_instructor(session_id, auth.uid())`. | **Session participant for self** (`help_requests_insert_participant`): `participant_id = auth.uid()`, `private.is_session_participant(session_id, auth.uid())`, and `task_id` null or in same session. Granted on `(session_id, participant_id, task_id, message)`. App uses `public.request_help` RPC. | **Requesting participant or session instructor** (`help_requests_update_participant_or_instructor`, `USING` & `WITH CHECK`). Granted on `(status, resolved_at)`. App uses direct update for instructor `claim` and `public.resolve_help` RPC for resolve. | **Denied** (no grant, no policy). |
| **`permission_grants`** | Yes | None | **Target participant or requesting instructor** (`permission_grants_select_participant_or_instructor`): `participant_id = auth.uid()` or `instructor_id = auth.uid()`. | **Session instructor targeting a session participant** (`permission_grants_insert_instructor`): `instructor_id = auth.uid()`, instructor of session, target is participant, `scope = 'read_only'`, `status = 'requested'`, `decided_at is null`, `expires_at is null`. App uses `public.request_permission` RPC. | **Target participant only** (`permission_grants_update_participant_only`): `participant_id = auth.uid()` (`USING` & `WITH CHECK`) and `status in ('approved', 'denied', 'revoked')`. Granted on `(status, decided_at, expires_at)`. App uses `decide_permission` and `revoke_permission` RPCs. | **Denied** (no grant, no policy). |
| **`audit_log`** | Yes | None | **Session instructor only** (`audit_log_select_session_instructor`): `private.is_session_instructor(session_id, auth.uid())`. Participants and outsiders receive 0 rows. | **Denied directly** (no grant, no policy). Appended exclusively by `SECURITY DEFINER` RPCs and `private.audit_task_progress_change`. | **Denied** (immutable append-only log). | **Denied** (immutable append-only log). |

### Migration Hardening Observations (Documented Only — No Migration Modified)

Per task constraints, no migrations were altered. The following defense-in-depth items are worth considering in a future migration PR:

1. **`public.sessions` column-level `SELECT` (`join_code_hash`):** `grant select on table public.sessions to authenticated` technically allows a session member querying PostgREST directly to read `join_code_hash` (a SHA-256 hex digest of the 40-bit Crockford code; plaintext is never stored). The app excludes it via `PUBLIC_SESSION_COLUMNS`, and a future migration could replace table-level `SELECT` with explicit column-level `SELECT (id, instructor_id, title, description, status, created_at, expires_at)` so `join_code_hash` is unreadable even via crafted PostgREST requests.
2. **Direct PostgREST DML on `public.permission_grants` and `public.help_requests`:** While the UI calls `request_permission`, `decide_permission`, `revoke_permission`, `request_help`, and `resolve_help` RPCs (which enforce 15-minute expiry caps, active-session checks, and `audit_log` writes), `authenticated` still has direct `INSERT`/`UPDATE` grants and policies on `permission_grants` and `help_requests`. A crafted direct PostgREST call by a participant could set an arbitrary `expires_at` on their own `permission_grants` row or skip writing an `audit_log` entry. Revoking direct `INSERT`/`UPDATE` on `permission_grants` (and moving `claimHelpRequest` to an audited `SECURITY DEFINER` RPC) would close that bypass cleanly.
3. **Instructor-initiated permission revocation:** `public.revoke_permission` currently restricts revocation to `v_grant.participant_id = v_uid` (matching the MVP UI where participants revoke and instructors close the view). If instructor-side revocation is desired later, it will require an explicit migration updating `revoke_permission`.

---

## 5. Negative Test Cases to Run Against a Preview or Local Backend

> **Status: NOT RUN in this session.** Run these against `aws amplifygen3 local run` or an isolated preview branch — **never against production**, and never commit test-account credentials.

### A. Auth Error & Form Behavior Negative Tests

1. **Unregistered email sign-in:** Submit `/sign-in` with an unregistered email and arbitrary password.
   - *Expected:* HTTP `401` (`INVALID_EMAIL_OR_PASSWORD` on managed Better Auth, or `USER_NOT_FOUND` if distinct); plain-language error callout shown with inline **Create account** link (`/sign-up`); console logs `[BridgeLab Auth] code=... status=...` with zero email/password/token fields.
2. **Wrong password for existing account:** Submit `/sign-in` with a registered email and incorrect password.
   - *Expected:* Plain-language error message (`MSG_WRONG_PASSWORD` or `MSG_WRONG_PASSWORD_OR_NO_ACCOUNT`); no redirect to `/app`; submit button re-enables cleanly.
3. **Duplicate email sign-up:** Submit `/sign-up` with an already-registered email.
   - *Expected:* `An account with this email already exists. Sign in instead.` with inline **Sign in** link (`/sign-in`).
4. **Network failure / offline / timeout:** Block `/auth/*` requests (or simulate offline in DevTools) and submit `/sign-in` and `/sign-up`.
   - *Expected:* `We could not reach BridgeLab servers. Check your connection and try again in a moment.` (and hung requests abort at 20s via `authFetchWithTimeout`).
5. **Unconfirmed account (if email verification is enabled on backend):** Sign in with an unverified account.
   - *Expected:* `Please verify your email address before signing in. Check your inbox for the verification link.`
6. **Password visibility toggles:** Toggle `#sign-in-password-toggle`, `#sign-up-password-toggle`, and `#sign-up-confirm-password-toggle` via mouse and keyboard (`Tab` + `Enter`/`Space`).
   - *Expected:* Corresponding input `type` flips `password` ↔ `text`; `aria-pressed` flips `false` ↔ `true`; form does not submit on toggle click; Sign Up password and confirm-password toggles operate independently.

### B. Participant-Note Visibility & RLS Isolation Negative Tests

Use three test identities on the preview/local backend: **Instructor A** (owns Session 1), **Participant 1** (joined Session 1), **Participant 2** (joined Session 1), and **Outsider / Instructor B** (owns Session 2, not in Session 1).

7. **Unauthenticated (`anon`) PostgREST read on all 8 tables:** Request `/rest/task_progress`, `/rest/sessions`, `/rest/session_members`, `/rest/tasks`, `/rest/help_requests`, `/rest/permission_grants`, `/rest/audit_log`, `/rest/profiles` without a Bearer JWT.
   - *Expected:* Permission denied (`401`/`403` / `42501`); zero rows returned.
8. **Peer participant cannot read another participant's `task_progress` or `note`:** Participant 1 saves a note on Task 1 of Session 1. Participant 2 queries `GET /rest/task_progress?task_id=eq.<task1_id>`.
   - *Expected:* Only Participant 2's own row (or `[]`) is returned; Participant 1's note is never exposed.
9. **Outsider / Instructor B cannot read Session 1 `task_progress` notes:** Instructor B queries `GET /rest/task_progress?task_id=eq.<task1_id>`.
   - *Expected:* Empty array `[]`.
10. **Session instructor CAN read Participant 1's latest note and per-task notes:** Participant 1 saves notes on Task 1 (`in_progress`) and Task 2 (`stuck`), then updates Task 1 with a newer note (`done`).
    - *Expected:* Instructor A's `GET /rest/task_progress` returns both rows; Instructor Dashboard shows Participant 1's `Latest note` (newest stuck note when stuck, otherwise newest note overall) and shows all per-task notes when expanding `Steps` and inside an approved Read-only assistance view.
11. **Participant cannot forge `user_id` on `task_progress` write:** Participant 2 attempts `POST/PATCH /rest/task_progress` with `user_id = <Participant 1's ID>` for a Session 1 task.
    - *Expected:* Rejected by RLS (`42501` / policy violation).
12. **Outsider cannot write `task_progress` for a session they haven't joined:** Outsider attempts `POST /rest/task_progress` with `user_id = <Outsider ID>` and `task_id = <Session 1 Task 1>`.
    - *Expected:* Rejected by `task_progress_insert_owner_member` (`private.is_task_session_member` is false).
13. **Participant cannot directly insert/promote in `session_members` or write `audit_log`:** Participant 1 attempts `POST /rest/session_members` (`role: 'instructor'`) and `POST /rest/audit_log` and `DELETE /rest/audit_log`.
    - *Expected:* Rejected with `42501` permission denied; `GET /rest/audit_log?session_id=eq.<session1_id>` as Participant 1 returns `[]`.
14. **Participant cannot self-approve another user's grant or create tasks:**
    - Participant 1 attempts `POST /rest/tasks` in Session 1 → rejected by `tasks_insert_instructor`.
    - Instructor A attempts `rpc/decide_permission` or `rpc/revoke_permission` on Participant 1's grant → rejected (`42501`, participant-only).
    - Participant 2 attempts `rpc/decide_permission` on Participant 1's grant → rejected (`42501`).
15. **Expired / ended session join code rejection:** Instructor A marks Session 1 `ended`; Participant 2 attempts `rpc/join_session` with Session 1's join code.
    - *Expected:* Rejected with `Invalid or expired join code` (`P0002`).
16. **Direct PostgREST hardening probes (related to Section 4 observations):**
    - Participant 1 attempts `GET /rest/sessions?select=id,join_code_hash` → verify whether `join_code_hash` is exposed (confirming observation #1 for future column-grant tightening).
    - Participant 1 attempts `PATCH /rest/permission_grants?id=eq.<grant_id>` setting `status='approved', expires_at='2099-01-01T00:00:00Z'` → verify whether direct table update bypasses `decide_permission` 15-minute cap and `audit_log` (confirming observation #2 for future RPC-only migration).

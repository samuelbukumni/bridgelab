# BridgeLab Post-Merge Verification Report (2027-01-01)

- **Repository:** `samuelbukumni/bridgelab`
- **Base commit verified:** `main` at `db07f91` (incorporates merged PR #14 `6e596b4` — Google Meet link, simulated practice terminal, FIFO help queue ordering, assistance notes, and migration 4 — plus PR #13 `db07f91` docs refresh)
- **Verification branch:** `chore/meet-terminal-verification`
- **Scope & honesty statement:**
  - **Executed:** Baseline `npm run lint` (`oxlint`) and `npm run build` (`tsc -b && vite build`) on `main` (`db07f91`); static code audit of Meet link, simulated practice terminal, FIFO help queue, assistance notes, error messages, auth/RLS/migration 4 boundaries, and docs; targeted Node checks on `src/lib/meet.ts` (12/12 cases) and `src/workspace/practiceShell.ts` (7/7 cases); minimal in-scope fixes; post-fix `npm run lint`, `npm run build`, and secret-pattern diff scan.
  - **Not executed:** No live, preview, or local PostgreSQL / Better Auth / Amplify Gen 3 backend was run or modified in this session. No deployment occurred, no money was spent, and migration `20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` was **not** applied to any backend here.
  - **Untouched boundaries:** Zero changes to SQL schema/migrations (`migrations/`), auth logic (`src/lib/auth.ts`, `SignInPage.tsx`, `SignUpPage.tsx`), RLS policies, routing (`src/App.tsx`, `src/lib/router.tsx`), or design identity (`DESIGN.md`, `src/index.css`, `src/App.css`).

---

## 1. Lint & Build Results

### Baseline on `main` (`db07f91`)

- `npm run lint` (`oxlint`): **PASS (exit 0)** — `Found 0 warnings and 0 errors. Finished in 325ms on 39 files with 116 rules using 4 threads.`
- `npm run build` (`tsc -b && vite build`): **PASS (exit 0)** — `✓ 350 modules transformed`, `✓ built in 635ms` (`dist/assets/index-CJHXcBHN.css` 77.93 kB / gzip 13.70 kB, `dist/assets/index-C6eAFNBG.js` 528.30 kB / gzip 150.49 kB; Vite emitted its standard >500 kB chunk-size advisory warning).

### Post-Fix on `chore/meet-terminal-verification`

- `npm run lint` (`oxlint`): **PASS (exit 0)** — `Found 0 warnings and 0 errors. Finished in 343ms on 39 files with 116 rules using 4 threads.`
- `npm run build` (`tsc -b && vite build`): **PASS (exit 0)** — `✓ 350 modules transformed`, `✓ built in 570ms` (`dist/assets/index-CJHXcBHN.css` 77.93 kB / gzip 13.70 kB, `dist/assets/index-D6veOyEu.js` 529.55 kB / gzip 150.89 kB).

---

## 2. Audit Findings per Feature

### A. Google Meet External Link Button

**Files audited:** `src/lib/meet.ts`, `src/components/SessionMeetCard.tsx`, `src/lib/sessions.ts`, `src/pages/InstructorDashboard.tsx`, `src/pages/ParticipantDashboard.tsx`

- **Honest external link (no embedded video):** Verified. `SessionMeetCard` renders plain `<a href={safeHref} target="_blank" rel="noopener noreferrer">` links (`Open Google Meet` / `Join Google Meet` and `Create Meet room` -> `https://meet.google.com/new`). Zero `<iframe>`, `<video>`, `RTCPeerConnection`, `getUserMedia`, `WebSocket`, or `EventSource` occurrences exist in `src/`.
- **Strict origin validation:** `validateAndNormalizeMeetUrl()` and `getSafeMeetHref()` enforce `https://meet.google.com` origin (using `Origin.from` when available plus strict `URL` protocol/origin/hostname/port checks), rejecting HTTP downgrades, spoofed hosts (`https://meet.google.com.evil.example/...`), `javascript:`, and `data:` schemes.
- **Issues found and fixed minimally:**
  1. `createSession()` in `src/lib/sessions.ts` previously ignored the `{ error }` returned by the follow-up `.update({ meet_url })` call, so a failed Meet link save still showed a plain success banner. Fixed to return `meet_url_error` alongside the created session row (preserving the one-time join code) and surface the error clearly in `InstructorDashboard.tsx`.
  2. `validateAndNormalizeMeetUrl()` in `src/lib/meet.ts` grouped bare root (`/`), >500-character links, and unsupported characters into one message, and accepted `/new` as a session room link. Split into plain, case-specific error messages and rejected `/new` with a clear prompt to paste the created room link.
  3. `SessionMeetCard` in `InstructorDashboard.tsx` was not keyed by `selectedSession.id` and did not guard its edit form with `sessionActive`, so switching sessions or ending a session could leave an open draft editor attached to the wrong or ended session. Fixed by passing `key={selectedSession.id}` and guarding the form with `sessionActive`.

### B. Browser-Only Simulated Practice Terminal

**Files audited:** `src/workspace/PracticeTerminalPanel.tsx`, `src/workspace/practiceShell.ts`, `src/workspace/practiceAutoCheck.ts`, `src/lib/practiceTerminal.ts`, `src/workspace/WorkspaceBoundaryPanel.tsx`, `src/pages/ParticipantDashboard.tsx`

- **Unmistakably labeled simulated / practice:** Verified.
  - Panel header carries badge **`Simulated · Not a real shell`** and subtitle `"Browser-only simulated Linux practice shell (not a real remote terminal or server)."`.
  - Terminal viewport banner states `"BridgeLab Practice Shell (simulated Linux · in-browser only)"` with prompt `learner@practice:~$`.
  - `uname -a`, `env`, `help`, and `ssh-keygen` all explicitly label output and generated virtual files as simulated (`[SIMULATED PRACTICE PRIVATE KEY — FOR LEARNING ONLY, NOT FOR REAL SSH]`, `PRACTICE_SIMULATED_PUBLIC_KEY_...`, `not a real SSH key`).
  - Instructor read-only assistance view labels the feed **`Simulated · Read-only · 4s polling`** (`not a real remote shell or remote control`) and displays `Real remote desktop / remote shell: not yet connected`.
- **Issues found and fixed minimally:**
  1. `handleTaskAutoChecked()` in `src/pages/ParticipantDashboard.tsx` unconditionally displayed a success banner even when `handleProgressUpdate()` failed; `PracticeTerminalPanel.tsx` also set `autoCheckBanner` and `autoCheckedTaskId` before confirming the progress write succeeded. Fixed by returning `Promise<boolean>` from `handleProgressUpdate()` / `handleTaskAutoChecked()` and gating auto-check success UI and `autoCheckedTaskId` persistence on an actual saved update.
  2. `PracticeTerminalPanel.tsx` hid the formatted `saveRes.error` / `res.error` strings behind generic sync/reset failure messages. Updated both notices to include the specific formatted error returned by `src/lib/postgrest.ts`.
  3. `Clear view` / `clear` used `new Date().toISOString()` alone for `screenClearedAt`, which could fail to hide persisted rows if the client clock lagged behind the PostgreSQL server timestamp. Updated to use `computeClearCutoff()` (max of local ISO timestamp and latest `persistedLogs[i].created_at`).
  4. Virtual `/home/learner/README.txt` in `src/workspace/practiceShell.ts` listed `cd workshop && ls` as an example even though `practiceShell.ts` does not execute `&&` chained commands. Replaced with separate `cd workshop` and `ls` lines.

### C. FIFO Help Queue & Instructor Assistance Notes

**Files audited:** `src/lib/help.ts`, `src/lib/postgrest.ts`, `src/pages/InstructorDashboard.tsx`, `src/pages/ParticipantDashboard.tsx`, `src/workspace/WorkspaceBoundaryPanel.tsx`

- **Coherent end-to-end flow:**
  - `sortHelpRequestsForQueue()` (`src/lib/help.ts`) and `public.get_session_help_queue_positions` (`migrations/20261231080000...sql`) use identical FIFO ranking: `claimed` first, then `open` ordered by `created_at ASC, id ASC`.
  - Participants see privacy-preserving queue slots (`#1`, `#2`, `You` vs `Participant`, `Being helped` vs `Waiting`) without receiving other participants' names, user IDs, help request IDs, or private messages.
  - Instructors can send assistance notes from both **Help Queue** (linked to `help_request_id` and `task_id`) and **Read-only assistance view** (`WorkspaceBoundaryPanel`, optionally linked to `task_id`). Notes appear in the participant's **Tasks** panel (`#participant-assistance-notes`) and under linked requests in **Help Queue** via 4-second polling.
- **Issues found and fixed minimally:**
  1. `WorkspaceBoundaryPanel` in `InstructorDashboard.tsx` was not keyed by `inspectedSnapshot?.participantId`, so switching from Participant A to Participant B while inspecting preserved an unsent assistance-note draft. Keyed by `inspectedSnapshot?.participantId ?? 'none'`.
  2. `sendAssistanceNote()` and `requestHelp()` in `src/lib/help.ts` lacked explicit client-side `> 2000` character checks, and `src/lib/postgrest.ts` mapped both too-short and too-long RPC errors to empty-input wording and left `valid participant distinct from the instructor` unmapped. Added explicit 2,000-character checks and specific RPC mappings in `src/lib/postgrest.ts`.
  3. Linked the inline help-note validation error in `InstructorDashboard.tsx` to its textarea via `id={`help-note-error-${hr.id}`}` and `aria-describedby`.

### D. Auth, RLS & Migration 4 Security Audit (Read-Only)

**Files audited:** `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql`, `src/lib/auth.ts`, `src/lib/permissions.ts`, `src/pages/ProtectedAppShell.tsx`

- **Auth & routing untouched:** `src/lib/auth.ts`, `SignInPage.tsx`, `SignUpPage.tsx`, `ProtectedAppShell.tsx`, `src/App.tsx`, and `src/lib/router.tsx` were not modified by PR #14.
- **Migration 4 RLS & Grants Summary (no schema/RLS changes made):**

| Object (`public.*` / `private.*`) | RLS / Security Model | `anon` | `authenticated` Access |
| :--- | :--- | :--- | :--- |
| `sessions.meet_url` | `CHECK` (`<= 500`, `^https://meet\.google\.com/...`) + trigger `sessions_audit_meet_url_change` (`SECURITY DEFINER`, `SET search_path = ''`, logs boolean `has_meet_url` only) | None | `UPDATE (meet_url)` gated by existing instructor-only `sessions_update_instructor` policy |
| `tasks.check_command` | `CHECK` (`<= 300`) | None | `INSERT`/`UPDATE` gated by existing instructor-only `tasks_insert_instructor` / `tasks_update_instructor` policies |
| `private.has_active_permission_grant` | `SECURITY DEFINER`, `SET search_path = ''`, checks `status = 'approved' AND expires_at > now()` | None | `EXECUTE` (in non-exposed `private` schema for RLS evaluation) |
| `practice_terminal_logs` | RLS enabled; zero `USING (true)` | None | `SELECT`: owner OR session instructor with active approved grant; `INSERT`: participant owner in session (verifying `task_id` and `auto_checked_task_id` belong to `session_id`); `DELETE`: owner only; `UPDATE`: denied |
| `assistance_notes` | RLS enabled; zero `USING (true)`; `participant_id <> instructor_id` | None | `SELECT`: target participant OR authoring session instructor; direct `INSERT`/`UPDATE`/`DELETE` denied (writes exclusively via `public.send_assistance_note` RPC) |
| `public.send_assistance_note` | `SECURITY DEFINER`, `SET search_path = ''` | None | Verifies `auth.uid()`, length `1..2000`, distinct participant, `is_session_instructor`, `is_session_participant`, `task_id`/`help_request_id` session ownership; writes row + immutable `assistance.note_sent` audit log entry |
| `public.get_session_help_queue_positions` | `SECURITY DEFINER`, `SET search_path = ''` | None | Verifies `auth.uid()` and session membership/instructor role; masks `help_request_id` as `NULL` for other participants' rows |

- **Schema/RLS Observations (Documented Only — Not Modified Per Scope):**
  1. **Migration 4 is required on the live backend for current `main` frontend:** `src/lib/sessions.ts` (`PUBLIC_SESSION_COLUMNS`) selects `meet_url`, and `src/lib/tasks.ts` (`listSessionTasks`) selects `check_command`. If the frontend from `main` runs against a backend where `20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` has not been applied, PostgREST will return PostgreSQL `42703` (`column does not exist`).
  2. **Ended-session checks in migration 4 (low severity):** `public.send_assistance_note` and `practice_terminal_logs_insert_participant` verify session membership/role without checking `sessions.status = 'active'` (the frontend UI already hides the Help Queue composer and disables terminal log sync on ended sessions). If strict server-side archival lock on ended sessions is desired later, address it in a future migration PR.
  3. **Design palette compliance:** Verified via regex scan across `src/`, `public/`, and `index.html` — PR #14 CSS uses only existing charcoal (`#0E0F11`/`#17191D`/`#1E2126`/`#121417`), electric lime (`#C6F135` with `#0E0F11` ink), and destructive red (`#E5484D`) design tokens.

### E. Docs Alignment (PR #13 / PR #14 Reconciliation)

Updated only where docs contradicted `main` after PR #13 and PR #14 merged, without claiming any unverified feature is live on `https://bridgelab.amplify.app`:
- `README.md`: updated migration count (`3` -> `4`, noting migration 4 is committed on `main` and pending live apply verification), table count (`8` -> `10`), feature bullets, workspace disclosure wording, repository layout, and human verification checklist.
- `docs/submission-checklist.md`: updated baseline commit to `db07f91`, marked PR #13 (`docs/submission-refresh-2026-12-31`) as merged `[x]`, aligned disclosure badge text, and highlighted migration 4's column dependency (`meet_url`, `check_command`).
- `docs/demo-walkthrough.md`: aligned `WorkspaceBoundaryPanel` disclosure badge strings with `main`.
- `docs/schema.md`: replaced the stale PR #2 status banner that still claimed dashboards were unconnected placeholders.

---

## 3. Summary of Fixes Made in This PR

1. `src/lib/meet.ts` — Specific per-case validation errors (bare root, `/new` shortcut, >500 chars, unsupported characters).
2. `src/lib/sessions.ts` & `src/pages/InstructorDashboard.tsx` — Capture and surface optional `meet_url` save errors after `create_session` without losing the one-time join code; key `SessionMeetCard` by `selectedSession.id`; key `WorkspaceBoundaryPanel` by `inspectedSnapshot?.participantId ?? 'none'`; link inline help-note error via `aria-describedby`.
3. `src/components/SessionMeetCard.tsx` — Guard Meet URL editor form with `sessionActive`.
4. `src/lib/help.ts` & `src/lib/postgrest.ts` — Add client-side 2,000-character max-length validation and refine RPC friendly error mappings for help requests and assistance notes.
5. `src/workspace/practiceShell.ts` — Remove unsupported `&&` chaining example from virtual `/home/learner/README.txt`.
6. `src/pages/ParticipantDashboard.tsx` & `src/workspace/PracticeTerminalPanel.tsx` — Gate auto-check success banner and `autoCheckedTaskId` on actual task progress save, include specific backend error details in terminal sync/reset notices, and use a clock-skew-safe cutoff in `Clear view` / `clear`.
7. `README.md`, `docs/submission-checklist.md`, `docs/demo-walkthrough.md`, `docs/schema.md`, and `docs/verification-2027-01-01.md` — Align documentation with `main` and record verification evidence.

---

## 4. Negative Cases Checked

### A. Verified Directly in Code & Local Node Execution (Pure Modules)

Ran `node --experimental-strip-types` checks against `src/lib/meet.ts` (12/12 passed) and `src/workspace/practiceShell.ts` (7/7 passed), plus static code path audits:

1. **Meet URL spoofing / unsafe schemes:** `http://meet.google.com/abc-defg-hij`, `https://meet.google.com.evil.example/abc`, `javascript:alert(1)`, `data:text/html,hi` -> all rejected with `'Only official Google Meet links starting with https://meet.google.com/ are supported.'`.
2. **Meet URL structural edge cases:** Bare `https://meet.google.com/` rejected (missing room code); `https://meet.google.com/new` rejected (`/new` shortcut); >500-char URL rejected (length error); unsupported characters (`!`) rejected; malformed text (`not a url`) rejected; empty string normalized to `null`.
3. **Practice shell guardrails:** `rm -rf /` and `rm -rf ~` rejected (exit 1, protected practice path); unknown commands return exit 127 (`Command not supported in practice terminal`); `ssh-keygen` writes clearly labeled simulated key text (`not a real SSH key`, `SIMULATED PRACTICE PRIVATE KEY`); `uname -a` reports `simulated`; virtual `README.txt` contains only supported commands.
4. **Auto-check non-fabrication (static audit):** `evaluateTaskAutoCheck()` returns `false` immediately whenever `result.exitCode !== 0`; `PracticeTerminalPanel` only marks a step auto-checked and displays `autoCheckBanner` if `onTaskAutoChecked()` confirms `upsertOwnTaskProgress()` succeeded.
5. **Cross-session / cross-participant editor isolation (static audit):** Switching sessions remounts `SessionMeetCard` (`key={selectedSession.id}`); ending a session closes the Meet editor (`sessionActive`); switching inspected participants remounts `WorkspaceBoundaryPanel` (`key={inspectedSnapshot?.participantId ?? 'none'}`) so draft notes cannot leak to another participant.
6. **Help & assistance note validation (static audit):** Empty or >2,000-char help requests and assistance notes return specific client-side errors before hitting PostgREST, and server RPC errors map to specific plain-language messages.

### B. Backend / RLS Negative Cases to Execute Against a Local or Preview Backend (Not Run Here)

> **Status: NOT RUN in this session.** Run against `aws amplifygen3 local run` or an isolated preview branch — never against production.

1. **`anon` blocked on new objects:** Unauthenticated calls to `/rest/practice_terminal_logs`, `/rest/assistance_notes`, `/rest/rpc/send_assistance_note`, and `/rest/rpc/get_session_help_queue_positions` fail with HTTP 401/403 (`42501`).
2. **Instructor cannot read `practice_terminal_logs` without active approved grant:** Before approval, after denial, after participant revocation, and after 15-minute expiry, instructor `GET /rest/practice_terminal_logs` returns `[]`.
3. **Peer participant & outsider isolation:** Participant 2 and Outsider receive `[]` from `practice_terminal_logs` and `assistance_notes` belonging to Participant 1, and cannot insert/delete Participant 1's terminal logs.
4. **Participant cannot spoof `assistance_notes` or write directly:** Direct `POST/PATCH/DELETE /rest/assistance_notes` fails (`42501`); participant calling `/rest/rpc/send_assistance_note` fails (`42501`, instructor only); instructor calling `send_assistance_note` with self as target or a non-participant fails (`22023`).
5. **Privacy-preserving help queue RPC:** Participant 1 calling `get_session_help_queue_positions` sees `help_request_id = null` and `is_mine = false` for Participant 2's open/claimed slot; Outsider calling the RPC fails (`42501`, not a member).
6. **Participant cannot set `sessions.meet_url` or `tasks.check_command`:** Participant `PATCH /rest/sessions` (`meet_url`) or `PATCH /rest/tasks` (`check_command`) is rejected by instructor-only RLS; invalid `meet_url` (non-Google-Meet or `http://`) is rejected by `sessions_meet_url_valid`.

---

## 5. Human Checklist Still Required Before Submission (Jan 15, 2027, 11:59 PM PT)

- [ ] **Apply & verify migration 4 on the live Amplify Gen 3 backend (if not already applied):** Confirm `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` is applied on the live backend backing `https://bridgelab.amplify.app` (required because `src/lib/sessions.ts` selects `meet_url` and `src/lib/tasks.ts` selects `check_command`) and run `aws amplifygen3 db lint --schema public,private --fail-on error`. Do not describe PR #14 flows as live until verified.
- [ ] **Run live end-to-end demo verification with isolated test accounts:** Test Instructor + Participant accounts in two isolated browser windows on `https://bridgelab.amplify.app` covering sign-up/sign-in, Meet external link, tasks + simulated practice terminal auto-check, FIFO help queue + assistance notes, timed 15-minute revocable read-only permission + immediate cutoff, audit log, and 1440px / 375px layouts (never commit test credentials).
- [ ] **Complete official AWS Agent Toolkit Amplify skill install proof:** Run `aws agent-toolkit add-skill --skill-name aws-amplify` on a machine with a supported AI coding agent (Kiro / Claude Code / Cursor) and record the successful output in `docs/agent-toolkit-proof.txt`.
- [ ] **Keep the free-plan backend awake before the Jan 15, 2027 deadline (and through late February 2027 judging):** Free-plan backends pause after 7 idle days and do not auto-wake for judges. Ping/resume at `https://bridgelab.amplify.app` on or before:
  - **Jan 5, 2027**
  - **Jan 10, 2027**
  - **Jan 14, 2027**
  - **Jan 15, 2027** *(Submission deadline: 11:59 PM PT)*
  - *(Plus judging-window dates every <= 5 days in `docs/submission-checklist.md`: Jan 20, Jan 25, Jan 30, Feb 4, Feb 9, Feb 14, Feb 19, Feb 24, Feb 28, 2027.)*

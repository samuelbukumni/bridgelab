# BridgeLab

**Bridging the gap between learning and doing.**

BridgeLab is an open-source collaborative technical learning platform built for the AWS Amplify Your Ideas hackathon (Social Good, due January 15, 2027 at 11:59 PM PT). Instructors run live sessions, distribute structured tasks, track participant progress, and request explicit, revocable permission to assist in a participant's workspace — without interrupting the rest of the class.

**Live app:** <https://bridgelab.amplify.app> (hosted on AWS Amplify Gen 3, kept at $0 on the free plan)

> **Scope & Branch Note (Updated Jan 1, 2027):** This README reflects what is implemented on `main` (PRs #1–#11 merged, plus the Google Meet link, simulated practice terminal, help queue ordering, and assistance notes merged via PR #14 as `6e596b4`, superseding PR #12). The accompanying migration is committed on `main`; it was not manually applied during the merge, and live deployment/migration verification remains a separate checklist item.

---

## Implemented Features (Verified on `main`)

Every feature below is wired in `src/` against the AWS Amplify Gen 3 auth and PostgREST backend defined in `amplify.jsonc` and `migrations/`:

- **Email/password authentication (`/sign-in`, `/sign-up`, `src/lib/auth.ts`):**
  - Sign up with full name, email, password (8+ characters), and password confirmation; sign in; sign out; and persistent session state via `@aws-amplifygen3/auth-js`.
  - Accessible **show/hide password toggles** (`IconEye` / `IconEyeOff` with smooth `IconSwap`) on Sign In and on both password fields in Sign Up.
  - Normalized Better Auth error handling (`classifyAuthError()` / `formatAuthError()` supporting both `UPPER_SNAKE_CASE` and lowercase error codes) with plain-language error callouts, inline **Create account** / **Sign in** action links, hardened session-store synchronization, a 20-second request timeout, and credential-safe console logging.
  - Protected `/app` shell redirects unauthenticated visitors to `/sign-in?reason=auth-required&next=...` and automatically syncs the signed-in user's display name to `public.profiles`.
- **Single-account role perspectives & sidebar workspace (`/app/instructor`, `/app/participant`):**
  - Any authenticated user can switch between **Instructor** (hosted workshops) and **Participant** (joined workshops) from the persistent desktop sidebar or the mobile-first 375px header/drawer.
  - `/app` remembers the last selected perspective per user in `localStorage` or defaults to the role of the user's most recent session membership.
  - Section navigation separates **Home**, **Sessions**, **Help Queue**, and **Audit** (`Audit & Permissions`) for instructors, plus a dedicated **Tasks** checklist workspace for participants.
- **Live sessions with one-time join codes and optional Google Meet link (`create_session`, `join_session`, `src/lib/meet.ts`, `SessionMeetCard.tsx`):**
  - Instructors create 8-hour active sessions (title, optional description, and optional `https://meet.google.com/...` external link) and can add, edit, copy, or remove the Meet link or end an active session (`status = 'ended'`).
  - The Google Meet control is a **plain external link/button** that opens in a new tab (`target="_blank" rel="noopener noreferrer"`), with strict origin validation rejecting non-Google-Meet or non-HTTPS URLs — never embedded video or remote screen control.
  - `create_session` generates an unambiguous 8-character join code (`XXXX-XXXX`), stores only its SHA-256 hex digest in `public.sessions.join_code_hash`, and returns the plaintext code once (held in browser `sessionStorage` for the current tab until dismissed, with one-click **Copy code** feedback).
  - Participants join an active, non-expired session using the join code (case-insensitive).
- **Ordered session tasks & optional practice auto-check (`public.tasks`):**
  - Instructors publish ordered tasks (title, optional instructions, and optional `check_command` practice terminal auto-check rule) and delete tasks under **Sessions**.
  - Participants work through tasks as a numbered checklist (`01`, `02`, ...) with quick ring-to-checkbox completion and a dedicated **Selected Task** editor.
- **Browser-only simulated practice terminal (`src/workspace/PracticeTerminalPanel.tsx`, `practiceShell.ts`, `practiceAutoCheck.ts`, `public.practice_terminal_logs`):**
  - Explicitly labeled **`Simulated · Not a real shell`** (`learner@practice:~$`, deterministic in-memory virtual filesystem — not a real remote terminal, container, or code runner).
  - Supports common practice commands (`pwd`, `ls`, `cd`, `cat`, `echo`, `mkdir`, `touch`, `cp`, `mv`, `rm`, `chmod`, `grep`, `head`, `tail`, `wc`, `ssh-keygen` generating clearly labeled simulated practice keys, etc.), auto-checks matching tasks when a command exits `0`, and persists private practice logs that instructors can read **only** while an active, unexpired `approved` permission grant exists (enforced by PostgreSQL RLS).
- **Participant progress tracking & notes (`public.task_progress`):**
  - Participants set each task to `Not started`, `In progress`, `Done`, or `Stuck` and can save optional notes or code snippets (up to 2,000 characters, clearly labeled `Visible to your session instructor`) per task.
  - Instructors view **Participant Progress** on **Home** with completion progress bars (`done/total`), stuck counts, a chronologically sorted `Latest note` column (prioritizing the newest `stuck` note), and an expandable **Steps** drawer showing every step's status, timestamp, and full saved note.
  - A PostgreSQL trigger (`private.audit_task_progress_change`) records each status/note change in `public.audit_log` as `progress.updated` (without duplicating raw note text into audit metadata) and refreshes the participant's `last_seen_at` timestamp.
- **Polling sync & presence heartbeats (`src/lib/usePolling.ts`, `heartbeat` RPC):**
  - Dashboards poll PostgREST every **4 seconds** while the browser tab is visible and re-sync when the tab regains visibility (no WebSockets or realtime subscriptions in the MVP).
  - Active participants send presence heartbeats every **15 seconds** (plus on focus and key actions); active instructors send heartbeats every **20 seconds**. Participants seen within the last **45 seconds** display as `Active` (calibrated against the database timestamp); otherwise `Away`.
- **FIFO help request queue & instructor assistance notes (`request_help`, `claimHelpRequest`, `resolve_help`, `get_session_help_queue_positions`, `send_assistance_note`):**
  - Participants submit help requests (optionally linked to a specific step, or directly via **Ask about this step** / the sidebar **Need Help?** card), view privacy-preserving live FIFO queue positions (`#1`, `#2`, ... without exposing other learners' identities or messages), and can mark their own requests resolved.
  - Instructors triage incoming requests in FIFO order (`claimed` first, then oldest `open` first) under **Help Queue** (`open` → `claimed` → `resolved`), send targeted **assistance notes** directly to a participant's workspace (`public.assistance_notes`, audited as `assistance.note_sent`), and request read-only access directly from a help item.
- **Consent-first revocable permissions & immutable audit log (`request_permission`, `decide_permission`, `revoke_permission`, `public.audit_log`):**
  - Instructors request `read_only` assistance access for a participant in an active session.
  - **Only the target participant** can approve, decline, or revoke a grant (enforced in both PostgreSQL RLS and `SECURITY DEFINER` RPCs).
  - Approved grants expire automatically after **15 minutes** (server-assigned `expires_at = now() + interval '15 minutes'`) with a live `mm:ss left` countdown on both dashboards, and participants can click **Revoke access** at any time for immediate cutoff.
  - While approved, the instructor inspects a scoped read-only snapshot (that participant's task statuses, saved notes, help messages, and simulated practice terminal log) and can send assistance notes inside `WorkspaceBoundaryPanel`.
  - Session lifecycle and consent events (`session.created`, `session.joined`, `session.meet_link_updated`, `progress.updated`, `help.requested`, `help.resolved`, `assistance.note_sent`, `permission.requested`, `permission.approved`, `permission.denied`, `permission.revoked`, `permission.expired`) are written server-side to an append-only `public.audit_log` viewable by the session instructor under **Audit**.
- **Matte charcoal + electric lime design system & accessible motion polish (`DESIGN.md`, `src/lib/motion.ts`):**
  - High-contrast matte charcoal surfaces (`#0E0F11`, `#17191D`, `#1E2126`) paired with restrained electric lime (`#C6F135` with `#0E0F11` ink) and bundled `Inter Variable` typography (`@fontsource-variable/inter`).
  - Motion polish includes subtle lime perimeter edge-glow on primary CTA hover/focus-visible, shrinking-gap staggered row entrances, animated ring-to-checkbox task completion (`TaskCompletionRing`), rolling odometer KPI counters (`OdometerCount`), smooth icon swaps (`IconSwap`), and full `prefers-reduced-motion: reduce` support across CSS and React hooks.
- **Modular `WorkspaceProvider` boundary (`src/workspace/`):**
  - Isolates workspace capabilities behind the `WorkspaceProviderAdapter` interface (`src/workspace/types.ts`). The current build wires `READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER` and explicitly discloses `Real remote desktop / remote shell: not yet connected` (`External live workspace not yet connected`), keeping core session, auth, task, and consent flows decoupled from any future workspace runtime.

---

## Tech Stack & Architecture

### Frontend
- **Framework:** React 19, TypeScript, Vite 8
- **Styling & Design System:** Vanilla CSS with design tokens (`src/index.css`, `src/App.css`) governed by [`DESIGN.md`](DESIGN.md) (matte charcoal + electric lime palette), bundled `Inter Variable` font (`@fontsource-variable/inter`), and reduced-motion-aware motion utilities (`src/lib/motion.ts`)
- **Routing:** Lightweight client-side History API router (`src/lib/router.tsx`, `src/lib/router-context.ts`) with SPA fallback configured in `amplify.jsonc` (`"spa_fallback": "/index.html"`)
- **Linting & type-checking:** `oxlint` (`.oxlintrc.json`) and `tsc -b`

### Backend (AWS Amplify Gen 3)
- **Configuration:** [`amplify.jsonc`](amplify.jsonc) at repo root (Amplify Gen 3 fullstack hosting, build settings `npm ci` + `npm run build` → `dist`, and managed `emailAndPassword` auth).
- **Authentication:** Managed Better Auth via `@aws-amplifygen3/auth-js`, isolated inside [`src/lib/auth.ts`](src/lib/auth.ts).
- **Data API:** Managed PostgreSQL 17 exposed through Amplify Gen 3's PostgREST gateway (`/rest`) via `@aws-amplifygen3/postgrest-js`, isolated inside [`src/lib/postgrest.ts`](src/lib/postgrest.ts). Every request attaches the public branch `apikey` header and the signed-in user's Better Auth bearer JWT (`Authorization: Bearer <token>`) so PostgreSQL evaluates queries as the `authenticated` role with `auth.uid()`.
- **Public frontend environment variables:** Forwarded in [`vite.config.ts`](vite.config.ts) under either Vite (`VITE_AMPLIFY_BACKEND_URL`, `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY`) or Amplify (`AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`) names. If unset locally, the UI stays honest and displays a **Not yet connected** warning without fabricating backend responses.

### Database Schema, RLS & RPCs (`migrations/`)
Four SQL migrations define the database layer on `main`:
1. `migrations/20261228063000_create_bridgelab_tables_and_rls.sql` — `private` schema RLS helper functions (`SECURITY DEFINER`, `SET search_path = ''`), 8 core `public` tables (`profiles`, `sessions`, `session_members`, `tasks`, `task_progress`, `help_requests`, `permission_grants`, `audit_log`), constraints, indexes, least-privilege column grants, and deny-by-default RLS policies.
2. `migrations/20261228063100_create_bridgelab_rpcs.sql` — 8 `SECURITY DEFINER` RPCs (`create_session`, `join_session`, `request_help`, `resolve_help`, `request_permission`, `decide_permission`, `revoke_permission`, `heartbeat`) and SHA-256 join-code helpers using built-in PostgreSQL 17 `pg_catalog` functions.
3. `migrations/20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql` — PostgREST upsert column-level `UPDATE` grants on `task_progress` and `profiles`, session-scoped profile visibility (`private.can_view_profile`), and the `task_progress_audit_change` trigger for automatic `progress.updated` audit entries and presence refreshes.
4. `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` *(committed on `main`; live backend application must still be confirmed by a human)* — `sessions.meet_url` + `session.meet_link_updated` audit trigger, `tasks.check_command`, `private.has_active_permission_grant`, 2 additional `public` tables (`practice_terminal_logs`, `assistance_notes`), and 2 additional `SECURITY DEFINER` RPCs (`send_assistance_note`, `get_session_help_queue_positions`).

Security invariants across all migrations:
- All privileges are revoked from `public` and `anon` on every table and RPC.
- RLS is enabled on all 10 `public` tables with zero `USING (true)` / `WITH CHECK (true)` policies on private data.
- `public.audit_log` denies direct `INSERT`, `UPDATE`, and `DELETE` from clients; rows are appended only by `SECURITY DEFINER` functions and triggers.
- `public.assistance_notes` denies direct `INSERT`, `UPDATE`, and `DELETE` from clients; notes are written exclusively through `public.send_assistance_note` with server-side validation and audit logging.
- `public.practice_terminal_logs` is readable by the session instructor only while an active, unexpired `approved` permission grant exists (`private.has_active_permission_grant`).
- User ID columns are `text` referencing Better Auth's `auth."user"(id)`.

For table columns, grants, and RPC signatures, see [`docs/schema.md`](docs/schema.md) (baseline migrations 1–2), [`docs/verification-2026-12-30.md`](docs/verification-2026-12-30.md) (migrations 1–3 RLS matrix), and [`docs/verification-2027-01-01.md`](docs/verification-2027-01-01.md) (migration 4 audit & negative cases).

---

## Local Development

### Prerequisites
- Node.js 22+ and `npm`
- Optional (for running a local Amplify Gen 3 backend): Docker or Finch and AWS CLI with `aws amplifygen3`

### Scripts (`package.json`)

```bash
# Install dependencies cleanly
npm ci

# Start the Vite development server
npm run dev

# Run the linter (oxlint)
npm run lint

# Type-check (tsc -b) and build the production bundle (dist/)
npm run build

# Preview the built production bundle locally
npm run preview
```

### Connecting a Local Backend (Optional)
Running `npm run dev` without backend environment variables starts the frontend safely in **Not yet connected** mode (no faked data).

To run the full Amplify Gen 3 stack locally (PostgreSQL 17, Better Auth, PostgREST, migrations, and dev server):

```bash
# Start local backend + dev server (applies pending migrations/ automatically)
aws amplifygen3 local run

# Inspect migration status or lint database RLS policies locally
aws amplifygen3 local migration list
aws amplifygen3 local db lint --schema public,private --fail-on error
```

If pointing Vite directly at a configured backend, set `VITE_AMPLIFY_BACKEND_URL` and `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY` in a gitignored `.env.local` file. Never commit secrets, `.secrets/`, or `amplify.local.json`.

---

## Repository Layout

```text
bridgelab/
├── AGENTS.md                 # Engineering rules, MVP boundaries, and Gen 3 guardrails
├── DESIGN.md                 # Matte Charcoal + Electric Lime design system tokens & rules
├── amplify.jsonc             # AWS Amplify Gen 3 app, build, SPA fallback, and auth config
├── package.json              # Scripts (dev, build, lint, preview) and dependencies
├── vite.config.ts            # Vite config forwarding public Amplify backend env vars
├── docs/
│   ├── agent-toolkit-proof.txt   # Record of AWS Agent Toolkit skill install attempts
│   ├── demo-walkthrough.md       # Step-by-step live demo script for judges
│   ├── design-reference-lime.jpg # Visual reference for DESIGN.md v2.0
│   ├── schema.md                 # PostgreSQL schema, RLS, and RPC reference (migrations 1–2)
│   ├── submission-checklist.md   # Dated hackathon submission checklist through Jan 15, 2027
│   ├── verification-2026-12-30.md # Dec 30 static audit, auth table, and migrations 1–3 RLS matrix
│   └── verification-2027-01-01.md # Jan 1 verification of PR #13/#14 (Meet, terminal, queue, notes)
├── migrations/
│   ├── 20261228063000_create_bridgelab_tables_and_rls.sql
│   ├── 20261228063100_create_bridgelab_rpcs.sql
│   ├── 20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql
│   └── 20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql
└── src/
    ├── App.tsx               # Client routes (/, /sign-in, /sign-up, /app/*)
    ├── components/           # Navbar, StatusBadge, Icons, IconSwap, OdometerCount,
    │                         # TaskCompletionRing, InstructorBoardPreview, SessionMeetCard
    ├── lib/
    │   ├── auth.ts           # Isolated @aws-amplifygen3/auth-js client, error mapping & hooks
    │   ├── postgrest.ts      # Isolated @aws-amplifygen3/postgrest-js client & error mapping
    │   ├── database.types.ts # Typed PostgreSQL schema & RPC definitions
    │   ├── sessions.ts       # Profiles, sessions, memberships, heartbeats
    │   ├── meet.ts           # Strict https://meet.google.com/ URL validation & normalization
    │   ├── tasks.ts          # Session tasks and participant progress upserts
    │   ├── help.ts           # Help request queue RPCs, FIFO sorting, and assistance notes
    │   ├── practiceTerminal.ts # Practice terminal log persistence & permission-gated reads
    │   ├── permissions.ts    # Permission grant RPCs and audit log queries
    │   ├── motion.ts         # Stagger timing and prefers-reduced-motion helpers
    │   ├── usePolling.ts     # Visibility-aware 4s polling & 1s client clock tick
    │   ├── router.tsx        # History API router provider and Link component
    │   └── format.ts         # Presence recency, countdown, and label formatting
    ├── pages/
    │   ├── LandingPage.tsx
    │   ├── SignInPage.tsx
    │   ├── SignUpPage.tsx
    │   ├── ProtectedAppShell.tsx
    │   ├── InstructorDashboard.tsx
    │   └── ParticipantDashboard.tsx
    └── workspace/
        ├── types.ts                  # WorkspaceProviderAdapter & snapshot contract
        ├── context.ts                # Workspace React context
        ├── WorkspaceProvider.tsx     # Wires READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER
        ├── WorkspaceBoundaryPanel.tsx # Scoped read-only assistance view & status panel
        ├── PracticeTerminalPanel.tsx # Browser-only simulated practice terminal UI
        ├── practiceShell.ts          # Pure in-browser simulated Linux shell & virtual FS
        └── practiceAutoCheck.ts      # Practice terminal task auto-check evaluator
```

---

## Honest Scope, Limitations & Roadmap

### What BridgeLab Is (and Is Not) in the Hackathon MVP
- **No remote desktop, real embedded/hosted terminal, live co-editing, or remote code execution:** Approved permissions grant a timed (15-minute), read-only view of the participant's task statuses, saved notes, help messages, and (on `main` once migration 4 is applied live) simulated practice terminal log. The practice terminal is strictly browser-only and explicitly labeled `Simulated · Not a real shell`; external live workspace runtimes remain out of scope for the MVP and are labeled `Real remote desktop / remote shell: not yet connected` in the UI.
- **Polling instead of realtime push:** Dashboards refresh every 4 seconds (and presence heartbeats run every 15–20 seconds) rather than using WebSockets or realtime subscriptions.
- **Auth flows not in MVP:** Password reset and two-factor authentication flows are not wired into the MVP screens (if an account has 2FA enabled on the backend, `/sign-in` discloses this honestly).
- **Task editing/reordering UI not exposed:** Instructors can publish and delete tasks in the dashboard; inline task editing (`updateTask` in `src/lib/tasks.ts`) is not wired into the UI yet.
- **One-time join code recovery:** Because only the SHA-256 hash of a join code is persisted in PostgreSQL, dismissing the join-code banner or closing the browser tab clears the plaintext code permanently (create a new session if a code is lost).
- **Free-plan backend idle pause:** Amplify Gen 3 free-plan backends pause automatically after **7 idle days** and do not auto-wake during judging; periodic keep-awake/resume activity (at least every 5 days) is required while judges evaluate the live URL.
- **Open-source license file pending:** MIT licensing is intended, and a `LICENSE` file has not been added to the repository yet.

### Roadmap & Pending Human Verification
- **Hosted participant terminal/workspace (stepped down for the hackathon):** Provisioning real per-participant hosted Linux containers/terminals was intentionally stepped down for the AWS Amplify Your Ideas hackathon due to infrastructure cost and the **$0 AWS Amplify** constraint. Core session, task, help, and consent flows are isolated behind `src/workspace/` (`WorkspaceProviderAdapter`) so real hosted runtimes can be integrated post-hackathon without refactoring the platform.
- **Still requires human verification before submission (Jan 15, 2027):**
  1. Confirm `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` is applied on the live Amplify Gen 3 backend (and run `aws amplifygen3 db lint --schema public,private --fail-on error`) before describing the PR #14 features as live.
  2. Complete live end-to-end demo verification on <https://bridgelab.amplify.app> with isolated test accounts.
  3. Run `aws agent-toolkit add-skill --skill-name aws-amplify` on a supported agent machine and record the successful output in [`docs/agent-toolkit-proof.txt`](docs/agent-toolkit-proof.txt).
  4. Keep the free-plan backend awake at <= 5-day intervals on the dates listed in [`docs/submission-checklist.md`](docs/submission-checklist.md) (Jan 5, Jan 10, Jan 14, Jan 15 before the Jan 15, 2027 11:59 PM PT deadline, and through late February 2027 judging).

---

## Documentation

- [`DESIGN.md`](DESIGN.md) — Matte Charcoal + Electric Lime visual system, tokens, and accessibility rules
- [`docs/demo-walkthrough.md`](docs/demo-walkthrough.md) — Step-by-step walkthrough for evaluating BridgeLab live on `main`
- [`docs/schema.md`](docs/schema.md) — PostgreSQL tables, RLS matrix, and RPC reference (baseline migrations 1–2)
- [`docs/verification-2026-12-30.md`](docs/verification-2026-12-30.md) — Dec 30 post-merge static audit, auth error table, full 3-migration RLS matrix, and negative test checklist
- [`docs/verification-2027-01-01.md`](docs/verification-2027-01-01.md) — Jan 1 post-PR #13/#14 verification audit, fixes, migration 4 RLS/negative-case checklist, and human readiness checklist
- [`docs/submission-checklist.md`](docs/submission-checklist.md) — Dated hackathon submission checklist through January 15, 2027 (and keep-awake schedule through late February 2027)
- [`docs/agent-toolkit-proof.txt`](docs/agent-toolkit-proof.txt) — AWS Agent Toolkit Amplify skill installation log
- [`AGENTS.md`](AGENTS.md) — Project guardrails and architecture boundaries

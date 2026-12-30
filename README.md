# BridgeLab

**Bridging the gap between learning and doing.**

BridgeLab is an open-source collaborative technical learning platform built for the AWS Amplify Your Ideas hackathon (Social Good). Instructors run live sessions, distribute structured tasks, track participant progress, and request explicit, revocable permission to assist in a participant's workspace — without interrupting the rest of the class.

**Live app:** <https://bridgelab.amplify.app> (hosted on AWS Amplify Gen 3)

> **Scope & Branch Note:** This README describes what is implemented and verified on `main`. Open pull requests (#6, #7, and #8) are awaiting review and are not merged or live on `main`.

---

## Implemented Features (Verified on `main`)

Every feature below is wired in `src/` against the AWS Amplify Gen 3 auth and PostgREST backend defined in `amplify.jsonc` and `migrations/`:

- **Email/password authentication (`/sign-in`, `/sign-up`, `src/lib/auth.ts`):**
  - Sign up with display name, email, password (8+ characters), and password confirmation; sign in; sign out; and persistent session state via `@aws-amplifygen3/auth-js`.
  - Protected `/app` shell redirects unauthenticated visitors to `/sign-in?reason=auth-required&next=...` and automatically syncs the signed-in user's display name to `public.profiles`.
- **Single-account role perspectives (`/app/instructor`, `/app/participant`):**
  - Any authenticated user can switch between **Instructor** (hosted sessions) and **Participant** (joined sessions) from the sidebar.
  - `/app` remembers the last selected perspective per user in `localStorage` or defaults to the role of the user's most recent session membership.
- **Live sessions with one-time join codes (`create_session`, `join_session`):**
  - Instructors create 8-hour active sessions (title and optional description) and can end an active session (`status = 'ended'`).
  - `create_session` generates an unambiguous 8-character join code (`XXXX-XXXX`), stores only its SHA-256 hex digest in `public.sessions.join_code_hash`, and returns the plaintext code once (held in browser `sessionStorage` for the current tab until dismissed).
  - Participants join an active, non-expired session using the join code (case-insensitive).
- **Ordered session tasks (`public.tasks`):**
  - Instructors publish ordered tasks (title + optional instructions) and delete tasks.
  - Participants view tasks as a numbered checklist (`Step 01`, `Step 02`, ...).
- **Participant progress tracking & notes (`public.task_progress`):**
  - Participants set each task to `Not started`, `In progress`, `Done`, or `Stuck` and can save optional notes (up to 2,000 characters) per task.
  - Instructors see per-participant completion rings (`done/total`), stuck counts, individual task statuses, and saved participant notes under the **Progress** tab.
  - A PostgreSQL trigger (`private.audit_task_progress_change`) records each status/note change in `public.audit_log` as `progress.updated` and refreshes the participant's `last_seen_at` timestamp.
- **Polling sync & presence heartbeats (`src/lib/usePolling.ts`, `heartbeat` RPC):**
  - Dashboards poll PostgREST every **4 seconds** while the browser tab is visible and re-sync when the tab regains visibility (no WebSockets or realtime subscriptions in the MVP).
  - Active participants send presence heartbeats every **15 seconds** (plus on focus and key actions); active instructors send heartbeats every **20 seconds**. Participants seen within the last **45 seconds** display as `Active` (calibrated against the database timestamp); otherwise `Away`.
- **Help request queue (`request_help`, `claimHelpRequest`, `resolve_help`):**
  - Participants submit help requests (optionally linked to a specific task) and can mark their own requests resolved.
  - Instructors triage incoming requests under the **Help** tab (`open` → `claimed` → `resolved`) and can request read-only permission directly from a help item.
- **Consent-first revocable permissions & immutable audit log (`request_permission`, `decide_permission`, `revoke_permission`, `public.audit_log`):**
  - Instructors request `read_only` assistance access for a participant in an active session.
  - **Only the target participant** can approve, decline, or revoke a grant (enforced in both PostgreSQL RLS and `SECURITY DEFINER` RPCs).
  - Approved grants expire automatically after **15 minutes** (server-assigned `expires_at = now() + interval '15 minutes'`) with a live `mm:ss` countdown on both dashboards, and participants can click **Revoke access now** at any time for immediate cutoff.
  - While approved, the instructor inspects a scoped read-only snapshot (that participant's task statuses, saved notes, and help requests) inside the `WorkspaceBoundaryPanel`.
  - Session lifecycle and consent events (`session.created`, `session.joined`, `progress.updated`, `help.requested`, `help.resolved`, `permission.requested`, `permission.approved`, `permission.denied`, `permission.revoked`, `permission.expired`) are written server-side to an append-only `public.audit_log` viewable by the session instructor under the **Permissions** tab.
- **Modular `WorkspaceProvider` boundary (`src/workspace/`):**
  - Isolates workspace capabilities behind the `WorkspaceProviderAdapter` interface (`src/workspace/types.ts`). The current build wires `READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER` so future external workspace runtimes can plug in without refactoring core session, auth, task, or consent flows.

---

## Tech Stack & Architecture

### Frontend
- **Framework:** React 19, TypeScript, Vite 8
- **Styling:** Vanilla CSS with design tokens (`src/index.css`, `src/App.css`; warm charcoal and amber palette on `main`)
- **Routing:** Lightweight client-side History API router (`src/lib/router.tsx`, `src/lib/router-context.ts`) with SPA fallback configured in `amplify.jsonc` (`"spa_fallback": "/index.html"`)
- **Linting & type-checking:** `oxlint` (`.oxlintrc.json`) and `tsc -b`

### Backend (AWS Amplify Gen 3)
- **Configuration:** [`amplify.jsonc`](amplify.jsonc) at repo root (Amplify Gen 3 fullstack hosting, build settings `npm ci` + `npm run build` → `dist`, and managed `emailAndPassword` auth).
- **Authentication:** Managed Better Auth via `@aws-amplifygen3/auth-js`, isolated inside [`src/lib/auth.ts`](src/lib/auth.ts).
- **Data API:** Managed PostgreSQL 17 exposed through Amplify Gen 3's PostgREST gateway (`/rest`) via `@aws-amplifygen3/postgrest-js`, isolated inside [`src/lib/postgrest.ts`](src/lib/postgrest.ts). Every request attaches the public branch `apikey` header and the signed-in user's Better Auth bearer JWT (`Authorization: Bearer <token>`) so PostgreSQL evaluates queries as the `authenticated` role with `auth.uid()`.
- **Public frontend environment variables:** Forwarded in [`vite.config.ts`](vite.config.ts) under either Vite (`VITE_AMPLIFY_BACKEND_URL`, `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY`) or Amplify (`AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`) names. If unset locally, the UI stays honest and displays a **Not yet connected** warning without fabricating backend responses.

### Database Schema, RLS & RPCs (`migrations/`)
Three SQL migrations define the database layer:
1. `migrations/20261228063000_create_bridgelab_tables_and_rls.sql` — `private` schema RLS helper functions (`SECURITY DEFINER`, `SET search_path = ''`), 8 `public` tables (`profiles`, `sessions`, `session_members`, `tasks`, `task_progress`, `help_requests`, `permission_grants`, `audit_log`), constraints, indexes, least-privilege column grants, and deny-by-default RLS policies.
2. `migrations/20261228063100_create_bridgelab_rpcs.sql` — 8 `SECURITY DEFINER` RPCs (`create_session`, `join_session`, `request_help`, `resolve_help`, `request_permission`, `decide_permission`, `revoke_permission`, `heartbeat`) and SHA-256 join-code helpers using built-in PostgreSQL 17 `pg_catalog` functions.
3. `migrations/20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql` — PostgREST upsert column-level `UPDATE` grants on `task_progress` and `profiles`, session-scoped profile visibility (`private.can_view_profile`), and the `task_progress_audit_change` trigger for automatic `progress.updated` audit entries and presence refreshes.

Security invariants across all migrations:
- All privileges are revoked from `public` and `anon` on every table and RPC.
- RLS is enabled on all 8 `public` tables with zero `USING (true)` / `WITH CHECK (true)` policies on private data.
- `public.audit_log` denies direct `INSERT`, `UPDATE`, and `DELETE` from clients; rows are appended only by `SECURITY DEFINER` functions and triggers.
- User ID columns are `text` referencing Better Auth's `auth."user"(id)`.

For table columns, grants, and RPC signatures, see [`docs/schema.md`](docs/schema.md) (note: `docs/schema.md` was written when migrations 1–2 were authored; see migration 3 above for the subsequent upsert grant, profile visibility, and progress-audit trigger updates).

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
├── amplify.jsonc             # AWS Amplify Gen 3 app, build, SPA fallback, and auth config
├── package.json              # Scripts (dev, build, lint, preview) and dependencies
├── vite.config.ts            # Vite config forwarding public Amplify backend env vars
├── docs/
│   ├── agent-toolkit-proof.txt   # Record of AWS Agent Toolkit skill install attempts
│   ├── demo-walkthrough.md       # Step-by-step live demo script for judges
│   ├── schema.md                 # PostgreSQL schema, RLS, and RPC reference
│   └── submission-checklist.md   # Hackathon submission readiness checklist
├── migrations/
│   ├── 20261228063000_create_bridgelab_tables_and_rls.sql
│   ├── 20261228063100_create_bridgelab_rpcs.sql
│   └── 20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql
└── src/
    ├── App.tsx               # Client routes (/, /sign-in, /sign-up, /app/*)
    ├── components/           # Navbar, StatusBadge, Icons, landing board preview
    ├── lib/
    │   ├── auth.ts           # Isolated @aws-amplifygen3/auth-js client & hooks
    │   ├── postgrest.ts      # Isolated @aws-amplifygen3/postgrest-js client & error mapping
    │   ├── database.types.ts # Typed PostgreSQL schema & RPC definitions
    │   ├── sessions.ts       # Profiles, sessions, memberships, heartbeats
    │   ├── tasks.ts          # Session tasks and participant progress upserts
    │   ├── help.ts           # Help request queue RPCs and triage
    │   ├── permissions.ts    # Permission grant RPCs and audit log queries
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
        └── WorkspaceBoundaryPanel.tsx # Scoped read-only assistance view & status panel
```

---

## Current Limitations (Honest Scope)

- **No remote desktop, embedded terminal, co-editing, or remote code execution:** Approved permissions only grant a timed (15-minute), read-only view of the participant's task statuses, notes, and help requests. External workspace runtimes are out of scope for the MVP and clearly marked `External runtime: not connected` in the UI.
- **Polling instead of realtime push:** Dashboards refresh every 4 seconds (and presence heartbeats run every 15–20 seconds) rather than using WebSockets or realtime subscriptions.
- **Known auth UX gaps on `main` (fix pending in unmerged PR #8):**
  - On `main`, `formatAuthError()` in `src/lib/auth.ts` only maps lowercase error codes, so Amplify Gen 3 Better Auth `UPPER_SNAKE_CASE` error codes (such as `INVALID_EMAIL_OR_PASSWORD` or `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`) currently display the generic fallback `"Authentication could not be completed. Please try again."`.
  - Sign-in and sign-up password fields on `main` do not yet have show/hide visibility toggles, and a mount-time session-store refetch race can occasionally require submitting sign-in a second time or refreshing.
  - These fixes live in open, unmerged PR #8 (`fix/auth-signin`, stacked on PR #7) and are **not live on `main` yet**.
  - Password reset and two-factor authentication flows are not wired into the MVP screens.
- **Task editing/reordering UI not exposed:** Instructors can publish and delete tasks in the dashboard; inline task editing (`updateTask` in `src/lib/tasks.ts`) is not wired into the UI yet.
- **One-time join code recovery:** Because only the SHA-256 hash of a join code is persisted in PostgreSQL, dismissing the join-code banner or closing the browser tab clears the plaintext code permanently (create a new session if a code is lost).
- **Free-plan backend idle pause:** Amplify Gen 3 free-plan backends pause after 7 days of inactivity and need periodic activity or manual resume during evaluation.
- **Open-source license file pending:** MIT licensing is intended, and a `LICENSE` file has not been added to the repository yet.

---

## Documentation

- [`docs/demo-walkthrough.md`](docs/demo-walkthrough.md) — Step-by-step walkthrough for evaluating BridgeLab live
- [`docs/schema.md`](docs/schema.md) — PostgreSQL tables, RLS matrix, and RPC reference
- [`docs/submission-checklist.md`](docs/submission-checklist.md) — Hackathon submission checklist (done vs. pending)
- [`docs/agent-toolkit-proof.txt`](docs/agent-toolkit-proof.txt) — AWS Agent Toolkit Amplify skill installation log
- [`AGENTS.md`](AGENTS.md) — Project guardrails and architecture boundaries

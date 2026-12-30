# BridgeLab — Hackathon Submission Readiness Checklist

**Event:** AWS Amplify Your Ideas Hackathon (Social Good)
**Submission deadline:** January 15, 2027
**Live URL:** <https://bridgelab.amplify.app>
**Repository:** <https://github.com/samuelbukumni/bridgelab>
**Baseline verified:** `main` (commit `e291fbb`)

> **Verification Rule:** Items are marked `[x]` **only** when directly proven by committed files in this repository. Everything that requires external action, live verification after merge, or unmerged PR decisions remains `[ ]` pending.

---

## 1. Completed & Proven on `main`

- [x] **AWS Amplify Gen 3 project configuration committed** — [`amplify.jsonc`](../amplify.jsonc) defines `bridgelab`, SPA fallback (`/index.html`), build command (`npm ci`, `npm run build` → `dist`), and managed email/password Better Auth (`backend.auth.emailAndPassword.enabled: true`).
- [x] **PostgreSQL schema, RLS policies, and RPCs committed** — [`migrations/`](../migrations/) contains all three SQL migrations:
  - `20261228063000_create_bridgelab_tables_and_rls.sql` (8 `public` tables, `private` RLS helper functions, deny-by-default RLS, zero `anon` privileges, zero `USING (true)` policies)
  - `20261228063100_create_bridgelab_rpcs.sql` (8 `SECURITY DEFINER` RPCs with `SET search_path = ''` and SHA-256 join-code hashing)
  - `20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql` (PostgREST upsert grants, session-scoped profile visibility, and `progress.updated` audit trigger)
- [x] **Isolated Amplify Gen 3 auth and PostgREST data boundaries** — [`src/lib/auth.ts`](../src/lib/auth.ts) isolates `@aws-amplifygen3/auth-js` and [`src/lib/postgrest.ts`](../src/lib/postgrest.ts) isolates `@aws-amplifygen3/postgrest-js` with bearer JWT + `apikey` headers and typed domain modules (`sessions.ts`, `tasks.ts`, `help.ts`, `permissions.ts`).
- [x] **Live Instructor and Participant dashboards implemented** — [`src/pages/InstructorDashboard.tsx`](../src/pages/InstructorDashboard.tsx), [`src/pages/ParticipantDashboard.tsx`](../src/pages/ParticipantDashboard.tsx), and [`src/pages/ProtectedAppShell.tsx`](../src/pages/ProtectedAppShell.tsx) wire session creation/join codes, tasks, progress + notes, 4s polling (`src/lib/usePolling.ts`), presence heartbeats, help request triage, consent-first `read_only` grants (15-minute expiry + instant revoke), and the instructor audit log.
- [x] **Modular `WorkspaceProvider` boundary & honest scope** — [`src/workspace/`](../src/workspace/) isolates `WorkspaceProviderAdapter` (`READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER`) and renders `External runtime: not connected` with zero faked remote desktop, terminal, or code execution claims.
- [x] **Secrets hygiene rules & `.gitignore` protections** — [`AGENTS.md`](../AGENTS.md) documents non-negotiable guardrails and [`.gitignore`](../.gitignore) excludes `.secrets/`, `/amplify.local.json`, and `*.local`.
- [x] **Schema & architecture reference present** — [`docs/schema.md`](schema.md) documents tables, RLS matrix, and RPC contracts (note: written during PR #2 before migration 3 was added; update if needed before final submission).

---

## 2. Drafted in `docs/submission-readiness` (Pending Merge to `main`)

- [ ] **Merge this documentation PR (`docs/submission-readiness` → `main`)** containing:
  - Expanded [`README.md`](../README.md) with verified `main` features, Amplify Gen 3 architecture, local dev commands, repo layout, and honest limitations
  - [`docs/demo-walkthrough.md`](demo-walkthrough.md) step-by-step judge script based on `main` (with PR #8 dependencies clearly flagged)
  - [`docs/submission-checklist.md`](submission-checklist.md) (this file)

---

## 3. Pending Before Submission (Due Jan 15, 2027)

### Required AWS Amplify / Operational Items
- [ ] **Complete one successful official AWS Agent Toolkit Amplify skill install:** Run `aws agent-toolkit add-skill --skill-name aws-amplify` on a machine with a supported AI coding agent and append the successful command output to [`docs/agent-toolkit-proof.txt`](agent-toolkit-proof.txt). Currently `docs/agent-toolkit-proof.txt` records only the failed build-machine attempts and the manual `SKILL.md` fallback.
- [ ] **Keep the free-plan Amplify Gen 3 backend awake through judging:** Ping/resume the free-plan backend at intervals of **no more than 5 days** from now through the end of hackathon judging (Amplify Gen 3 free-plan backends pause automatically after **7 idle days**). Set a recurring reminder so the live URL never sleeps while judges test it.
- [ ] **Run and record `aws amplifygen3 db lint` and RLS negative tests:** Execute `aws amplifygen3 db lint --schema public,private --fail-on error` and verify all 7 negative-test cases in [`docs/schema.md`](schema.md) against the live or local PostgreSQL backend, then update the status banner in `docs/schema.md`.

### Pull Requests, Code & Repo Readiness
- [ ] **Make merge decisions on open PRs #6, #7, and #8:**
  - **PR #6** (`antigravity/ui-polish-2` → `main`): UI/UX polish pass across landing, auth, and desktop/mobile dashboards
  - **PR #7** (`antigravity/charcoal-lime` → `main`): Charcoal + electric lime identity, `DESIGN.md` rules, and sidebar dashboard
  - **PR #8** (`fix/auth-signin` → `antigravity/charcoal-lime`): Fix Better Auth error mapping, sign-in session sync race, and password visibility toggles *(retarget to `main` if PR #7 is not merged)*
- [ ] **Refresh docs after PR #6/#7/#8 decisions (if merged):** Remove the "Pending merge (PR #8)" caveats from `README.md` and `docs/demo-walkthrough.md` once PR #8 is merged and deployed, and update any changed UI labels if PR #6 or PR #7 merges.
- [ ] **Add a `LICENSE` file:** Add an MIT `LICENSE` file at the repository root (currently absent; `README.md` notes it as pending).

### Live Verification, Video & Submission Form
- [ ] **Run final live end-to-end test after merge:** After final PR merges and approved deployment to <https://bridgelab.amplify.app>, execute the full [`docs/demo-walkthrough.md`](demo-walkthrough.md) flow with two fresh accounts (sign-up, sign-in, session creation + join code, task creation, progress + note save, presence indicator, help request triage, permission request → approve → read-only inspect → revoke, and audit log verification) with zero console/network errors.
- [ ] **Record and upload demo video:** Capture a concise, honest walkthrough of the live app showing Instructor + Participant side by side (no simulated remote desktop/terminal claims).
- [ ] **Complete and submit hackathon form fields before Jan 15, 2027:**
  - Project name: **BridgeLab**
  - Tagline: **Bridging the gap between learning and doing.**
  - Category / track: **Social Good**
  - Live application URL: `https://bridgelab.amplify.app`
  - Public GitHub repository URL: `https://github.com/samuelbukumni/bridgelab`
  - Demo video URL (once recorded)
  - Project description (problem, solution, consent-first design, honest MVP scope)
  - Architecture / AWS Amplify Gen 3 usage summary (managed PostgreSQL 17 + RLS + PostgREST + Better Auth + SPA hosting)
  - Screenshots of live application (after final UI merge decision)
  - AWS Agent Toolkit Amplify skill proof (once `docs/agent-toolkit-proof.txt` has successful install output)

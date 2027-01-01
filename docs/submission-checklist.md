# BridgeLab — Hackathon Submission Readiness Checklist

- **Event:** AWS Amplify Your Ideas Hackathon (Social Good)
- **Submission deadline:** **January 15, 2027, 11:59 PM PT**
- **Live URL:** <https://bridgelab.amplify.app>
- **Repository:** <https://github.com/samuelbukumni/bridgelab>
- **Budget / Platform constraint:** AWS Amplify Gen 3, keep at **$0** (free plan)
- **Baseline verified:** `main` at commit `db07f91` (as of January 1, 2027 — PRs #1–#11, #14 superseding #12, and #13 merged)

> **Verification Rule:** Items are marked `[x]` **only** when directly proven by committed files and git history on `main`. Anything requiring an owner decision, external tooling, live deployment/runtime verification, or unmerged PR action remains `[ ]` pending. Items requiring the repo owner's explicit call are tagged **`[OWNER DECISION]`**.

---

## 1. Completed & Proven on `main` (PRs #1–#11, #14, and #13 Merged)

- [x] **AWS Amplify Gen 3 project configuration committed** — [`amplify.jsonc`](../amplify.jsonc) defines `bridgelab`, SPA fallback (`/index.html`), build command (`npm ci`, `npm run build` → `dist`), and managed email/password Better Auth (`backend.auth.emailAndPassword.enabled: true`).
- [x] **PostgreSQL schema, RLS policies, and RPCs committed** — [`migrations/`](../migrations/) contains four migrations on `main`:
  - `20261228063000_create_bridgelab_tables_and_rls.sql` (8 `public` tables, `private` RLS helper functions, deny-by-default RLS, zero `anon` privileges, zero `USING (true)` policies)
  - `20261228063100_create_bridgelab_rpcs.sql` (8 `SECURITY DEFINER` RPCs with `SET search_path = ''` and SHA-256 join-code hashing)
  - `20261228080000_fix_upsert_grants_profiles_rls_and_progress_audit.sql` (PostgREST upsert grants, session-scoped profile visibility, and `progress.updated` audit trigger)
  - `20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` (Meet link, simulated practice terminal logs, help queue order RPC, and assistance notes; committed on `main`, not manually applied during the merge)
- [x] **Isolated Amplify Gen 3 auth and PostgREST data boundaries** — [`src/lib/auth.ts`](../src/lib/auth.ts) isolates `@aws-amplifygen3/auth-js` and [`src/lib/postgrest.ts`](../src/lib/postgrest.ts) isolates `@aws-amplifygen3/postgrest-js` with bearer JWT + `apikey` headers and typed domain modules (`sessions.ts`, `meet.ts`, `tasks.ts`, `help.ts`, `practiceTerminal.ts`, `permissions.ts`).
- [x] **Matte Charcoal + Electric Lime UI & `DESIGN.md` merged (PRs #6 & #7)** — [`DESIGN.md`](../DESIGN.md), [`docs/design-reference-lime.jpg`](design-reference-lime.jpg), `@fontsource-variable/inter`, persistent desktop sidebar, and 375px mobile navigation across landing, auth, Instructor, and Participant dashboards.
- [x] **Auth sign-in UX fixes & password visibility toggles merged (PR #8)** — Normalized Better Auth error mapping (`UPPER_SNAKE_CASE` + lowercase), plain-language callouts with inline **Create account** / **Sign in** links, hardened session-store sync + 20s timeout, and accessible show/hide password toggles on `/sign-in` and `/sign-up`.
- [x] **Submission-readiness documentation merged (PR #9 & PR #13)** — [`README.md`](../README.md), [`docs/demo-walkthrough.md`](demo-walkthrough.md), and [`docs/submission-checklist.md`](submission-checklist.md).
- [x] **Post-merge static verification & hardening merged (PR #10)** — [`docs/verification-2026-12-30.md`](verification-2026-12-30.md) plus auth copy/code fixes, chronological `compareIsoDesc` note sorting, and accurate `"Visible to your session instructor"` disclosure copy.
- [x] **Accessible motion polish pass merged (PR #11)** — Electric-lime primary CTA perimeter edge-glow, shrinking-gap staggered row entrances (`src/lib/motion.ts`), animated ring-to-checkbox task completion (`TaskCompletionRing`), odometer KPI counters (`OdometerCount`), smooth icon swaps (`IconSwap`), and full `prefers-reduced-motion: reduce` support.
- [x] **Modular `WorkspaceProvider` boundary & honest scope** — [`src/workspace/`](../src/workspace/) isolates `WorkspaceProviderAdapter` (`READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER`) and discloses `Real remote desktop / remote shell: not yet connected` (hosted participant terminal/workspace stepped down for the hackathon to stay at **$0**; no faked remote desktop, real terminal, or live workspace control).
- [x] **Secrets hygiene guardrails & `.gitignore` protections** — [`AGENTS.md`](../AGENTS.md) and [`.gitignore`](../.gitignore) exclude `.secrets/`, `/amplify.local.json`, and `*.local`.

---

## 2. Dated Action Plan: Dec 31, 2026 → Jan 15, 2027 (11:59 PM PT)

### Phase A — Dec 31, 2026 to Jan 3, 2027: Deployment Verification & Repo Hygiene

- [x] **Merge docs refresh PR (`docs/submission-refresh-2026-12-31` → `main`):** Merged via PR #13 (`db07f91`).
- [x] **Merge the Meet/practice-terminal work:** PR #12 was superseded by PR #14 after resolving conflicts with `main` motion polish, and PR #14 merged as `6e596b4`. PR #12 was closed as superseded; its branch is retained.
- [ ] **Verify deployment and migration status on live backend (human required):** Confirm the normal Amplify deployment from `main` applied `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql` (required because `src/lib/sessions.ts` selects `meet_url` and `src/lib/tasks.ts` selects `check_command`), run `aws amplifygen3 db lint --schema public,private --fail-on error`, and verify RLS on `practice_terminal_logs` and `assistance_notes` before describing the new flows as live.
- [ ] **`[OWNER DECISION]` Add an MIT `LICENSE` file at repository root** (currently absent; `README.md` notes it as pending).
- [ ] **`[OWNER DECISION]` Decide on optional defense-in-depth hardening from [`docs/verification-2026-12-30.md`](verification-2026-12-30.md) Section 4** (column-level `SELECT` excluding `join_code_hash`, revoking direct DML on `permission_grants`, moving `claimHelpRequest` to an audited RPC) — implement in a small migration PR now or defer post-hackathon.

### Phase B — Jan 4 to Jan 8, 2027: Official Amplify Skill Proof & Live End-to-End Verification

- [ ] **Complete one successful official AWS Agent Toolkit Amplify skill install:** Run `aws agent-toolkit add-skill --skill-name aws-amplify` on a machine with a supported AI coding agent (e.g., Kiro, Claude Code, or Cursor) and append the successful command output to [`docs/agent-toolkit-proof.txt`](agent-toolkit-proof.txt) (replacing the current failed-attempt TODO).
- [ ] **Run `aws amplifygen3 db lint` and negative RLS/auth tests:** Execute `aws amplifygen3 db lint --schema public,private --fail-on error` and run the negative test cases in [`docs/verification-2026-12-30.md`](verification-2026-12-30.md) Section 5 and [`docs/verification-2027-01-01.md`](verification-2027-01-01.md) Section 4 against a local (`aws amplifygen3 local run`) or preview backend (never run destructive/negative probes against production).
- [ ] **Run live end-to-end demo verification on <https://bridgelab.amplify.app> with test accounts:** After final code freeze and verified deploy/migration, run the full [`docs/demo-walkthrough.md`](demo-walkthrough.md) flow in two isolated browser windows (Instructor + Participant test accounts; never commit credentials or real user data):
  - Sign-up, sign-in, show/hide password toggles, and plain-language auth error callouts (wrong password / duplicate email)
  - Session creation (with optional Google Meet external link) + one-time `XXXX-XXXX` join code copy + participant join
  - Task publishing (including optional `check_command`) + participant ring-to-checkbox completion + simulated practice terminal auto-check + note save + presence heartbeat (`Active`)
  - Instructor **Participant Progress** (`Latest note`, expandable **Steps** drawer) and **Help Queue** FIFO triage (`open` → `claimed` → `resolved`) + instructor assistance notes
  - Consent loop: **Request access** → **Approve for 15 min** → **Inspect view** (read-only snapshot + simulated practice terminal log + `Real remote desktop / remote shell: not yet connected`) → **Revoke access** → **Grant inactive** + **Audit** log verification
  - Desktop (1440px) and mobile (375px) layout checks + `prefers-reduced-motion` spot check + zero console/network errors
- [ ] **Verify $0 AWS Amplify Gen 3 cost status:** Confirm hosting and managed backend remain on the free plan with $0 spend in the AWS billing/Amplify console.

### Phase C — Jan 9 to Jan 12, 2027: Demo Video, Screenshots & Walkthrough Prep

- [ ] **Freeze production code & capture final screenshots** of the live charcoal + electric lime UI on <https://bridgelab.amplify.app> (Landing, Instructor Home/Progress, Participant Tasks + Consent Banner, Read-only Assistance View, Audit Log, and 375px mobile).
- [ ] **Record, review, and upload demo video:** Follow [`docs/demo-walkthrough.md`](demo-walkthrough.md) side by side (Instructor + Participant), showing real Amplify Gen 3 auth, PostgreSQL RLS, 15-minute revocable read-only consent, and immutable audit logging — with honest framing (no faked remote desktop/terminal/live workspace control; clearly note that hosted participant terminals were stepped down to stay at $0).
- [ ] **Dry-run the judge self-evaluation path:** Confirm a first-time visitor at <https://bridgelab.amplify.app> can sign up and test the full workflow smoothly with no paused-backend errors.

### Phase D — Jan 13 to Jan 15, 2027 (Hard Deadline: Jan 15, 2027, 11:59 PM PT): Final Submission

- [ ] **Final pre-submission check (Jan 14–15, 2027):** Verify <https://bridgelab.amplify.app> is awake and healthy, `npm run lint` and `npm run build` pass on `main`, and the public repo contains zero secrets, tokens, passwords, or real user data.
- [ ] **`[OWNER DECISION]` Complete final review and submit hackathon entry before Jan 15, 2027, 11:59 PM PT:**
  - Project name: **BridgeLab**
  - Tagline: **Bridging the gap between learning and doing.**
  - Category / track: **Social Good**
  - Live application URL: `https://bridgelab.amplify.app`
  - Public GitHub repository URL: `https://github.com/samuelbukumni/bridgelab`
  - Demo video URL
  - Project description (problem, consent-first assistance solution, honest MVP scope, and $0 roadmap rationale)
  - AWS Amplify Gen 3 architecture summary (managed PostgreSQL 17 + deny-by-default RLS + `SECURITY DEFINER` RPCs + PostgREST + Better Auth + SPA hosting)
  - Final screenshots of live application
  - AWS Agent Toolkit Amplify skill proof ([`docs/agent-toolkit-proof.txt`](agent-toolkit-proof.txt) with successful `add-skill` output)

---

## 3. Backend Keep-Awake / Resume Schedule (Through Late February 2027)

> **Critical operational requirement:** AWS Amplify Gen 3 free-plan backends pause automatically after **7 idle days** and **will not auto-wake during judging**. Keep the backend awake (or resume it in the Amplify console if paused) at intervals of **no more than 5 days** from now through late February 2027 so judges never hit a paused backend at <https://bridgelab.amplify.app>.

On each scheduled date below, open <https://bridgelab.amplify.app>, verify auth + a PostgREST query succeed (or resume the backend in AWS Amplify Console if idle-paused), and check off the date:

- [ ] **Dec 31, 2026** — Baseline ping / confirm backend awake
- [ ] **Jan 5, 2027** *(+5 days)* — Keep-awake ping / resume check
- [ ] **Jan 10, 2027** *(+5 days)* — Keep-awake ping / resume check
- [ ] **Jan 14, 2027** *(+4 days)* — Pre-submission keep-awake check
- [ ] **Jan 15, 2027** *(+1 day — Submission deadline: 11:59 PM PT)* — Submission-day live verification ping
- [ ] **Jan 20, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Jan 25, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Jan 30, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 4, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 9, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 14, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 19, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 24, 2027** *(+5 days)* — Judging-window keep-awake ping / resume check
- [ ] **Feb 28, 2027** *(+4 days)* — Late-February judging-window keep-awake ping / resume check

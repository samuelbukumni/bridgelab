# BridgeLab — Agent Guidelines

BridgeLab is an open-source collaborative technical learning platform built for the AWS Amplify Your Ideas hackathon (Social Good).
Tagline: **"Bridging the gap between learning and doing."**

Instructors run live sessions, distribute tasks, track participant progress, and request revocable permission to assist in a participant's workspace — without interrupting the rest of the class.

## Hard Rules

1. **AWS Amplify Gen 3 only (`amplify.jsonc` at repo root).**
   - Never use Amplify Gen 2, `npx ampx`, Amazon Cognito, AWS AppSync, or Amazon DynamoDB.
   - Use the installed Gen 3 SDKs (`@aws-amplifygen3/auth-js`, `@aws-amplifygen3/backend-client-js`, `@aws-amplifygen3/postgrest-js`, `@aws-amplifygen3/db-js`) and SQL migrations with PostgreSQL RLS.
2. **Security & secrets hygiene.**
   - Never commit `.secrets/`, `amplify.local.json`, AWS credentials, or any secret.
   - Never disable PostgreSQL Row-Level Security (RLS).
   - Never use `USING (true)` policies on private data.
3. **No faked functionality.**
   - No pretend remote desktop, fake terminal, simulated live workspace control, or fabricated backend responses.
   - If a feature is not wired to the real backend yet, label it clearly in the UI as **not yet connected**.
4. **Branch & PR workflow; no unsolicited deploys.**
   - Always work on a feature branch and open a pull request against `main`.
   - Never push directly to `main`.
   - Never deploy anything (`aws amplifygen3 deploy`, etc.).
5. **Modular workspace boundary.**
   - Keep the workspace system modular and separate from the core app behind a `WorkspaceProvider`-style boundary (`src/workspace/`) so real workspace environments can plug in later without refactoring core session/auth/task flows.
6. **Design system compliance.** Read `DESIGN.md` at the repo root before any UI work.

## Tech Stack

- **Frontend:** React 19 + TypeScript + Vite (vanilla CSS design tokens; no extra UI framework required)
- **Backend:** AWS Amplify Gen 3
  - Managed PostgreSQL database with SQL migrations and Row-Level Security (RLS)
  - PostgREST-compatible Data API (`@aws-amplifygen3/backend-client-js` / `@aws-amplifygen3/postgrest-js`)
  - Managed email/password authentication via Better Auth (`@aws-amplifygen3/auth-js`)
- **Live updates:** Polling instead of realtime (no WebSockets or realtime subscriptions in the MVP)
- **Lint & build:** `oxlint` (`npm run lint`), `tsc -b && vite build` (`npm run build`)

## MVP Scope

- **Authentication:** Email/password sign-up, sign-in, sign-out, and session management via `@aws-amplifygen3/auth-js`
- **Sessions with join codes:** Instructors create/manage live sessions; participants join using a join code
- **Tasks:** Instructors create and distribute structured tasks within a session
- **Progress tracking:** Participants update task progress; instructors view class progress via polling
- **Presence heartbeat:** Lightweight polling-based presence indicator showing active participants
- **Help requests:** Participants signal when stuck; instructors see queued help requests
- **Revocable workspace permissions & audit log:** Instructor requests permission -> participant approves -> scoped read-only assistance view -> participant or instructor revokes -> every state transition recorded in an audit log

## Out of Scope (Do Not Build or Fake in MVP)

- Remote desktop streaming or screen control
- Embedded or remote terminal access
- Real-time collaborative co-editing
- Remote code execution or sandboxed runners
- Payments, subscriptions, or billing

## Architecture Boundaries

- **Auth (`src/lib/auth.ts`):** All `@aws-amplifygen3/auth-js` client initialization and calls live here. Reads public client config from `VITE_AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_URL` and `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY` / `AMPLIFY_BACKEND_PUBLISHABLE_KEY`. Never scatter raw SDK calls across UI components.
- **Workspace (`src/workspace/`):** Defines the `WorkspaceProvider` contract (`types.ts`) and an honest placeholder implementation (`PlaceholderWorkspaceProvider.tsx`). Core dashboards interact only with this boundary so future live workspace providers can plug in cleanly.

## Development Commands

```bash
npm ci           # install dependencies cleanly
npm run dev      # start Vite dev server
npm run build    # type-check (tsc -b) and build production bundle
npm run lint     # run oxlint
```

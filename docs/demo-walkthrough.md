# BridgeLab Live Demo Walkthrough

This step-by-step script walks through BridgeLab's real, implemented features on `main` at <https://bridgelab.amplify.app>.

**Scope note:** Every step below uses only flows that exist on `main`. BridgeLab does **not** include remote desktop streaming, an embedded terminal, live co-editing, or remote code execution; approved permissions open a timed (15-minute), read-only view of the participant's task statuses, notes, and help requests.

**Pending PR note:** Open PRs #6, #7, and #8 are not merged. Any auth UX behavior that depends on unmerged **PR #8** (`fix/auth-signin`) is explicitly labeled **Pending merge (PR #8)** below.

---

## Setup (Two Browser Sessions)

1. Open two isolated browser windows so the instructor and participant stay signed in at the same time:
   - **Window A (Instructor):** Regular browser window at <https://bridgelab.amplify.app>
   - **Window B (Participant):** Incognito / Private browser window at <https://bridgelab.amplify.app>
2. Use two separate email addresses when creating accounts (one for the instructor, one for the participant). Passwords must be at least **8 characters**.

> **Pending merge (PR #8) — Auth error messages, password toggles, and sign-in session sync:**
> - On `main`, the `/sign-in` and `/sign-up` forms do **not** have show/hide password toggles.
> - On `main`, backend auth failures (such as a wrong password, unregistered email, or duplicate sign-up email) show the generic message `"Authentication could not be completed. Please try again."` without an inline **Create account** / **Sign in** action button. Specific Better Auth error messages, inline callout links, and password visibility toggles are **pending merge (PR #8)**.
> - On `main`, a rare mount-time session-store refetch race can cause a valid sign-in not to redirect immediately. If `/sign-in` does not advance after entering valid credentials, submit once more or refresh the page. Hardened session-store synchronization is **pending merge (PR #8)**.

---

## Step 1 — Instructor Signs Up (or Signs In)

1. In **Window A**, open <https://bridgelab.amplify.app> and click **Create free session** (goes to `/sign-up`), or click **Sign in** (`/sign-in`) if you already have an account.
2. If creating a new account on `/sign-up`:
   - Fill **Your name** (e.g., `Instructor Demo`), **Email**, **Password** (8+ characters), and **Confirm password**.
   - Click **Create account**.
3. You are redirected into `/app` and then `/app/instructor` (confirmed by **Instructor** selected under **Perspective** in the left sidebar and your display name in the top-right chip).

*Optional negative auth test (Pending merge — PR #8):* Verifying distinct error callouts for invalid credentials, duplicate emails, or toggling password visibility on `/sign-in` and `/sign-up` **depends on unmerged PR #8 (pending merge)** and should not be tested against `main`.

---

## Step 2 — Instructor Creates a Live Session

1. In **Window A** (`/app/instructor`), use the **Create a live session** form (if you already have prior sessions, click **New session** in the top-right to open the form).
2. Enter a **Session title** (e.g., `Intro to Web APIs Workshop`) and an optional **Description** (e.g., `Hands-on lab with guided checkpoints`).
3. Click **Create session & join code**.
4. Confirm:
   - A highlighted banner labeled **One-time join code · shown once** appears with an 8-character code in `XXXX-XXXX` format.
   - Click **Copy join code** (keep this banner visible until the participant joins; PostgreSQL stores only the SHA-256 hash of the code, so dismissing the banner clears the plaintext code permanently).
   - The session appears in the left sidebar under **Hosted (1)** with status `active` and an 8-hour expiry timestamp.

---

## Step 3 — Instructor Publishes Tasks

1. Still in **Window A** under the **Progress** tab, locate the **Session tasks** panel on the right.
2. Under **Add a task**, enter:
   - Title: `Set up local environment`
   - Instructions (optional): `Clone the starter repo and verify dependencies install cleanly.`
   - Click **Publish task**.
3. Add a second task so progress states are easy to compare:
   - Title: `Run the API health check`
   - Instructions (optional): `Send a request to the endpoint and note any error message if blocked.`
   - Click **Publish task**.
4. Confirm both tasks appear in order (`Step 01`, `Step 02`) and the **Tasks** KPI card updates to `2`.

---

## Step 4 — Participant Signs Up (or Signs In) and Joins via Code

1. In **Window B** (Incognito/Private), open <https://bridgelab.amplify.app>.
2. Click **I have a join code** (navigates to `/sign-in?next=%2Fapp%2Fparticipant`), then click **Create free account** (preserves `?next=%2Fapp%2Fparticipant`) unless you already have a participant account.
3. Fill **Your name** (e.g., `Learner Demo`), a second **Email**, **Password** (8+ characters), and **Confirm password**, then click **Create account**.
4. Confirm you land on `/app/participant` (if you land on `/app/instructor`, click **Participant** under **Perspective** in the left sidebar).
5. In the **Enter a join code** panel, paste or type the instructor's `XXXX-XXXX` code (case-insensitive) and click **Join session**.
6. Confirm:
   - A success callout confirms you joined the session as `participant`.
   - The session appears under **Joined (1)** in the sidebar.
   - The **Assigned tasks (2)** checklist displays `Step 01` and `Step 02`.
   - The top-right presence badge switches from `Connecting…` to `Active just now` (the participant client sends a `heartbeat` RPC every 15 seconds).

---

## Step 5 — Participant Updates Task Progress, Adds a Note, and Requests Help

1. In **Window B** under **Assigned tasks**:
   - On **Step 01** (`Set up local environment`), click **Done**. Confirm the button highlights and a `Saved HH:MM:SS` timestamp appears.
   - On **Step 02** (`Run the API health check`), click **Stuck**.
   - In the note input for **Step 02**, type a brief progress note (for example: `Getting HTTP 401 when calling the endpoint without an auth header`) and click **Save note**.
2. In the **Ask instructor for help** panel on the right:
   - Select `Step 2: Run the API health check` in **Related step**.
   - Enter a short message under **What is blocking you?** (for example: `Not sure where to attach the bearer token for Step 2.`).
   - Click **Send help request**.
3. Confirm the request appears under **My help requests (1)** with status `open`.

---

## Step 6 — Instructor Views Live Progress, Notes, and Help Queue

1. Switch to **Window A** (dashboards auto-refresh every **4 seconds**; you can also click **Refresh**).
2. In the **Progress** tab under **Class progress & presence**, confirm:
   - **Participants** KPI shows `1` (`1 active now`).
   - The participant appears by display name (`Learner Demo`), not a raw user ID, with an `Active` indicator and relative last-seen age.
   - Their completion ring shows `1/2` with a `1 stuck` badge.
   - Inline under the participant row, `Step 01` shows `Done`, `Step 02` shows `Stuck`, and the participant's saved note text is displayed beneath `Step 02`.
3. Click the **Help** tab (badge shows `1`):
   - Confirm the participant's help request appears with their display name, linked task badge (`Run the API health check`), status `open`, and message text.
   - Click **Claim** to mark the request `claimed` (optional triage step).

---

## Step 7 — Consent Loop: Request → Approve → Read-Only View → Revoke → Audit Log

### 7a. Instructor requests read-only permission
1. In **Window A**, click **Request read-only** next to the participant on the **Progress** tab (or click **Request read-only access** on their card in the **Help** tab).
2. Confirm:
   - A success callout reports that `read_only` access was requested and is awaiting participant approval.
   - The participant's control updates to **Awaiting approval** (or **Permission pending** in the Help tab).
   - No participant snapshot opens yet — the instructor cannot self-approve.

### 7b. Participant approves (15-minute window)
1. Switch to **Window B** (wait up to 4 seconds or click **Refresh**).
2. Confirm a highlighted **Permission requested** banner appears near the top:
   - `<Instructor Name> asked for a read-only look` with badge `Read-only · 15 min`.
   - The text states explicitly that approval grants 15 minutes of read-only access to task statuses, notes, and help messages, with no remote desktop or terminal access.
3. Click **Approve (15 min)** *(if you want to demonstrate denial first, click **Decline request** and have the instructor send a fresh request)*.
4. Confirm the banner changes to **Read-only access active** with a live `mm:ss` countdown (starting near `15:00`) and a **Revoke access now** button. The **Permission history** table at the bottom also records the `approved` grant.

### 7c. Instructor inspects the scoped read-only assistance view
1. Switch to **Window A** (wait up to 4 seconds or click **Refresh**).
2. Confirm:
   - The **Active Grants** KPI card shows `1` with the live countdown.
   - The participant row displays **Inspect (mm:ss)**.
   - Scroll to the **Workspace Provider Boundary** panel at the bottom (or click **Inspect (mm:ss)** to scroll directly to it).
   - Confirm the **Scoped read-only assistance view** displays:
     - Participant name and live `mm:ss left` countdown
     - Ordered task statuses and saved notes (`Step 01`, `Step 02`)
     - Participant help context
     - Explicit status badge `External runtime: not connected` (confirming no remote desktop, terminal, or code editing exists)

### 7d. Participant revokes access immediately
1. Switch to **Window B** and click **Revoke access now** in the active-grant banner (or **Revoke** in the **Permission history** table).
2. Confirm:
   - A success callout reports that the grant was revoked immediately and logged.
   - The active-grant banner disappears and **Permission history** updates the grant's status to `revoked`.

### 7e. Instructor verifies immediate cutoff and immutable audit log
1. Switch to **Window A** (wait up to 4 seconds or click **Refresh**).
2. Confirm:
   - **Active Grants** returns to `0`.
   - If the read-only assistance panel was open, it now shows **Grant inactive / expired** with a warning that a fresh participant-approved grant is required.
3. Click the **Permissions** tab:
   - **Permission grants** lists the grant with status `revoked`.
   - **Session audit log** lists the server-recorded, append-only history for the session, including:
     - `session.created`
     - `session.joined`
     - `progress.updated`
     - `help.requested`
     - `permission.requested`
     - `permission.approved`
     - `permission.revoked`

---

## Step 8 — Optional Cleanup

1. In **Window A**, open the **Help** tab and click **Mark resolved** on the help request (appends `help.resolved` to the audit log).
2. Click **End session** in the top-right header to transition the session to `ended` (new join attempts with the code are now rejected).
3. Click **Sign out** in both windows when finished.

---

## Summary of Flows Not Yet on `main` (Pending Merge)

- **PR #8 (`fix/auth-signin`, stacked on PR #7) — Pending merge:** Distinct Better Auth error messages (`INVALID_EMAIL_OR_PASSWORD`, duplicate email, rate limit, timeout), inline **Create account** / **Sign in** buttons inside error callouts, mount-time sign-in session-store sync fix, and password show/hide toggles on `/sign-in` and `/sign-up`.
- **PR #6 (`antigravity/ui-polish-2`) and PR #7 (`antigravity/charcoal-lime`) — Pending merge:** Visual/layout redesign branches awaiting review; `main` currently runs the warm charcoal and amber UI from PR #5.

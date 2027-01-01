# BridgeLab Live Demo Walkthrough

This step-by-step script walks through BridgeLab's real, implemented features on `main` at <https://bridgelab.amplify.app>.

**Scope note:** Every step below uses only flows that exist on `main`. BridgeLab does **not** include remote desktop streaming, a real embedded terminal, live co-editing, or remote code execution; approved permissions open a timed (15-minute), read-only view of the participant's task statuses, saved notes, and help messages.

**Branch status (Updated Jan 1, 2027):** PRs #6–#11 are merged on `main`, and the Google Meet link, simulated practice terminal, help queue ordering, and assistance notes from PR #12 were merged via PR #14 (`6e596b4`) after resolving conflicts with the motion polish pass. Live deployment and migration verification are still required before testing those newer flows on the live URL.

---

## Setup (Two Browser Sessions)

1. Open two isolated browser windows so the instructor and participant stay signed in at the same time:
   - **Window A (Instructor):** Regular browser window at <https://bridgelab.amplify.app>
   - **Window B (Participant):** Incognito / Private browser window at <https://bridgelab.amplify.app>
2. Use two separate email addresses when creating accounts (one for the instructor, one for the participant). Passwords must be at least **8 characters**.
3. Both `/sign-in` and `/sign-up` include accessible **show/hide password toggles** and specific, plain-language Better Auth error messages (with inline **Create account** / **Sign in** action links when appropriate).

---

## Step 1 — Instructor Signs Up (or Signs In)

1. In **Window A**, open <https://bridgelab.amplify.app> and click **Start a free session** (goes to `/sign-up`), or click **Sign in** (`/sign-in`) if you already have an account.
2. If creating a new account on `/sign-up`:
   - Fill **Full name** (e.g., `Instructor Demo`), **Email address**, **Password** (8+ characters), and **Confirm password** (optionally test the show/hide password eye toggles on both fields).
   - Click **Create free account**.
3. You are redirected into `/app` and then `/app/instructor` (confirmed by **Instructor** selected in the left sidebar perspective switcher and your display name in the top-right profile chip).

*Optional negative auth check (live on `main`):* Before signing in with a valid account, you can verify on `/sign-in` that submitting an unregistered email or wrong password renders a specific plain-language error callout with an inline **Create account** link (and on `/sign-up`, submitting an already-registered email renders an inline **Sign in** link), and that toggling password visibility works cleanly via mouse or keyboard without submitting the form.

---

## Step 2 — Instructor Creates a Live Session

1. In **Window A** (`/app/instructor`), click **Start a Session** in the greeting banner (or navigate to **Sessions** in the left sidebar).
2. In the **Start a live session** form, enter a **Session title** (e.g., `Intro to Web APIs Workshop`) and an optional **Description** (e.g., `Hands-on lab with guided checkpoints`).
3. Click **Create session & join code**.
4. Confirm:
   - A highlighted banner labeled **One-time join code · shown once** appears with an 8-character code in `XXXX-XXXX` format.
   - Click **Copy code** (the icon swaps briefly to a checkmark; keep this banner visible until the participant joins, because PostgreSQL stores only the SHA-256 hash of the code and dismissing the banner clears the plaintext code permanently).
   - The session appears under **Active workshops** in the left sidebar and in **Your Sessions** on **Home** with a `Live` badge and an 8-hour expiry window.

---

## Step 3 — Instructor Publishes Tasks

1. In **Window A**, open **Sessions** in the left sidebar (or click **Manage tasks** on **Home**).
2. Under **Tasks for `<Session Title>`**, enter the first task:
   - **Task title:** `Set up local environment`
   - **Instructions (Optional):** `Clone the starter repo and verify dependencies install cleanly.`
   - Click **Publish task**.
3. Add a second task so progress states are easy to compare:
   - **Task title:** `Run the API health check`
   - **Instructions (Optional):** `Send a request to the endpoint and note any error message if blocked.`
   - Click **Publish task**.
4. Confirm both tasks appear in order (`01`, `02`) and the task count updates to `(2)`.

---

## Step 4 — Participant Signs Up (or Signs In) and Joins via Code

1. In **Window B** (Incognito/Private), open <https://bridgelab.amplify.app>.
2. Click **Join with a code** (navigates to `/sign-in?next=%2Fapp%2Fparticipant`), then click **Create free account** (preserves `?next=%2Fapp%2Fparticipant`) unless you already have a participant account.
3. Fill **Full name** (e.g., `Learner Demo`), a second **Email address**, **Password** (8+ characters), and **Confirm password**, then click **Create free account**.
4. Confirm you land on `/app/participant` (if you land on `/app/instructor`, switch to **Participant** in the left sidebar).
5. In the **Join a Live Session** panel on **Home** (or **Enter a join code** under **Sessions**), paste or type the instructor's `XXXX-XXXX` code (case-insensitive) and click **Join Session**.
6. Confirm:
   - A success callout confirms you joined the session.
   - The session appears under **Joined workshops** in the left sidebar and **Your Sessions** on **Home**.
   - Click **Open Tasks** (or **Tasks** in the left sidebar) and confirm **Checklist (`0/2`)** displays steps `01` and `02`.
   - The presence badge in the top-right header switches from `Connecting…` to `Active just now` (the participant client sends a `heartbeat` RPC every 15 seconds).

---

## Step 5 — Participant Updates Task Progress, Adds a Note, and Requests Help

1. In **Window B** under **Tasks**:
   - On step **01** (`Set up local environment`), click the circular ring-to-checkbox button (or select step `01` and click **Done** under **Step status**). Confirm the ring animates to a checked state, the checklist counter rolls to `1/2` (`50%`), and a `Saved HH:MM:SS` timestamp appears.
   - Click step **02** (`Run the API health check`) to open it in the **Selected Task** editor on the right, then click **Stuck**.
   - Under **Notes & code snippet** (labeled `Visible to your session instructor`), type a brief progress note (for example: `Getting HTTP 401 when calling the endpoint without an auth header`) and click **Save note**.
2. Click **Ask about this step** inside the task editor (or **Request Help** / **Help Queue** in the left sidebar):
   - Confirm **Related step** is set to `Step 2: Run the API health check`.
   - Enter a short message under **What is blocking you?** (for example: `Not sure where to attach the bearer token for Step 2.`).
   - Click **Send Help Request**.
3. Confirm the request appears under **Your requests (1)** with status `open`.

---

## Step 6 — Instructor Views Live Progress, Notes, and Help Queue

1. Switch to **Window A** (**Home** — dashboards auto-refresh every **4 seconds**, and you can also click **Refresh**).
2. Review the KPI strip (animated odometer counters):
   - **Hosted Sessions**, **Active Participants** (`1`, `1 joined in selected`), **Open Help Queue** (`1`), and **Active Permissions** (`0`).
3. Under **Participant Progress**, confirm:
   - The participant appears by display name (`Learner Demo`), not a raw user ID, with an `Active` indicator and relative last-seen age.
   - Their progress bar shows `1/2` with a `1 stuck` status badge.
   - The **Latest note** column displays the participant's saved note (preferring the most recently updated `stuck` note).
   - Click **Steps** on the participant row to expand every task's status (`Done`, `Stuck`), timestamp, and full saved note.
4. Click **Help Queue** in the left sidebar (badge shows `1`):
   - Confirm the participant's help request appears with their display name, linked task badge (`Run the API health check`), status `open`, and message text.
   - Click **Claim** to mark the request `claimed` (optional triage step).

---

## Step 7 — Consent Loop: Request → Approve → Read-Only View → Revoke → Audit Log

### 7a. Instructor requests read-only permission
1. In **Window A**, click **Request access** next to the participant in **Participant Progress** on **Home** (or click **Request read-only** on their card in **Help Queue**).
2. Confirm:
   - A success callout reports that read-only access was requested and is awaiting participant approval.
   - The participant's access control updates to **Pending** on **Home** (or **Permission pending** in **Help Queue**).
   - No read-only assistance view opens yet — the instructor cannot self-approve.

### 7b. Participant approves (15-minute window)
1. Switch to **Window B** (wait up to 4 seconds or click **Refresh**).
2. Confirm a highlighted **Permission requested** panel appears near the top:
   - `<Instructor Name> asked for read-only access` with badge `Read-only · 15 min`.
   - The copy states explicitly that approval lets the instructor view task statuses, notes, and help messages for 15 minutes, with no screen or terminal access and instant revocation anytime.
3. Click **Approve for 15 min** *(if you want to demonstrate denial first, click **Decline** and have the instructor send a fresh request)*.
4. Confirm the banner changes to **`<Instructor Name>` has read-only access** with a live `mm:ss left` countdown (starting near `15:00`) and a red **Revoke access** button. Opening **Audit** in the sidebar also shows the `approved` grant under **Permission History**.

### 7c. Instructor inspects the scoped read-only assistance view
1. Switch to **Window A** (wait up to 4 seconds or click **Refresh**).
2. Confirm:
   - The **Active Permissions** KPI updates to `1` with the live countdown.
   - A top banner displays **Read-only access active · `Learner Demo`** with an **Inspect view** button (and the participant row on **Home** displays **Inspect `mm:ss`**).
   - Click **Inspect view** (or **Inspect `mm:ss`**) to open the **Read-only assistance view** (`WorkspaceBoundaryPanel`).
   - Confirm it displays:
     - Participant name and live `mm:ss left` countdown
     - Ordered task statuses (`01`, `02`), timestamps, and saved notes
     - Participant help messages
   - Expand the **Workspace sharing** disclosure panel below to confirm the explicit badges `Read-only snapshots & simulated practice log connected` and `Real remote desktop / remote shell: not yet connected` (confirming no remote desktop, real terminal, or code execution exists).

### 7d. Participant revokes access immediately
1. Switch to **Window B** and click **Revoke access** in the active-grant banner (or under **Audit** → **Permission History**).
2. Confirm:
   - A success callout reports that the grant was revoked immediately and logged.
   - The active-grant banner disappears and **Permission History** under **Audit** updates the grant's status to `revoked`.

### 7e. Instructor verifies immediate cutoff and immutable audit log
1. Switch to **Window A** (wait up to 4 seconds or click **Refresh**).
2. Confirm:
   - **Active Permissions** returns to `0`.
   - If the **Read-only assistance view** was open, it now shows **Grant inactive** with a warning that the grant has expired or been revoked and a fresh participant-approved grant is required.
3. Click **Audit** (`Permissions & Audit Log`) in the left sidebar:
   - **Permission Grants** lists the grant with status `revoked`.
   - **Session Audit Log** lists the server-recorded, append-only history for the session, including:
     - `session.created`
     - `session.joined`
     - `progress.updated`
     - `help.requested`
     - `permission.requested`
     - `permission.approved`
     - `permission.revoked`

---

## Step 8 — Optional Cleanup

1. In **Window A**, open **Help Queue** and click **Mark resolved** on the help request (appends `help.resolved` to the audit log).
2. Click **End Session** in the header/progress bar to transition the session to `ended` (new join attempts with the code are now rejected).
3. Click **Sign out** in the top-right bar (or mobile menu drawer) in both windows when finished.

---

## Newly Merged Flows (Verify Deployment First)

- **PR #14 (merged, superseding PR #12):** Adds a Google Meet session link button, a **browser-only simulated practice terminal** (clearly labeled `Simulated · Not a real shell` — not a real shell or remote execution environment) with task auto-check, FIFO help queue ordering (`#1`, `#2`), and instructor assistance notes, plus migration `migrations/20261231080000_add_meet_link_practice_terminal_and_assistance_notes.sql`. The migration was not manually applied during the merge; verify the normal Amplify deployment applied it before testing or describing these flows as live.

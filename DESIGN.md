---
name: BridgeLab
version: "2.0"
theme: dark
reference: docs/design-reference-lime.jpg
colors:
  bg: "#0E0F11"
  surface: "#17191D"
  surface-2: "#1E2126"
  inset: "#121417"
  text: "#F4F4F0"
  text-secondary: "#D4D6D2"
  muted: "#9BA1A6"
  accent: "#C6F135"
  accent-hover: "#D4F755"
  accent-ink: "#0E0F11"
  accent-soft: "rgba(198, 241, 53, 0.12)"
  accent-border: "rgba(198, 241, 53, 0.28)"
  danger: "#E5484D"
  danger-hover: "#F05A5F"
  danger-ink: "#FFFFFF"
  danger-soft: "rgba(229, 72, 77, 0.12)"
  danger-border: "rgba(229, 72, 77, 0.30)"
  border-subtle: "rgba(255, 255, 255, 0.07)"
  border-default: "rgba(255, 255, 255, 0.11)"
  border-strong: "rgba(255, 255, 255, 0.18)"
typography:
  font-sans: "'Inter Variable', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  font-mono: "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace"
  display: { size: "clamp(2.25rem, 4.8vw, 3.75rem)", weight: 600, lineHeight: 1.06, letterSpacing: "-0.035em" }
  h1: { size: "1.75rem", weight: 600, lineHeight: 1.2, letterSpacing: "-0.025em" }
  h2: { size: "1.125rem", weight: 600, lineHeight: 1.3, letterSpacing: "-0.015em" }
  h3: { size: "0.9375rem", weight: 600, lineHeight: 1.35, letterSpacing: "-0.01em" }
  body: { size: "1rem", weight: 400, lineHeight: 1.6 }
  body-sm: { size: "0.875rem", weight: 400, lineHeight: 1.5 }
  label: { size: "0.8125rem", weight: 500, lineHeight: 1.4 }
  caption: { size: "0.75rem", weight: 500, lineHeight: 1.35 }
spacing:
  unit: "4px"
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96]
  sidebar-width: "240px"
  container-max: "1200px"
radius:
  xs: "6px"
  sm: "8px"
  md: "10px"
  card: "14px"
  pill: "999px"
breakpoints:
  mobile: "375px"
  sm: "640px"
  md: "768px"
  lg: "1024px"
  xl: "1440px"
motion:
  ease-out: "cubic-bezier(0.2, 0.8, 0.2, 1)"
  fast: "150ms"
  base: "220ms"
---

# BridgeLab Design System (`DESIGN.md`)

**Tagline:** *"Bridging the gap between learning and doing."*
**Visual Direction:** Matte Charcoal + Electric Lime.
**Visual Reference:** [`docs/design-reference-lime.jpg`](docs/design-reference-lime.jpg)

---

## 1. Overview & Principles

BridgeLab is a live collaborative technical workshop platform. Its interface must feel calm, focused, and high-signal for instructors running a room and learners working through hands-on tasks.

1. **Honest utility over ornament.** Every navigation item, card, metric, and button maps directly to real Amplify Gen 3 / PostgreSQL functionality. Never fabricate analytics, fake video tiles, chat widgets, courses catalogues, or inflated numbers.
2. **Charcoal restraint with electric lime precision.** Surfaces stay deep matte charcoal (`#0E0F11` -> `#17191D` -> `#1E2126`). Electric lime (`#C6F135`) is reserved strictly for the brand mark, active session/navigation signals, progress fills, and **at most one primary action per viewport**.
3. **Consent-first clarity.** Permission requests, active read-only countdowns, and revocation controls are unmistakable without creating alarm fatigue. Destructive red (`#E5484D`) is reserved exclusively for ending sessions, revoking/declining access, and deleting items.
4. **First-class mobile parity (375px).** Workshops happen on laptops and phones alike. Every screen adapts cleanly to 375px with zero horizontal overflow, thumb-reachable navigation, and 44px minimum touch targets.

---

## 2. Color Tokens & Contrast Rules

| Token | CSS Variable | Hex / Value | Usage |
| --- | --- | --- | --- |
| Canvas | `--bg-canvas` | `#0E0F11` | Page background, app viewport canvas |
| Surface | `--bg-surface` | `#17191D` | Sidebar, primary panels, cards, topbar |
| Surface 2 | `--bg-surface-2` | `#1E2126` | Elevated pills, active sidebar item, secondary buttons, code snippets |
| Inset | `--bg-inset` | `#121417` | Form inputs, recessed table headers, snippet editor well |
| Primary ink | `--ink-primary` | `#F4F4F0` | Headings, primary labels, active item text (~17.6:1 on `#0E0F11`) |
| Secondary ink | `--ink-secondary` | `#D4D6D2` | Supporting body text inside panels and callouts |
| Muted ink | `--ink-muted` | `#9BA1A6` | Metadata, helper text, timestamps, inactive nav labels (~7.2:1 on `#0E0F11`) |
| Accent | `--accent` | `#C6F135` | Single primary CTA background, active indicators, progress fill, brand mark |
| Accent hover | `--accent-hover` | `#D4F755` | Hover state for primary CTA |
| Ink on accent | `--accent-ink` | `#0E0F11` | Mandatory dark foreground on `#C6F135` fills (~15.8:1 WCAG AAA) |
| Accent soft | `--accent-soft` | `rgba(198, 241, 53, 0.12)` | Subtle highlight rows, focus glow, attention callout tint |
| Accent border | `--accent-border` | `rgba(198, 241, 53, 0.28)` | Permission attention card border, active countdown pill border |
| Danger | `--danger` | `#E5484D` | Destructive solid buttons (`End Session`) and revoke/delete actions only |
| Danger ink | `--status-danger-ink` | `#F78C8F` | High-contrast danger text/links on dark charcoal (~7.5:1 on `#17191D`) |
| Border subtle | `--border-subtle` | `rgba(255, 255, 255, 0.07)` | Default 1px structural hairline dividers and card borders |
| Border default | `--border-default` | `rgba(255, 255, 255, 0.11)` | Inputs, secondary buttons, interactive surfaces |
| Border strong | `--border-strong` | `rgba(255, 255, 255, 0.18)` | Hover borders on inputs and interactive cards |

### Strict Palette Prohibitions
- **Never** use amber, orange, emerald/forest green, blue, or purple/violet as brand or status accents.
- **Never** place white or light grey text on `#C6F135`; always pair electric lime fills with `#0E0F11`.
- **Never** use `#E5484D` for non-destructive states (such as generic badges or marketing accents).

---

## 3. Typography

- **Primary UI typeface:** `Inter Variable` (bundled via `@fontsource-variable/inter`), falling back to `Inter`, system sans-serif.
- **Monospace typeface:** `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`.
  - **Strict usage:** Join codes (`K7M4-Q9PX`), clock timestamps (`10:42:18`), permission countdown timers (`13:48 left`), and learner code/error notes. Never use monospace for general body prose or headings.
- **Numeric alignment:** Apply `font-variant-numeric: tabular-nums` (`.tabular`) to all counts, fractions (`3/5`), percentages, countdowns, and timestamps so live polling never causes layout jitter.

| Role | Size | Weight | Line Height | Tracking |
| --- | --- | --- | --- | --- |
| Landing Hero H1 | `clamp(2.25rem, 4.8vw, 3.75rem)` | `600` | `1.06` | `-0.035em` |
| Greeting / Page H1 | `1.75rem` (desktop) / `1.5rem` (mobile) | `600` | `1.2` | `-0.025em` |
| Panel / Section H2 | `1.125rem` | `600` | `1.3` | `-0.015em` |
| Card / Row Title H3 | `0.9375rem` | `600` | `1.35` | `-0.01em` |
| Body | `1rem` (`16px`) | `400` | `1.6` | `0` |
| Compact UI Body | `0.875rem` (`14px`) | `400–500` | `1.5` | `0` |
| Label / Eyebrow | `0.8125rem` (`13px`) | `500–600` | `1.4` | `0.01em` |
| Caption / Badge | `0.75rem` (`12px`) | `500` | `1.35` | `0.01em` |

---

## 4. Spacing, Layout & Radius

- **Base grid:** 4px micro-steps, 8px standard rhythm (`8, 12, 16, 20, 24, 32, 48, 64, 96`).
- **Authenticated app shell (desktop > 1024px):**
  - Left fixed sidebar: `240px` wide, `#17191D` surface, `1px solid rgba(255, 255, 255, 0.07)` right border.
  - Top bar: `64px` sticky header (`#0E0F11` / `#17191D`) with active session breadcrumb/status on left and account initials avatar (`SO`) + destructive `End Session` (when hosting live) + Sign out on right.
  - Main content well: fluid width capped at `1120px`, `24px–32px` padding.
- **Landing page:** Centered `1200px` max container, `24px` horizontal gutter (`16px` on mobile), generous vertical rhythm (`72px–96px` desktop sections, `48px` mobile).
- **Border Radius:**
  - `6px` (`--radius-xs`): Inline code pills, small tags, compact icon buttons.
  - `8px` (`--radius-sm`): Form inputs, sidebar nav items, dropdown menus.
  - `10px` (`--radius-md`): Primary/secondary action buttons inside dashboard (`+ Start a Session`, `End Session`, `Request Help`).
  - `14px` (`--radius-card`): Panels, greeting hero card, session cards, permission banners, landing product window.
  - `999px` (`--radius-pill`): Status badges (`Live`), segmented role switch, avatars, landing hero CTA pill.
- **Borders & Elevation:**
  - Rely on surface step contrast (`#0E0F11` -> `#17191D` -> `#1E2126`) plus `1px solid rgba(255, 255, 255, 0.07)` hairlines.
  - Reserve box shadows for the landing browser showcase window and mobile floating bars. Never add neon glows or colored drop shadows around buttons or cards.

---

## 5. Core Components

### 5.1 Left Sidebar Navigation & Account Role Indicator
- Top: BridgeLab electric lime bridge icon + wordmark.
- Account role indicator: read-only matte charcoal pill (`Instructor` or `Participant`, persisted once to `public.profiles.role` during sign-up or one-time legacy account setup using the plain-language role selector: *"I teach / run sessions"* vs *"I am here to learn"*). Participants never see an instructor switcher.
- Navigation items (real routes/views only):
  - **Instructor:** `Home`, `Sessions`, `Help Queue` (with live open-count badge), `Audit`.
  - **Participant:** `Home`, `Sessions`, `Tasks` (with completion fraction), `Help Queue`, `Audit`.
- Active item uses `#1E2126` background, `#F4F4F0` label, and `#C6F135` icon/indicator.
- Bottom sidebar slot:
  - **Instructor:** Compact brand/sync card (`Build. Learn. With BridgeLab.` + live polling sync timestamp or `Not yet connected`).
  - **Participant (in active session):** `Need Help?` card with full-width electric lime `Request Help` button.

### 5.2 Greeting Header Banner
- Surface `#17191D`, `14px` radius, `1px` subtle border, subtle abstract electric-lime geometric arc motif on the right edge (desktop only; stays clean on 375px).
- Time-aware greeting using real display name (`Good evening, {Name}.`), one-line functional subtitle, and **one electric lime primary action** (`+ Start a Session` or `Join a Session`).

### 5.3 Real Summary Metric Cards (4-up desktop, 2x2 mobile)
- Strictly real database counts (`0` when empty — never synthetic or inflated):
  - Instructor: `Hosted Sessions`, `Active Participants`, `Open Help Requests`, `Active Permissions`.
  - Participant: `Joined Sessions`, `Tasks Completed`, `Open Help Requests`, `Active Permissions`.
- Surface `#17191D`, 32px `#1E2126` icon tile with `#C6F135` icon, tabular numeral value, concise caption.

### 5.4 Session Cards
- Horizontal card rows showing session title, `Live` pill (`#C6F135` fill + `#0E0F11` text) or `Ended` muted pill, expiry date/time in mono, and active selection ring. Clicking selects the session.

### 5.5 Participant Progress Rows
- Desktop aligned grid (`Participant`, `Progress`, `Status`, `Latest note`, `Access`).
- Monogram avatar with live presence dot (`#C6F135` active, muted grey idle), electric lime progress bar fill (`#C6F135`), status badge, truncated note preview, `Request access` / `Inspect MM:SS` action, and expandable per-step drawer showing each task status and note.
- On mobile (`<= 768px`), stacks into clean vertical cards without losing notes or actions.

### 5.6 Help Queue
- Ordered list of open/claimed/resolved requests with participant name, related task pill, message body, timestamp, and actions (`Claim`, `Request read-only` / `Open view`, `Mark resolved`). Open requests use a subtle left `#C6F135` accent bar.

### 5.7 Permission Banner with Live Countdown
- Displays who requested or holds read-only access, explicit scope (`Task statuses & notes only — no screen or terminal control`), live monospace countdown (`MM:SS left`), and a destructive `#E5484D` `Revoke access` button (or `Approve for 15 min` / `Decline` when pending).

### 5.8 Participant Task View (Checklist + Notes/Snippet + Request Help)
- Two-column workspace on desktop (stacked on mobile):
  - **Left column (Checklist):** Interactive list of session tasks with electric lime check circles for completed steps, status badges, and active selection highlight.
  - **Right column (Active Task & Notes/Snippet):** Full task instructions, four-state status selector (`Not started`, `In progress`, `Done`, `Stuck`), and a clean monospace-ready notes/snippet editor saved directly to `task_progress.note`, plus quick `Request Help for this step` shortcut.

### 5.9 Buttons & Hierarchy
- **Primary (`btn--primary`):** `#C6F135` fill, `#0E0F11` text, weight `600`. **Rule: maximum one primary lime button per viewport.**
- **Subtle (`btn--subtle`):** `#1E2126` fill, `#F4F4F0` text, `1px` default border.
- **Ghost (`btn--ghost`):** Transparent fill, `#F4F4F0` text, `1px` default border.
- **Destructive (`btn--danger` / `btn-text--danger`):** `#E5484D` fill (white text) for high-consequence actions (`End Session`), or `#F78C8F` text action (`Revoke access`, `Delete`, `Decline`).

---

## 6. States & Feedback

| State | Visual Treatment |
| --- | --- |
| Hover | Surface lifts one step (`#17191D` -> `#1E2126`); borders strengthen from `0.07` to `0.18`; primary lime shifts `#C6F135` -> `#D4F755`. |
| Focus-visible | `2px solid #C6F135` outline with `2px` offset on all interactive elements. |
| Active / Pressed | Subtle `translateY(1px)` on buttons; `#1E2126` surface + `#C6F135` icon on nav items. |
| Disabled | `opacity: 0.45`, `cursor: not-allowed`, no hover lift. |
| Loading | Charcoal shimmer skeletons (`#17191D` -> `#1E2126`) matching final row/card geometry. |
| Empty | Recessed dashed/subtle card with monochrome icon, plain-language title, one-sentence explanation, and single next action. |
| Error | `#E5484D` soft callout (`rgba(229,72,77,0.12)`) with `#F78C8F` border/text and retry action. |
| Not yet connected | Explicit honest notice stating Amplify backend or external workspace runtime is **not yet connected**. |

---

## 7. Do / Don't

### Do
- Keep one unmistakable `#C6F135` primary CTA per screen so the user always knows the next step.
- Render real counts and honest empty states when a user has 0 sessions, 0 participants, or 0 help requests.
- Use `#0E0F11` dark ink on every `#C6F135` fill (buttons, `Live` pills, completed checkmarks).
- Keep the landing hero visual realistic: a miniature of the actual BridgeLab sidebar dashboard with authentic participant rows and a read-only permission card.
- Preserve the modular `src/workspace/` boundary for read-only snapshots and future runtime providers.

### Don't
- **Don't** add fake video calls, fake chat drawers, courses catalogues, analytics charts, settings pages without backend persistence, or inflated KPI numbers (`248`, `92%`, `420h`).
- **Don't** put diagram arrows, flowchart connectors, or "Demo" / "Sample preview" badges on the landing page.
- **Don't** introduce amber, orange, emerald green, cyan, or purple/violet colors anywhere in CSS or SVG assets.
- **Don't** nest rounded cards more than two levels deep or wrap every paragraph in a card.
- **Don't** allow any horizontal scroll at `375px` viewport width.

---

## 8. Mobile First-Class Rules (375px)

1. **Sticky header (`<= 1024px`):** Always pinned at top with Brand mark, current session selector (opens collapsible drawer for role switch + session list + sign out), and sync dot.
2. **Fixed bottom navigation (`<= 1024px`):** 4-tab bar pinned to bottom (`Home`, `Sessions` or `Tasks`, `Help`, `Audit`) with `min-height: 56px`, safe-area inset padding, active `#C6F135` icon + label, and live badge count on `Help`.
3. **Content clearance:** Main content keeps bottom padding >= `84px` on mobile so bottom nav never obscures the last card or submit button.
4. **Reachable primary action:** Primary electric lime CTA (`+ Start a Session` / `Join a Session` / `Request Help`) sits prominently near the top greeting or inside the active flow with full-width tap targets (`min-height: 44px`).
5. **Stacked rows & responsive tables:** Roster rows, session cards, task editors, and audit tables convert into clean single-column stacked cards with `min-width: 0` and wrapping text — zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
6. **Simplified landing hero visual:** At `<= 768px`, the landing product window switches to a focused mobile snapshot (session header, one highlighted participant help row, and timed permission card) instead of shrinking a desktop table.

---

## 9. Quality Gates (Required Before Every UI PR)

- [ ] **Palette check:** Zero amber, orange, green, or violet hex/rgba values in `src/`, `public/`, or `index.html`.
- [ ] **Contrast check:** All body text >= 4.5:1; all `#C6F135` fills use `#0E0F11` text.
- [ ] **Honesty check:** Every displayed metric and nav destination maps to real data or an honest empty/`not yet connected` state.
- [ ] **Visual critique loop:** Capture and inspect screenshots at **1440px** (desktop) and **375px** (mobile) at least twice, fixing template-y spacing, alignment, truncation, or contrast issues between passes.
- [ ] **Responsive check:** Zero horizontal scroll (`scrollWidth <= innerWidth`) at 375px across landing, auth, and dashboard views.
- [ ] **Static checks:** `npm run lint` (0 errors, 0 warnings) and `npm run build` (`tsc -b && vite build`, exit 0).

---

## 10. References

BridgeLab's `DESIGN.md` format (YAML frontmatter design tokens paired with human-readable design rationale, component rules, do/don't guardrails, and verification gates) was informed by Google's open `DESIGN.md` specification and a structural review of the following design-system resources (consulted for format and best practices only; no third-party content was copied verbatim and no third-party packages or scripts were installed):

- **Google `DESIGN.md` open format specification** (`github.com/google-labs-code/design.md`) — two-layer YAML frontmatter token + Markdown prose structure.
- **Neuform** (`https://neuform.ai`) — consulted for reusable prompt-to-design-system `DESIGN.md` structure and editorial dark-surface framing.
- **TypeUI** (`https://typeui.sh`) — consulted for agent-oriented design foundation organization (colors, typography, spacing, micro-interactions, UI/UX audit checklists).
- **Hyperbrowser DESIGNMD** (`https://design-md.hyperbrowser.ai`) — consulted for alignment with Google's open `DESIGN.md` standard.
- **designmd.supply** (`https://designmd.supply`) — consulted for concise brand-identity-to-`DESIGN.md` token structuring.
- **OpenDesign** (`https://open-design.ai`) — consulted for structured design-system guidance across screens and dashboard states.
- **DesignMD** (`https://designmd.me`) — consulted for canonical token grouping (colors, typography, spacing, radius, elevation, components, breakpoints) and mobile breakpoint discipline.
- **Refero Styles** (`https://styles.refero.design`) — direct page fetch was unreachable/blocked in this environment; reviewed via public documentation summaries for north-star + color-table + do/don't section conventions.
- **Aura** (`https://aura.build`) — returned a client-side reload shell during direct fetch; noted as partially unreachable in this environment.

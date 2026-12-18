# Settings and Notifications

Part of [PRD.md](../../PRD.md) — carries PRD §9 Settings, §10 Notifications, §11 Team assistant.

## 9. Settings

Accessed via **account dropdown → Privacy Notice** (available on all pages), which opens `/privacy-notice.html` (renamed from Settings, 2026-11-06; the former `/settings.html` no longer exists). The page shows, read-only, the latest published Terms & Conditions (the same text users accept at first login, §17.1) with the standard navigation and breadcrumb (Home › Privacy Notice), and below the text a line with the version number and the publication date (e.g. `Version 3 · Published Dec 1, 2025`; the day is the UTC day of publication). It has no buttons or checkboxes. Any authenticated user can open it, and a logged-out visit redirects to login.

**Help (2026-11-11).** The account dropdown's **Help** entry, right under Privacy Notice, opens `/help.html`, a documentation viewer open to any authenticated user. A list on the left (a drop-down on narrow screens) shows the "Guides" every user can read (today the User manual, `handbook/public/manual.md`, one chapter per menu area, written in English and checked label by label against the pages) and, for admins and sysadmins only, an "Admin" group: Architecture, Test cases (the manual test checklist, where each case is marked passed, failed or untested and the marks are kept in the browser) and Production checklist. A link names its document (`?doc=`); a document the user may not see opens the first visible one with the warning "Document not available". The server refuses restricted files to a plain user. The former `/test-cases.html` leads here.

### 9.1 Removed from Settings (2026-09-30)

The former Settings modal and everything in it were removed: the personal AI provider keys (removed earlier the same day; the remaining AI features run on the server with the server's own key, §11), the three CSV exports (Cost Grids, Project Portfolio, Roles in Rate Cards), **Full Backup (.json)** and **Restore from Backup** (which never worked). The server routes `POST /api/exports/{portfolio|cost-grids|ratecards}` and `GET /api/exports/phasing` are unchanged; the three CSV ones now have no UI entry point, while the phasing XLS is still reachable from Configuration.

#### Send Notification

Any authenticated user can compose and send a notification to a specific colleague; broadcasting to all active users is admin/sysadmin-only. Delivery channel is selectable — Push (in-app), Email, or both (at least one required). Supports an optional deep-link URL (e.g. `/pipeline.html`, `/costgrid.html?cgId=...`) with a custom label. The link must be a path on PDash or an address on PDash's own origin; any other link (another site, `javascript:`, `//host`) is refused with an error and nothing is sent, and a notification that somehow carries one shows no link.

---

## 10. Notifications

### 10.1 Bell Icon

A bell icon (at the bottom of the sidebar, or in the top bar on narrow screens — always visible, never inside the account menu) shows the unread notification count; while any notification is unread the bell turns white with a red icon and border. Clicking it opens a panel next to it listing the last 50 notifications (unread ones highlighted in pink with a magenta edge).

### 10.2 Real-Time Delivery

Notifications are pushed in real time via **Server-Sent Events (SSE)** — no page refresh required. New notifications appear at the top of the panel instantly.

### 10.3 Notification Panel

Each notification shows:
- Title (bold)
- Body text (optional)
- Time ago (e.g. "3m ago")
- Clickable deep-link if a URL was provided

Clicking a notification marks it as read and navigates to the linked URL if present. "Mark all read" clears the badge in one action. A notification shows as read only once the server has confirmed it (2026-11-20); if the request fails, it stays unread and the badge shows the server's count.

### 10.4 Notification Types

| Trigger | Description |
|---|---|
| Export ready | Sent automatically when a CSV export is requested through the API (no UI triggers it since 2026-09-30) — both an email (with the file attached) and an in-app notification (2026-09) to the requester themselves |
| Sent notification | Any user composes a message targeting a specific colleague; broadcast to all users is admin/sysadmin-only |
| Share granted | When a cost grid, project, or program is shared with you — both an email and an in-app notification, for all three resource types (2026-09: previously cost grid share sent only the email) |
| Share revoked (2026-09) | When your access to a project is removed — both an email and an in-app notification to the person whose access was removed (previously silent on both channels); program-level access is granted and revoked per-project under the hood, so this same trigger covers both |
| Cost grid ownership reassigned (2026-09) | When you're made the new owner of a cost grid/proposal — both an email and an in-app notification to the new owner (previously email only) |

### 10.5 Browser (Desktop) Notifications (2026-09)

Alongside the in-app bell, the site tries to show a native OS/browser popup for the same real-time notifications — a best-effort echo, never the only delivery path. A small row at the top of the notification panel reflects and controls this, updated every time the panel is opened:
- **Permission never asked** — "🔔 Enable desktop notifications?" with an "Enable" button; clicking it requests the browser's own permission.
- **Permission granted and popups on** — "🔔 Desktop notifications on" with a "Disable" button; clicking it turns popups back off (a local, in-app preference — the browser's own permission grant itself can't be revoked from the page, only re-enabled here or changed via the browser's own site settings) without needing to touch browser settings.
- **Permission granted but locally disabled** — the row reverts to an "Enable" button, re-enabling without asking the browser again (it's already granted).
- **Permission denied by the browser** — the row doesn't show at all; this app has no way to override a browser-level block.

When enabled, a new notification arriving via the existing SSE stream shows a popup **only if the PDash tab isn't currently focused/visible** — avoiding a redundant popup when the user is already looking at the page. Clicking the popup focuses the tab and follows the notification's link, same as clicking it in the panel. No server-side change: this is a purely client-side echo of the "push" channel already described above.

---

## 11. Team assistant

Accessed via the "🤖 Team assistant" button in the `planning.html` toolbar, visible to admin and sysadmin only (the API answers 403 to anyone else). It replaces the former AI sidebar (personal-key chat, "AI Chat" button) and the portfolio "AI Analysis" button, both removed 2026-09-30.

### 11.1 What it does

- The admin picks one project already in Planning and presses **Calculate team**, or asks in the chat (for example "Exclude Anna and recalculate", "Only people with experience in the same market", "Why is X not among the best?").
- The result is three tables per required role: **Best team** (people with that job title, ranked by experience score), **Alternative team** (people with another job title and relevant experience) and **Available team** (ranked by experience and free hours over the project window).
- Above the three tables, **Proposed team** gives one person per required role: the highest score first, without going over anyone's free hours, so the same person covers two roles only when the hours are enough for both; a person from another job title is marked "alternative", a role nobody can take shows "Not covered" with the reason, a role with no hours left "No hours left". The chat suggests the team starting from it (2026-12-17).
- The experience score combines hours with the job title, hours on the project's tags (market, brand, therapeutic area, service type...), hours on similar tasks and hours on matching competence topics; availability is 32 h per week minus the planned and actual load of everything else in Planning.
- Only experience outside the project being staffed counts: hours already spent on it are shown as "h on project" and in each row's explanation, not in the score (2026-12-16); a person with that job title whose only experience is on the project is flagged "experience only on this project" (2026-12-17).
- Alternatives come only from job titles of the same family as the required role, with a seniority within a window of it, by default 2 below and 1 above, set in Master Data → Roles & rates; among equal scores the nearer seniority comes first; a role without family or seniority gets no alternatives and a note says so. The chat can restrict all three tables to departments or families ("someone from X's team" = X's department); every row carries the person's department, discipline and family (2026-12-17).
- Roles and job titles appear by their name in the tables, the chat and the Excel file; when the project has no tags, a line above the tables (and the chat) says that therapeutic area and brand do not count in the scores. Asked why a person is proposed, the assistant answers with that person's score, table and reason (2026-12-16).
- The chat only turns sentences into constraints and writes a summary; every number and table comes from the server's calculation.
- Without a project ("No project — general questions", the initial choice) the chat answers questions about Planning: a person's workload, who is free or overloaded, how a project is planned, the hours each role needs and the work nobody owns yet. Free and overloaded are measured against 32 h per week; without a period the answer covers the 4 weeks from this Monday; every answer says which Planning view, period and reference date its numbers come from, and asks which person or project is meant when a name is ambiguous. The same questions work with a project selected; picking the first project keeps the conversation, any other change starts a new one. "Calculate team" needs a project (2026-12-18).
- The panel's header has an ⓘ button that explains how the assistant works and what the three tables mean; from 768px up, a button that spreads the panel over the whole window (conversation on the left, tables on the right), kept while the user stays on the page; and **Download XLSX**, which saves the three tables as an Excel file (a Summary sheet with project, date and time and the constraints in force, then Proposed team, then Best, Alternative and Available with the screen's columns). On a phone the download button shows only its icon (2026-12-15).

### 11.2 Where the request goes

Chat calls go to the PDash backend (`POST /api/planning-assistant/chat`), which calls the Anthropic API with the server's key (`ANTHROPIC_API_KEY` in the server `.env`). Person names, hours, load and project names/tasks are therefore sent to Anthropic until a local model exists; a workload overview sends the names and load of every active person. "Calculate team" (`POST /api/planning-assistant/rank`) uses no LLM. See `docs/api/planning-assistant.md`.

---


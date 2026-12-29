# js/ — the shared classic scripts

The non-Vue `js/*.js` files loaded as globals by the Vue pages, other than the ones large enough to have their own file ([core.md](core.md), [api-sync.md](api-sync.md), [costgrid.md](costgrid.md), [nav.md](nav.md), [notifications.md](notifications.md), [lib.md](lib.md), [cg-controls.md](cg-controls.md)).

`CLAUDE.md`'s File structure entries keep a one-line summary plus a pointer here. See `/sync-docs`'s routing rule for where future changes belong.

## js/api.js

The `Api.*` namespace and the `apiFetch` wrapper. On a 401 it redirects to the login page and sets `window.__pdashAuthRedirecting`. On any `!res.ok` it attaches the parsed response body to the thrown `Error` as `err.data` (2026-09), so callers can act on a structured error payload — e.g. the timesheet upload's `inconsistencies`, see [docs/api/timesheets.md](../api/timesheets.md).

**Save overlay trigger (2026-11-06, save-overlay cycle).** `apiFetch` drives `window.PdOverlay` (`js/nav.js`). A save opens with a write — `POST`/`PUT`/`PATCH`/`DELETE` without `options.background === true` (`background` is never forwarded to `fetch`) — and while it is open `GET`s count too. It closes `SAVE_OVERLAY_GRACE_MS` (250) after the last pending request settles, success or failure, so the next step of a multi-step save continues it. The overlay shows once the save has lasted `SAVE_OVERLAY_DELAY_MS` (400) with a request pending, or at once when a step starts after that delay in a gap, and hides when the save closes. Without `window.PdOverlay` nothing happens. The tag writes pass `background` through `apiSave`'s `opts` (`js/lib/tag-toggle.js`) (`Api.costGrids.update`, `Api.costGrids.versions.update` and `Api.costGrids.versions.saveStructure` were removed with their routes on 2026-11-18; the editor's Save goes through `apiSave`). Covered by `js/lib/save-overlay-trigger.test.js`. Spec `docs/superpowers/specs/2026-11-05-save-overlay-design.md`, report `docs/superpowers/reports/2026-11-06-save-overlay-finish-cycle.md`. `?v=13`.

The write methods of `Api.clients`, `Api.clientGroups`, `Api.pipelineYears`, `Api.pots` and `Api.currencies` were removed on 2026-11-19 (save-contract cycle 6): the master-data pages, `js/clients.js` and project-config's client modal write with `apiSave`; their read methods stay.

`Api.pipelineReporting` has read methods only: `snapshots(year)` (`GET /pipeline-snapshots?year=`), `reading(year, asOf)` and `deals(year, asOf)` (`GET /pipeline-reporting/reading|deals?year=&asOf=`), `pots(year, asOf)` (`GET /pipeline-reporting/pots?year=&asOf=`), `dealHistory(costGridId)` (`GET /pipeline-reporting/deal-history?costGridId=`), `yearGrid(year)` (`GET /pipeline-reporting/year-grid?year=`), `phasing(year, asOf, kind)` (`GET /pipeline-reporting/phasing?year=&asOf=&kind=`, `kind` is `proposal` or `project`), every parameter encoded with `encodeURIComponent`. Response shapes: [docs/api/pipeline-snapshots.md](../api/pipeline-snapshots.md).

`Api.auth.rectificationRequest(message)` and `Api.appSettings.privacyContact()` (2026-11, My profile page) back `profile.html`; `Api.auth.updateProfile` was removed with `PATCH /api/auth/profile`.

`Api.costGrids.versions.tags.list` and `Api.projects.tags.list` are thin wrappers over the tag read routes; a tag is written one item at a time by `window.tagToggle` (`js/lib/tag-toggle.js`).

## js/shares.js

The share modal, for `cost_grid`, `project` and `program`. Loads active users that are **neither admin nor sysadmin** from `GET /api/users/active-list` into a searchable in-memory dropdown (2026-09: the exclusion was widened from `role !== 'admin'` to `!['admin','sysadmin'].includes(role)`). A proposal's or project's share is written with `apiSave` (save-contract cycle 7): adding is `POST …/shares` (add-only; a 409 `ALREADY_SHARED` shows its message in `#shareAddMsg` and reloads the list), a permission change is `PATCH …/shares/:userId` (the select takes the server's `permission`; a 404 reloads the list with "This person no longer has access.", any other refusal puts the select back), removal is `DELETE …/shares/:userId`. A failed permission change or removal shows its message in `#shareListMsg`, above the list (`_shareMsg(text, kind)`); `alert()` is never used. Tests: `js/lib/shares-modal.test.js`.

Module state: `_shareAllUsers` is the immutable source list; `_shareUserList` is that list minus the already-shared users.

A program share (2026-11-18, save-contract cycle 3) goes through `apiSave('POST', '/programs/:id/share', …)`; the success message is `_programShareMessage(result)`: `Shared <n> project(s)` followed by `; <k> kept their higher access.` when the server kept a higher permission on `k` projects, and ` The email could not be sent.` when it could not. A refusal shows its reason. Tests: `js/lib/shares-program.test.js`.

**2026-11-11 (B-416/B-432):** a share response with `emailSent: false` turns the success message into "…, but the email could not be sent." For a `program` the modal has no share list, and `_renderShareList()` used to return before refreshing `_shareUserList`, so the search offered nobody on a first open, or the last proposal's/project's list; it now refreshes it with no exclusions (`js/lib/shares-modal.test.js`).

## js/share-list-component.js

`window.ShareListComponent` (2026-09), a reusable Vue component (props `resource-type`, `resource-id`, `can-manage`) showing a "👥 Shared with" list with a per-row ✕ remove button — hidden for the owner row and whenever `can-manage` is false.

Reads `GET /api/{cost-grids|projects}/:id/shares`, removes via `apiSave('DELETE', …/shares/:userId)`: the same endpoints `js/shares.js` uses. A refusal is shown in the component's `error` line (the list stays visible), never with `alert()`; test `js/lib/share-list-component.test.js`. It deliberately does **not** add the ability to create a new share — that stays exclusive to `js/shares.js`'s `#shareModal`.

Registered via `app.component('share-list', window.ShareListComponent)` on both `pipeline.html`'s and `costgrid.html`'s Vue apps.

## js/combo-select.js

`window.ComboSelect` (2026-11-09, extracted unchanged from `team.html`): a searchable select. Props `options` (`[{ id, label, hint? }]` plus non-selectable `{ group }` headers, order set by the caller), `modelValue`, `placeholder`, `disabled`, `ariaLabel`; emits `update:modelValue` with an id or `undefined`. Index 0 of the keyboard cursor is "— none —"; Esc closes only the list and stops propagation, so a drawer around it stays open. Needs `window.filterComboOptions` (`js/lib/team-ui.js`) and the page's `ph-icon` component; CSS `.pd-combo*` in `css/style.css`. Loaded by `team.html` and `attribute-lists.html`, each registering it with `app.component('combo-select', window.ComboSelect)`; guard `js/lib/combo-select-guard.test.js`.

## js/clients.js

Client CRUD helpers. `saveClientFromModal()` guards `#clientSaveBtn` (the id was added in 2026-08; the button previously had none) against a fast repeat click — `if (saveBtn.disabled) return;` before the `await`, re-enabled in a `finally`. A double-click during the network round trip could previously create two clients from one submission.

`js/programs.js` and `js/roles.js` had the structurally identical gap in their own save functions, but those functions — along with the rest of both files' unreachable modal-editing UI — were deleted entirely in the 2026-08 dead-code cleanup (see below).

## js/roles.js

`loadRolesFromApi` / `saveRoles` (no-op) / `getRoles` only. `loadRolesFromApi` maps `rateOverrides: r.rate_overrides || {}` on each role; the role shape is `{ id, label, code, rate, rateOverrides }`. (2026-10-29, currency cycle 1) `rate` is `Number(r.hourly_rate)` (`null` kept): `pg` returns the NUMERIC column as a string (`"150.00"`), which reached the structure `PUT` and the project tasks `PUT` as `role.rate` and is now refused there with `MONEY_RULE`. Covered by `js/lib/roles-load.test.js`. The three pages that load it (`costgrid.html`, `pipeline.html`, `planning.html`) carry `js/roles.js?v=2` since then.

Its modal-editing UI (`showRolesView`/`hideRolesView`/`renderRolesTable`/`extractTeam`/`openRoleModal`/`saveRoleFromModal`/`showRoleError`/`deleteRole`/`exportRoles`/`importRoles`) was confirmed unreachable from any page — verified by repo-wide grep, the only same-named hits being unrelated Vue component methods on `config.html`/`costgrid.html` — and deleted in 2026-08.

## js/programs.js

`loadProgramsFromApi` / `savePrograms` (no-op) / `getPrograms` only. Its modal-editing UI (`showProgramsModal`/`renderProgramsTable`/`openProgramEditModal`/`saveProgramFromModal`/`showProgramError`/`deleteProgram`/`cfgRefreshProgramDropdown`) was likewise confirmed unreachable — the only same-named hit, `deleteProgram` in `config.html`, is an unrelated Vue component method — and deleted in 2026-08.

## js/ratecards.js

Only the `loadRatecardsForDropdown()` cache used by `costgrid.js`; the admin modal was deleted in currency cycle 3. Client-specific rate editing is **not** here: it goes through `openClientRatecard()`, a Vue method on `master-clients.html`.

## js/upload.js

Excel timesheet parsing. `readXLS()` (`planning.html`'s "📂 Load XLS") and `readXLSForProject()` (`portfolio.html`'s "Load Actuals") both check `e.data && e.data.inconsistencies` in their catch block (2026-09) and show `formatUploadInconsistencies(e.data.inconsistencies)` via `js/core.js`'s `showInfo()`, before falling back to the pre-existing `#fileStatus` text flash. The backend validation this surfaces: [docs/api/timesheets.md](../api/timesheets.md).

(The old CLAUDE.md entry carried a trailing line about `.stg-admin-only` sections being gated on `['admin','sysadmin'].includes(role)`. That class exists nowhere in the codebase any more — it belonged to the deleted `js/settings.js`, and the line had been left behind as an orphan under this entry. Dropped rather than relocated.)

## js/tags.js

`loadActiveAttributeListsForTagging()` (2026-09, Cycle 2), loaded only by `costgrid.html`/`project-config.html`. It talks to `/api/attribute-lists` and `/api/attribute-lists/:id/items` directly via `fetch()` rather than the `Api.*` wrapper — matching `attribute-lists.html`'s own established call style for these two endpoints — fetches them in parallel (`Promise.all`) and filters each list to `status === 'active'` items only.

Not cached: each consumer page calls it once per page load. The UI it feeds: [docs/pages/costgrid.md](../pages/costgrid.md)'s "Tags" section. The API: [docs/api/attribute-lists.md](../api/attribute-lists.md).

## js/portfolio.js

No longer loaded by `portfolio.html` (its rendering logic was folded into that page's Vue rewrite). It is still loaded by `planning.html`, which relies on exactly two of its exports — `getMonthRangeFromCfg(cfg)` and `fmtProjectTitle(cfg)` — consumed directly by that page's Vue instance (formerly by `js/planning.js`, now deleted).

The rest of the file (`renderPortfolioSummary`, `buildProjectCard`, `buildProgramSummary`, `renderPortfolioView`, `showPortfolioView`, `showDashboardView`, and the dead duplicate `showPortfolioPlanningView`) is unreachable now that no page's script list wires it up.

## otp-input.js (2026-11-10, two-step login)

Classic script, `defer`: the Vue component `window.OtpInput`, registered as `<otp-input>` by `login.html` only (styles `css/otp-input.css`). Props `modelValue`, `label`, `disabled`, `invalid`; emits `update:modelValue` (digits only) on user input and `complete` on the sixth digit; `focusFirst()`. Six `input`s with `inputmode="numeric"`, `aria-label="Digit n of 6"`, `autocomplete="one-time-code"` on the first only; paste is handled by the component, autofill arrives as an input event. `invalid` reddens the boxes until the next edit, and only a change of `invalid` to true re-arms it, so a page must put its state back to idle on the first edit (`login.html`'s `onCodeEdit`). Logic: `js/lib/otp.js`.

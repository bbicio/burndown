# PDash — Architecture Document

**Version:** 1.0
**Date:** 2026-06-25
**Status:** Approved

---

## 1. Overview

PDash evolves from a single-user localStorage SPA into a multi-user web application with authentication, role-based access control, a REST API backend, and a PostgreSQL database.

The frontend migration to **Vue 3** (CDN, no build step) completed 2026-08-05 — every page is now Vue 3 except the 10-line `index.html` redirect. A handful of shared library files remain classic (non-Vue) scripts, loaded as globals by the Vue pages that still need them (see the file-by-file notes in §7 below).

```mermaid
flowchart LR
  browser["Browser"]
  cdn["CDN (Vue, Bootstrap, Mermaid)"]
  nginx["pdash-nginx"]
  authcheck["/auth-check"]
  admincheck["/admin-check"]
  api["pdash-api"]
  db["pdash-db (PostgreSQL 16)"]
  smtp["SMTP"]
  llm["Anthropic API"]
  adminer["pdash-adminer (dev tool)"]
  browser --> cdn
  browser -->|pages, handbook/, /api| nginx
  nginx -->|pages and handbook/| authcheck
  nginx -->|handbook/restricted/| admincheck
  authcheck -->|api/auth/me| api
  admincheck -->|api/auth/admin-check| api
  nginx -->|proxy /api| api
  api --> db
  api --> smtp
  api --> llm
  adminer --> db
```

---

## 2. Stack

| Layer | Technology | Rationale |
|---|---|---|
| Frontend | Vue 3 (CDN, multi-page) | No build step; each page is a self-contained HTML file with an inline `Vue.createApp(...)`. Every CDN library is pinned to an exact version and loaded with `integrity` + `crossorigin="anonymous"` (`scripts/cdn-integrity-guard.test.js`) |
| Backend | Node.js + Express | Same language as frontend; mature auth/email ecosystem |
| Database | PostgreSQL | Relational + JSONB; scales well for analytical queries |
| Auth | JWT + httpOnly cookies | Stateless; protected from XSS |
| Email | Nodemailer + SMTP | Self-hosted; no external service dependency |
| Containerisation | Docker Compose | Local dev parity with future VPS deployment |

---

## 3. User Roles and Permissions

### 3.1 Roles

Three tiers (2026-09, `018_sysadmin_role.sql` widened the `role` CHECK constraint from `('admin','user')`) — a sysadmin inherits every admin capability, plus two capabilities carved out of the plain admin tier:

| Role | Description |
|---|---|
| `sysadmin` | Everything `admin` has, plus exclusive access to `_db-reset.html` (bulk/targeted destructive DB operations) and Terms & Conditions editing (`_terms-editor.html`, `PUT /api/app-settings/terms`) |
| `admin` | Full access to all data and configuration (see matrix below) — no longer includes DB Reset or T&C editing |
| `user` | Scoped access — owns and sees only their own resources |

No user is promoted to `sysadmin` automatically — the migration is a pure constraint widening with no backfill. The first sysadmin must be set directly via SQL (`UPDATE users SET role='sysadmin' WHERE ...`) or the `api/src/promote-sysadmin.js` CLI script; every subsequent promotion goes through `admin.html`'s "⬆ Grant sysadmin" toggle (sysadmin viewers only). Promotion is two-step by design: `user → admin` (any admin/sysadmin) then `admin → sysadmin` (sysadmin only) — never a direct `user → sysadmin` jump, and demotion mirrors it (`sysadmin → admin` only, never straight to `user`), enforced by `api/src/lib/role-transition.js`'s `roleChangeError()`.

Backend authorization has two middleware tiers (`api/src/middleware/auth.js`), both built on `requireAuth`, which after the JWT signature reads the user's `status`, `role` and `password_changed_at` from the DB on every request: `401 Session expired` when the row is gone, the account is not `active`, or the token's `pwd` claim (`password_changed_at` in ms, `api/src/lib/session.js`) differs from the row's — so disabling, anonymizing or a password change ends every older session at its next request; an open notification stream re-runs the same check (`sessionRowError`) on every 25 s heartbeat and ends on a refusal — and otherwise `req.user.role` is the DB's role. `requireAdmin` (`role === 'admin' || role === 'sysadmin'`) and `requireSysAdmin` (`role === 'sysadmin'` exclusive, no query of its own — used only for `reset.js` and the Terms editor routes of `app-settings.js`: `PUT /terms`, `GET /terms/draft`, `GET /terms/versions[/:version]`) check that role. `change-password` reissues the caller's `pdash_token` with the new `pwd`. A shared `isAdminRole(role)` helper (`api/src/lib/is-admin.js`) backs every route-local `role === 'admin'` check that isn't behind the `requireAdmin` middleware itself (cost-grids, projects, timesheets, exports, reporting, notifications, pipeline-years) — added after a live-verified gap where several such literals were missed by the initial sysadmin rollout, leaving a real sysadmin account unable to see any projects/grids/timesheets.

### 3.2 Permission Matrix

| Action | Sysadmin | Admin | User |
|---|---|---|---|
| Access DB Reset (`_db-reset.html`) | ✅ | ❌ | ❌ |
| Edit/publish Terms & Conditions | ✅ | ❌ | ❌ |
| Grant/revoke sysadmin | ✅ | ❌ | ❌ |
| Invite users | ✅ | ✅ | ❌ |
| Disable / re-enable users | ✅ | ✅ (not on a sysadmin account — see below) | ❌ |
| Anonymize users | ✅ | ✅ (not on a sysadmin account) | ❌ |
| Edit user name / email | ✅ | ✅ (not on a sysadmin account, not on oneself) | ❌ (rectification request only) |
| Modify a sysadmin's role/status, or anonymize/disable them | ✅ | ❌ | ❌ |
| Manage clients | ✅ | ✅ | read-only |
| Manage programs | ✅ | ✅ | read-only |
| Manage roles + rates | ✅ | ✅ | read-only |
| View ratecards | ✅ | ✅ | ✅ |
| Create / edit / delete ratecards | ✅ | ✅ | ❌ |
| View all cost grids | ✅ | ✅ | own + shared |
| View all projects | ✅ | ✅ | own + shared |
| View all planning | ✅ | ✅ | own + shared |
| Share cost grid / project | ✅ | ✅ | own only |
| Upload timesheet | ✅ | ✅ | own projects only |
| Broadcast notification | ✅ | ✅ | ❌ |
| Manage resource registry / attribute lists (`team.html`/`attribute-lists.html`, 2026-09) | ✅ | ✅ | ❌ |
| Read attribute lists (assign tags on a proposal/project one has access to, 2026-09 Cycle 2) | ✅ | ✅ | ✅ |
| Manage profile-engine jobs (`profile-jobs.html`, 2026-09 Cycle 3d) | ✅ | ✅ | ❌ |
| View pipeline reporting (`pipeline-reporting.html`, 2026-12) | ✅ | ✅ | ❌ |

"Modify a sysadmin" mutations (`PATCH /api/users/:id`, `POST /:id/anonymize`, `DELETE /:id`) are guarded by `sysAdminTargetError()` (`api/src/routes/users.js`), checked against the actor's *live* DB role (`liveRole`), read again right before the write because these routes can also grant/revoke sysadmin itself.

### 3.3 Ownership and Sharing

- The creator of a cost grid or project is its **exclusive owner** by default.
- Owner or admin can share with specific users by selecting from a searchable dropdown of active, non-admin platform members (`GET /api/users/active-list`). Free-text email entry is not supported.
- Sharing triggers an email notification with a direct link.
- Sharing permissions: `owner` | `editor` | `viewer`. Permission on an existing share can be changed at any time via the same modal (uses `ON CONFLICT DO UPDATE`).
- The calling user's own permission level (`my_permission`) is returned on `GET /api/cost-grids` and `GET /api/projects` responses so the frontend can conditionally show/hide editing controls without an extra round-trip.
- **Viewer enforcement** (UI-only; backend always enforces via `resource_shares.permission`): editors/viewers see different UI surfaces — viewers have Edit, Clone, Delete, Configure, Load Actuals, and Reforecast controls hidden; project-config.html enters a read-only banner mode.
- Disabling a user does **not** delete their resources. Ownership remains and can be reassigned by a sysadmin via `_db-reset.html`'s "Change proposal owner" widget (`PATCH /api/admin/reset/cost-grid/:cgId/owner`), which keeps `cost_grids.owner_id` and `resource_shares` in sync as a single transaction (2026-09 fix — see the API Reference table entry for that route).
- **Owner reassignment from within the editor (2026-09)**: any admin or sysadmin can also reassign a cost grid's owner directly from `costgrid.html` itself (not just `_db-reset.html`), via a new `PATCH /api/cost-grids/:id/reassign-owner` route — see its own API Reference table entry. Unlike the `_db-reset.html` route above, this one also grants the new owner an `editor` `resource_shares` row on every project linked to any version of the cost grid (never downgrading a project the new owner already owns outright to `editor`), and emails the new owner a notification listing those linked projects. Both routes keep `resource_shares.shared_by` set to the actor performing the reassignment, not the new owner.
- **Inline share visibility (2026-09)**: beyond the `#shareModal` add/edit/remove UI, both `pipeline.html`'s sliding detail panel and `costgrid.html`'s full-page editor show a read-only-at-a-glance, remove-capable share list inline (`js/share-list-component.js`, a reusable Vue component registered on both pages' apps), so a viewer doesn't need to open the modal just to see who has access. Removal still goes through the same `DELETE /:id/shares/:userId` route and its owner-removal guard; adding a share remains exclusive to the modal. Sharing a cost grid does **not** grant access to its linked project(s) — `resource_type` scopes `resource_shares` rows independently per resource, with no cascade between `cost_grid` and `project` shares.

---

## 4. Auth Flows

### 4.1 User Invitation

An admin invites a person by email; the person sets a password and the account becomes active. The invite link carries a token valid for 48 hours.

```mermaid
sequenceDiagram
  actor Admin
  actor User
  participant Browser
  participant API
  participant DB
  participant Email
  Admin->>Browser: firstName, lastName, email, role
  Browser->>API: POST /api/auth/invite
  API->>DB: insert user (status pending, invite_token_hash, 48h expiry)
  API->>Email: invite link with the token
  User->>Browser: opens the link
  Browser->>API: GET /api/auth/invite/:token
  API-->>Browser: email, firstName, lastName (410 if invalid or expired)
  User->>Browser: password and confirmation
  Browser->>API: POST /api/auth/activate
  API->>API: password rule + breach check (services/passwords.js)
  API->>DB: status active, token cleared
  API-->>Browser: ok
  Browser->>User: redirect to the tool
```

### 4.2 Login

Every sign-in starts with email and password. A browser that holds a valid `pdash_device` cookie gets its session at once; any other browser must also enter a 6-digit code mailed to the user.

```mermaid
sequenceDiagram
  actor User
  participant Browser
  participant API
  participant DB
  participant Email
  User->>Browser: email and password
  Browser->>API: POST /api/auth/login
  API->>DB: read the user
  alt wrong credentials
    API-->>Browser: 401 generic message (email and password not told apart)
    Note over API: only failed attempts are rate limited, 429 RATE_LIMITED
  else user disabled
    API-->>Browser: 403
  else pdash_device cookie is a trusted device of the user
    API-->>Browser: httpOnly JWT cookie and the user profile
  else any other browser
    API->>DB: open a login_challenges row
    API->>Email: 6-digit code
    API-->>Browser: pdash_challenge cookie and twoStep with method, destination, expiresIn, resendIn, sendFailed, no JWT
    User->>Browser: the code, optionally trust this device
    Browser->>API: POST /api/auth/two-step/verify
    API-->>Browser: JWT cookie, plus pdash_device when trustDevice is set
    opt the user asks for a new code
      Browser->>API: POST /api/auth/two-step/resend
    end
    opt back to sign in
      Browser->>API: DELETE /api/auth/two-step
    end
  end
```

### 4.3 Password Recovery

A user who forgot the password asks for a reset link, valid for 2 hours. The answer never reveals whether the email is registered.

```mermaid
sequenceDiagram
  actor User
  participant Browser
  participant API
  participant DB
  participant Email
  User->>Browser: email
  Browser->>API: POST /api/auth/forgot-password
  API-->>Browser: always 200
  opt an active user has that email
    API->>DB: reset_token_hash with 2h expiry
    API->>Email: reset link
  end
  User->>Browser: opens the link
  Browser->>API: GET /api/auth/reset-password/:token
  API-->>Browser: valid (410 if invalid or expired)
  User->>Browser: new password and confirmation
  Browser->>API: POST /api/auth/reset-password
  API->>API: password rule + breach check (services/passwords.js)
  API->>DB: password updated, token cleared
  API-->>Browser: ok
  Browser->>User: redirect to login
```

### 4.4 Change Password (authenticated)

A signed-in user changes the password; the other sessions end and the current one is re-signed.

```mermaid
sequenceDiagram
  actor User
  participant Browser
  participant API
  participant DB
  User->>Browser: currentPassword, newPassword, newPasswordConfirm
  Browser->>API: POST /api/auth/change-password
  API->>API: password rule + breach check (services/passwords.js)
  API->>DB: password updated
  API-->>Browser: ok and a new JWT cookie
```

### 4.5 Logout

```mermaid
sequenceDiagram
  participant Browser
  participant API
  Browser->>API: POST /api/auth/logout
  API-->>Browser: JWT cookie cleared
```

### 4.6 Profile Rectification (GDPR Art. 16)

A user cannot edit their own details: they ask an admin to correct them from the profile page.

```mermaid
sequenceDiagram
  actor User
  actor Admin
  participant Browser
  participant API
  participant DB
  participant Email
  User->>Browser: My Profile, Request a change
  Browser->>API: POST /api/auth/rectification-request
  API->>DB: rectification_requests row
  API->>Email: every other active admin or sysadmin, with a notification linking to /admin.html
  Admin->>Browser: admin page, row menu, Edit details
  Browser->>API: PATCH /api/users/:id
  Note over API: validates names, email format and uniqueness (409), not on oneself, not on a sysadmin unless sysadmin
  API->>DB: user details updated
```

### 4.7 Terms & Conditions Acceptance (GDPR)

On every page, the navigation checks whether the user has accepted the current Terms and Conditions; `terms.html` is standalone, with no navbar and no `initNav()`.

```mermaid
sequenceDiagram
  actor User
  participant Browser
  participant API
  participant DB
  Browser->>API: GET /api/auth/me
  API-->>Browser: user and current_terms_version (from app_settings.terms_version)
  alt user.terms_version is lower than current_terms_version or null
    Browser->>Browser: redirect to /terms.html with next set to the current page
    Browser->>API: GET /api/app-settings/terms
    API-->>Browser: version and HTML content
    User->>Browser: ticks the checkbox, which enables the button
    Browser->>API: POST /api/auth/accept-terms
    API->>DB: terms version and timestamp on the user row
    Browser->>User: redirect to next
  end
```

---

## 5. Database Schema

### 5.1 Auth

```mermaid
erDiagram
  users }o--o| users : "invited_by"
  rectification_requests }o--|| users : "user_id"
  login_challenges }o--|| users : "user_id"
  trusted_devices }o--|| users : "user_id"
  app_settings }o--o| users : "updated_by"
  team_assistant_settings }o--o| users : "updated_by"
  pipeline_year_targets }o--|| pipeline_years : "pipeline_year_id"
  pipeline_year_targets }o--o| users : "entered_by"
  pipeline_stage_weights }o--o| users : "updated_by"
  pipeline_stage_weight_history }o--o| users : "entered_by"
  terms_versions }o--o| users : "published_by"
```

```sql
users (
  id                UUID PRIMARY KEY,
  email             VARCHAR UNIQUE NOT NULL,
  first_name        VARCHAR NOT NULL,
  last_name         VARCHAR NOT NULL,
  role              VARCHAR NOT NULL CHECK (role IN ('admin','user','sysadmin')),  -- 018_sysadmin_role.sql
  status            VARCHAR NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','active','disabled')),
  password_hash     VARCHAR,
  invite_token_hash VARCHAR(64),    -- migration 036: sha256 of the invite token
  invite_expires    TIMESTAMPTZ,
  reset_token_hash  VARCHAR(64),    -- migration 036: sha256 of the reset token
  reset_expires     TIMESTAMPTZ,
  invited_by        UUID REFERENCES users(id),
  terms_version     INTEGER,          -- migration 014: last accepted T&C version (NULL = never accepted)
  terms_accepted_at TIMESTAMPTZ,      -- migration 014: timestamp of last acceptance
  password_changed_at TIMESTAMPTZ,    -- migration 033: set by change-password, reset-password, activate
  two_step_method   TEXT NOT NULL DEFAULT 'email',  -- migration 034: no CHECK, the values live in api/src/lib/two-step.js
  created_at        TIMESTAMPTZ DEFAULT NOW()
)

rectification_requests (              -- migration 033: register of the corrections a user asks the admins for
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)
-- Deleted by POST /api/users/:id/anonymize (the message is free text with personal data); the admins'
-- notifications of a request reference it (notifications.rectification_request_id, indexed) and are deleted with it.

login_challenges (                    -- migration 034: one open sign-in step per login; several per user coexist
  id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,    -- sha256 of the pdash_challenge cookie
  method TEXT NOT NULL, code_hash TEXT NOT NULL,   -- HMAC-SHA256(JWT_SECRET, id:code), never the code
  code_expires_at TIMESTAMPTZ NOT NULL, code_sent_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0, sends INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL
)
trusted_devices (                     -- migration 034: skip the code for 30 days; neither IP nor raw user agent is stored
  id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,    -- sha256 of the pdash_device cookie
  label TEXT NOT NULL, kind TEXT NOT NULL,   -- 'desktop' | 'mobile'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), expires_at TIMESTAMPTZ NOT NULL, last_used_at TIMESTAMPTZ
)
-- Both deleted by revokeTwoStepState() on every credential or account-state change (api/src/services/two-step.js).

app_settings (                        -- migration 015: generic key/value store for admin-managed config
  key        VARCHAR(100) PRIMARY KEY,
  value      TEXT         NOT NULL,
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_by UUID         REFERENCES users(id) ON DELETE SET NULL
)
-- Seeded rows: 'terms_version' (integer string), 'terms_content' (HTML) — now repurposed as
-- pure draft storage (migration 019, see terms_versions below); no longer read by the
-- acceptance gate or by GET /api/auth/me's current_terms_version.

team_assistant_settings (             -- migration 040: single row (id = 1), a save-contract entity
  id              SMALLINT PRIMARY KEY CHECK (id = 1),
  seniority_below SMALLINT NOT NULL CHECK (seniority_below BETWEEN 0 AND 8),
  seniority_above SMALLINT NOT NULL CHECK (seniority_above BETWEEN 0 AND 8),
  version         INTEGER  NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by      UUID REFERENCES users(id) ON DELETE SET NULL
)
-- The seniority window of the Team assistant's alternatives; seeded 2 below / 1 above.

pipeline_year_targets (               -- migration 041: append-only target history per pipeline year
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_year_id UUID NOT NULL REFERENCES pipeline_years(id) ON DELETE CASCADE,
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  effective_date   DATE NOT NULL,
  reason           TEXT,              -- null only for the first revision
  entered_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  entered_by       UUID REFERENCES users(id) ON DELETE SET NULL
)

pipeline_stage_weights (              -- migration 041: single row (id = 1), a save-contract entity
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  sip SMALLINT, expected SMALLINT, anticipated SMALLINT, committed SMALLINT,  -- 0-100, non-decreasing
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL
)
-- Seeded 1 / 70 / 90 / 100; Draft and Canceled have no column (0 by definition).

pipeline_stage_weight_history (       -- migration 044: append-only, one row per accepted save of the weights
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sip SMALLINT, expected SMALLINT, anticipated SMALLINT, committed SMALLINT,  -- same CHECKs as pipeline_stage_weights
  effective_from TIMESTAMPTZ NOT NULL,   -- '-infinity' on the seed row
  entered_by UUID REFERENCES users(id) ON DELETE SET NULL
)

pipeline_snapshots (                  -- migration 042: append-only snapshot header
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  as_of            DATE NOT NULL,
  kind             TEXT NOT NULL,     -- 'month_end' | 'on_request'; one month_end per as_of (partial unique index)
  label            TEXT,
  taken_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  taken_by         UUID REFERENCES users(id) ON DELETE SET NULL,  -- null = automatic
  w_sip SMALLINT, w_expected SMALLINT, w_anticipated SMALLINT, w_committed SMALLINT,  -- weights in force
  phasing_recorded BOOLEAN NOT NULL DEFAULT false
)

pipeline_snapshot_deals (             -- migration 042: one row per proposal (reference version), no FK to deals
  snapshot_id UUID NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE,
  cost_grid_id UUID, version_id UUID, proposal_name TEXT, version_label TEXT,
  pipeline_year INTEGER, stage TEXT,   -- Canceled included, Draft never
  client_id UUID, client_name TEXT, client_group_id UUID, owner_id UUID,
  currency TEXT, currency_rate NUMERIC, fee_original NUMERIC(14,2), fee_eur NUMERIC(14,2),
  PRIMARY KEY (snapshot_id, cost_grid_id)
)

pipeline_snapshot_runs (              -- migration 042: failed month-end attempts only
  id UUID PRIMARY KEY, as_of DATE NOT NULL, attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trigger TEXT NOT NULL,              -- 'automatic' | 'retry'
  error TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL
)

pipeline_snapshot_phasing (           -- migration 043: monthly phasing of the snapshot's deals, no FK to versions/projects/deals
  snapshot_id UUID NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                 -- 'proposal' | 'project'
  entity_id UUID NOT NULL,            -- the reference version or the project
  cost_grid_id UUID NOT NULL,         -- the deal the row belongs to
  entity_name TEXT, currency TEXT,    -- the project's; null for a proposal
  month CHAR(7) NOT NULL,             -- 'YYYY-MM', whole arc of months
  hours NUMERIC(12,1),                -- null for a project
  amount_original NUMERIC(14,2) NOT NULL, amount_eur NUMERIC(14,2) NOT NULL,
  PRIMARY KEY (snapshot_id, kind, entity_id, month)
)
-- No route updates or deletes a row of the four snapshot tables.

terms_versions (                      -- migration 019: immutable, append-only, never UPDATEd/DELETEd
  id           UUID PRIMARY KEY,
  version      INTEGER UNIQUE NOT NULL,
  content      TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_by UUID REFERENCES users(id)
)
```

### 5.2 Configuration

```mermaid
erDiagram
  clients }o--o| client_groups : "group_id"
  ratecards }o--o| clients : "client_id"
  ratecard_entries }o--|| ratecards : "ratecard_id"
  ratecard_entries }o--|| roles : "role_id"
  currency_rates }o--|| currencies : "currency_code"
  currency_rates }o--o| users : "created_by"
  resources }o--o| roles : "role_id"
  resources }o--o| users : "user_id"
  resource_aliases }o--o| resources : "resource_id"
  resource_aliases }o--o| users : "created_by"
  resource_project_contributions }o--|| resources : "resource_id"
  topics }o--o| topics : "merged_into"
  topics }o--o| users : "created_by"
  description_topic_state }o--|| projects : "project_id"
  description_topic_links }o--|| projects : "project_id"
  description_topic_links }o--|| topics : "topic_id"
  attribute_list_items }o--|| attribute_lists : "list_id"
  programs {
  }
  profile_unmatched {
  }
  profile_project_state {
  }
  profile_job_runs {
  }
```

```sql
clients (
  id         UUID PRIMARY KEY,
  name       VARCHAR NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
)

programs (
  id         VARCHAR PRIMARY KEY,   -- user-defined string e.g. "PROG_01"
  uid        UUID NOT NULL UNIQUE DEFAULT uuid_generate_v4(),  -- 047: public identifier in program.html?programId=
  name       VARCHAR NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  version    INTEGER NOT NULL DEFAULT 0  -- 037: save-contract version (not checked yet)
)

roles (
  id             UUID PRIMARY KEY,
  label          VARCHAR NOT NULL,
  code           VARCHAR NOT NULL UNIQUE,
  team           VARCHAR,
  hourly_rate    DECIMAL(10,2),
  rate_overrides JSONB NOT NULL DEFAULT '{}',  -- migration 013: per-currency agency defaults e.g. {"USD": 140}
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  version        INTEGER NOT NULL DEFAULT 0,   -- 037: save-contract version, checked by every write
  department     VARCHAR(100),                 -- 039: role attributes, all optional
  discipline     VARCHAR(100),                 -- 039: one family per discipline (api/src/lib/role-attributes.js)
  family         VARCHAR(100),                 -- 039: alternatives come from the same family
  seniority      SMALLINT,                     -- 039: CHECK 1-9
  description    TEXT                          -- 039
)

ratecards (
  id         UUID PRIMARY KEY,
  client_id  UUID REFERENCES clients(id),  -- required on create; NULL only after its client is deleted (ON DELETE SET NULL)
  name       VARCHAR NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  version    INTEGER NOT NULL DEFAULT 0  -- 035; since 037 checked by every write of the card
)

ratecard_entries (
  id             UUID PRIMARY KEY,
  ratecard_id    UUID NOT NULL REFERENCES ratecards(id) ON DELETE CASCADE,
  role_id        UUID NOT NULL REFERENCES roles(id),
  hourly_rate    DECIMAL(10,2),               -- NULL = no client EUR rate, the agency default applies (029)
  rate_overrides JSONB NOT NULL DEFAULT '{}',  -- per-currency overrides for this client e.g. {"USD": 120}
  UNIQUE (ratecard_id, role_id)
)

change_log (                         -- 037: one full snapshot per successful save, no route reads it
  id          BIGSERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,          -- 'role', 'ratecard'
  entity_id   TEXT NOT NULL,
  version     INTEGER NOT NULL,       -- the version after the save; a delete logs the stored one + 1
  action      TEXT NOT NULL,          -- create, update, update-entries, delete, role-deleted
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  snapshot    JSONB NOT NULL
)

currencies (                          -- migration 012: master table, seeded with 20 codes
  code         VARCHAR(10)   PRIMARY KEY,
  symbol       VARCHAR(10)   NOT NULL,
  name         VARCHAR(100)  NOT NULL,
  locale       VARCHAR(20)   NOT NULL,
  active       BOOLEAN       NOT NULL DEFAULT false,  -- EUR is always active and locked at 1:1
  current_rate DECIMAL(10,6) NOT NULL DEFAULT 1.0,
  updated_at   TIMESTAMP     NOT NULL DEFAULT NOW()
)

currency_rates (                      -- migration 012: append-only rate-change history log
  id            SERIAL PRIMARY KEY,
  currency_code VARCHAR(10)   NOT NULL REFERENCES currencies(code),
  rate          DECIMAL(10,6) NOT NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT NOW(),
  created_by    UUID          REFERENCES users(id)
)

resources (                           -- migration 020: standalone resource registry, first of four
                                       -- planned resource-allocation cycles (see docs/superpowers/
                                       -- specs/2026-09-23-team-attribute-lists-design.md)
  id              UUID PRIMARY KEY,
  first_name      VARCHAR NOT NULL,
  last_name       VARCHAR NOT NULL,
  email           VARCHAR NOT NULL,
  role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,  -- migration 025 (2026-09-25):
                                       -- replaced the free-text job_title; by id, so renaming a role's
                                       -- label/code propagates, and a role in use cannot be deleted
  job_description TEXT,
  user_id         UUID REFERENCES users(id) ON DELETE SET NULL,  -- optional link to a PDash account
  status          VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

resource_aliases (                    -- migration 024 (Cycle 3b): links a free-text owner name found in
                                       -- uploaded actuals to a resource
  id               UUID PRIMARY KEY,
  alias_normalized TEXT NOT NULL UNIQUE, -- match key: lowercased, accent-stripped, tokens sorted
  display_name     TEXT NOT NULL,        -- the name as the admin saw/typed it, for the UI
  resource_id      UUID REFERENCES resources(id) ON DELETE CASCADE,  -- NULL = ignored name (not a person)
  created_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by       UUID REFERENCES users(id) ON DELETE SET NULL,     -- last (re)assignment
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

profile_unmatched (                   -- migration 024 (Cycle 3b): owner names from actuals that could not be
                                       -- matched (or matched ambiguously), rebuilt by
                                       -- api/src/services/resource-matching.js refreshUnmatched().
                                       -- Keyed by project_code, NOT project id: timesheets are keyed by
                                       -- project_code and projects.code is not unique.
  project_code           VARCHAR(100) NOT NULL,
  name_normalized        TEXT NOT NULL,
  display_name           TEXT NOT NULL,
  hours                  NUMERIC NOT NULL DEFAULT 0,
  candidate_resource_ids JSONB NOT NULL DEFAULT '[]',  -- non-empty = ambiguous (several active namesakes)
  PRIMARY KEY (project_code, name_normalized)
)

-- Cycle 3c profile engine (migration 026; narrative: docs/api/profile-engine.md)
resource_project_contributions (       -- one row per (resource, project code): that person's hours on that code
  resource_id  UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  project_code VARCHAR(100) NOT NULL,
  data         JSONB NOT NULL,          -- { projectName, hours, first, last, roles{}, tasks{} }
  computed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id, project_code)
)

profile_project_state (                -- the recalculation queue AND per-code state (in queue = queued_at IS NOT NULL)
  project_code      VARCHAR(100) PRIMARY KEY,
  queued_at         TIMESTAMPTZ,
  last_processed_at TIMESTAMPTZ,
  last_error        TEXT,
  last_rows         INTEGER,
  last_resources    INTEGER
)

profile_job_runs (                     -- run history, pruned to the latest 50 by the engine
  id           BIGSERIAL PRIMARY KEY,
  started_at   TIMESTAMPTZ NOT NULL,
  finished_at  TIMESTAMPTZ,
  trigger_type VARCHAR(20) NOT NULL CHECK (trigger_type IN ('scheduled','manual','bootstrap')),
  projects     INTEGER NOT NULL DEFAULT 0,
  resources    INTEGER NOT NULL DEFAULT 0,
  error        TEXT
)
-- resources also gained (migration 026): profile JSONB (cached aggregated profile, NULL = none) and
-- profile_computed_at TIMESTAMPTZ. app_settings gained defaults profile_job_interval_min='10', profile_job_enabled='true'.

-- Profile descriptions -> topics cycle (migration 028; narrative: docs/api/topics.md, docs/api/profile-engine.md)
topics (                               -- shared, admin-curated competence vocabulary; never physically deleted
  id              UUID PRIMARY KEY,
  name            VARCHAR(100) NOT NULL,
  name_normalized VARCHAR(100) NOT NULL UNIQUE,
  status          VARCHAR(20) NOT NULL DEFAULT 'proposed' CHECK (status IN ('approved','proposed','rejected')),
  merged_into     UUID REFERENCES topics(id),   -- non-null = absorbed by another topic
  created_by / updated_by UUID REFERENCES users(id), created_at / updated_at TIMESTAMPTZ
)
description_topic_state (              -- per description extraction cache/error; task_key '' = project description,
  project_id UUID, task_key TEXT,      -- else the normalised task name (task ids are not stable)
  text_hash TEXT, extracted_at TIMESTAMPTZ, last_error TEXT,   -- PK (project_id, task_key)
)
description_topic_links (              -- which topics a description produced
  project_id UUID, task_key TEXT, topic_id UUID REFERENCES topics(id)   -- PK of all three
)
-- app_settings gained topic_extraction_enabled='true' (kill switch for the LLM extraction).

attribute_lists (                     -- migration 020: generic, agnostic tag/taxonomy system —
                                       -- seeded with 4 empty lists (Market, Brand, Therapeutic Area,
                                       -- Service Type); admin can create more via attribute-lists.html
  id          UUID PRIMARY KEY,
  name        VARCHAR NOT NULL,       -- rename-able display name
  slug        VARCHAR(100) NOT NULL UNIQUE,  -- generated once at creation, immutable thereafter
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

attribute_list_items (                -- migration 020: no physical DELETE anywhere in the API —
                                       -- only active/inactive, so a tag applied elsewhere can never
                                       -- vanish out from under it in a future cycle
  id          UUID PRIMARY KEY,
  list_id     UUID NOT NULL REFERENCES attribute_lists(id) ON DELETE CASCADE,
  label       VARCHAR NOT NULL,
  status      VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (list_id, lower(label))       -- migration 021: case-insensitive per-list uniqueness
)
```

### 5.3 Cost Grid

```mermaid
erDiagram
  cost_grids }o--|| users : "owner_id"
  cost_grid_versions }o--|| cost_grids : "cost_grid_id"
  cost_grid_versions }o--o| ratecards : "ratecard_id"
  cost_grid_versions }o--o| clients : "client_id"
  cost_grid_versions }o--|| currencies : "currency"
  phases }o--|| cost_grid_versions : "version_id"
  tasks }o--|| phases : "phase_id"
  task_roles }o--|| tasks : "task_id"
  task_roles }o--|| roles : "role_id"
  cg_version_projects }o--|| cost_grid_versions : "cost_grid_version_id"
  cg_version_projects }o--|| projects : "project_id"
  cost_grid_version_tags }o--|| cost_grid_versions : "version_id"
  cost_grid_version_tags }o--|| attribute_list_items : "item_id"
```

```sql
cost_grids (
  id         UUID PRIMARY KEY,
  name       VARCHAR NOT NULL,
  owner_id   UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  version    INTEGER NOT NULL DEFAULT 0  -- 037: save-contract version (not checked yet)
)

cost_grid_versions (
  id            UUID PRIMARY KEY,
  cost_grid_id  UUID NOT NULL REFERENCES cost_grids(id) ON DELETE CASCADE,
  label         VARCHAR NOT NULL,
  pipeline      VARCHAR CHECK (pipeline IN
                ('Draft','SIP','Expected','Anticipated','Committed','Canceled')),
  pipeline_year INTEGER,              -- year bucket (FK enforced at app level via pipeline_years)
  start_date    VARCHAR(6),           -- YYYYMM (migration 007 changed from DATE)
  end_date      VARCHAR(6),           -- YYYYMM (migration 007 changed from DATE)
  currency      VARCHAR(10) NOT NULL DEFAULT 'EUR' REFERENCES currencies(code),  -- migration 012
  currency_rate DECIMAL(10,6) NOT NULL DEFAULT 1.0,                              -- migration 012
  note          TEXT,
  locked        BOOLEAN DEFAULT FALSE,
  ratecard_id   UUID REFERENCES ratecards(id),
  client_id     UUID REFERENCES clients(id) ON DELETE SET NULL,  -- migration 008
  project_name  VARCHAR(255) NOT NULL DEFAULT '',                -- migration 009
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  version       INTEGER NOT NULL DEFAULT 0  -- 037: save-contract version (not checked yet)
)

phases (
  id         UUID PRIMARY KEY,
  version_id UUID NOT NULL REFERENCES cost_grid_versions(id) ON DELETE CASCADE,
  title      VARCHAR NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
)

tasks (
  id          UUID PRIMARY KEY,
  phase_id    UUID NOT NULL REFERENCES phases(id) ON DELETE CASCADE,
  title       VARCHAR NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  start_date  VARCHAR(8)  NOT NULL DEFAULT '',   -- YYYYMMDD
  end_date    VARCHAR(8)  NOT NULL DEFAULT '',   -- YYYYMMDD
  ptc         DECIMAL(10,2) DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0
)

task_roles (
  id            UUID PRIMARY KEY,
  task_id       UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  role_id       UUID NOT NULL REFERENCES roles(id),
  days          DECIMAL(6,2),
  rate_override DECIMAL(10,2),      -- per-task rate override
  months        JSONB,              -- { "YYYYMM": days }
  rate_is_custom BOOLEAN NOT NULL DEFAULT false  -- migration 031: the rate was written by hand (Custom)
)

cg_version_projects (
  cost_grid_version_id UUID NOT NULL REFERENCES cost_grid_versions(id) ON DELETE CASCADE,
  project_id           UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name         VARCHAR,     -- snapshot at link time
  task_ids             JSONB NOT NULL DEFAULT '[]'::jsonb,  -- migration 016: cost-grid task IDs mapped to this project
  task_names_direct    JSONB NOT NULL DEFAULT '[]'::jsonb,  -- migration 017: task names assigned via "Add to project"
  PRIMARY KEY (cost_grid_version_id, project_id)
)

cost_grid_version_tags (              -- migration 022: attribute_lists tags assigned to a proposal —
                                       -- Cycle 2 of the resource-allocation initiative. No cascade on
                                       -- item_id: items are never physically deleted (Cycle 1 design).
  version_id UUID NOT NULL REFERENCES cost_grid_versions(id) ON DELETE CASCADE,
  item_id    UUID NOT NULL REFERENCES attribute_list_items(id),
  PRIMARY KEY (version_id, item_id)
)
```

### 5.4 Projects

```mermaid
erDiagram
  projects }o--o| clients : "client_id"
  projects }o--o| programs : "program_id"
  projects }o--o| cost_grid_versions : "cg_version_id"
  projects }o--|| currencies : "currency"
  projects }o--|| users : "owner_id"
  project_tasks }o--|| projects : "project_id"
  project_tags }o--|| projects : "project_id"
  project_tags }o--|| attribute_list_items : "item_id"
  project_smartsheet_links |o--|| projects : "project_id"
  project_smartsheet_links }o--o| users : "linked_by"
  project_smartsheet_baseline }o--|| project_smartsheet_links : "link_id"
  project_smartsheet_readings |o--|| project_smartsheet_links : "project_id"
  project_smartsheet_readings }o--o| users : "read_by"
```

```sql
projects (
  id            UUID PRIMARY KEY,
  name          VARCHAR NOT NULL,
  code          VARCHAR(100),       -- migration 012: D365 Project ID, separate from the internal UUID
  program_id    VARCHAR REFERENCES programs(id),
  client_id     UUID REFERENCES clients(id),
  start_date    CHAR(6),            -- YYYYMM
  end_date      CHAR(6),            -- YYYYMM
  currency      VARCHAR(10) NOT NULL DEFAULT 'EUR' REFERENCES currencies(code),  -- migration 012
  pipeline      VARCHAR,
  status        VARCHAR,
  owner_id      UUID NOT NULL REFERENCES users(id),
  cg_version_id UUID REFERENCES cost_grid_versions(id),
  description   TEXT NOT NULL DEFAULT '',  -- migration 027 (profile descriptions cycle): free text, feeds topic extraction
  phasing       JSONB,              -- { "YYYYMM": amount }
  ptc           JSONB,              -- [{ label, amount, month }]
  planning      JSONB,              -- { "YYYYMM": hours } monthly hour planning
  groups        JSONB,              -- [{ name, roles[] }] functional role groups
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  version       INTEGER NOT NULL DEFAULT 0  -- 037: save-contract version (not checked yet)
)

project_tasks (
  id                   UUID PRIMARY KEY,
  project_id           UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name                 VARCHAR NOT NULL,
  billable             BOOLEAN DEFAULT TRUE,
  completed            BOOLEAN DEFAULT FALSE,
  start_date           CHAR(8),     -- YYYYMMDD (migration 012 widened from CHAR(6)/YYYYMM)
  end_date             CHAR(8),     -- YYYYMMDD (migration 012 widened from CHAR(6)/YYYYMM)
  monthly_distribution JSONB,       -- { "YYYYMM": percent }
  resources            JSONB,       -- [{ role, soldHours, hourlyRate }]
  sort_order           INTEGER DEFAULT 0,
  description          TEXT NOT NULL DEFAULT ''  -- migration 027 (backfilled once from the proposal note / task descriptions)
)

project_tags (                        -- migration 022: attribute_lists tags of a project. Since Cycle 3a
                                       -- (2026-09-25) this is the SOLE source of a project's tags, linked
                                       -- to a proposal or not: seeded once from cost_grid_version_tags on
                                       -- the first null -> value cg_version_id transition (only if the
                                       -- project has no tags yet), then edited independently. Migration
                                       -- 023 backfilled already-linked projects.
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  item_id    UUID NOT NULL REFERENCES attribute_list_items(id),
  PRIMARY KEY (project_id, item_id)
)

project_smartsheet_links (            -- migration 045: the Smartsheet sheet of a project; own id for the save contract
  id         UUID PRIMARY KEY,
  project_id UUID NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  sheet_id   TEXT NOT NULL UNIQUE,    -- Smartsheet's numeric id
  permalink  TEXT NOT NULL,
  sheet_name TEXT NOT NULL,
  origin     TEXT NOT NULL,           -- 'created' | 'linked'
  linked_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  linked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  version    INTEGER NOT NULL DEFAULT 0
)

project_smartsheet_baseline (         -- migration 045: the dates written into a created sheet; none for a linked one
  id            UUID PRIMARY KEY,
  link_id       UUID NOT NULL REFERENCES project_smartsheet_links(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,        -- 'phase' | 'task' | 'milestone'
  name          TEXT NOT NULL,
  pdash_task_id UUID,
  start_date    DATE,
  end_date      DATE,
  sort_order    INTEGER NOT NULL
)

project_smartsheet_readings (         -- migration 046: the last reading of the linked sheet's schedule
  project_id UUID PRIMARY KEY REFERENCES project_smartsheet_links(project_id) ON DELETE CASCADE,
  rows       JSONB NOT NULL DEFAULT '[]',  -- normalised rows only, no other sheet column
  read_at    TIMESTAMPTZ,
  read_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  broken_at  TIMESTAMPTZ,             -- set on a Smartsheet 403/404, cleared by the next reading
  truncated  BOOLEAN NOT NULL DEFAULT false
)
```

### 5.5 Client Groups and POT Targets

```mermaid
erDiagram
  pots }o--o| client_groups : "client_group_id"
  pots }o--o| clients : "client_id"
  pot_history }o--|| pots : "pot_id"
  pot_history }o--o| users : "changed_by"
  pipeline_years {
  }
```

```sql
client_groups (
  id         UUID PRIMARY KEY,
  name       VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- clients.group_id UUID REFERENCES client_groups(id) ON DELETE SET NULL  (added in migration 005)
-- uq_clients_name_lower ON clients (lower(name)), uq_client_groups_name_lower ON client_groups (lower(name))  (migration 038)

pots (
  id              UUID PRIMARY KEY,
  client_group_id UUID REFERENCES client_groups(id) ON DELETE CASCADE,
  client_id       UUID REFERENCES clients(id) ON DELETE CASCADE,
  special_label   VARCHAR(255),              -- migration 010: virtual target (e.g. "New Biz")
  year            INTEGER NOT NULL,
  amount          NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  -- CONSTRAINT pots_target_one: exactly one of client_group_id / client_id / special_label (migration 032); unique (special_label, year) when special_label is set
)

pot_history (
  id         UUID PRIMARY KEY,
  pot_id     UUID NOT NULL REFERENCES pots(id) ON DELETE CASCADE,
  old_value  NUMERIC(14,2),
  new_value  NUMERIC(14,2) NOT NULL,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note       VARCHAR(500)               -- migration 011: optional change justification
)

pipeline_years (
  id         UUID PRIMARY KEY,
  year       INTEGER NOT NULL UNIQUE,
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)
```

### 5.6 Sharing

```mermaid
erDiagram
  resource_shares }o--|| users : "user_id"
```

```sql
resource_shares (
  id            UUID PRIMARY KEY,
  resource_type VARCHAR NOT NULL CHECK (resource_type IN ('cost_grid','project')),
  resource_id   UUID NOT NULL,
  user_id       UUID NOT NULL REFERENCES users(id),
  permission    VARCHAR NOT NULL CHECK (permission IN ('owner','editor','viewer')),
  shared_by     UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (resource_type, resource_id, user_id)
)
```

### 5.7 Notifications

```mermaid
erDiagram
  notifications }o--|| users : "user_id"
  notifications }o--o| rectification_requests : "rectification_request_id"
```

```sql
notifications (
  id         UUID PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       VARCHAR(50)  NOT NULL DEFAULT 'info',
  title      VARCHAR(255) NOT NULL,
  body       TEXT,
  url        VARCHAR(500),          -- optional deep-link inside the app
  url_label  VARCHAR(100),
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rectification_request_id UUID REFERENCES rectification_requests(id) ON DELETE CASCADE  -- migration 033
)
```

### 5.8 Timesheets

```mermaid
erDiagram
  timesheets }o--o| users : "uploaded_by"
```

```sql
timesheets (
  id           UUID PRIMARY KEY,
  project_code VARCHAR NOT NULL,    -- D365 Project ID
  data         JSONB NOT NULL,      -- array of parsed XLS rows
  uploaded_by  UUID REFERENCES users(id),
  uploaded_at  TIMESTAMPTZ DEFAULT NOW()
)
```

`data` JSONB row shape:
```json
{
  "date": "YYYY-MM-DD",
  "role": "CODE - LABEL",
  "owner": "Name",
  "hours": 8.0,
  "task": "Task name",
  "notes": "",
  "projectId": "D365ID",
  "projectName": "Name",
  "fee": 65.0
}
```

`fee` is resolved once at upload time (`POST /api/timesheets/upload`) by matching `task`+`role` against the linked project's `project_tasks.resources[].hourlyRate` (same case-insensitive, first-resource-fallback logic as `js/core.js`'s `findRate()`, ported to the backend as `api/src/lib/rate-resolve.js`'s `resolveFee()`), never recomputed later — a rate change after upload never retroactively alters a stored `fee`. Rows uploaded before this field existed have no `fee` key; every consumer treats that identically to a resolved `fee` of `0`. Since `projects.code` has no uniqueness constraint (`012_project_code.sql`), the project used for this lookup — and for `GET /api/timesheets`'s `client_name`/`project_name`/`currency`/`pipeline_year` columns (below) — is resolved via a `LEFT JOIN LATERAL (... ORDER BY created_at LIMIT 1)` scoped to the calling user's own visibility (owner or `resource_shares`), so a duplicate code never leaks another user's inaccessible project's name or rates; the predicate is factored into one shared `projectVisibilityPredicate()` helper in `api/src/routes/timesheets.js`, reused by `visibleCodes()` and both LATERAL joins.

### 5.9 Pipeline stage and project status

The stage lives on `cost_grid_versions.pipeline` and is propagated to `projects.pipeline`; the status lives on `projects.status`. The statuses a stage allows come from `getStatusRule()` in `js/lib/status-rules.js`; no rule restricts the move from one stage to another.

```mermaid
flowchart LR
  sip["SIP"]
  expected["Expected"]
  anticipated["Anticipated"]
  committed["Committed"]
  canceled["Canceled"]
  nsy["Not started yet"]
  sar["Started At Risk"]
  sta["Started"]
  poh["Put on hold"]
  cmp["Completed"]
  dis["status disabled"]
  sip --> dis
  expected --> nsy
  expected --> sar
  expected --> poh
  expected --> cmp
  anticipated --> nsy
  anticipated --> sar
  anticipated --> poh
  anticipated --> cmp
  committed --> sta
  committed --> sar
  committed --> poh
  committed --> cmp
  canceled --> dis
```

---

## 6. API Reference

### Auth

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | /api/auth/login | — | Login email + password |
| POST | /api/auth/logout | ✅ | Clear JWT cookie |
| GET | /api/auth/me | ✅ | Current user profile, incl. `created_at`, `terms_accepted_at`, `password_changed_at`, `two_step { method, destination }` |
| GET | /api/auth/admin-check | ✅ admin | 204 for admin/sysadmin, 403 otherwise; nginx's auth_request for handbook/restricted/ |
| POST | /api/auth/two-step/verify | — | `{ code, trustDevice }` against the `pdash_challenge` cookie: 400 `WRONG_CODE` (with `attemptsLeft`), 410 `CODE_EXPIRED`, 423 `LOCKED`, 401 `NO_CHALLENGE`; success sets the JWT cookie (and `pdash_device`) |
| POST | /api/auth/two-step/resend | — | New code for the open challenge: 429 `COOLDOWN` / `RATE_LIMITED`, 502 `SEND_FAILED` |
| DELETE | /api/auth/two-step | — | Drops the open challenge ("Back to sign in"); always 200 |
| GET | /api/auth/trusted-devices | ✅ | The user's unexpired trusted devices, `current` from the `pdash_device` cookie |
| DELETE | /api/auth/trusted-devices/:id | ✅ | Remove one of the user's own devices; 404 for another user's |
| DELETE | /api/auth/trusted-devices | ✅ | Remove all of the user's devices |
| POST | /api/auth/invite | admin | Invite new user; `201 { id, emailSent }` — a refused email keeps the pending user and answers `emailSent: false` |
| POST | /api/auth/:id/resend-invite | admin | Resend activation email to a pending user with a fresh 48h token; a refused email → `502 SEND_FAILED` |
| GET | /api/auth/invite/:token | — | Validate invite token |
| POST | /api/auth/activate | — | Set password, activate account; a refused password is `400 PASSWORD_RULE` |
| POST | /api/auth/forgot-password | — | Request password reset; always `200 {ok:true}` (refused email, unknown address, non-string body, throttled by address or IP, or a reset issued under 2 minutes ago included); see `docs/api/lib.md` (`auth-tokens.js`) |
| GET | /api/auth/reset-password/:token | — | Validate reset token |
| POST | /api/auth/reset-password | — | Set new password; a refused password is `400 PASSWORD_RULE` |
| POST | /api/auth/change-password | ✅ | Change password (authenticated); writes `password_changed_at` and answers `{ ok, password_changed_at }`. A wrong current password is `400 { error, field: 'currentPassword' }`, not 401 (the client would treat it as an expired session); a refused new password is `400 PASSWORD_RULE`; repeated wrong current passwords for one user from one address are `429 RATE_LIMITED` |
| POST | /api/auth/rectification-request | ✅ | `{ message }` (1–2000 characters after trim): records a `rectification_requests` row and notifies every other active admin/sysadmin (in-app + email), the request and its notifications in one transaction; `201 { ok: true }`. 5 per user per hour (`429 { code: 'RATE_LIMITED', retryIn }`); no other active admin/sysadmin → `409 { code: 'NO_RECIPIENT' }`, nothing recorded. The user's own details are not editable by the user |
| POST | /api/auth/accept-terms | ✅ | Record the acceptance of `{ version }`, the version the user read (writes `terms_version` + `terms_accepted_at`); no `version` → `400 version is required`; a version that is no longer the latest → `409 { code: 'STALE', version }` with the current one, nothing recorded |

### Users

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/users/search?email= | ✅ | Exact-email lookup of one active user |
| GET | /api/users/active-list | ✅ | List of all active users (id/email/firstName/lastName/role) — used by share modal and notification target picker; returns `role` so frontend can filter out admins |
| GET | /api/users | admin | List all users |
| GET | /api/users/:id | admin | Get user detail |
| PATCH | /api/users/:id | admin* | Update role, status, or `firstName`/`lastName`/`email` (trimmed, email lower-cased; 400 `{ error, field }` on an invalid field, 409 `{ error, field: 'email' }` on a duplicate (also when a concurrent request takes the address first), 400 on an anonymized user; one invalid field refuses the whole request). `role` accepts `admin`/`user`/`sysadmin` (2026-09) subject to `roleChangeError()`'s two-step promotion/demotion rules. *Mutating a target already `role='sysadmin'` — any field — additionally requires the actor to be sysadmin (`sysAdminTargetError()`, live DB role) |
| DELETE | /api/users/:id | admin* | Disable user (soft delete). *Same sysadmin-target protection as PATCH above |
| POST | /api/users/:id/anonymize | admin* | Permanently replace personal data with anonymous values (name → "[Deleted] User", email → `anon_<uuid>@deleted.local`); clears password hash and tokens; preserves operational records; one transaction. *Same sysadmin-target protection as PATCH above |

### Configuration

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET/POST | /api/clients | admin | List / create; a name taken regardless of case → 409 `NAME_TAKEN` |
| PATCH/DELETE | /api/clients/:id | admin | Update / delete; a rename to a taken name → 409 `NAME_TAKEN` |
| GET | /api/programs | ✅ | List `[{ id, uid, name }]` ordered by name (all authenticated users) |
| POST | /api/programs | ✅ | Create (2026-09: relaxed from admin — a non-admin proposal owner/editor can establish a program via costgrid.html's Generate Project flow) |
| PATCH | /api/programs/:id | ✅ | Update name (2026-09: relaxed from admin, same reason; if the program already has ≥1 linked project, caller must be admin or owner/editor on at least one of them) |
| DELETE | /api/programs/:id | admin | Delete (blocked while any project is still linked) |
| POST | /api/programs/:id/share | ✅ | Share every project in a program with a user; caller must be admin or owner/editor on at least one of the program's projects (2026-09 — this pre-existing route previously had no ownership check at all); answers `201 { ok, shared, emailSent }`, a refused email keeps the shares and the notifications |
| GET/POST | /api/roles | admin | List / create — `GET` returns `rate_overrides` JSONB field and (2026-12-17, migration 039) `department`, `discipline`, `family`, `seniority`, `description`; (2026-10-29) `POST` stores `rateOverrides`, and an `hourlyRate` or override value that is not a number ≥ 0 with its currency's decimals answers **400 `{ code: 'MONEY_RULE' }`** (`docs/api/lib.md` → `money-rules.js`) |
| PATCH/DELETE | /api/roles/:id | admin | (2026-11-17) Save contract: the body carries `version`, a stale or missing one → **409 `STALE`**, the answer is the saved role and a `change_log` row is written; deleting a role also bumps every rate card holding it (`docs/api/config.md`). Update / delete — `PATCH` accepts `rateOverrides` body field (saved to `rate_overrides` column); (2026-12-17) `POST`/`PATCH` accept the five role attributes, an invalid one → **400 `ROLE_RULE`**, and setting a discipline's family moves its other roles in the same transaction, listed in the answer's `moved` (`docs/api/config.md`); (2026-10-29) the `hourlyRate`/`rateOverrides` present in the body are checked, **400 `MONEY_RULE`**. `DELETE` → 400 if the role is used in cost grids (`task_roles`) or, since 2026-09-25, assigned to a team resource (`resources.role_id`; a race that trips the `resources` FK is mapped to the same 400, any other FK error falls through) |
| GET | /api/ratecards | ✅ | List (all authenticated users) |
| POST | /api/ratecards | admin | (2026-11-17) Every write of a rate card follows the save contract (`version` in the body, **409 `STALE`**, the card as answer, a `change_log` row). Create; `clientId` required (400, also for an unknown client). Under a client-row lock it returns the client's existing card (200, with `entries`) instead of creating a second one; a new card answers 201 with `version: 0` |
| GET | /api/ratecards/:id | ✅ | Detail (all authenticated users) |
| PATCH | /api/ratecards/:id | admin | Rename / update the rate card itself |
| PATCH | /api/ratecards/:id/entries | admin | Replaces the whole entry set in one transaction (2026-10-30): roles missing from the body lose their entry. `hourlyRate` may be `null` (agency default) when the entry has a currency override; every entry is checked first — an invalid amount or an entry with neither answers **400 `MONEY_RULE`** and changes nothing. (2026-11-11) The body is `{ version, entries }`: a bare array or a missing, non-integer or stale `version` → **409 `STALE`** (2026-11-17), a repeated role → 400, entries of a role that no longer exists are dropped; the response is the whole card with `version` incremented. Malformed ids → 400, unknown card → 404. Detail: `docs/api/config.md` |
| DELETE | /api/ratecards/:id | admin | Delete |

### Resources & Attribute Lists (2026-09)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET/POST | /api/resources | admin | List / create resource registry entries |
| PATCH/DELETE | /api/resources/:id | admin | Update (validates non-empty on any of `firstName`/`lastName`/`email`/`roleId` present in the body, matching POST; `roleId` non-UUID or unknown → 400, told apart from a bad linked `userId` by FK constraint name) / hard delete. `GET /api/resources` returns `role_id`, `role_label`, `role_code` (JOIN on `roles`), no `job_title`. Create, PATCH of `firstName`/`lastName`/`status`, and DELETE trigger a best-effort full rescan of the unmatched-names queue |
| GET | /api/resources/unmatched | admin | (2026-09, Cycle 3b; `project_list` added in the Team UX polish cycle) Owner names from uploaded actuals that could not be matched to a resource — `[{ name_normalized, display_name, hours, projects, project_list: [{code, name}], candidate_resource_ids }]`, hours summed and rounded to 2 decimals, ordered by hours desc; a non-empty `candidate_resource_ids` means ambiguous. `project_list` resolves each code's name via the same "oldest project per code" tie-break as `profile-jobs.js` (`projects.code` has no uniqueness constraint) — see `docs/api/resources.md` |
| POST | /api/resources/unmatched/rescan | admin | Recompute the whole queue from all uploaded actuals — `{ ok, unmatched }` |
| GET | /api/resources/:id/profile | admin | (2026-09, Cycle 3c) Cached experience profile — `{ profile, profile_computed_at }`; `profile` is `null` until calculated; 404 for an unknown or non-UUID id. Since the topics cycle `profile.topics` is resolved against `topics` at read time (approved only, merges followed). |
| POST | /api/profile-jobs/run | admin | (2026-09, Cycle 3c) Drain the profile queue now (trigger `manual`) — `{ ok, projects, resources, errors }`; 409 if another run holds the advisory lock. See `docs/api/profile-engine.md` |
| GET | /api/profile-jobs | admin | (2026-09, Cycle 3d) Console state for `profile-jobs.html` — `{ settings, schedule: { state, lastRunAt, nextRunAt }, queuedCount, projects: [...] }`, one row per project code known to the engine, in a single aggregated query |
| PUT | /api/profile-jobs/settings | admin | (Cycle 3d) `{ enabled: boolean, intervalMin: 1-1440 }`, strict JSON types (400 on numeric/boolean strings, floats, out-of-range); 200 echoes the saved settings, read back from `app_settings` |
| POST | /api/profile-jobs/rebuild | admin | (Cycle 3d) Queue every project code, then drain — `{ ok, projects, resources, errors }`; 409 if busy (the codes stay queued) |
| POST | /api/profile-jobs/projects/:code/process | admin | (Cycle 3d) Queue and process only one code (`processQueue('manual', { only: code })`); 404 if the code is unknown to the engine, 409 if busy |
| DELETE | /api/profile-jobs/projects/:code/queue | admin | (Cycle 3d) Take one code out of the queue without touching its already-computed contributions/profile; 404 if not tracked |
| GET | /api/profile-jobs/runs | admin | (Cycle 3d) Latest 50 recorded runs, newest first — `{ id, started_at, finished_at, trigger_type, projects, resources, error }` |
| PUT | /api/profile-jobs/topic-settings | admin | (Topics cycle, 2026-09-29) `{ enabled: boolean }` — kill switch for the LLM topic extraction (`app_settings.topic_extraction_enabled`); re-enabling re-queues every code. `GET /api/profile-jobs` also returns `topicSettings` and a per-code `topic_error`. See `docs/api/profile-engine.md` |
| GET | /api/topics | admin | (Topics cycle) Live topics with `usage_count`; `?status=approved\|proposed\|rejected` (400 otherwise). See `docs/api/topics.md` |
| POST | /api/topics | admin | Seed an approved topic `{ name }` — 400 invalid name or attribute-list value, 409 duplicate |
| PATCH | /api/topics/:id | admin | Rename `{ name }` — 409 on a duplicate or a merged topic |
| POST | /api/topics/:id/(approve\|reject\|restore) | admin | Status transitions; 409 on a wrong source status |
| POST | /api/topics/:id/merge | admin | `{ targetId }` — absorb into the target in one transaction; 400 self-merge, 409 merged/rejected target or an approved source into a non-approved target |
| GET/POST | /api/resources/aliases | admin | List aliases (with `display_name`, `created_by`/`updated_by`) / assign a name — body `{ name, resourceId }` or `{ name, ignore: true }`; 201 on create, 200 when the same resolution is sent again, `409 ALREADY_RESOLVED` with the current row when the name is already resolved another way (2026-11-19), 400 on empty/punctuation-only name, both/neither of `resourceId`/`ignore`, non-UUID or unknown `resourceId`); may point at an inactive resource (a leaver's history) |
| DELETE | /api/resources/aliases/:id | admin | Remove an alias — the name returns to the queue (404 if absent) |
| GET | /api/attribute-lists | ✅ | List (with active-item counts). 2026-09 (Cycle 2): relaxed from `admin` — `costgrid.html`/`project-config.html`'s Tags UI is used by non-admin editors, and the previous blanket admin-only guard silently broke it for them |
| POST | /api/attribute-lists | admin | Create a taxonomy list — `slug` is generated once via `slugify()` and rejected with 400 if it would exceed 100 characters |
| PATCH | /api/attribute-lists/:id | admin | Rename only — `slug` is never touched |
| GET | /api/attribute-lists/:id/items | ✅ | List items within a list. Relaxed to `✅` alongside the list-level `GET` above, same reason |
| POST | /api/attribute-lists/:id/items | admin | Create an item within a list — label unique per list, case-insensitively; 409 on a duplicate |
| PATCH | /api/attribute-lists/:id/items/:itemId | admin | Update `label` and/or `active`/`inactive` `status` — 409 if the new label duplicates another item in the same list |

No `DELETE` exists for lists or items — see `resources` vs `attribute_lists`/`attribute_list_items` in §5.2 for why.

**Ratecard integration in the cost grid editor**

- Client-specific rates are set in the **Rate card** sub-view of `master-clients.html` (`?client=<id>`, Master Data → Clients & groups). It lists all roles; custom rates override the agency default for that client.
- The cost grid version form has a **Rate card** dropdown. When a ratecard is selected, `costgrid.js` populates `_cgActiveRatecardMap` (roleId → rate) via `cgUpdateActiveRatecardMap()` (backed by the `loadRatecardsForDropdown()` cache in `ratecards.js`), which reads the entries through `cgRatecardMaps()` (`js/lib/costgrid-calc.js`): an entry with a `NULL` EUR rate stays out of the map, so the role's own rate applies.
- Rate cells in the grid use this map as the **baseline**: a cell is only marked yellow (`✎ custom`) when the user manually enters a value that differs from the ratecard rate. Clearing the cell restores the ratecard rate (not the bare agency default).
- The **👥 Add role** modal applies the same map: roles with a custom ratecard entry are highlighted with an indigo badge (`✦ rate €/h`) and a light purple row background. The rate stored in `_cgDraft.roles` on add is the ratecard rate, so no false positive "custom" flag on first render.
- `_cgActiveRatecardMap` is refreshed on: version open → `cgPopulateRatecardDropdown()`, ratecard dropdown change, and "Add role" modal open.

### Currencies

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/currencies/active | ✅ | Active currencies (dropdowns, money formatting) |
| GET | /api/currencies | admin | All currencies (active + inactive) plus last rate-update timestamp |
| POST | /api/currencies/:code/activate | admin | Activate a currency with an initial exchange rate; logs to `currency_rates` |
| PATCH | /api/currencies/:code/rate | admin | Update the exchange rate for an active non-EUR currency; logs to `currency_rates` |
| GET | /api/currencies/:code/history | admin | Chronological rate-change history for one currency |

### Cost Grid

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET/POST | /api/cost-grids | ✅ | List / create — list response includes `my_permission` computed for the calling user |
| GET | /api/cost-grids/budgets | ✅ | Pre-computed fee + PTC totals per version (all visible versions) |
| DELETE | /api/cost-grids/:id | owner/admin | Delete |
| GET/POST | /api/cost-grids/:id/versions | ✅ | List / create version — both accept `clientId`; (2026-10-24) A malformed, impossible or inverted date answers **400 `{ code: 'DATE_RULE' }`** before any write — see CLAUDE.md's "Dates"; (2026-10-29) the rate is set by the server from the currency (EUR 1), a body `currencyRate` is ignored, an inactive currency answers **400 `{ code: 'CURRENCY_RULE' }`** — see §5's `version-rate.js` in `docs/api/lib.md`; (2026-11-04) POST accepts `pipelineYear` — an existing, active pipeline year stored on the Draft, else **400** before any write (`pipeline-year.js` in `docs/api/lib.md`) |
| PUT | /api/cost-grids/:id/versions/:vId | owner/admin | The editor's Save (2026-11-18, save contract cycle 2): `{ version, header?, structure? }` in one `versionedWrite` — `header` holds only changed fields among `label`, `pipeline`, `startDate`, `endDate`, `currency`, `note`, `ratecardId`, `clientId`, `projectName` (any other → **400 `Unknown field: <name>`**), `structure` is `{ phases, roles }`; neither → **400 `Nothing to update`**; a stale or missing `version` → **409 `STALE`**. The rules keep their codes: `DATE_RULE` (period and tasks checked together, against the stored tasks when there is no `structure`), `PROJECT_RULE` and `CURRENCY_RULE` (the rate follows the currency and is decided here: EUR 1, a new currency its live rate, the same currency keeps its rate), `STRUCTURE_RULE`, `MONEY_RULE` (amounts checked in the currency after the header). `header.pipeline` must be one of the five stages, never `Draft`, and a Draft's stage changes only through publish (**400**). A stage change is written to every linked project (`cg_version_projects` or `projects.cg_version_id`) in the same transaction, each a logged `project` update. Answers the `cost_grid_version` snapshot: the header with `version` plus `structure.phases` |
| DELETE | /api/cost-grids/:id/versions/:vId | owner/admin | Delete a Draft version |
| POST | /api/cost-grids/:id/versions/:vId/duplicate | owner/admin | Full copy of a version (backs the editor's "+ New version", 2026-10) `{ label }` (required, trimmed; 400 if blank) → 201 `{ id }`. One transaction: header incl. the source's `currency_rate` snapshot, client, project name, note, rate card, dates; phases → tasks → task_roles (fresh ids, hours/rates/months); tags. The copy is always Draft, unlocked, no project links, with the source's pipeline year when the source is a Draft and none otherwise (2026-11-04); any failure rolls back (no half-built version) |
| POST | /api/cost-grids/:id/versions/:vId/publish | owner/admin | Publish a Draft version to SIP — one-way, and permanently deletes the proposal's other Draft versions; keeps the Draft's pipeline year, or sets the current year when it has none (2026-11-04); (2026-11-18) writes `SIP` on the linked projects in the same transaction and bumps the version, so an editor left open gets **409 `STALE`** on its next Save |
| POST | /api/cost-grids/:id/versions/:vId/refresh-rate | owner/admin | Re-snapshot the version's `currency_rate` from its currency's current rate (EUR 1), under the version lock; (2026-10-29) an inactive currency answers **400 `CURRENCY_RULE`** (was 404) |
| GET | /api/cost-grids/:id/versions/:vId/structure | ✅ | `{ phases, version }`; the structure is saved by the Save route above |
| GET/POST | /api/cost-grids/:id/versions/:vId/linked-projects | owner/admin | List / link projects; (2026-11-18) `POST` adds the task ids/names to what is stored (union, never a replacement), as a logged project update under the version lock, and needs edit permission on the project too (403) |
| POST | /api/cost-grids/:id/versions/:vId/projects | owner/editor of the proposal, admin | (2026-11-18, save-contract cycle 3) Generate project: `{ name, code, programId, clientId, startDate, endDate, description, tasks, ptc, taskIds, taskNames }` → `201` with the project snapshot; one transaction under the version lock creates the project with the version's currency and stage, owner share, tasks, PTC, link and tags; `PROJECT_RULE`/`DATE_RULE`/`MONEY_RULE`, and `403` for a `programId` the caller cannot edit, leave nothing |
| POST | /api/cost-grids/:id/versions/:vId/projects/:projectId/tasks | edit on the proposal and the project | (2026-11-18) Add tasks: `{ tasks, taskIds, taskNames }` → the project snapshot; appends the tasks (checked against the stored period) and adds them to the link, creating it when missing |
| DELETE | /api/cost-grids/:id/versions/:vId/linked-projects/:projectId | owner/admin | Unlink one project (refused for non-sysadmin by the project currency lock — see §5's `project-rules.js`) |
| GET/POST | /api/cost-grids/:id/shares | owner/admin | List shares / grant one; `POST` emails and in-app-notifies the recipient (2026-09: in-app notification added — was email-only before); answers `201 { ok, emailSent }`, a refused email keeps the share and the notification. `POST` only adds (2026-11-20): a user who already has a row, the owner included, answers `409 { code: 'ALREADY_SHARED' }` with no email or notification |
| PATCH | /api/cost-grids/:id/shares/:userId | owner/admin | Change a share's permission; body `{ permission: 'editor'\|'viewer' }`, answers `200 { user_id, permission }`; `404 Share not found`, `400` for the owner's row; no email, no notification |
| DELETE | /api/cost-grids/:id/shares/:userId | owner/admin | Revoke one share — sends neither email nor in-app notification, unlike the equivalent project-share revoke |
| PATCH | /api/cost-grids/:id/reassign-owner | admin/sysadmin | Reassign the proposal's owner (2026-09); also grants the new owner `editor` on every linked project and both emails and in-app-notifies them (2026-09: in-app notification added — was email-only before) — see its own note above |
| ANY | /api/cost-grids/:id/versions/:vId/... | per route | (2026-09-30) Every route with a `:vId` passes through a router-level guard (`versionScope`, registered after `requireAuth`): a version that is not in grid `:id`, or a non-UUID `:id`/`:vId`, answers **404 `Version not found`**. Order: 401 → 404 → 403 (`canEdit`/`canAccess` stay in each handler). Covers PATCH, DELETE, `duplicate`, `publish`, `structure` GET/PUT, `linked-projects` GET/POST/DELETE, `refresh-rate`, `tags` GET/PUT/DELETE |
| GET | /api/cost-grids/:id/versions/:vId/tags | owner/admin | The version's `attribute_lists` tags; **404** when `:vId` doesn't belong to `:id` |
| PUT/DELETE | /api/cost-grids/:id/versions/:vId/tags/:itemId | owner/admin | Assign / remove one tag; answers 200 with the list `GET` returns. Idempotent. 404 when `:vId` doesn't belong to `:id`, 400 `Version is locked`, 400 for a non-UUID `itemId` or an item that doesn't exist (FK `23503`); any existing item is accepted, inactive ones included |

### Projects

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET/POST | /api/projects | ✅ | List / create — list response includes `my_permission` computed for the calling user and, from the project's linked proposal version, `pipeline_year` (integer) and `version_pipeline` (stage), both `null` without a proposal; (2026-10-24) A malformed, impossible or inverted date answers **400 `{ code: 'DATE_RULE' }`** before any write — see CLAUDE.md's "Dates" |
| GET/PUT/DELETE | /api/projects/:id | owner/admin | Detail (with `version` and `links`) / Save / delete. (2026-11-18, save-contract cycle 3) `PUT` is the project's one Save: `{ version, header?, tasks?, phasing?, ptc?, planning?, groups? }` in one versioned transaction, all or nothing; `header` carries only changed fields among `name, code, programId, clientId, startDate, endDate, currency, pipeline, status, description, cgVersionId` (another one → 400 `Unknown field`), a section only when changed (`tasks` replaces the list). Order: non-UUID id 400 → missing 404 → no edit permission 403 → body shape 400 (`<field> must be a valid UUID` for `cgVersionId`/`clientId`, `Nothing to update`) → `409 STALE`. The project rules (`PROJECT_RULE`), dates (`DATE_RULE`: period, tasks against the final period, month keys of phasing/ptc/planning not already stored) and money (`MONEY_RULE`: task rates, phasing, PTC) run on the final state; the answer is the project snapshot. It replaced `PATCH /:id`, `PUT /:id/tasks` and `PATCH /:id/{phasing,ptc,planning,groups}` |
| GET | /api/projects/:id/tasks | owner/admin | The project's tasks |
| GET/POST | /api/projects/:id/shares | owner/admin | List shares / grant one; `POST` emails + in-app-notifies the recipient; answers `201 { ok, emailSent }`, a refused email keeps the share and the notification. `POST` only adds (2026-11-20): an existing row, the owner's included, answers `409 { code: 'ALREADY_SHARED' }` with no email or notification |
| PATCH | /api/projects/:id/shares/:userId | owner/admin | Change a share's permission; body `{ permission: 'editor'\|'viewer' }`, answers `200 { user_id, permission }`; `404 Share not found`, `400` for the owner's row; no email, no notification |
| DELETE | /api/projects/:id/shares/:userId | owner/admin | Revoke one share — emails + in-app-notifies the affected user (2026-09: previously sent neither) |
| GET | /api/projects/:id/tags | owner/admin | The project's own `attribute_lists` tags. `project_tags` is the sole source of a project's tags, seeded once by `copyVersionTagsToProject` (see `POST`/`PUT /api/projects`) |
| PUT/DELETE | /api/projects/:id/tags/:itemId | owner/admin | Assign / remove one tag, also on a linked project; answers 200 with the list `GET` returns. Idempotent; 400 for a non-UUID `itemId` or an item that doesn't exist (FK `23503`); any existing item is accepted, inactive ones included |

### Timesheet + Reporting

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/timesheets | ✅ | List uploaded timesheets (summary), one row per `project_code`; each row also carries `client_name`, `project_name`, `currency`, `pipeline_year` (visibility-scoped, see §5.8) |
| GET | /api/timesheets/all-data | ✅ | All timesheet rows merged (for dashboard seed) |
| POST | /api/timesheets/upload | ✅ | Upload an `.xlsx` file (ZIP signature checked, else 400 `FILE_FORMAT`; an unreadable workbook is 400); rejects the entire file (400, no partial writes) if any row's date cannot be resolved to a valid calendar date |
| GET | /api/timesheets/:projectCode | ✅ | Uploads for one project code. Admin/sysadmin: never denied, no actuals → `200 []` (2026-09-30; before, `visibleCodes()` only listed codes that had timesheets, so an admin got a 403). Non-admin: 403 unless the project is visible to them |
| DELETE | /api/timesheets/:projectCode | owner/admin | Remove timesheet data |
| GET | /api/reporting/portfolio | ✅ | Dead code on the frontend (2026-10-08): no page calls it, see the route's own comment in `api/src/routes/reporting.js` |
| GET | /api/reporting/projects/:id | ✅ | Dead code on the frontend (2026-10-08): no page calls it, see the route's own comment in `api/src/routes/reporting.js` |
| GET | /api/reporting/planning | ✅ | Resource planning aggregates |
| POST | /api/planning/model | ✅ | (2026-09-30, Cycle A) The hours calculation behind `planning.html`'s three views, computed server-side. Body `{ view: 'role'\|'project'\|'owner', projectIds, teams?, from, to, asOf, pulse }`; visibility = same rule as `GET /api/projects` (unknown / not-visible ids are ignored silently); returns the projection of the requested view plus `ownerStatus`. Data-only 30 s cache cleared by a write-middleware in `api/src/index.js`. See `docs/api/planning-model.md` |
| POST | /api/planning-assistant/rank | ✅ admin | (2026-09-30, Cycle B) `{ projectId, asOf, params }` → `{ requirement, tables, params }`: the best / alternative / available team tables per required role and the proposed team, one person per role under capacity (deterministic, no LLM). 400 invalid body/params, 404 unknown project, 422 project without planned role hours. Full narrative: `docs/api/planning-assistant.md` |
| POST | /api/planning-assistant/chat | ✅ admin | (2026-09-30, Cycle B) `{ projectId?, asOf, params, messages }` → `{ reply, params, tables, requirement }`: LLM (Anthropic, server key) with tools `rank_team`/`explain_resource` and, since 2026-12-18, the read-only planning tools `person_load`/`load_overview`/`project_plan`/`role_demand`; without `projectId` (absent or `null`) only the planning tools, answer `{ reply, params: {}, tables: null, requirement: null, notes: [] }`; `projectId` `""`/non-string → 400; 503 `Assistant unavailable` when `ANTHROPIC_API_KEY` is unset or the call fails |
| GET | /api/reporting/pipeline | ✅ | Pipeline kanban data |
| GET | /api/reporting/phasing?year= | admin | Monthly hours+amount breakdown for all versions in the year (all pipeline stages) |
| GET | /api/reporting/project-phasing?year= | admin | Same breakdown read directly from `projects.phasing` (reflects Reforecast if run+saved); excludes Draft and Canceled |

### Exports

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | /api/exports/portfolio | ✅ | CSV of all accessible projects → emailed as attachment + self-notified in-app (2026-09); a refused email → `502 SEND_FAILED`, no in-app notification |
| POST | /api/exports/cost-grids | ✅ | Pivoted CSV of all accessible cost grids (one row per task, role-code columns) → emailed + self-notified in-app (2026-09); a refused email → `502 SEND_FAILED`, no in-app notification |
| POST | /api/exports/ratecards | admin | Pivoted CSV of all ratecards (roles × clients) → emailed + self-notified in-app (2026-09); a refused email → `502 SEND_FAILED`, no in-app notification |
| GET | /api/exports/phasing?year= | admin | Direct XLS download (not emailed) of the phasing breakdown for a pipeline year; (2026-11-11) hours are the stored `task_roles.days` (no ×8), one row per proposal (its reference version), amounts in EUR (divided by the version's `currency_rate`) |

### Pipeline Years

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/pipeline-years | ✅ | List years (admin: all; user: active only); (2026-12-18) admin and sysadmin also get `target` (`{ amount, effectiveDate }` in force today, `null` for a year without revisions) and `scheduledTarget`; (2026-11-11) admin and sysadmin also get `proposals` = cost grids with any version in that year, Drafts and Canceled included (`master-pipelines.html`'s Delete check); each row has `offers` (2026-10-06) = proposals the caller would see in that year's SIP…Committed board columns (board visibility, display version not Canceled); (2026-10-29) the display version is the shared reference-version rule (`referenceVersionsCte`, projects through either link) and each proposal counts only in its year |
| POST | /api/pipeline-years | admin | Create year (2000–2100) with its required `target` (EUR, `> 0`, `400 MONEY_RULE` otherwise); the year and its first target revision (today in `Europe/Rome`, no reason) are one transaction. (2026-12-18) |
| GET | /api/pipeline-years/:id/targets | admin | Target history of a year, newest first: `{ id, amount, change, effectiveDate, reason, enteredAt, enteredBy, status }`, `status` `inForce`/`scheduled`/`past`; `404` unknown year (2026-12-18) |
| POST | /api/pipeline-years/:id/targets | admin | Append a revision `{ amount, reason, effectiveDate }` (append-only; amount `MONEY_RULE`, date today-or-later `DATE_RULE`, non-blank reason); `201` with the updated history, year row locked (2026-12-18) |
| PATCH | /api/pipeline-years/:id | admin | Toggle active/inactive |
| DELETE | /api/pipeline-years/:id | admin | Delete; refused with 409 `YEAR_IN_USE` when versions reference it, `YEAR_HAS_POTS` when POTs are set for it (one transaction, year row locked) |

### Smartsheet (2026-12-30)

Detail in `docs/api/smartsheet.md`. Smartsheet is called only by `api/src/services/smartsheet.js`; no hours, amounts, rates, roles or people go into a sheet.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/projects/:id/smartsheet | ✅ | `{ configured, link }`; `link` is `null` or `{ id, sheetId, sheetName, permalink, origin, linkedAt, linkedBy, baselineCount, version }`; `404` without access to the project |
| POST | /api/projects/:id/smartsheet/create | admin | Copies the template into the workspace, writes phases, tasks and milestones, saves the link and the date baseline; `201 { link }`; `409` already linked, `503 SMARTSHEET_NOT_CONFIGURED`, `502 SMARTSHEET_UNAVAILABLE` (the half-made copy is deleted), `400 SMARTSHEET_RULE` |
| POST | /api/projects/:id/smartsheet/link | admin | Body `{ ref }` (sheet URL or ID); reads the sheet, needs two date columns; `201 { link }` and saves the first reading; `409` project or sheet already linked, `400 SMARTSHEET_RULE` |
| GET | /api/projects/:id/smartsheet/schedule | ✅ | `{ configured, linked, sheetName, permalink, origin, serviceAccount, hasBaseline, reading }`; `reading` is `null` or `{ readAt, readBy, broken, brokenAt, truncated, rows }`, each row carrying `base` (the matched PDash baseline); `404` without access to the project |
| POST | /api/projects/:id/smartsheet/refresh | ✅ | Reads the sheet again and answers like `GET /schedule`; `409` not linked, `503 SMARTSHEET_NOT_CONFIGURED`, `429 SMARTSHEET_COOLDOWN` with `retryAfter` (per-project cooldown, then a per-user budget), `502 SMARTSHEET_UNAVAILABLE`; a Smartsheet 403/404 answers `200` with `reading.broken` |
| DELETE | /api/projects/:id/smartsheet | admin | Body `{ version }`; removes the link and its baseline, the sheet stays in Smartsheet; `200 { link: null }`, `409 STALE` |

### Pipeline snapshots and readings (2026-12-18)

Append-only, no `PUT`/`PATCH`/`DELETE`; detail in `docs/api/pipeline-snapshots.md`.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/pipeline-snapshots?year= | admin | Snapshots newest first, each with the year's `deals`/`total`/`weighted`/`stages`, `late`, `weights`; `failedMonthEnd` when the last month end failed and has no snapshot |
| POST | /api/pipeline-snapshots | admin | On-request snapshot as of today in `Europe/Rome`, optional `label` (≤ 80, `400 SNAPSHOT_RULE`); `201`; per-user rate limit, `429 SNAPSHOT_RATE` |
| POST | /api/pipeline-snapshots/retry | admin | Month-end snapshot of the last month end; `201`, `409 SNAPSHOT_EXISTS`, `409 SNAPSHOT_BUSY` |
| GET | /api/pipeline-reporting/reading?year=&asOf= | admin | Per-stage counts and totals, `total`, `weighted`, target in force at `asOf`, `coverage`, `toBeIdentified`; `asOf` = `today` or a snapshot id (`404` otherwise) |
| GET | /api/pipeline-reporting/deals?year=&asOf= | admin | The deal rows of a snapshot or live, Canceled included |
| GET | /api/pipeline-reporting/pots?year=&asOf= | admin | The year's POTs with the target in force at the date (Today: the amount; a snapshot: the target at the end of its day in Europe/Rome, a POT created later is left out), their kind, name, their target history up to the date and, for a group, its member names of today without the clients that have a POT of their own at the date, plus the year's projects as they are today (each with the versions of the year it is linked to and its program), the group of today of each client among the deals of that date, and how long each deal of that date has been in its stage; `400` for a bad `year`, `404` for an invalid or unknown `asOf` |
| GET | /api/pipeline-reporting/deal-history?costGridId= | admin | One proposal's history: stage changes from the change log, its snapshot rows, the live deal (`current`, `null` out of the pipeline), POT, in-stage-since, a `weight` on each event and on `current`; `400` for a non-UUID id, `404` when nothing is known |
| GET | /api/pipeline-reporting/year-grid?year= | admin | The Movements-over-the-year grid: one column per month (month-end snapshot, or live for today's month while it has none), a live `baseline` column for a year not started yet, and one row per deal of the pipeline year with its stage, currency and fee per column, plus the current `weights`; `400` for a bad `year` |
| GET | /api/pipeline-reporting/phasing?year=&asOf=&kind= | admin | Monthly phasing of the year's proposals (`kind=proposal`) or projects (`kind=project`) as of a snapshot or today with the `weights` of that reading, Canceled listed but out of the totals; `400` for a bad `year`/`kind`, `404` for an unknown `asOf` |

### Client Groups

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/client-groups | ✅ | List all groups with member clients — `requireAuth` only, not admin (the POT/pipeline views read it); admin and sysadmin also get each group's `pots: [{ id, year }]`, newest year first |
| POST | /api/client-groups | admin | Create group; a name taken regardless of case → 409 `NAME_TAKEN` |
| PATCH | /api/client-groups/:id | admin | Rename group; a taken name → 409 `NAME_TAKEN` |
| DELETE | /api/client-groups/:id | admin | Delete group; `409 GROUP_HAS_POT` when the group has a POT (checked under a row lock) |
| PUT | /api/client-groups/:id/clients/:clientId | admin | Assign client to group (idempotent) |
| DELETE | /api/client-groups/:id/clients/:clientId | admin | Remove client from group |

### POT Targets

Every POT route counts a proposal once, through its reference version (`pot_v`, `docs/api/lib.md` → `pot-fee-sql.js`): stage, year, client and value are that version's.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/pots | admin | List POTs (filter: `?year=`); includes `special_label`, `committed_total`, `anticipated_total`, `achieved_total` (C+A) and, since 2026-10-29, the informative `expected_total`, `sip_total` fields |
| POST | /api/pots | admin | Create POT — exactly one of `clientGroupId`, `clientId`, or `specialLabel` + `year` + `amount` |
| PATCH | /api/pots/:id | admin | Update amount (logs to pot_history); (2026-10-29) on `POST` and `PATCH` an `amount` that is not a number ≥ 0 with 2 decimals answers **400 `MONEY_RULE`** (it used to be a 500) |
| DELETE | /api/pots/:id | admin | Delete POT |
| GET | /api/pots/:id/history | admin | Amount change history |
| GET | /api/pots/summary | ✅ | Aggregated pipeline value vs. POT target for a client/group + year; returns `committed_total` and `anticipated_total` computed server-side across **all** proposals (regardless of caller visibility), so every user sees the same POT progress; since 2026-10-07 also `expected_total`, `sip_total` and, per proposal row, `value` (EUR fee, same formula) and `client_name` (backs the detail panel's POT tab) |
| GET | /api/pots/pipeline-summary?year= | admin | Per-stage count + professional-fee total for a pipeline year (all 5 stages, Draft excluded) |
| GET | /api/pots/year-totals | admin | `{ year: { pot_total, committed_total, anticipated_total, expected_total, sip_total, achieved_total } }` for all years — achieved = committed + anticipated; Expected/SIP informative (2026-10-29) |
| GET | /api/pots/:id/details?year= | admin | POT metadata + change history + `committed_total` + `anticipated_total` + the informative `expected_total`/`sip_total` + the scoped proposals (matched via the reference version's `client_id`; Draft and, since 2026-10-29, Canceled excluded), each with `value` (EUR), `currency` and `value_original` (in that currency) |

### Notifications

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/notifications/stream | ✅ | SSE stream — real-time push for the current user; the session is re-checked on every 25 s heartbeat and a revoked one ends the stream |
| GET | /api/notifications | ✅ | Last 50 notifications for current user |
| GET | /api/notifications/unread-count | ✅ | `{ count: N }` |
| PATCH | /api/notifications/read-all | ✅ | Mark all as read |
| PATCH | /api/notifications/:id/read | ✅ | Mark one as read |
| POST | /api/notifications | ✅ | Create notification(s); `userId` targets one user (any authenticated user), omit `userId` to broadcast to all (admin only); `channels: ['push','email']` selects delivery channel(s), default `['push']` |

### App Settings — Terms & Conditions (version history, 2026-09)

`terms_versions` is a new, immutable, append-only table (`id`, `version` INTEGER UNIQUE, `content`, `published_at`, `published_by`) — application code never `UPDATE`s/`DELETE`s a row once inserted. `app_settings.terms_content`/`terms_version` (the old single-row storage) is repurposed as pure **draft** storage — never read by `terms.html`'s acceptance gate or by `GET /api/auth/me`'s `current_terms_version` after this change; both now read `MAX(terms_versions.version)`.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/app-settings/privacy-contact | ✅ | `{ name, email }` from `PRIVACY_CONTACT_NAME`/`PRIVACY_CONTACT_EMAIL`; both `null` when the email is unset |
| GET | /api/app-settings/team-assistant | admin | (2026-12-17) `{ seniorityBelow, seniorityAbove, version }`: the seniority window of the Team assistant's alternatives (default 2 below / 1 above, `version: 0` when the row is missing) — `docs/api/app-settings.md` |
| PUT | /api/app-settings/team-assistant | admin | (2026-12-17) `{ seniorityBelow, seniorityAbove, version }`, whole numbers 0-8, through `versionedWrite`; **400 `{ code: 'SETTING_RULE' }`** for an invalid value, **409 `STALE`** for an old version |
| GET | /api/app-settings/stage-weights | ✅ | (2026-12-18; any signed-in user from 2026-12-29) `{ sip, expected, anticipated, committed, version, updatedAt, updatedBy }`: the pipeline stage weights in percent; a missing row answers 1 / 70 / 90 / 100 with `version: 0` |
| PUT | /api/app-settings/stage-weights | admin | (2026-12-18) `{ sip, expected, anticipated, committed, version }`, whole numbers 0-100 and non-decreasing (`400 SETTING_RULE` with `field`); one `versionedWrite` on `pipeline_stage_weights`; `409 STALE` on an old `version` |
| GET | /api/app-settings/terms | ✅ | Returns `{ version, content, updatedAt, updatedBy }` for the **latest published** version (from `terms_versions`) — used by `terms.html`'s acceptance gate. Response shape unchanged from before this feature |
| GET | /api/app-settings/terms/draft | **sysadmin** | The in-progress draft (`app_settings.terms_content`/`terms_version`), same response shape as above — what `_terms-editor.html` loads into its textarea |
| GET | /api/app-settings/terms/versions | **sysadmin** | List of published versions, no `content` field: `[{ version, publishedAt, publishedBy }, ...]` DESC by version |
| GET | /api/app-settings/terms/versions/:version | **sysadmin** | Full text of one past published version; 404 if unknown |
| PUT | /api/app-settings/terms | **sysadmin** | `{ content, publishNewVersion }`. `false` writes only the draft (unaffected by `terms.html`). `true` additionally computes `newVersion = MAX(terms_versions.version)+1`, inserts a new immutable row, and syncs the draft to match. One transaction (2026-11-19): a publish that loses a concurrent race → `409 STALE` with the latest `version`. Answers `{ ok, newVersion, version, updatedAt, updatedBy }`, the last three being the draft as `GET /terms/draft` reads it. A `content` that is not a string or exceeds 100000 characters → `400` |

### Admin — Bulk Reset

Scopes: `proposals`, `projects`, `clients`, `ratecards`, `actuals`, `pipelines`, `notifications`. Each runs inside a DB transaction. All four endpoints below were `admin`-gated before 2026-09; now **sysadmin**-exclusive (`requireSysAdmin`, on the role `requireAuth` reads from the DB — see §3.1).

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | /api/admin/reset/scopes | **sysadmin** | List all available scopes with human-readable labels |
| POST | /api/admin/reset/:scope | **sysadmin** | Delete all data for the given scope; returns `{ ok, scope, deleted }` |
| POST | /api/admin/reset/cost-grid/:cgId | **sysadmin** | Delete one cost grid + all its versions + linked projects (transactional); 404 on unknown cgId |
| PATCH | /api/admin/reset/cost-grid/:cgId/owner | **sysadmin** | Reassign a cost grid's owner to an active user (transactional); body: `{ ownerId }`; 400 if `ownerId` missing; 404 if cgId or userId unknown. Updates `cost_grids.owner_id` **and** keeps `resource_shares` in sync (2026-09 fix): removes the previous owner's `owner`-permission row and upserts one for the new owner — both the share modal and the inline share list read `resource_shares`, not `cost_grids.owner_id`, for "who has access" |

---

## 7. Docker Compose

```yaml
version: '3.9'

services:

  db:
    image: postgres:16-alpine
    container_name: pdash-db
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-pdash}
      POSTGRES_USER: ${POSTGRES_USER:-pdash}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-pdash}"]
      interval: 5s
      timeout: 5s
      retries: 5

  api:
    build: ./api
    container_name: pdash-api
    environment:
      DATABASE_URL: postgres://${POSTGRES_USER:-pdash}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-pdash}
      JWT_SECRET: ${JWT_SECRET}
      JWT_EXPIRES_IN: ${JWT_EXPIRES_IN:-8h}
      SMTP_HOST: ${SMTP_HOST}
      SMTP_PORT: ${SMTP_PORT:-587}
      SMTP_USER: ${SMTP_USER}
      SMTP_PASS: ${SMTP_PASS}
      APP_URL: ${APP_URL:-http://localhost}
      NODE_ENV: ${NODE_ENV:-development}
    # no ports: reached only through nginx on the Compose network (scripts/compose-api-port.test.js)
    depends_on:
      db:
        condition: service_healthy
    volumes:
      - ./api/src:/app/src   # source mounted; restart api to pick up changes
    healthcheck:
      test: ["CMD-SHELL", "node -e \"...GET /api/auth/me, exit 0 if status < 500...\""]
      interval: 10s
      timeout: 5s
      retries: 8
      start_period: 20s

  # ── Integration test runner (docker compose --profile test run --rm test) ──────
  # Not started by a plain `docker compose up` (profiles: ["test"]). Installs pg/bcryptjs,
  # bootstraps a test admin + a test sysadmin via create-admin.js/promote-sysadmin.js, then
  # runs test-api.js against the live api service. Exit 0 = all tests pass.
  test:
    image: node:24-alpine
    profiles: ["test"]
    depends_on:
      api:
        condition: service_healthy
    volumes:
      - ./api/src:/app/src
      - ./test-api.js:/app/test-api.js

  adminer:
    image: adminer:latest
    container_name: pdash-adminer
    ports:
      - "8080:8080"
    depends_on:
      - db

  nginx:
    image: nginx:alpine
    container_name: pdash-nginx
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
      - ./:/usr/share/nginx/html:ro
    ports:
      - "80:80"
    depends_on:
      - api

volumes:
  pgdata:
```

**Docker main-stack safety.** Commands run directly against this main stack (`pdash-db`/`pdash-api`/`pdash-nginx`/`pdash-adminer`, as opposed to the isolated stacks `scripts/test-branch.sh`/`scripts/run-tests.sh` create) are subject to a permanent operational guardrail — no `-v`/`--volumes` ever, a `pg_dump` snapshot before any lifecycle operation, and explicit human confirmation even for a plain restart. Since 2026-10-12 the confirmation requirement has one named exception: `/finish-cycle` Gate 4's post-merge `docker compose restart api` runs unconfirmed. The snapshot rule is **not** derogated — it simply never covered this step, since its scope is an agent-run lifecycle operation in a verification or test step; Gate 4 takes its own snapshot, non-blocking, and discloses a missing one rather than assuming it. The rule exists because of a real 2026-08-05 incident that wiped the `pgdata` volume; see CLAUDE.md's "Infrastructure safety" section (top of file) for the full, binding text — this note is informational only, CLAUDE.md is the source of truth.

### Directory structure

```
burndown/
  api/                    ← Node.js + Express backend
    src/
      routes/             ← app-settings, attribute-lists, auth, client-groups, config, cost-grids, currencies, exports, notifications, pipeline-snapshots, pipeline-years, planning, planning-assistant, pots, profile-jobs, projects, reporting, reset, resources, smartsheet, timesheets, topics, users
      lib/                ← pure functions for unit testing (node:test), mirroring the frontend's js/lib/. Detail: docs/api/lib.md
      middleware/         ← auth guard: requireAuth, requireAdmin, requireSysAdmin (see §3.1), liveRole(userId), sessionRowError(claims)
      db/                 ← PostgreSQL pool client, migrations/
      services/           ← email, jwt, passwords, resource-matching, profile-engine/worker, llm, planning-assistant, planning-data, planning-questions, topic-extraction, two-step, users, cost-grid-save, project-save, versioned-write, saved-entities. Index: docs/api/services.md
      create-admin.js     ← CLI bootstrap: create/reset admin user (always role='admin')
      promote-sysadmin.js ← CLI: promote an existing user to role='sysadmin'
    Dockerfile
    package.json
  css/
    tokens.css            ← design tokens, single source of truth for colour and type; also `[v-cloak] { display: none; }`. Detail: docs/css/stylesheets.md
    style.css             ← component styles, the shared `.ph-*` page head, the collapsible section-card and Tags-summary rules shared by costgrid.html and project-config.html, the `.pd-nav*` sidebar/navbar rules, the `--sidebar-w`/`--nav-top-h` media queries and `#pd-tooltip`. Detail: docs/css/stylesheets.md
    controls.css          ← styles of the js/cg-controls.js controls; loaded by costgrid.html, project-config.html, portfolio.html and planning.html, after style.css and before the page sheet. Detail: docs/css/stylesheets.md
    pipeline.css          ← page stylesheet of pipeline.html only (board, toolbar, columns, cards, detail panel). Detail: docs/pages/pipeline.md
    costgrid.css          ← page stylesheet of costgrid.html only (second row of the page head, section cards, grid, selection bar, contextual overrides of the controls). Detail: docs/pages/costgrid.md
    portfolio.css         ← page stylesheet shared by portfolio.html and program.html. Detail: docs/css/stylesheets.md
    project-config.css    ← page stylesheet of project-config.html only (section index, cards, task table, phasing card, phone bottom sheet). Detail: docs/css/stylesheets.md
    planning.css          ← page stylesheet of planning.html only (toolbar, period selector, grid, Filters panel, Team assistant drawer and its full-screen layout, smartphone layout below 768px). Detail: docs/css/stylesheets.md
    pipeline-reporting.css ← page stylesheet of pipeline-reporting.html only. Detail: docs/css/stylesheets.md
    admin-crud.css        ← shared layout for the simple admin CRUD pages. Detail: docs/css/stylesheets.md
    team.css              ← page stylesheet of team.html only, loaded after admin-crud.css. Detail: docs/css/stylesheets.md
    profile.css           ← page stylesheet of profile.html only. Detail: docs/css/stylesheets.md
    auth.css              ← shared stylesheet of the public auth pages (login/activate/reset-password). Detail: docs/css/stylesheets.md
  js/
    api.js                ← Api.* namespace, apiFetch wrapper (also triggers the save overlay on slow writes). Detail: docs/js/shared-libs.md
    api-sync.js           ← in-memory ↔ API sync helpers (config.projects, timesheetData). Detail: docs/js/api-sync.md
    core.js               ← state, in-memory helpers, shared badges (incl. the page head's headerBadge()), showConfirm()/showInfo() idioms, findRate(). Detail: docs/js/core.md
    nav.js                ← navigation injection, initNav(): the one `<aside class="pd-nav">`, SVG icons (drawings from js/lib/icons.js, loaded first), rail tooltips, shared modals, the save overlay (`window.PdOverlay`), T&C gate. Detail: docs/js/nav.md
    notifications.js      ← SSE client, bell badge, notification panel, browser notifications. Detail: docs/js/notifications.md
    costgrid.js           ← shared cost-grid business-logic library, a permanent Vanilla service layer loaded by pipeline.html and costgrid.html. Detail: docs/js/costgrid.md
    cg-controls.js        ← three custom Vue controls, loaded by costgrid.html, project-config.html, portfolio.html and planning.html; pure helpers in js/lib/cg-controls-calc.js. Detail: docs/js/cg-controls.md
    portfolio.js          ← two exports still reachable, both consumed by planning.html. Detail: docs/js/shared-libs.md
    lib/                  ← pure functions for unit testing (vitest + jsdom), ES modules, most with a `window.<name>` bridge for classic-script callers. Module index: docs/js/lib.md
    pages/                ← each page's own script, moved out of its HTML so the CSP needs no 'unsafe-inline'; same tag type and position as the inline block. Detail: docs/ops/security-headers.md
    sidebar-state.js      ← the blocking <head> script that applies the collapsed sidebar before first paint. Detail: docs/js/nav.md
    shares.js, share-list-component.js, combo-select.js, clients.js, roles.js, programs.js, ratecards.js, upload.js, tags.js
                          ← the other shared classic scripts loaded as globals by the Vue pages. Detail: docs/js/shared-libs.md
  index.html              ← redirect → pipeline.html
  pipeline.html           ← kanban pipeline board. Detail: docs/pages/pipeline.md
  portfolio.html          ← portfolio overview + per-project reporting view; adds js/lib/portfolio-calc.js, program-calc.js, project-report-calc.js, report-entries.js, chart-today.js, pipeline-year.js, portfolio-scope.js, stylesheet css/portfolio.css. Detail: docs/pages/portfolio.md
  program.html            ← Program Dashboard, no menu entry; adds js/lib/program-calc.js, chart-today.js, dates.js, schedule-view.js, program-timeline.js, shares css/portfolio.css; no endpoint of its own. Detail: docs/pages/program.md
  planning.html           ← resource planning; the three views render the server model (POST /api/planning/model) through js/lib/planning-rows.js; own stylesheet css/planning.css, period pickers from js/cg-controls.js. Detail: docs/pages/planning.md
  pipeline-reporting.html ← Pipeline reporting, admin or sysadmin (menu entry filtered by role); reads the snapshot routes (GET /api/pipeline-snapshots, /api/pipeline-reporting/reading|deals|deal-history|year-grid|pots|phasing) through Api.pipelineReporting and writes Take snapshot / Retry through apiSave; adds js/lib/pipeline-reporting-view.js, pipeline-movements.js, pipeline-year.js, pipeline-evolution-series.js, pipeline-evolution-chart.js, pipeline-evolution-lines.js, pipeline-deal-history.js, pipeline-year-grid.js, pipeline-upcoming.js, pipeline-clients.js (the Clients tab), pipeline-phasing.js and pipeline-forecast-chart.js (the Phasing tab); own stylesheet css/pipeline-reporting.css. Detail: docs/pages/pipeline-reporting.md
  costgrid.html           ← cost grid editor; own stylesheet css/costgrid.css and form controls from js/cg-controls.js. Detail: docs/pages/costgrid.md
  timesheets.html         ← admin-only Actuals list (Timesheets section, sub-menu .md-subnav shared with profile-jobs.html); adds js/lib/timesheets-list.js. Detail: docs/pages/timesheets.md
  config.html             ← redirect stub (no shell, no Vue) to /master-clients.html
  master-clients.html, master-pipelines.html, master-roles.html, master-currencies.html
                          ← Master Data: four admin pages, one per functionality (Clients & groups, Pipelines & POTs, Roles & rates, Currencies), sharing a lateral sub-menu (.md-subnav). Detail: docs/pages/config.md
  master-client-groups.html ← redirect stub (no shell, no Vue) to /master-clients.html?view=group
  project-config.html     ← full-page project config form, one reactive project object; own stylesheet css/project-config.css. Detail: docs/pages/project-config.md
  admin.html              ← user management: role toggles, disable, anonymize; adds js/lib/user-admin-rules.js. Detail: docs/pages/admin.md
  terms.html              ← standalone T&C acceptance page (no initNav), shown by initNav()'s gate. Detail: docs/pages/terms.md
  login.html / activate.html / reset-password.html
                          ← public auth pages; Bootstrap + tokens.css + css/auth.css, no style.css. Guards: js/lib/auth-pages-guard.test.js
  _db-reset.html          ← sysadmin-exclusive hidden page, bulk DB data deletion by scope. Detail: docs/pages/db-reset.md
  _terms-editor.html      ← sysadmin-exclusive hidden page, T&C editor (see §5's App Settings). Detail: docs/pages/terms-editor.md
  privacy-notice.html     ← Privacy Notice page: read-only latest Terms & Conditions with version and publication date. Detail: docs/pages/privacy-notice.md
  profile.html            ← My profile (read-only details + rectification request, password, privacy & data); adds js/lib/md-subnav.js (set profile) and js/lib/profile-ui.js; own stylesheet css/profile.css. Detail: docs/pages/profile.md
  team.html               ← resource registry CRUD, admin or sysadmin; own stylesheet css/team.css. Detail: docs/pages/team.md
  attribute-lists.html    ← generic tag/taxonomy admin console (lists + items, no physical delete); its items feed the Tags sections via js/tags.js; own stylesheet css/attribute-lists.css. Detail: docs/pages/attribute-lists.md
  profile-jobs.html       ← profile-engine job console, hidden (reached from the Timesheets sub-menu of timesheets.html); adds js/lib/profile-jobs-ui.js. Detail: docs/pages/profile-jobs.md
  help.html               ← documentation viewer: renders the documents of handbook/ (manifest.json, public/, restricted/ for admin/sysadmin) through js/lib/handbook.js and js/lib/test-cases-parse.js; own stylesheet css/help.css. Detail: docs/pages/help.md
  nginx.conf              ← serves only the listed site paths even though it bind-mounts the repo root; sets the security headers and the CSP once, at server level, for every response. Detail: docs/ops/security-headers.md
  docker-compose.yml
  .env.example
  .gitattributes          ← pins *.sh to LF line endings regardless of local core.autocrlf
  package.json            ← dev-only vitest + jsdom test toolchain for js/lib/ (never bundled, never served)
  vitest.config.js        ← default suite; excludes scripts/site-export/
  vitest.site-export.config.js ← `npm run test:site-export`: only scripts/site-export/, run by /finish-cycle Gate 1 when the branch touches the export tool
  scripts/
    test-branch.sh        ← isolated Docker Compose stack (up/down/status) for the current branch. Detail: docs/scripts/test-branch.md
    run-tests.sh          ← ephemeral isolated stack for the backend unit tests and the integration-test profile; Gate 1's test command. Detail: docs/scripts/run-tests.md
    backup-db.sh          ← pg_dump -Fc snapshot of pdash-db into backups/ (gitignored), non-blocking; see "Docker main-stack safety" above
    classify-cycle.mjs    ← classifies a branch for /finish-cycle's Gate 2 (no-code vs ordinary); the rule is code here, pinned by scripts/classify-cycle.test.js, never prose
    security-scope.mjs    ← decides for /finish-cycle whether a branch needs /security-review (Gate 2) and which packages get npm audit (Gate 1); the list of surfaces is scripts/security-scope.test.js, never prose
    architecture-guard.test.js ← fails when §5/§6 of this file drift from the code (routes, tables, added columns); its own header names what it deliberately does not check
    claude-md-guard.test.js ← fails when CLAUDE.md regrows past its ceiling or a live docs/ or .claude/ pointer names a section it no longer has; its own header names what it deliberately does not check
    doc-paths-guard.test.js ← fails when a live document cites a repo file path that does not exist and is not in its GONE allowlist; its own header names what it deliberately does not check
    decision-ledger-guard.test.js ← fails when a Spec or Plan dated 2026-10-12 or later lacks a valid "## Decisioni aperte" section, or a Spec dated 2026-10-14 or later lacks a "**Brief started:**" line (PROCESS.md §6b), or a Plan dated 2026-10-14 or later lacks a "**Branch:**" line or exactly one valid "**Risk class:**" line (PROCESS.md §6.1b), or a Spec dated 2026-10-24 or later — or a Plan from that date whose "**Spec:**" line names no Spec the rule covers — lacks a valid "## Criteri di accettazione" section (PROCESS.md §6b), or a Spec dated 2026-11-17 or later lacks a valid "**Security surface:**" line (PROCESS.md §6b), or a Plan added after docs/superpowers/plans/2026-11-18-process-speed-2.md has a task without a "**Docs:**" line (CLAUDE.md, "Process override — docs in the tasks"); its own header names what it deliberately does not check
    cycle-report.mjs      ← `mark <event>` logs /finish-cycle's gate times in a gitignored per-branch log; `render` prints the report's mechanical lines. Detail: docs/scripts/cycle-report.md
    cycle-times.mjs       ← run by hand: prints each closed cycle's timeline (Brief, Spec, Plan, execution, merge, the commit that added the report) from git; usage and matching rules in its own header
    gate5-scope.mjs       ← classifies Gate 5's uncommitted diff (docs-only, docs-and-script-tests, other) for /finish-cycle's test subset and pre-authorised push; pinned by scripts/gate5-scope.test.js, which also guards that no js test outside the subset reads a .md file
    lib/live-docs.mjs     ← the document walk and citation matcher shared by claude-md-guard and doc-paths-guard, so the scanned scope has one definition
    lib/extract-source.mjs ← `extractBlock(src, head)`: cuts one function or method out of a classic script so a vitest file can run it against stubs; the one copy every such test imports
    site-export.mjs       ← `npm run export:list` / `export:copy`: classifies a commit's files as site or process by site-export.rules and copies the site into a local clone, never committing or pushing; guarded by site-export-guard.test.js. Detail: docs/scripts/site-export.md
    shoot.mjs             ← renders pages of the running app with headless Chrome, one PNG per width. Detail: docs/scripts/shoot.md
```

---

## 8. Migration Strategy

**Status: Complete.** The localStorage → API migration has been completed. **localStorage is no longer used for server data.**

The `migration.html` tool was used for the one-time migration of existing localStorage data into the PostgreSQL database. It has been removed from the repo (`docs/superpowers/plans/2026-07-14-vue-migration-roadmap.md`) — the migration itself is long complete and the tool was already unreachable from the UI before this removal.

New users start fresh: an admin creates an account via the invite flow, then uses the app directly against the API.

**Current localStorage usage** (only genuinely client-side keys remain):
- `PDash_summary` — portfolio summary project selection (UI preference)
- `PDash_portfolioLayout` — portfolio overview layout, `'card'` or `'list'` (UI preference, 2026-10-08). Like every other kept key it must stay in `js/core.js`'s `cleanLegacyStorage()` `keep` Set, or it is wiped on the next page load.
- `PDash_pipelineYear` — the pipeline year selected on `pipeline.html` (2026-11-04), shared with `portfolio.html` and `pipeline-reporting.html`, an integer; read through `js/lib/pipeline-year.js`. Kept by `cleanLegacyStorage()` like the others.
- `PDash_rolesGroupBy` — the Group by choice of `master-roles.html` (2026-12-17), `'department'`, `'family'` or `'team'`; read through `readGroupBy` in `js/lib/master-roles.js`, in the `keep` Set.
- `PDash_browserNotifDisabled` (browser-notification opt-out), `PDash_sidebarCollapsed` (sidebar open/collapsed) and `PDash_cgCompactHeader` (cost-grid editor's compact header) — in the `keep` Set too.
- `PDash_cgSections:<cgId>` — the cost-grid editor's collapsed cards, one key per proposal; spared by a prefix test in `cleanLegacyStorage()` rather than the `keep` Set.
- `reforecast_snapshot_<projectId>` — no longer written; `project-config.html`'s Vue 3 rewrite confirmed the rollback/snapshot feature was already unreachable on that page (no rollback button existed in its markup) and did not port it. The mechanism lived in the former `js/config-form.js`; `portfolio.html`'s own copy of that config modal was confirmed unreachable dead code and dropped entirely in its own Vue migration, and `planning.html`'s own Vue migration confirmed that file was dead there too (no reachable `#configModal`) and dropped its `<script>` tag — after which it was deleted outright on 2026-07-27 (`2d4446f`), so the mechanism no longer exists anywhere in the repo.

All server data (cost grids, projects, clients, programs, roles, timesheets) is fetched from the API on every page load into in-memory variables. No stale cross-session data is possible.

### DB migrations

> **The maintained per-file index is `docs/db/migrations.md`** (moved out of `CLAUDE.md` on 2026-10-10). The list below is an older parallel copy kept for the architectural narrative around each migration; it is **known to lag** — `027` and `028` are missing from it as of 2026-10-10. Prefer the `docs/db/` table for "what exists and what it did".

Numbered SQL files in `api/src/db/migrations/`. Apply individually via:

```powershell
docker exec pdash-db psql -U pdash -d pdash -c "$(Get-Content api/src/db/migrations/002_add_project_extra.sql -Raw)"
```

Current migrations:
- `001_initial.sql` — full schema (users, projects, cost grids, shares, timesheets, ratecards, etc.)
- `002_add_project_extra.sql` — adds `planning` and `groups` JSONB columns to `projects`
- `003_add_task_description_dates.sql` — adds `description`, `start_date`, `end_date` to `tasks`
- `004_add_notifications.sql` — adds `notifications` table + indexes
- `005_drafts_pipeline_year_pot.sql` — adds `Draft` pipeline stage; `pipeline_year` column on `cost_grid_versions`; `client_groups`; `pots` + `pot_history`
- `006_pipeline_years.sql` — adds `pipeline_years` table (admin-managed visible years) with seed row for current year
- `007_version_date_varchar.sql` — converts `cost_grid_versions.start_date` and `end_date` from `DATE` to `VARCHAR(6)` (`YYYYMM`)
- `008_version_client.sql` — adds `client_id UUID` to `cost_grid_versions` (stored directly on the version, independently of linked projects)
- `009_version_project_name.sql` — adds `project_name VARCHAR(255)` to `cost_grid_versions` (display name shown on pipeline cards and used as default when generating a linked project)
- `010_pots_special_label.sql` — adds `special_label VARCHAR(255)` to `pots` for virtual targets ("Unassigned / To be Identified", "New Biz") that are not tied to a specific client or group
- `011_pot_history_note.sql` — adds `note VARCHAR(500)` to `pot_history` for optional change justification text
- `012_currencies.sql` — creates `currencies` (master table, seeded with 20 codes, EUR always active/locked at 1:1) and `currency_rates` (append-only rate-change history); converts `cost_grid_versions.currency`/`projects.currency` from bare `CHAR(3)` to `VARCHAR(10) REFERENCES currencies(code)`; adds `cost_grid_versions.currency_rate DECIMAL(10,6)`; adds `ratecard_entries.rate_overrides JSONB` if not already present
- `012_project_code.sql` — adds `projects.code VARCHAR(100)` (D365 Project ID, separate from the internal UUID primary key)
- `012_project_task_date_char8.sql` — widens `project_tasks.start_date`/`end_date` from `CHAR(6)` to `CHAR(8)` (YYYYMM → YYYYMMDD), padding existing 6-char values to `YYYYMM01`
- `013_role_rate_overrides.sql` — adds `rate_overrides JSONB NOT NULL DEFAULT '{}'` to `roles` table for per-currency agency default rates
- `014_terms_accepted.sql` — adds `terms_version INTEGER` and `terms_accepted_at TIMESTAMPTZ` to `users` for T&C acceptance tracking
- `015_app_settings.sql` — creates `app_settings` key/value table; seeds `terms_version` (1) and `terms_content` (default HTML notice)
- `016_version_project_task_ids.sql` — adds `task_ids JSONB NOT NULL DEFAULT '[]'::jsonb` to `cg_version_projects`, tracking which cost-grid tasks are mapped to each linked project so Generate Project can detect free tasks across sessions
- `017_task_names_direct.sql` — adds `task_names_direct JSONB NOT NULL DEFAULT '[]'::jsonb` to `cg_version_projects`; backfills from `project_tasks` name matching
- `018_sysadmin_role.sql` — widens `users.role`'s CHECK constraint to add `sysadmin` as a third value; no backfill
- `019_terms_versions.sql` — new immutable, append-only `terms_versions` table; backfills one row from the then-current `app_settings.terms_content`/`terms_version` (the only text still recoverable)
- `020_resources_attribute_lists.sql` — creates `resources`, `attribute_lists`, `attribute_list_items` (see §5.2); seeds 4 empty `attribute_lists` rows (Market, Brand, Therapeutic Area, Service Type)
- `021_attribute_list_items_unique_label.sql` — case-insensitive unique index on `attribute_list_items(list_id, lower(label))`; disambiguates any pre-existing duplicate labels first so the index can never fail to create
- `022_version_project_tags.sql` — creates `cost_grid_version_tags` and `project_tags` join tables (see §5.3/§5.4), each a composite-PK pair with a supporting index on `item_id`; Cycle 2 of the resource-allocation initiative
- `023_backfill_project_tags.sql` — one-shot idempotent backfill: copies a version's tags into `project_tags` for every project with `cg_version_id` set and no tags (Cycle 3a, 2026-09-25); apply once, since a rerun would also refill deliberately cleared projects
- `024_resource_aliases_unmatched.sql` — creates `resource_aliases` and `profile_unmatched` (see §5; Cycle 3b, 2026-09-25); `profile_unmatched` is keyed by `project_code`, not project id
- `025_resource_role_id.sql` — `resources.role_id → roles(id)` NOT NULL replacing free-text `job_title`; backfill by `roles.code` then `roles.label`, aborts loudly on an unmatched row, re-runnable (Team role by id, 2026-09-25)
- `026_profile_engine.sql` — `resource_project_contributions`, `profile_project_state`, `profile_job_runs`, `resources.profile`/`profile_computed_at`, and the `profile_job_interval_min`/`profile_job_enabled` defaults in `app_settings` (see §5; Cycle 3c, 2026-09-25). Idempotent (`IF NOT EXISTS` / `ON CONFLICT DO NOTHING`)
- `027`–`034`: one line each in docs/db/migrations.md (034 = `users.two_step_method`, `login_challenges`, `trusted_devices`; 033 = `users.password_changed_at`, `rectification_requests`, `notifications.rectification_request_id`)

---

## 9. Security Notes

- JWT stored in **httpOnly cookie** — not accessible from JavaScript (XSS protection)
- Password reset and invite endpoints always return 200 — never reveal if an email exists
- All tokens (invite, reset) are **single-use** and time-limited
- Locked cost grid versions are enforced at API level, not just UI
- Soft-delete only — no data is permanently deleted from the database
- **GDPR compliance** (internal tool): T&C acceptance gated at login (versioned; re-acceptance forced on publish); profile rectification by request (`POST /api/auth/rectification-request`, recorded in `rectification_requests`) and by an admin (`PATCH /api/users/:id`); admin anonymization (`POST /api/users/:id/anonymize`) replaces all personal data while preserving operational records
- All user-facing errors use generic messages for auth failures

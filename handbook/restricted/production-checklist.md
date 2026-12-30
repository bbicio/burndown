# Production checklist

Things to verify the first time the app runs outside a development machine, and again after any change of hosting, proxy, domain or mail provider. Each item says how to check it and what a failure looks like. Tick them in a copy of this file or in the deploy ticket; do not tick them here.

## Before the deploy

- [ ] **Backup.** `scripts/backup-db.sh` has produced a fresh dump. Failure: no file in `backups/`.
- [ ] **Migrations applied, in order.** Every file of `api/src/db/migrations/` is applied; `docs/db/migrations.md` lists them. Check: `docker exec pdash-db psql -U pdash -d pdash -c "\dt"` shows `login_challenges` and `trusted_devices`, and `\d users` shows `two_step_method`, `password_changed_at`, `invite_token_hash` and `reset_token_hash` (and no `invite_token` or `reset_token`), `\dt` also shows `change_log`, `pipeline_year_targets`, `pipeline_stage_weights`, `pipeline_snapshots`, `pipeline_snapshot_deals`, `pipeline_snapshot_runs`, `pipeline_snapshot_phasing`, `project_smartsheet_links` and `project_smartsheet_baseline`, and `\d roles` shows `version`, `department`, `discipline`, `family`, `seniority` and `description`. Failure: the first login answers 500, or (039 missing) Roles & rates and the Team assistant do, or (041 missing) Master Data → Pipelines & POTs and creating a pipeline year do, or (042 missing) the `/api/pipeline-snapshots` routes do and the month-end snapshot job writes a `[pipeline-snapshot-worker]` warning to the API log at every tick without recording the failure anywhere else, since the failure table is itself one of the three, or (043 missing, applied before the API restart) a snapshot fails as soon as one of its deals has phasing — `POST /api/pipeline-snapshots` answers 500 and the month-end attempt is recorded as a failure.
- [ ] **The API image is rebuilt when its dependencies changed.** `node_modules` is installed in the image by `npm ci` from `api/package-lock.json`, so a restart keeps the old libraries; check the running versions with `docker exec pdash-api node -e "console.log(require('nodemailer/package.json').version)"`. Failure: a security update merged but not running.
- [ ] **Environment variables are set and stable.** `JWT_SECRET`, `DATABASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `APP_URL`, `NODE_ENV=production`. A new `JWT_SECRET` signs every user out and invalidates every open sign-in code; it does not touch trusted devices. The first deploy of the session check (B-414) also signs every user out once: a token signed before it is refused. `.env.example` lists the names.
- [ ] **Smartsheet, if used, is configured and the `api` container recreated.** `SMARTSHEET_TOKEN`, `SMARTSHEET_WORKSPACE_ID`, `SMARTSHEET_TEMPLATE_ID`, `SMARTSHEET_SERVICE_ACCOUNT`, and `SMARTSHEET_BASE_URL` for an account outside the US host; the template and the service account's access as in `docs/ops/smartsheet.md`. A restart does not read new variables: `docker compose up -d api`. Check: `docker exec pdash-api sh -c '[ -n "$SMARTSHEET_TOKEN" ] && echo set'` prints `set`, and an admin sees the project view's `Smartsheet` button enabled. Failure: the button is disabled with "Smartsheet is not configured", or a Create answers "Smartsheet refused the PDash service account" (a token of another region).
- [ ] **`APP_URL` is the public address.** Links in invitation, reset and share emails are built from it, and a notification link that is an absolute URL is accepted only on its origin: the address users open in the browser. Failure: links point at `localhost`.

## Network and proxy (B-415 in `docs/BACKLOG.md`)

- [ ] **HTTPS end to end.** The session, sign-in and device cookies are `Secure` unless `NODE_ENV` is exactly `development` (`cookieSecure()` in `api/src/services/jwt.js`), so a deploy without HTTPS loses them. Check in the browser's cookie panel after a login: `pdash_token` is Secure and present. Failure: the login succeeds, the next page sends the user back to the login page.
- [ ] **How many proxies sit in front of the API.** `api/src/index.js` trusts exactly one hop (nginx). If anything else is in front of nginx (a load balancer, a corporate reverse proxy, a hosting platform), the hop count must change. Check: from two different networks, fail a login on purpose and look at the API's view of the address, or fail it more than the per-address limit allows from one client and confirm another client is not locked out. Failure: one user's failed logins answer "Too many attempts" to everybody.
- [ ] **The proxy forwards `X-Forwarded-For` and does not accept a client-supplied one.** The edge proxy must overwrite the header, not append to what the client sent.
- [ ] **The API port is not reachable from outside.** `docker-compose.yml` publishes no port for `api` (pinned by `scripts/compose-api-port.test.js`); an `api` container created before that change keeps the port until it is recreated (`docker compose up -d api`). Check from another machine: `curl -i http://<host>:3000/api/auth/me` must not answer. Failure: any answer.
- [ ] **Cookie paths survive the proxy.** The challenge and device cookies are scoped to `/api/auth`. The app must be served from the root of its host, with `/api/` reaching the API unchanged. Failure: the code step answers "Sign-in expired" at once.
- [ ] **Security headers reach the browser.** Run the two `curl -sI` commands of `docs/ops/security-headers.md` against the public address. Failure: `Content-Security-Policy` or `X-Frame-Options` is missing, or `Server` names a version — a layer in front of nginx serves the responses, and the headers are replicated there.
- [ ] **Pages run under the CSP.** On the public address, DevTools Console open, load `/login.html` and a signed-in page after a hard reload: no `script-src` refusal (a `connect-src` refusal of a `.map` file is expected). Failure: a layer in front of nginx injects a script, or the page's scripts are blocked and it stays blank.
- [ ] **Only site files are served.** Signed in, `/.env`, `/backups/` and `/CLAUDE.md` answer 404 (`scripts/nginx-serve.test.js` pins the rule). Failure: the browser downloads the file.
- [ ] **Restricted documents are admin-only.** Signed in as a plain user, `/handbook/restricted/TEST_CASES.md` answers 403; as an admin it answers 200; signed out it redirects to `/login.html`. Failure: a user reads the architecture, the test cases or this checklist.
- [ ] **The API container reaches `api.pwnedpasswords.com` over HTTPS.** Activation, reset and password change check a new password against Have I Been Pwned (only a 5-character hash prefix leaves) and accept it when the service cannot be reached. Check after the smoke test: `docker logs pdash-api 2>&1 | grep "breach check unavailable"`. Failure: any line — outbound HTTPS is blocked or a proxy is needed, and breached passwords are not being refused.
- [ ] **`/api/auth/*` is not cached** by a CDN or proxy. Failure: a user sees another user's profile, or a stale sign-in state.

## Mail

- [ ] **A real account receives the sign-in code.** Sign in with a real address; the mail arrives within a minute and not in spam. Failure: the page shows "We couldn't send the email" (the SMTP server is unreachable or refuses the sender) or the mail never arrives (sender authentication: SPF, DKIM, DMARC of the sending domain).
- [ ] **The sender address and name are acceptable** to the recipients' mail system (`SMTP_USER` is the sender).
- [ ] **The SMTP timeouts are tolerable.** The login answers only after the mail is handed over; an unreachable SMTP server delays the answer by the timeouts in `api/src/services/email.js`.
- [ ] **Refused emails are looked for in the API log.** When the SMTP server refuses a mail, an invite or a share is still stored and the page says the email could not be sent; Resend invite and the CSV exports answer "The email could not be sent"; Forgot password answers as for any address, so a lost reset mail shows nowhere but the log. Check after the smoke test and periodically: `docker logs pdash-api 2>&1 | grep "email send failed"`. Failure: any line (`[invite]`, `[reset]`, `[share]`, `[export]`, `[notify]`, `[rectification]`).
- [ ] **A way in if mail is down.** Someone with shell access knows `docker exec pdash-api node src/two-step-code.js <email>` (prints a code for an open sign-in; the password is still required) and `node src/trust-device.js <email>` (mints a trusted device).

## Smoke test with a real user (about ten minutes)

- [ ] An invite to a real address arrives, the invite drawer says "Invite sent", and the link activates the account; "Forgot password" for the same address delivers a working reset link.
- [ ] Sign in: password, then the code; the session opens and the Terms gate behaves as before.
- [ ] A wrong code shows the remaining attempts; after the last attempt the sign-in is locked and the password is needed again.
- [ ] "Resend code" waits, then sends a new code; the old one stops working.
- [ ] "Trust this device" skips the code on the next sign-in from the same browser; Profile → Trusted devices lists it as this device.
- [ ] Removing the device (or all devices) makes the next sign-in ask for the code again.
- [ ] Changing the password removes the trusted devices.
- [ ] An admin changing a user's email, disabling or anonymizing the user removes that user's devices and open sign-ins.
- [ ] Disabling or anonymizing a user, or a password change from another browser, ends that user's open session at its next request (pinned by `test-api.js` SE-01..SE-03).
- [ ] The failed-login limit answers "Too many attempts" after repeated wrong passwords for one email, and a different email is not affected.

## Known limits to accept or plan for

- [ ] The rate-limit counters of `api/src/routes/auth.js` (failed logins, codes sent, rectification requests, forgot-password, wrong current passwords) live in the API process: a restart resets them, and a second API instance would count separately.
- [ ] The month-end pipeline snapshot job runs inside the API (`[pipeline-snapshot-worker] started` in `docker logs pdash-api`). It takes the last month end only within 7 days of it: after a longer stop, that month end is taken only with `POST /api/pipeline-snapshots/retry`, and older month ends never.
- [ ] Automated tools that log in (`scripts/shoot.mjs`, `api/src/scripts/seed-planning-golden.js`) need a trusted device minted on that environment; see `docs/scripts/shoot.md`.

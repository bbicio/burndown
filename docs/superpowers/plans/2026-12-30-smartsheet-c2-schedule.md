# Smartsheet, ciclo 2: la card Schedule con il Gantt del foglio collegato — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chiunque veda un progetto collegato vede nella vista progetto del portfolio una card Schedule con il Gantt del foglio Smartsheet (letto e salvato in cache dal server, riletto con Refresh), con la baseline di PDash per i fogli creati da PDash e lo stato Link broken.

**Architecture:**
- Regole pure in `api/src/lib/smartsheet-schedule.js` (colonne del Gantt, normalizzazione delle righe, abbinamento con la baseline).
- `api/src/services/smartsheet.js` resta l'unico chiamante di Smartsheet: nuovo metodo `readSchedule` che legge il foglio con le righe.
- Rotte `GET /schedule` e `POST /refresh` in `api/src/routes/smartsheet.js`; la lettura in `project_smartsheet_readings` (migrazione 046), scritta con un upsert in `withTransaction`; il Link di C1 salva la prima lettura nella stessa transazione.
- In pagina, un modulo puro `js/lib/schedule-view.js` (intervallo, mesi, posizioni, gruppi, lista) e la card in `portfolio.html`.

**Tech Stack:** Express + PostgreSQL 16, `node:test`, `test-api.js` con lo stub Smartsheet di C1, Vue 3 da CDN, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-30-smartsheet-c2-schedule-design.md`
**Branch:** `smartsheet-c2-schedule`
**Risk class:** high-risk — migrazione DB (046), rotte nuove aperte a ogni utente con accesso al progetto, chiamata in uscita verso un servizio esterno con credenziale

**Task indipendenti:** 2 e 6 fra loro. 1 prima di tutti; 3 dopo 2; 4 dopo 3; 5 dopo 4; 7 dopo 6 e si integra col contratto del 4 (solo contratto, non codice).

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** nessuna. La card segue le card della vista progetto (`portfolio.html` Progress alla riga 448, Breakdown alla 556) e la Timeline di `program.html` per barre e intestazione dei mesi.

## Global Constraints

- **Permessi:** `GET …/smartsheet/schedule` e `POST …/smartsheet/refresh` con `requireAuth` più `canAccess` (`api/src/services/project-access.js`); id non UUID, progetto assente o senza accesso → `404 { error: 'Project not found' }`. Le rotte di C1 non cambiano permessi.
- **Contratto della lettura** (`GET /schedule`, e `POST /refresh` quando risponde 200):
  `{ configured, linked, sheetName, permalink, origin, serviceAccount, hasBaseline, reading }`
  - progetto non collegato: `linked: false`, `sheetName`/`permalink`/`origin` null, `hasBaseline: false`, `reading: null`;
  - `reading`: null o `{ readAt, readBy: { id, name } | null, broken, brokenAt, truncated, rows }`;
  - ogni riga: `{ id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order, base }`, con `base` = `{ start, finish } | null` (calcolato a ogni risposta, mai salvato).
- **Esiti del Refresh, in quest'ordine di controllo:** 404 progetto/accesso; `409 { error: 'This project is not linked to a Smartsheet sheet' }`; `503 { error: 'Smartsheet is not configured', code: 'SMARTSHEET_NOT_CONFIGURED' }`; `429 { error: 'Try again in <N> s', code: 'SMARTSHEET_COOLDOWN', retryAfter: <N> }`; poi la lettura:
  - riuscita → salva righe, `read_at`, `read_by`, `truncated`, azzera `broken_at`; 200;
  - Smartsheet 403 o 404 → salva `broken_at = now()`, righe invariate; 200 con `reading.broken: true`;
  - Smartsheet 401 → `502 { error: 'Smartsheet refused the PDash service account', code: 'SMARTSHEET_UNAVAILABLE' }`, nessun cambio;
  - rete, timeout, 5xx, JSON non valido → `502 { error: 'Smartsheet is not available right now. Try again later', code: 'SMARTSHEET_UNAVAILABLE' }`, nessun cambio.
- **Cooldown:** 30000 ms per progetto, in memoria nel processo `api`, misurato dall'inizio dell'ultimo Refresh che ha superato i controlli 404/409/503 (qualunque esito); `retryAfter` = secondi rimanenti arrotondati per eccesso. La lettura del Link non lo avvia. Sovrascrivibile solo dalla variabile di test `SMARTSHEET_REFRESH_COOLDOWN_MS` (impostata solo in `scripts/run-tests.sh`).
- **Righe:** massimo 1000 (`MAX_ROWS`); oltre, le prime 1000 in ordine di foglio e `truncated: true`.
- **Dati salvati e risposti:** solo i campi della riga normalizzata; nessuna altra colonna del foglio (assegnatari, note, persone, commenti).
- **Testi d'interfaccia esatti (inglese):**
  - titolo card `Schedule`; stato vuoto `Not connected to Smartsheet` con `Create in Smartsheet` e `Link existing sheet…` (le azioni di C1);
  - `Synced <data> <HH:MM> by <nome>` (senza `by …` se `readBy` è null); pulsanti `Refresh`, `Open in Smartsheet`; Refresh in cooldown disabilitato con testo `Try again in <N> s`;
  - legenda `Sheet dates`, `PDash baseline` (solo con `hasBaseline`), `Milestone`, `Today`;
  - `title` di una barra: `<Start> – <Finish>`, e con `base` ` · Baseline <Start> – <Finish> · <+N|−N> days` (`· on baseline` se lo scarto è 0); chip telefono `+N d` / `−N d`;
  - banner `Link broken — PDash can no longer open this sheet. Share it with <serviceAccount> or unlink it.` con `Unlink` per admin e sysadmin;
  - `Could not reach Smartsheet. Showing the reading of <data>.` (senza lettura: `Could not reach Smartsheet.`);
  - `title="Smartsheet is not configured"` sul Refresh e sulle azioni dello stato vuoto;
  - `Showing the first 1000 rows of the sheet.`; `The sheet has no dated rows.`
- **Date:** in API `YYYY-MM-DD`; in pagina il testo di `formatDayText` e `formatMonthText` di `js/lib/dates.js`; `readAt` passato per `toRomeDay` come la riga di stato di C1.
- **Slittamento:** giorni di calendario fra `finish` del foglio e `finish` della baseline (positivo = in ritardo).
- **Testo da Smartsheet:** solo binding di testo, mai `v-html`; nessuno script inline né `on…=`; nessun `alert()`/`confirm()`; token CSS `var(--…)` (`--chart-actual` per le barre, `--chart-phasing` in trasparenza per la baseline), nessun esadecimale.
- **Token:** mai in una risposta, in una pagina o in un log; nei log solo metodo, percorso senza query e stato (regola del servizio di C1).
- **Scritture client:** il Refresh con `apiSave('POST', …)`; la lettura con `apiFetch` (GET). Nessun metodo nuovo in `js/api.js`.
- **Cache-busting:** `js/pages/portfolio.js` 4→5; `css/portfolio.css` 9→10 in `portfolio.html` e `program.html`; `js/lib/schedule-view.js` nuovo a `?v=1`; `js/lib/smartsheet-view.js` resta a `?v=2` se non toccato. Un solo bump per file nel branch.
- **Test:** durante i task solo i file toccati (`npx.cmd vitest run <file>` dal tool PowerShell; `cd api && node --test src/<file>`); `scripts/run-tests.sh` solo al Task 5, con prima `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` nel rapporto.
- **Edit dei file:** Edit/Write; mai PowerShell `Set-Content` sui `.html`; mai `node -e`.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; verifiche sullo stack del branch (`scripts/test-branch.sh`) e in `scripts/run-tests.sh`. Il token Smartsheet resta nel file fuori repo e nel `.env`; mai stampato.
- **Esecuzione:** `git worktree add .claude/worktrees/smartsheet-c2-schedule -b smartsheet-c2-schedule` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.

## Review Focus

1. **Foglio collegato con colonne rinominate o senza tag Gantt** (es. `Begin`/`End`, oppure tre colonne data): inizio e fine cadono sulle colonne giuste secondo l'ordine di regole, mai su una colonna di baseline Smartsheet (Task 2 test).
2. **Valori data in forme diverse** (`2027-01-15`, `2027-01-15T08:00:00`, `2027-01-15T23:59:59`, una cella vuota, una stringa non data): la data esce come `YYYY-MM-DD` del giorno scritto, senza scivolare di un giorno per fuso; un valore non data dà `null` (Task 2 test).
3. **Riga figlia il cui padre è oltre il limite delle 1000 o assente:** la riga resta, con `parentId: null` e `level: 0`, e la gerarchia non va in loop (Task 2 test).
4. **Due Refresh concorrenti dello stesso progetto:** il secondo riceve 429 anche se il primo non ha ancora risposto (il cooldown si segna prima della chiamata) (Task 4; Task 5 SS-17).
5. **Nome di riga con markup** (`<img src=x onerror=alert(1)>`): arriva intatto in API e la pagina lo mostra come testo (Task 5 SS-20; Task 7 guardia nessun `v-html`).

---

### Task 1: sonda sull'account developer (coordinatore, con l'utente)

**Files:**
- Create: `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c2.mjs` (fuori repo)
- Create: `docs/superpowers/reports/2026-12-30-smartsheet-c2-probe.md`

**Interfaces:**
- Produces: nel rapporto, la forma esatta che i Task 2-3 implementano: `GET /sheets/{id}` senza `pageSize` e con `pageSize=1000&page=1` (campi `totalRowCount`, `rows[].id`, `parentId`, `rowNumber`, `cells[].columnId`, `value`); i `tags` delle colonne Start, Finish, Duration e di una colonna `% Complete` aggiunta a mano (valore: frazione 0–1 o percentuale); il formato dei valori di `Start`/`Finish` (`ABSTRACT_DATETIME`) e della casella `Milestone`; lo stato di un foglio non condiviso (403 o 404) e di un foglio cancellato.

**Docs:** none — il rapporto è il prodotto del task; i documenti tecnici li scrivono i Task 2-7.

- [ ] **Step 1:** con l'utente: su una copia del template (lo script la crea come in C1, nome `PDash probe c2 <timestamp>`) l'utente aggiunge a mano una colonna `% Complete` e un valore su un task; lo script stampa solo `token: set|missing` per il token.
- [ ] **Step 2:** lo script legge il foglio nelle due forme di Interfaces e stampa colonne (`id`, `title`, `type`, `tags`, `primary`) e per ogni riga `id`, `parentId`, `rowNumber` e i valori delle celle; mai header né token.
- [ ] **Step 3:** l'utente toglie la condivisione di un foglio di prova all'account di servizio (o lo cancella): lo script stampa lo stato di `GET /sheets/{id}`; poi cancella la propria copia.
- [ ] **Step 4:** scrivere il rapporto. Se il tag della % non esiste o i valori data hanno un'altra forma, il rapporto lo dice e il Task 2 segue il rapporto (Ruling nel ledger).
- [ ] **Step 5: Commit** `docs: Smartsheet C2 probe report`.

### Task 2: regole pure della schedule

**Files:**
- Create: `api/src/lib/smartsheet-schedule.js`, `api/src/lib/smartsheet-schedule.test.js`

**Interfaces:**
- Consumes: il rapporto del Task 1; `dateColumns` da `api/src/lib/smartsheet-sheet.js`.
- Produces:
  - `MAX_ROWS = 1000`
  - `scheduleColumns(columns) → { start, finish, milestone, duration, percent, pdashTaskId }` (id di colonna o `null`); `columns: [{ id, title, type, tags }]`
  - `normalizeRows({ columns, rows }, { limit = MAX_ROWS } = {}) → { rows: Row[], truncated: boolean }` con `Row = { id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order }`; `rows` grezze come le dà Smartsheet (`{ id, parentId, cells: [{ columnId, value }] }`), in ordine di foglio
  - `matchBaseline(rows, baseline) → Row & { base }` per riga; `baseline: [{ kind, name, pdashTaskId, startDate, endDate, sortOrder }]` (righe di `project_smartsheet_baseline`, date ISO)
  - `slipDays(row) → number | null`

**Docs:** `docs/api/lib.md` (voce `smartsheet-schedule.js`).

- [ ] **Step 1: test** in `smartsheet-schedule.test.js`:
  - `scheduleColumns`: colonne con tag `GANTT_START_DATE`/`GANTT_END_DATE` titolate `Begin`/`End` più `Start`/`Finish` non taggate → sceglie `Begin`/`End`; senza tag → `Start`/`Finish` per titolo (maiuscole e spazi ai bordi ignorati); senza tag né titoli, tre colonne data → le prime due (`dateColumns`); casella `Milestone` per titolo e tipo `CHECKBOX`; `percent` dal tag del rapporto, altrimenti titolo `% Complete`; `pdashTaskId` per titolo `PDash task ID`; assenti → `null`.
  - `normalizeRows`: date `'2027-01-15'`, `'2027-01-15T08:00:00'`, `'2027-01-15T23:59:59'` → `'2027-01-15'`; cella vuota o `'n/a'` → `null`; `level` 0/1/2 dalla catena dei padri; `order` progressivo da 0; nome dalla colonna primaria, `''` se vuota; `milestone` dalla casella, oppure (senza casella) `start === finish` con durata `0`/`'0'`; `percent` 0–100 intero o `null` (forma del rapporto); 1001 righe → 1000 e `truncated: true`; figlia con padre oltre il limite o sconosciuto → `parentId: null`, `level: 0`; un ciclo `parentId` A→B→A non va in loop (livello limitato al numero di righe); nessuna chiave in uscita oltre le dieci di `Row`.
  - `matchBaseline`: task abbinato per `pdashTaskId` anche con nome cambiato; fase (`kind: 'phase'`) con riga di livello 0 e stesso nome senza maiuscole/spazi; milestone (`kind: 'milestone'`) con riga di livello 1 e stesso nome; ogni riga di baseline usata una volta sola (la prima riga del foglio vince); riga aggiunta in Smartsheet → `base: null`; `baseline: []` → tutte `base: null`.
  - `slipDays`: finish `2027-01-20` contro base `2027-01-15` → `5`; `2027-01-10` → `-5`; `base` o `finish` null → `null`.
- [ ] **Step 2:** `cd api && node --test src/lib/smartsheet-schedule.test.js` → FAIL (modulo assente).
- [ ] **Step 3:** implementare il modulo (CommonJS, senza I/O). Le date si estraggono dal testo (`/^\d{4}-\d{2}-\d{2}/`), mai con `new Date()`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(smartsheet): pure schedule rules`.

### Task 3: lettura del foglio con le righe

**Files:**
- Modify: `api/src/services/smartsheet.js`, `api/src/services/smartsheet.test.js`

**Interfaces:**
- Consumes: il rapporto del Task 1.
- Produces: `readSchedule(ref) → { id, name, permalink, columns: [{ id, title, type, tags, primary }], rows: [{ id, parentId, cells: [{ columnId, value }] }], totalRowCount }` nel client di `createClient`; una sola richiesta `GET /sheets/{ref}?pageSize=1000&page=1` (o la forma del rapporto). Errori: 401, 403, 404 → `SmartsheetError` 400 `SMARTSHEET_RULE` col testo di `getSheet` e `upstream` uguale allo stato; il resto come C1 (502). `getSheet`, `copyTemplate`, `addRows`, `deleteSheet` invariati.

**Docs:** `docs/api/services.md` (voce `smartsheet.js`: `readSchedule`, l'`upstream` che le rotte leggono).

- [ ] **Step 1: test** con il `fetchImpl` finto di C1:
  - la richiesta va a `<baseUrl>/sheets/123?pageSize=1000&page=1` con `Authorization: Bearer <token>`;
  - risposta con due righe e celle di colonne estranee (`Assigned To`) → le righe tornano con tutte le celle (il filtro è del Task 2), `columns[].tags` presente;
  - 403 → `SmartsheetError` con `status: 400`, `upstream: 403`; 404 → `upstream: 404`; 401 → `upstream: 401`;
  - 500 con corpo `<html>secret-body</html>` → 502; né `err.message` né le righe di `log` contengono `secret-body` o il token;
  - `rows` non array → 502.
- [ ] **Step 2:** `cd api && node --test src/services/smartsheet.test.js` → FAIL.
- [ ] **Step 3:** implementare `readSchedule` riusando `request` e `failure(status, { onRead: true })`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(smartsheet): read a sheet with its rows`.

### Task 4: migrazione 046, rotte della schedule, prima lettura al Link

**Files:**
- Create: `api/src/db/migrations/046_project_smartsheet_readings.sql`
- Modify: `api/src/routes/smartsheet.js`, `handbook/restricted/ARCHITECTURE.md` §5 e §6, `docs/db/migrations.md`, `docs/api/smartsheet.md`, `docs/ops/smartsheet.md` (cooldown e variabile di test)

**Interfaces:**
- Consumes: Task 2, Task 3.
- Produces: il contratto delle Global Constraints per `GET /api/projects/:id/smartsheet/schedule` e `POST /api/projects/:id/smartsheet/refresh`; il Link di C1 risponde come prima (`201 { link }`) e salva anche la lettura.
- Tabella: `project_smartsheet_readings (project_id UUID PRIMARY KEY REFERENCES project_smartsheet_links(project_id) ON DELETE CASCADE, rows JSONB NOT NULL DEFAULT '[]', read_at TIMESTAMPTZ, read_by UUID REFERENCES users(id) ON DELETE SET NULL, broken_at TIMESTAMPTZ, truncated BOOLEAN NOT NULL DEFAULT false)`.

**Docs:** `handbook/restricted/ARCHITECTURE.md` §5/§6, `docs/db/migrations.md`, `docs/api/smartsheet.md`, `docs/ops/smartsheet.md`.

- [ ] **Step 1: migrazione** con `CREATE TABLE IF NOT EXISTS`; la FK punta alla colonna `UNIQUE` `project_id` di `project_smartsheet_links`.
- [ ] **Step 2: `saveReading(client, projectId, userId, normalized)`** e **`markBroken(client, projectId)`** nella rotta: upsert `INSERT … ON CONFLICT (project_id) DO UPDATE`; `markBroken` inserisce `rows '[]'`, `read_at NULL` se la lettura non c'è. Entrambe chiamate dentro `withTransaction` (`api/src/db/transaction.js`) o dentro la `write` di `versionedWrite` del Link. La tabella non è fra i `REGISTERED_TABLES` di `scripts/save-contract-guard.test.js`: nessuna esenzione da aggiungere (un'esenzione senza violazione fa fallire la guardia).
- [ ] **Step 3: `GET /schedule`:** progetto e `canAccess` → 404; link assente → la forma `linked: false`; altrimenti link (`sheet_name`, `permalink`, `origin`), lettura, nome di `read_by` (`first_name || ' ' || last_name`), baseline del link ordinata per `sort_order`; `rows` passate per `matchBaseline`; `hasBaseline` = baseline non vuota; `serviceAccount` da `smartsheetConfig()`.
- [ ] **Step 4: `POST /refresh`:** i controlli nell'ordine delle Global Constraints; il cooldown (`Map` progetto → istante) si segna **prima** di chiamare Smartsheet; `readSchedule(sheet_id)` → `normalizeRows` → `saveReading`; `SmartsheetError` con `upstream` 403/404 → `markBroken`, risposta 200; `upstream` 401 → 502 col testo `Smartsheet refused the PDash service account`; altre `SmartsheetError` → `respondError`. Risposta 200 = la stessa forma di `GET /schedule` (stessa funzione).
- [ ] **Step 5: Link:** `readSchedule` sostituisce `getSheet` (stessi errori per 401/403/404, quindi C1 invariato); `dateColumns(sheet.columns)` resta il controllo; `writeLink` riceve la lettura normalizzata e chiama `saveReading` nella stessa `write`. Il Create non legge.
- [ ] **Step 6:** documenti della riga **Docs:**; `npx.cmd vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js scripts/save-contract-guard.test.js` → PASS; `cd api && npm test` → PASS.
- [ ] **Step 7: Commit** `feat(smartsheet): migration 046, schedule and refresh routes`.

### Task 5: `test-api.js`, casi della schedule

**Files:**
- Modify: `test-api.js` (stub e `testSmartsheet()`), `scripts/run-tests.sh` (`SMARTSHEET_REFRESH_COOLDOWN_MS: "1500"` nel blocco `api`), `handbook/restricted/TEST_CASES.md` (righe SS-14..SS-21, Auto ✓)

**Interfaces:**
- Consumes: il contratto del Task 4; le forme del rapporto del Task 1.
- Produces: lo stub di C1 risponde a `GET /2.0/sheets/:ref` con `columns` taggate e `rows` da `state.sheets[ref]` (default: le righe di C1 vuote); `state.mode[ref]` = `404` | `403` | `401` | `500` forza lo stato per quel foglio.

**Docs:** `handbook/restricted/TEST_CASES.md`, `docs/scripts/run-tests.md` (la variabile di cooldown).

- [ ] **Step 1: casi** (progetti creati come sysadmin, collegati con Link come admin; un utente semplice con un progetto condiviso in lettura):
  - `SS-14` Link di un foglio con tre righe (fase, task, milestone) → `GET /schedule` come admin: `linked: true`, `reading.rows.length === 3`, `level` 0/1/1, `readBy.name` presente, `hasBaseline: false`, ogni riga con le sole undici chiavi; nessuna cella `Assigned To` dello stub nel corpo.
  - `SS-15` utente semplice con accesso: `GET /schedule` e `POST /refresh` → 200; utente semplice senza accesso: entrambe 404; id non UUID → 404.
  - `SS-16` progetto non collegato: `GET /schedule` → `linked: false`, `reading: null`; `POST /refresh` → 409 col testo esatto.
  - `SS-17` due `POST /refresh` lanciati insieme → uno 200, l'altro 429 `SMARTSHEET_COOLDOWN` con `retryAfter` ≥ 1; dopo 1600 ms un terzo → 200.
  - `SS-18` stub `mode 404` → Refresh 200 con `reading.broken: true` e le righe di prima; stub normale, dopo il cooldown → `broken: false`; stesso con `mode 403`.
  - `SS-19` `mode 500` con corpo `<html>secret-body</html>` → 502 `SMARTSHEET_UNAVAILABLE`, lettura invariata, corpo senza `secret-body` né `test-token`; `mode 401` → 502 col testo `Smartsheet refused the PDash service account`.
  - `SS-20` una riga dello stub di nome `<img src=x onerror=alert(1)>` → in `reading.rows` col nome identico; dopo Refresh una data cambiata nello stub compare e `GET /api/projects/:id` mostra i task di progetto invariati.
  - `SS-21` Create di un progetto con task (come SS-02) → `GET /schedule` `reading: null`, `hasBaseline: true`; Refresh → righe con `base` non nullo per il task abbinato per `PDash task ID`; Unlink → `GET /schedule` `linked: false` e nessuna riga in `project_smartsheet_readings` (verificato da una seconda `GET`, `reading: null`).
- [ ] **Step 2:** `cd api && npm test && cd .. && node --check test-api.js`, poi `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` dopo il commit del passo 3; i loro output vanno nel rapporto.
- [ ] **Step 3: Commit** `test(smartsheet): test-api schedule and refresh cases`.
- [ ] **Step 4:** `scripts/run-tests.sh` → PASS, log letto anche per `Unexpected error`.

### Task 6: disposizione pura del Gantt

**Files:**
- Create: `js/lib/schedule-view.js`, `js/lib/schedule-view.test.js`

**Interfaces:**
- Consumes: le righe del contratto del Task 4 (solo la forma); `formatMonthText` da `./dates.js` (import ES con lo stesso `?v=` degli altri moduli `js/lib` che lo importano).
- Produces (bridge `window.*` per ognuna):
  - `scheduleRange(rows, today) → { start, end } | null` — min e max di `start`/`finish`/`base`, allargati al primo e all'ultimo giorno del mese; `null` senza date
  - `monthTicks(range) → [{ label, left, width }]` (percentuali, `label` di `formatMonthText`)
  - `barBox(start, finish, range) → { left, width } | null` (percentuali; una milestone ha `width` 0)
  - `todayLeft(range, today) → number | null` (fuori intervallo → `null`)
  - `visibleRows(rows, collapsed) → Row[]` (`collapsed`: `Set` di id; i discendenti di un id compresso spariscono)
  - `hasChildren(rows) → Set` di id che hanno figli
  - `slipText(row) → string` (`'+5 d'`, `'−5 d'` col segno meno U+2212, `''` senza `base`)
  - `barTitle(row, fmtDay) → string` (i testi delle Global Constraints)
  - `phoneGroups(rows) → [{ row, children }]` per righe di livello 0
  - `hasDatedRows(rows) → boolean`

**Docs:** `docs/js/lib.md` (voce `schedule-view.js`).

- [ ] **Step 1: test** in `schedule-view.test.js`:
  - `scheduleRange` su righe `2027-01-10…2027-03-05` e una base `2026-12-20` → `{ start: '2026-12-01', end: '2027-03-31' }`; nessuna data → `null`.
  - `monthTicks` di dicembre–marzo → quattro tick, somma delle `width` 100, primo `left` 0, `label` `'Dec 2026'`.
  - `barBox('2027-01-01', '2027-01-31', range)` dentro `{ 2027-01-01, 2027-01-31 }` → `{ left: 0, width: 100 }`; `start` null → `null`; milestone (`start === finish`) → `width: 0`.
  - `todayLeft` a metà intervallo ≈ 50; prima dell'inizio → `null`.
  - `visibleRows` con una fase compressa → spariscono figli e nipoti, la fase resta.
  - `slipText` +5/−5/0 (`'0 d'`)/senza base; `barTitle` con e senza base (`· on baseline` a scarto 0).
  - `phoneGroups`: due fasi con figli; una riga di livello 0 senza figli → `children: []`.
  - `hasDatedRows` falso con sole righe senza date.
- [ ] **Step 2:** `npx.cmd vitest run js/lib/schedule-view.test.js` → FAIL.
- [ ] **Step 3:** implementare (ES module, nessun accesso al DOM; differenze di giorni dal testo ISO via `Date.UTC`).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(portfolio): pure schedule layout`.

### Task 7: card Schedule nella vista progetto

**Files:**
- Create: `js/lib/portfolio-schedule.test.js`
- Modify: `portfolio.html` (card fra Progress e Breakdown; `<script type="module" src="js/lib/schedule-view.js?v=1">` prima di `js/pages/portfolio.js?v=5`; `css/portfolio.css?v=10`), `program.html` (`css/portfolio.css?v=10`), `js/pages/portfolio.js`, `css/portfolio.css`, `js/lib/portfolio-smartsheet.test.js` e ogni altra guardia che fissa `pages/portfolio.js?v=4` o `portfolio.css?v=9` (`grep -rln 'portfolio.js?v=4\|portfolio.css?v=9' js/lib scripts`)

**Interfaces:**
- Consumes: il contratto del Task 4; il Task 6; le azioni di C1 (`ssCreate`, `ssOpenLink`, `ssUnlink` o come si chiamano in `js/pages/portfolio.js` righe 1155-1210) e `smartsheetMenu`/`safePermalink` di `js/lib/smartsheet-view.js`.
- Produces: stato di pagina `schedule` (risposta del contratto o `null`), `scheduleLoading`, `scheduleError` (`'unreachable' | null`), `scheduleCooldownUntil`, `scheduleCollapsed` (`Set`), `scheduleAutoTried` (id di progetto).

**Docs:** `docs/pages/portfolio.md`, `docs/prd/reporting.md` (§6, vista progetto), `handbook/public/manual.md` (capitolo della vista progetto), `handbook/restricted/TEST_CASES.md` (righe manuali SS-M5..SS-M9: Gantt, baseline, Refresh con data cambiata e riga aggiunta, Link broken, telefono), `docs/js/lib.md` se cambia altro in `js/lib`.

- [ ] **Step 1: test** `portfolio-schedule.test.js` sul markup di `portfolio.html` e su `js/pages/portfolio.js`:
  - la card `Schedule` sta fra la card Progress e la card Breakdown; `v-if` della card legato a `schedule.linked` oppure al ruolo admin/sysadmin;
  - nessun `v-html` nei nodi della card; i nomi delle righe con `{{ }}`;
  - `Open in Smartsheet` con `target="_blank"`, `rel="noopener"` e `safePermalink`;
  - il Refresh passa da `apiSave('POST'`, la lettura da `apiFetch(` su `/smartsheet/schedule`;
  - i testi esatti delle Global Constraints (banner, irraggiungibile, troncato, nessuna riga datata, `title` non configurato);
  - i `?v=` di questo task.
- [ ] **Step 2:** `npx.cmd vitest run js/lib/portfolio-schedule.test.js` → FAIL.
- [ ] **Step 3:** implementare:
  - all'impostazione di `dashboardProjectId` (accanto a `loadSmartsheet`, riga 1123) carica `GET …/smartsheet/schedule` per ogni ruolo; un errore lascia `schedule` nullo e la card assente;
  - `linked` e `reading: null` → spinner e un solo `POST /refresh` automatico per progetto (`scheduleAutoTried`);
  - Refresh: spinner; `ok` → adotta la risposta; `429` → `scheduleCooldownUntil` da `retryAfter`, pulsante disabilitato con `Try again in N s` aggiornato ogni secondo da un timer pulito al cambio di progetto; `502` → `scheduleError = 'unreachable'`; `503` → Refresh disabilitato;
  - dopo Create, Link e Unlink di C1 la card si ricarica (`GET /schedule`);
  - ≥ 768px: colonna dei nomi fissa con rientro per `level` e freccia sui padri (`hasChildren`), timeline in un contenitore con `overflow-x: auto`, intestazione da `monthTicks`, barre/rombi/barre fantasma da `barBox`, linea Today da `todayLeft`, `title` da `barTitle`, legenda; il riempimento del completamento con `percent`;
  - < 768px (media query CSS, nessun JS di larghezza): lista da `phoneGroups` con date e chip `slipText`;
  - Link broken: banner, Unlink di C1 per admin/sysadmin, lettura con classe attenuata;
  - CSS in `css/portfolio.css` con soli token.
- [ ] **Step 4:** stesso comando → PASS; `npx.cmd vitest run js/lib/portfolio-smartsheet.test.js js/lib/portfolio-guard.test.js js/lib/page-head-guard.test.js js/lib/nav-shell-guard.test.js js/lib/dates-guard.test.js scripts/security-headers-guard.test.js scripts/save-contract-guard.test.js` → PASS.
- [ ] **Step 5:** verifica visiva sullo stack del branch con `scripts/shoot.mjs` (vista progetto di un progetto collegato a un foglio dello stack, con lettura salvata; admin e utente semplice; 1440, 1024, 768, 390), PNG riletti; stato Link broken e non collegato almeno a 1440.
- [ ] **Step 6: Commit** `feat(portfolio): Schedule card with the Smartsheet Gantt`.

## Decisioni aperte

1. **La risposta della lettura porta anche `configured`, `linked`, `sheetName`, `permalink`, `origin`, `serviceAccount` e `hasBaseline`, e la baseline già abbinata riga per riga (`base`).** Alternativa scartata: `{ reading, baseline }` come nella Spec, con l'abbinamento nel browser. Perché: un utente non admin non legge lo stato di C1 (`GET …/smartsheet` parte solo per admin e sysadmin) e la card ha bisogno di nome, permalink e account di servizio; l'abbinamento resta nel modulo puro del server, come la Spec chiede.
2. **Nessuna esenzione in `scripts/save-contract-guard.test.js`.** Alternativa scartata: aggiungere `routes/smartsheet.js: project_smartsheet_readings` come dice la Spec. Perché: la guardia controlla solo le tabelle registrate, e un'esenzione senza violazione la fa fallire; la regola "upsert in `withTransaction`" resta.
3. **Nessun metodo nuovo in `js/api.js`.** Alternativa scartata: due metodi `Api.*` come nella File Structure della Spec. Perché: C1 legge con `apiFetch` e scrive con `apiSave` senza `Api.*`; un metodo senza chiamante fa fallire la guardia del save contract; niente bump di `js/api.js` su ogni pagina.
4. **Il cooldown si legge da `SMARTSHEET_REFRESH_COOLDOWN_MS`, solo nel profilo di test.** Alternativa scartata: 30 s fissi anche in `test-api.js`. Perché: SS-17 e SS-18 hanno bisogno di più Refresh dello stesso progetto; in produzione la variabile non c'è e vale 30000, quindi nessuna variabile nuova da configurare.
5. **Il cooldown si segna prima della chiamata a Smartsheet e vale per qualunque esito.** Alternativa scartata: solo dopo una lettura riuscita. Perché: due Refresh concorrenti non devono fare due chiamate, e un foglio rotto non va interrogato a raffica.
6. **Un 401 sul Refresh è `502` ("refused"), non Link broken.** Alternativa scartata: trattarlo come 403/404. Perché: un token rifiutato riguarda tutti i fogli, non questo; la Spec lo mette fra rete e timeout.
7. **Il Link legge con `readSchedule` invece di `getSheet`.** Alternativa scartata: due letture (colonne, poi righe). Perché: una chiamata sola, stessi errori di C1 per 401/403/404.
8. **Link broken senza lettura precedente salva una riga con `rows` vuote e `read_at` nullo.** Alternativa scartata: non salvare nulla. Perché: lo stato rotto va visto da tutti anche quando nessuna lettura è mai riuscita.
9. **Esecuzione subagent-driven con il Task 1 fatto dal coordinatore.** Alternativa scartata: Task 1 a un subagent. Perché: richiede azioni dell'utente nell'account developer (colonna % aggiunta a mano, condivisione tolta).

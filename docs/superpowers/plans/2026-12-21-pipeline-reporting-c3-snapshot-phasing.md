# Pipeline reporting, ciclo 3: phasing negli snapshot — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ogni snapshot preso da ora salva il phasing mensile di proposal e progetti dei suoi deal, calcolato dallo stesso codice delle rotte live, e una rotta lo legge "as of" uno snapshot o oggi.

**Architecture:**
- Prima si fissano con test di caratterizzazione i numeri di `/api/reporting/phasing`, `/api/reporting/project-phasing` e `/api/exports/phasing`; poi il calcolo esce dalle rotte in `api/src/lib/phasing.js` (puro) e `api/src/services/phasing.js` (query), e `api/src/lib/phasing-export.js` sparisce.
- Migrazione 043: `pipeline_snapshot_phasing`. `takeSnapshot` scrive le righe con un solo `INSERT … unnest` dopo quelle dei deal, in una transazione `REPEATABLE READ`, e mette `phasing_recorded = true`.
- `GET /api/pipeline-reporting/phasing` costruisce la risposta con `phasingReading` (puro) dalle righe salvate o da quelle calcolate live.

**Tech Stack:** Node 24, Express, PostgreSQL 16, `node:test`, `test-api.js`; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-21-pipeline-reporting-c3-snapshot-phasing-design.md`
**Branch:** `pipeline-reporting-c3-snapshot-phasing`
**Risk class:** high-risk — migrazione DB, permessi (nuova rotta riservata ad admin/sysadmin)

**Task indipendenti:** no. Il Task 1 deve essere verde prima del refactoring del Task 3; il Task 3 usa la libreria del Task 2; il Task 5 usa la tabella del Task 4 e servizio e libreria dei Task 2-3. → esecuzione **nativa** (PROCESS.md §6.1).

**Simboli rimossi o rinominati:** `phasingByVersion` di `api/src/lib/phasing-export.js` (file rimosso). Usato da: `api/src/routes/exports.js`, `api/src/lib/phasing-export.test.js` (`grep -rln 'phasingByVersion\|phasing-export' js/lib scripts api/src test-api.js`). Entrambi nel Task 3.

## Global Constraints

- **Permessi:** la rotta nuova è `requireAuth, requireAdmin`; un non admin riceve `403`.
- **Rotte live invariate:** l'output JSON di `/api/reporting/phasing` e `/api/reporting/project-phasing` e l'XLS di `/api/exports/phasing` restano identici al centesimo, totali compresi; ogni rotta conserva il proprio ordine di arrotondamento e conversione (report: EUR sul totale del mese; export: EUR riga per riga; progetti: importo del mese diviso per il tasso della versione).
- **Calcolo:** `task_roles.days` sono ore; ore divise in parti uguali sui mesi del task, o della versione se il task non ha date; senza date nessun phasing. Tasso: `rate_override`, poi la ratecard della versione, poi `roles.hourly_rate`, poi 0. EUR = originale / tasso, tasso mancante o zero = 1.
- **Snapshot:** intero arco di mesi, non tagliato all'anno; ore a 1 decimale, importi a 2, arrotondati per entità e mese; ogni deal dello snapshot, Canceled compreso; progetti solo da `projects.cg_version_id`.
- **Versione di riferimento:** solo da `potVersionsCte()`/`referenceVersionsCte()` (`api/src/lib/pot-fee-sql.js`); per lo snapshot, i `version_id` delle sue righe dei deal.
- **Immutabilità:** nessun `UPDATE`/`DELETE` su `pipeline_snapshot_phasing` nel codice, nessuna rotta `PUT`/`PATCH`/`DELETE`.
- **Codici d'errore:** `400` per `year` non di quattro cifre o `kind` diverso da `proposal`/`project`; `404` per uno snapshot inesistente o un `asOf` che non è `today` né un UUID.
- **Infrastruttura:** la 043 si applica al main stack solo al Gate 4 di `/finish-cycle`; durante il ciclo solo `scripts/run-tests.sh` e lo stack di branch. Mai `-v` né `docker compose down/up/restart` sul main.
- **vitest su questo host:** lanciarlo dal tool PowerShell (o da un path `C:/…`), mai dal cwd `c:/…` di Git Bash: fallisce ogni suite con `reading 'config'`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree `git worktree add .claude/worktrees/pipeline-reporting-c3-snapshot-phasing -b pipeline-reporting-c3-snapshot-phasing` (PROCESS.md §6.1b), poi `.env` copiato da main, `npm ci` nella radice e in `api/`. Durante i task si lanciano solo i file di test toccati (§6.2).

## Review Focus

1. **Arco che attraversa l'anno:** un task da novembre dell'anno Y a febbraio di Y+1 compare nella rotta live con i soli mesi di Y, e nello snapshot con tutti e quattro; la lettura dello snapshot per Y mostra i soli due mesi di Y (Task 1, Task 5).
2. **Versione con task senza date e senza date proprie:** nessun phasing, la versione resta elencata con `months: {}` nella rotta live e con `phased: false` nella lettura, mai un `NaN` (Task 1, Task 2, Task 5).
3. **`currency_rate` 0 o null:** `amountEur` = `amountOriginal`, nessuna divisione per zero (Task 2, Task 5).
4. **Save concorrente durante la presa:** deal e phasing dello stesso snapshot leggono lo stesso stato; il primo statement della transazione è `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`, prima del lock consultivo di `takeMonthEnd` (Task 5, verifica nel codice e nel test di `takeMonthEnd` via `retry`).
5. **Snapshot con zero deal per l'anno, o del ciclo 2 senza phasing:** `200` con `entities: []` e totali a zero, mai `500` (Task 2 per `phasingReading`, Task 5 per l'anno vuoto).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: Caratterizzazione delle rotte di phasing live

**Files:**
- Modify: `test-api.js` (nuova `testPhasingRoutes()` con i casi `PHS-01…05`, chiamata accanto a `testPipelineSnapshots()`), `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (pin del conteggio)

**Interfaces:**
- Consumes: helper di `test-api.js` (`api`, `sql`, `putStructure`, `patchVersion`, `makeTestRole`, `later`, `adminCookie`, `BASE`; Generate project come in `GP-01`, `POST …/versions/:vId/projects`; `require('/tmp/node_modules/xlsx')`).
- Produces: la fixture `phasingFixture()` riusata dal Task 5 (`{ year, a, b, c, projectId }`, con `{ cgId, vId }` per proposal).

- [ ] **Step 1: Scrivere la fixture e i casi** in `testPhasingRoutes()`. Anno **2086** (non usato da altri test). Proposal create come `makeProposal` di `testPipelineSnapshots()` (ruolo con `rateOverride`), date scritte con `sql()` su `cost_grid_versions.start_date/end_date` e `tasks.start_date/end_date`:
  - **A**, Committed, EUR: versione `208512`–`208603`; task T1 `208601`–`208602` con 20 h a 100; task T2 senza date con 40 h a 100 (ricade sui 4 mesi della versione).
  - **B**, Anticipated, USD, `currency_rate = 2` via `sql()`: versione senza date; un task `208611`–`208702` con 40 h a 50.
  - **C**, SIP, EUR: versione e task senza date, 10 h a 100.
  - Un progetto generato da A, poi `UPDATE projects SET phasing = '{"208512":300,"208601":1000,"208602":500}'` via `sql()`.
  - `PHS-01` `/api/reporting/phasing?year=2086`: A `months` = `{ '2086-01': {hours:20, amount:2000}, '2086-02': {hours:20, amount:2000}, '2086-03': {hours:10, amount:1000} }`; B = `{ '2086-11': {hours:10, amount:500}, '2086-12': {hours:10, amount:500} }`; C presente con `months: {}`.
  - `PHS-02` stesso endpoint, `totals`: `2086-01` `{20, 2000}`, `2086-02` `{20, 2000}`, `2086-03` `{10, 1000}`, `2086-11` `{10, 250}`, `2086-12` `{10, 250}`, gli altri mesi `{0, 0}`; `totalsCurrency: 'EUR'`.
  - `PHS-03` `/api/reporting/project-phasing?year=2086`: il progetto con `months['2086-01'] = 1000`, `['2086-02'] = 500`, gli altri 0; `totals` uguali.
  - `PHS-04` `/api/exports/phasing?year=2086` (scaricato con `fetch(BASE + path, { headers: { Cookie: adminCookie } })` e letto con `XLSX.read`): foglio `Phasing 2086 (€)` con riga TOTAL `2000, 2000, 1000, 0…, 250, 250` e totale 5500, righe A (totale 5000) e B (totale 500), nessuna riga per C (SIP); foglio `Phasing 2086 (h)` con totali `20, 20, 10, …, 10, 10` e 70.
  - `PHS-05` un utente normale riceve `403` da `/api/reporting/phasing` e `/api/reporting/project-phasing`.
- [ ] **Step 2: Controlli rapidi, commit, suite** sul codice di oggi: `cd api && npm test && cd .. && node --check test-api.js && git add -A && git commit -m "test(phasing): characterization of the live phasing routes"`, poi `git status --porcelain api test-api.js` e `git rev-parse HEAD` riportati, poi `scripts/run-tests.sh` (eccezione di §6.2: il prodotto del task è un controllo di `test-api.js`). Atteso: `PHS-01…05` verdi **senza alcuna modifica al codice di produzione**; un rosso si corregge nei numeri attesi solo se il calcolo a mano era sbagliato, mai nel codice. Nel log nessun `Unexpected error`.
- [ ] **Step 3: Documenti** della riga Docs; `npx vitest run js/lib/test-cases-parse.test.js scripts/doc-paths-guard.test.js` verde. Commit `docs(phasing): PHS cases`.

**Docs:** `handbook/restricted/TEST_CASES.md` (`PHS-01…05`).

---

### Task 2: Libreria pura `api/src/lib/phasing.js`

**Files:**
- Create: `api/src/lib/phasing.js`, `api/src/lib/phasing.test.js`

**Interfaces:**
- Produces (Spec §3.1):
  - `monthsBetween(start: string|null, end: string|null) -> string[]` (`'YYYY-MM'`, letti i primi 6 caratteri; `[]` se uno manca o è più corto di 6);
  - `distribute(hours, taskStart, taskEnd, verStart, verEnd) -> { [month]: hours }` senza taglio;
  - `phasingByVersion(rows) -> Map<versionId, { cgId, versionId, name, versionLabel, pipeline, currency, currencyRate, clientId, startDate, endDate, months: { [month]: { hours, amount } } }>` (righe con i nomi di colonna della query di `reporting.js`: `version_id`, `cg_id`, `cg_name`, `currency`, `currency_rate`, `version_label`, `pipeline`, `client_id`, `ver_start`, `ver_end`, `task_start`, `task_end`, `days`, `hourly_rate`; importi originali non arrotondati; `currency` mancante = `'EUR'`, `currencyRate` = `parseFloat || 1`, come oggi);
  - `clipToYear(months, year) -> months` (solo `'${year}-01'…'${year}-12'`);
  - `projectMonths(phasing: object|null) -> { [month]: number }` (chiavi `YYYYMM` → `YYYY-MM`, valori `parseFloat || 0`);
  - `roundMonth({ hours, amount }, rate) -> { hours, amountOriginal, amountEur }` (`hours` a 1 decimale o `null` se `hours` è `null`; importi a 2; tasso `null`/0 = 1);
  - `phasingReading({ year, phasingRecorded, deals, rows }) -> { phasingRecorded, months, entities, totals }`: `deals` nella forma di `readDeals` (`costGridId`, `versionId`, `proposalName`, `stage`, `currency`, `currencyRate`, `pipelineYear` non serve: il chiamante passa i deal già filtrati per anno); `rows` nella forma di `pipeline_snapshot_phasing` in camelCase (`kind`, `entityId`, `costGridId`, `entityName`, `currency`, `month`, `hours`, `amountOriginal`, `amountEur`), già filtrate per `kind`. Una entità per proposal (`entityId` = `versionId` del deal, `name` = `proposalName`, `currency` del deal) o per progetto distinto delle righe (`name` = `entityName`, `currency` della riga, `stage`/`currencyRate` del deal); `phased` = l'entità ha almeno una riga; `months` solo dell'anno; `totals` dalle entità non Canceled, `hours` `null` se `kind = project`. Con `phasingRecorded: false` → `entities: []` e totali a zero. Le proposal senza righe compaiono con `phased: false`; i progetti compaiono solo se hanno righe.

- [ ] **Step 1: Test che falliscono** in `api/src/lib/phasing.test.js` (`node:test`, `assert.deepStrictEqual`):
  - `monthsBetween('208611', '208702')` → `['2086-11','2086-12','2087-01','2087-02']`; `('20860115','20860120')` → `['2086-01']`; `(null,'208602')` e `('2086','208602')` → `[]`.
  - `distribute(40, '208611', '208702', null, null)` → 10 h su ciascuno dei quattro mesi (nessun taglio); `distribute(40, null, null, '208512', '208603')` → 10 h su quattro mesi; `distribute(10, null, null, null, null)` → `{}`.
  - `phasingByVersion` sulle righe della versione A del Task 1 → `months` con `2085-12` 10/1000, `2086-01` 20/2000, `2086-02` 20/2000, `2086-03` 10/1000; una versione con sole righe senza date → presente con `months: {}`.
  - `clipToYear` dei mesi di A per 2086 → senza `2085-12`.
  - `projectMonths({ '208601': '1000', '208602': 500 })` → `{ '2086-01': 1000, '2086-02': 500 }`; `projectMonths(null)` → `{}`.
  - `roundMonth({ hours: 3.333, amount: 333.333 }, 2)` → `{ hours: 3.3, amountOriginal: 333.33, amountEur: 166.67 }`; tasso `0` e `null` → `amountEur === amountOriginal`; `hours: null` → `hours: null`.
  - `phasingReading`: un deal Canceled con righe è nelle `entities` e fuori dai `totals`; una proposal senza righe ha `phased: false` e `months: {}`; una riga di `2087-01` non entra in `months` né in `totals` di 2086; `phasingRecorded: false` → `entities: []`, `totals` a zero su dodici mesi; `kind = project` → `totals[m].hours === null`.
  - I casi di `api/src/lib/phasing-export.test.js` riscritti sulla nuova `phasingByVersion` più `clipToYear` (stessi valori attesi).
- [ ] **Step 2: Verificare il fallimento:** `cd api && node --test src/lib/phasing.test.js` → FAIL (modulo assente).
- [ ] **Step 3: Implementare** `api/src/lib/phasing.js` con le firme sopra, CommonJS come gli altri file di `api/src/lib/`; `distribute` è quella di `reporting.js` senza il filtro d'anno.
- [ ] **Step 4: Verificare:** `cd api && node --test src/lib/phasing.test.js` → PASS.
- [ ] **Step 5: Documenti e commit:** riga Docs; `git commit -m "feat(phasing): pure phasing library"`.

**Docs:** `docs/api/lib.md` (`phasing.js`: le sette funzioni; arco intero, taglio separato).

---

### Task 3: Servizio `api/src/services/phasing.js` e rotte live sul calcolo condiviso

**Files:**
- Create: `api/src/services/phasing.js`
- Modify: `api/src/routes/reporting.js` (`/phasing`, `/project-phasing`), `api/src/routes/exports.js` (`/phasing`)
- Delete: `api/src/lib/phasing-export.js`, `api/src/lib/phasing-export.test.js`

**Interfaces:**
- Consumes: Task 2; `referenceVersionsCte()`.
- Produces (per il Task 5):
  - `versionPhasingRows(db, filter) -> rows` con le colonne di `phasingByVersion`; `filter` è uno di `{ year }` (tutte le versioni non Draft dell'anno), `{ year, referenceOnly: true, stages: string[] }` (versioni di riferimento dell'anno nelle fasi), `{ versionIds: string[] }`;
  - `projectPhasingRows(db, filter) -> rows` con `id`, `name`, `client_id`, `currency`, `phasing`, `pipeline`, `version_client_id`, `currency_rate`, `version_id`; `filter` è `{ year, excludeStages: string[] }` o `{ versionIds: string[] }`.
  - `db` è un client o il pool (`.query`); i valori del filtro passano come parametri `$n`, mai interpolati.

- [ ] **Step 1: Implementare il servizio** spostando le due query di `reporting.js` e quella di `exports.js`; un `versionIds` vuoto restituisce `[]` senza query.
- [ ] **Step 2: Riscrivere le tre rotte** sul servizio e sulla libreria (`phasingByVersion` + `clipToYear`; `projectMonths` + `clipToYear`), lasciando in ciascuna l'arrotondamento e la conversione di oggi (Global Constraints). L'export divide per `fx` l'importo di ogni mese della versione (`months` di `phasingByVersion`) invece di ogni riga task-role: stesso valore salvo l'ultima cifra in virgola mobile, che i fogli arrotondano; `PHS-04` lo fissa.
- [ ] **Step 3: Eliminare** `phasing-export.js` e il suo test; `grep -rln 'phasingByVersion\|phasing-export' js/lib scripts api/src test-api.js` → solo `api/src/lib/phasing.js`, `api/src/lib/phasing.test.js`, `api/src/routes/exports.js`, `api/src/routes/reporting.js` (l'import nuovo).
- [ ] **Step 4: Verificare:** `cd api && npm test && cd .. && node --check test-api.js`. I `PHS` del Task 1 girano nella suite del Task 5 e al Gate 1.
- [ ] **Step 5: Documenti e commit:** riga Docs; `npx vitest run scripts/doc-paths-guard.test.js scripts/architecture-guard.test.js` verde (se `doc-paths-guard` segnala il path rimosso in un documento storico, va nella sua allowlist `GONE`); `git commit -m "refactor(phasing): one shared phasing calculation for reporting and export"`.

**Docs:** `docs/api/services.md` (`phasing.js`), `docs/api/lib.md` (rimozione di `phasing-export.js`), `docs/api/exports.md` (`/phasing` usa il calcolo condiviso).

---

### Task 4: Migrazione 043

**Files:**
- Create: `api/src/db/migrations/043_pipeline_snapshot_phasing.sql`

**Interfaces:**
- Produces: la tabella di Spec §2 con i nomi di colonna esatti (`snapshot_id`, `kind`, `entity_id`, `cost_grid_id`, `entity_name`, `currency`, `month`, `hours`, `amount_original`, `amount_eur`), PK `(snapshot_id, kind, entity_id, month)`, indice `pipeline_snapshot_phasing_deal_idx ON (snapshot_id, cost_grid_id)`.

- [ ] **Step 1: Scrivere la migrazione** nel formato della 042 (`BEGIN`/`COMMIT`, `IF NOT EXISTS`), commento d'intestazione che cita lo Spec §2, dice che la tabella è append-only e che gli snapshot precedenti restano con `phasing_recorded = false`.
- [ ] **Step 2: Verificare che si applichi due volte** in un Postgres usa-e-getta dopo la 001-042, come lo Step 2 del Task 1 del Piano del ciclo 2 (`docker run --rm -d --name phs-pg … postgres:16`, migrazioni in ordine con `psql -v ON_ERROR_STOP=1`, la 043 due volte, `docker rm -f phs-pg`). Atteso: nessun errore. Il main stack non si tocca.
- [ ] **Step 3: Documenti** della riga Docs; `npx vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js` verde.
- [ ] **Step 4: Commit** `feat(pipeline-reporting): migration 043, snapshot phasing table`.

**Docs:** `docs/db/migrations.md` (riga della 043), `handbook/restricted/ARCHITECTURE.md` §5 (la tabella), `handbook/restricted/production-checklist.md` (migrazione 043 da applicare prima del restart: senza, ogni presa fallisce).

---

### Task 5: Cattura del phasing e rotta di lettura

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js`, `api/src/routes/pipeline-snapshots.js`, `test-api.js` (`SNP-02` atteso `phasingRecorded: true`; nuovi `SNP-13…19`), `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js`, `docs/api/pipeline-snapshots.md`

**Interfaces:**
- Consumes: Task 2 (`phasingByVersion`, `projectMonths`, `roundMonth`, `phasingReading`), Task 3 (`versionPhasingRows`, `projectPhasingRows` con `{ versionIds }`), Task 4 (tabella), ciclo 2 (`takeSnapshot`, `takeMonthEnd`, `readDeals`, `snapshotHeader`, `dealRowsSql`).
- Produces:
  - `phasingRowsFor(db, deals) -> row[]` (righe arrotondate nella forma camelCase di `phasingReading`, sull'intero arco, per proposal e progetti dei deal; `deals` con `costGridId`, `versionId`, `currencyRate`);
  - `readPhasing({ year, snapshotId | null, kind }) -> reading | null` (forma di Spec §5; `null` se lo snapshot non esiste);
  - `GET /api/pipeline-reporting/phasing?year&asOf&kind`.

- [ ] **Step 1: Test che falliscono** in `test-api.js`, in `testPhasingRoutes()` dopo i `PHS` (riusa la fixture del Task 1), più `SNP-02` aggiornato. Prima di `SNP-13`, dopo i `PHS`, si aggiunge alla fixture la proposal **D**, Canceled, EUR, versione `208601`–`208601`, un task `208601`–`208601` con 10 h a 100 (fee 1000, tutta in 2086):
  - `SNP-13` `POST /api/pipeline-snapshots` → `201` con `phasingRecorded: true`.
  - `SNP-14` per `kind=proposal` e `kind=project`, la lettura dello snapshot (`asOf=<id>`) ha `entities` e `totals` identici (`deepStrictEqual` dopo ordinamento per `entityId`) a `asOf=today`.
  - `SNP-15` per A e B, i `months` di `kind=proposal` coincidono in `hours` e `amountOriginal` con quelli di `/api/reporting/phasing` (A: `2086-01` 20/2000 …; B: solo `2086-11`, `2086-12`, 10/500, `amountEur` 250); il progetto di `kind=project` ha `amountOriginal` 1000 e 500 come `/project-phasing`; C ha `phased: false`.
  - `SNP-16` per D (interamente datata dentro 2086) la somma di `amountOriginal` dei suoi mesi nella lettura dello snapshot differisce da `feeOriginal` del suo deal (`/api/pipeline-reporting/deals`) di non più di 0,01 per mese; D è nelle `entities` con `phased: true` e fuori dai `totals` (Canceled).
  - `SNP-17` dopo lo snapshot, `UPDATE task_roles SET days = days * 2` sui task di A via `sql()`: `today` cambia (`2086-01` 40/4000), lo snapshot resta `2086-01` 20/2000.
  - `SNP-18` (Review Focus 5) lettura per un anno senza deal (2087 come `pipelineYear` non ha proposal) → `200`, `entities: []`, totali a zero.
  - `SNP-19` non admin → `403`; `kind=foo` e `year=86` → `400`; `asOf=<uuid inesistente>` e `asOf=abc` → `404`; `PUT`/`DELETE /api/pipeline-reporting/phasing` → `404`.
- [ ] **Step 2: Verificare il fallimento:** `node --check test-api.js`.
- [ ] **Step 3: Implementare la cattura.** In `takeSnapshot`: header con `phasing_recorded = true`; dopo l'`INSERT` dei deal, `SELECT cost_grid_id, version_id, currency_rate FROM pipeline_snapshot_deals WHERE snapshot_id = $1`; `phasingRowsFor(client, deals)`; un solo `INSERT INTO pipeline_snapshot_phasing (…) SELECT * FROM unnest($1::uuid[], $2::text[], …)` (nessuna istruzione se non ci sono righe). In `takeMonthEnd` e in `POST /api/pipeline-snapshots`: `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` come prima istruzione nella callback di `withTransaction`.
- [ ] **Step 4: Implementare la lettura.** `readPhasing`: con `snapshotId`, `snapshotHeader` (null → `null`), deal con `readDeals`, righe da `pipeline_snapshot_phasing` di quei `cost_grid_id` e del `kind`; con `today`, deal con `readDeals({ snapshotId: null })` e righe da `phasingRowsFor(pool, deals)`; poi `phasingReading`. Rotta: `yearError` e `isUuid` come le rotte del ciclo 2, `kind` controllato, risposta `{ asOf, snapshotId, kind, ...reading }`.
- [ ] **Step 5: Controlli rapidi, poi la suite:** `cd api && npm test && cd .. && node --check test-api.js && git add -A && git commit -m "feat(pipeline-reporting): snapshot phasing capture and as-of phasing reading"`, poi `git status --porcelain api test-api.js` e `git rev-parse HEAD` riportati, poi `scripts/run-tests.sh`. Atteso: `PHS-01…05`, `SNP-01…19` verdi; nel log nessun `Unexpected error`.
- [ ] **Step 6: Documenti e guardie:** riga Docs; `npx vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js js/lib/test-cases-parse.test.js scripts/save-contract-guard.test.js scripts/claude-md-guard.test.js` verde (le scritture della tabella seguono l'esenzione già data a `pipeline_snapshot_deals`). Commit `docs(pipeline-reporting): snapshot phasing documented`.

**Docs:** `docs/api/pipeline-snapshots.md` (cattura del phasing, `REPEATABLE READ`, la rotta e la sua forma, `phasingRecorded`), `handbook/restricted/ARCHITECTURE.md` §6 (la rotta), `handbook/restricted/TEST_CASES.md` (`SNP-13…19`, `SNP-02` aggiornato).

---

## Decisioni aperte

1. **La caratterizzazione è un task a sé, con la sua run di `scripts/run-tests.sh` prima del refactoring.** Alternativa scartata: scrivere i `PHS` nello stesso task dell'estrazione. Perché: solo un verde sul codice di oggi prova che i numeri fissati sono quelli attuali e non quelli del codice nuovo.
2. **Date della fixture scritte con `sql()`.** Alternativa scartata: passarle dal Save della struttura. Perché: il Save valida i periodi e le date dei task (`DATE_RULE`), mentre la fixture ha bisogno di una versione senza date con task senza date e di un arco su due anni.
3. **Il Task 3 non lancia `scripts/run-tests.sh`; i `PHS` lo riprovano nella run del Task 5 e al Gate 1.** Alternativa scartata: una run anche al Task 3. Perché: PROCESS.md §6.2 riserva la run al task il cui prodotto è un controllo di `test-api.js`.
4. **L'export converte in EUR per mese di versione, non per riga task-role.** Alternativa scartata: tenere nella libreria una variante con la conversione per riga. Perché: una sola `phasingByVersion`; la differenza è sotto la precisione dei fogli (interi e un decimale).
5. **Cinque task, esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i task dipendono l'uno dall'altro (PROCESS.md §6.1).

# Pipeline reporting, ciclo 2: motore degli snapshot (backend) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** snapshot a livello di deal, presi a ogni fine mese da un job e su richiesta, mai modificati, e le rotte che leggono i totali di una pipeline "as of" uno snapshot o oggi.

**Architecture:**
- Migrazione 042: `pipeline_snapshots` (header con i pesi), `pipeline_snapshot_deals` (una riga per proposal, senza FK verso i deal), `pipeline_snapshot_runs` (i soli fallimenti).
- `api/src/services/pipeline-snapshots.js` ha una sola query dei deal su `potVersionsCte()`, usata dalla cattura (`INSERT … SELECT`) e dalla lettura live; `api/src/routes/pipeline-snapshots.js` espone lista, presa, retry, lettura e deal.
- `api/src/services/pipeline-snapshot-worker.js` decide ogni 60 s con regole pure (`api/src/lib/pipeline-reporting.js`, date in `api/src/lib/dates.js`) e tiene lo stato nel database.

**Tech Stack:** Node 24, Express, PostgreSQL 16, `node:test`, `test-api.js`; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-18-pipeline-reporting-c2-snapshot-engine-design.md`
**Branch:** `pipeline-reporting-c2-snapshot-engine`
**Risk class:** high-risk — migrazione DB, permessi (ogni rotta riservata ad admin/sysadmin)

**Task indipendenti:** no. Il Task 1 produce le tabelle usate da 3 e 4; il Task 2 le regole usate da 3 e 4; il Task 4 usa il servizio del Task 3. → esecuzione **nativa** (PROCESS.md §6.1).

**Simboli rimossi o rinominati:** nessuno.

## Global Constraints

- **Permessi:** ogni rotta nuova `requireAuth, requireAdmin`; un non admin riceve `403`.
- **Versione di riferimento:** solo da `potVersionsCte()` (`api/src/lib/pot-fee-sql.js`); nessuna seconda definizione. Righe: proposal con versione di riferimento non Draft e `pipeline_year` non null, Canceled compreso; totali e `weighted` sulle quattro fasi SIP, Expected, Anticipated, Committed.
- **Importi:** `fee_original` e `fee_eur` arrotondati a 2 decimali nel SQL (`ROUND(…, 2)`); EUR = originale / tasso, tasso mancante o zero = 1 (già in `pot_v`). Nessun `Intl.NumberFormat` sul server.
- **Date:** "oggi" = `todayInRome()`; ogni calcolo di data sta in `api/src/lib/dates.js` (`js/lib/dates-guard.test.js`).
- **Immutabilità:** nessuna rotta `PUT`/`PATCH`/`DELETE`, nessun `UPDATE`/`DELETE` sulle tre tabelle nel codice.
- **Codici d'errore:** `400 { error, code: 'SNAPSHOT_RULE' }` (label), `409 { error, code: 'SNAPSHOT_EXISTS' }`, `409 { error, code: 'SNAPSHOT_BUSY' }`; `400` per `year` non di quattro cifre; `404` per uno snapshot inesistente o un `asOf` che non è `today` né un UUID.
- **Label:** stringa opzionale, `trim`, vuota = `null`, al massimo 80 caratteri.
- **Job:** tick 60 s; fine mese bersaglio = ultimo giorno del mese precedente a oggi in `Europe/Rome`; dovuta solo senza snapshot, senza fallimento registrato ed entro 7 giorni; mai retry automatico; lock `pg_try_advisory_xact_lock(hashtext('pipeline_snapshot'))`.
- **Late:** giorno di `taken_at` in `Europe/Rome` > `as_of` + 1 giorno; calcolato in lettura.
- **Infrastruttura:** la 042 si applica al main stack solo al Gate 4 di `/finish-cycle`; durante il ciclo solo `scripts/run-tests.sh` e lo stack di branch. Mai `-v` né `docker compose down/up/restart` sul main.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree `git worktree add .claude/worktrees/pipeline-reporting-c2-snapshot-engine -b pipeline-reporting-c2-snapshot-engine` (PROCESS.md §6.1b), poi `.env` copiato da main, `npm ci` nella radice e in `api/`. Durante i task si lanciano solo i file di test toccati (§6.2).

## Review Focus

1. **Mezzanotte di fine mese tra UTC e Roma:** alle `2026-12-31T23:30Z` a Roma è il 1° gennaio, quindi la fine mese bersaglio è `2026-12-31`; alle `2026-12-31T22:30Z` è ancora `2026-11-30` (Task 2).
2. **Retry e worker nello stesso istante:** un solo `month_end` per data; il secondo riceve `SNAPSHOT_BUSY`/`SNAPSHOT_EXISTS` (o `skipped` nel worker), mai `500` per la violazione dell'indice unico `23505` (Task 3).
3. **Versione con `currency_rate` 0 o null:** `fee_eur` = `fee_original`, nessuna divisione per zero né `NULL` in una colonna `NOT NULL` (Task 3).
4. **Anno senza deal o snapshot senza righe per l'anno:** lista con `deals: 0, total: 0, weighted: 0`, lettura con fasi a zero e `coverage` coerente, mai `500` (Task 3).
5. **Cliente assente, owner cancellato:** la riga c'è, `clientName` e `ownerName` sono `null` (Task 3).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: Migrazione 042

**Files:**
- Create: `api/src/db/migrations/042_pipeline_snapshots.sql`

**Interfaces:**
- Produces: le tre tabelle di Spec §2, con i nomi di colonna esatti (`w_sip`, `w_expected`, `w_anticipated`, `w_committed`, `phasing_recorded`, …), l'indice unico parziale `pipeline_snapshots_month_end_uq ON pipeline_snapshots (as_of) WHERE kind = 'month_end'`, gli indici `(as_of DESC, taken_at DESC)`, `(snapshot_id, pipeline_year)` e `pipeline_snapshot_runs (as_of, attempted_at DESC)`.

- [ ] **Step 1: Scrivere la migrazione** nel formato della 041 (`BEGIN`/`COMMIT`, `CREATE TABLE IF NOT EXISTS`, `CREATE [UNIQUE] INDEX IF NOT EXISTS`), con commento d'intestazione che cita lo Spec §2 e dice che le tabelle sono append-only.
- [ ] **Step 2: Verificare che si applichi due volte** in un Postgres usa-e-getta, dopo la 001-041: `MSYS_NO_PATHCONV=1 docker run --rm -d --name snp-pg -e POSTGRES_PASSWORD=x postgres:16`, poi le migrazioni in ordine in una sessione `psql -v ON_ERROR_STOP=1` (come `docs/ops/database.md`), la 042 due volte; atteso: nessun errore. `docker rm -f snp-pg`. Il main stack non si tocca.
- [ ] **Step 3: Aggiornare i documenti** della riga Docs; `npx vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js` verde.
- [ ] **Step 4: Commit** `feat(pipeline-reporting): migration 042, snapshot tables`.

**Docs:** `docs/db/migrations.md` (riga della 042), `handbook/restricted/ARCHITECTURE.md` §5 (tre tabelle, nella sezione delle tabelle della 041), `handbook/restricted/production-checklist.md` (migrazione 042 e il suo effetto mancante: il job fallisce e registra un fallimento solo quando le tabelle esistono).

---

### Task 2: Date e regole pure

**Files:**
- Modify: `api/src/lib/dates.js`, `api/src/lib/dates.test.js`, `api/src/lib/pipeline-reporting.js`, `api/src/lib/pipeline-reporting.test.js`

**Interfaces:**
- Produces (`dates.js`, solo server, esportate): `addDays(iso: 'YYYY-MM-DD', n: integer) -> 'YYYY-MM-DD'|null` (null per un giorno non valido); `previousMonthEnd(iso) -> 'YYYY-MM-DD'|null`. `todayInRome(now)` esiste già e accetta un `Date`: si usa anche per il giorno romano di `taken_at`.
- Produces (`pipeline-reporting.js`): `lastMonthEnd(todayIso) -> 'YYYY-MM-DD'`; `monthEndDue({ today, hasSnapshot, hasFailure }) -> { due: boolean, asOf: 'YYYY-MM-DD' }`; `isLate(asOf: 'YYYY-MM-DD', takenAt: Date|string) -> boolean`; `aggregateDeals(rows: { stage, feeEur }[], weights: { sip, expected, anticipated, committed }) -> { stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } }, total, weighted }`; `snapshotLabelError(label) -> string|null`; `CATCH_UP_DAYS = 7`, `LABEL_MAX = 80`.

- [ ] **Step 1: Test che falliscono** in `dates.test.js`: `addDays('2026-12-31', 1) === '2027-01-01'`, `addDays('2028-02-28', 1) === '2028-02-29'`, `addDays('2026-02-30', 1) === null`; `previousMonthEnd('2027-01-01') === '2026-12-31'`, `('2027-03-15') === '2027-02-28'`, `('2028-03-01') === '2028-02-29'`.
- [ ] **Step 2: Test che falliscono** in `pipeline-reporting.test.js`:
  - `lastMonthEnd(todayInRome(new Date('2026-12-31T23:30:00Z'))) === '2026-12-31'` e con `'2026-12-31T22:30:00Z'` → `'2026-11-30'` (Review Focus 1);
  - `monthEndDue({ today: '2027-01-01', hasSnapshot: false, hasFailure: false })` → `{ due: true, asOf: '2026-12-31' }`; `today: '2027-01-07'` → `due: true`; `today: '2027-01-08'` → `due: false`; con `hasSnapshot: true` o `hasFailure: true` → `due: false`;
  - confine di `isLate` a Roma: `isLate('2026-11-30', '2026-12-01T22:59:00Z') === false` (1° dicembre, 23:59), `isLate('2026-11-30', '2026-12-01T23:00:00Z') === true` (2 dicembre, 00:00); `isLate('2026-10-31', '2026-11-03T07:30:00Z') === true`;
  - `aggregateDeals([{stage:'SIP',feeEur:1000},{stage:'Expected',feeEur:1000},{stage:'Anticipated',feeEur:1000},{stage:'Committed',feeEur:1000},{stage:'Canceled',feeEur:500}], {sip:1,expected:70,anticipated:90,committed:100})` → `total: 4000`, `weighted: 2610`, `stages.Canceled` = `{count:1,total:500}`; con `[]` → fasi a zero, `total: 0`, `weighted: 0`;
  - `snapshotLabelError(undefined)`, `('')`, `('   ')` → `null`; `('x'.repeat(80))` → `null`; `('x'.repeat(81))` e `(42)` → un messaggio.
- [ ] **Step 3: Eseguire per vedere il fallimento:** `cd api && node --test src/lib/dates.test.js src/lib/pipeline-reporting.test.js`.
- [ ] **Step 4: Implementare** con le firme sopra. `addDays` con `Date.UTC` dopo `isValidCalendarDate`; `isLate` = `todayInRome(new Date(takenAt)) > addDays(asOf, 1)`; `aggregateDeals` riusa `weightedAmount` del ciclo 1 sui totali di fase; `monthEndDue` confronta `today <= addDays(asOf, CATCH_UP_DAYS)`. Messaggio label: `Label must be at most 80 characters.` (e `Label must be text.` per un non-stringa).
- [ ] **Step 5: Eseguire i test e la guardia delle date:** il comando dello Step 3 verde; `npx vitest run js/lib/dates-guard.test.js` verde.
- [ ] **Step 6: Commit** `feat(pipeline-reporting): snapshot rules and date helpers`.

**Docs:** `docs/api/lib.md` (`dates.js`: `addDays`, `previousMonthEnd`; `pipeline-reporting.js`: le cinque funzioni e le due costanti).

---

### Task 3: Servizio di cattura e rotte

**Files:**
- Create: `api/src/services/pipeline-snapshots.js`, `api/src/routes/pipeline-snapshots.js`, `docs/api/pipeline-snapshots.md`
- Modify: `api/src/index.js` (montaggio), `test-api.js` (nuova `testPipelineSnapshots()` con i casi `SNP-01…`, chiamata accanto a `testPipelineTargets()`), `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (pin del conteggio), `CLAUDE.md` (riga del blocco File structure), `scripts/claude-md-guard.test.js` (pin di byte e di voci del blocco, aggiornati con la riga nuova)

**Interfaces:**
- Consumes: Task 1 (tabelle), Task 2 (`aggregateDeals`, `snapshotLabelError`, `lastMonthEnd`, `isLate`), ciclo 1 (`targetInForce`, `coverage`, `toBeIdentified`, `weightedAmount`; `todayInRome`), `potVersionsCte()`, `withTransaction`, `query`/`pool`.
- Produces (servizio, per il Task 4 e i cicli 4-6):
  - `dealRowsSql() -> string` — `WITH ${potVersionsCte()} SELECT …` con le colonne di `pipeline_snapshot_deals` tranne `snapshot_id`;
  - `takeSnapshot(client, { asOf, kind, label, userId }) -> header row`;
  - `takeMonthEnd({ asOf, trigger: 'automatic'|'retry', userId }) -> { skipped: true, reason: 'busy'|'exists' } | { snapshot }` — registra il fallimento in `pipeline_snapshot_runs` e rilancia; una `23505` vale `{ skipped: true, reason: 'exists' }`;
  - `monthEndState(asOf) -> { hasSnapshot: boolean, failure: { attemptedAt, error } | null }` (fallimento più recente per `asOf`, considerato solo se non c'è snapshot);
  - `listSnapshots(year) -> { snapshots, failedMonthEnd }`;
  - `readDeals({ year, snapshotId | null }) -> deal[]` (forma di Spec §5);
  - `readReading({ year, snapshotId | null }) -> reading` (forma di Spec §5).
- Produces (rotte): le cinque di Spec §5, montate con `app.use('/api/pipeline-snapshots', …)` e `app.use('/api/pipeline-reporting', …)` prima di `app.use('/api', configRoutes)`.

- [ ] **Step 1: Test che falliscono** in `test-api.js`, `testPipelineSnapshots()`. Setup: un anno proprio (`POST /api/pipeline-years` con target, come `testPipelineTargets()`), proposal create con gli helper dei casi POT/PTR esistenti; cleanup delle proposal e dell'anno a fine funzione (le righe degli snapshot restano: è il loro contratto).
  - `SNP-01` un utente normale (`getPlainUserCookie()`) riceve `403` da `GET /api/pipeline-snapshots?year=Y`, `POST /api/pipeline-snapshots`, `POST …/retry`, `GET /api/pipeline-reporting/reading?year=Y&asOf=today`, `GET …/deals?year=Y&asOf=today`.
  - `SNP-02` con proposal SIP, Expected, Committed, Canceled e una Draft: `POST /api/pipeline-snapshots { label: 'Forecast call' }` → `201`, `kind: 'on_request'`, `asOf` = oggi a Roma, `phasingRecorded: false`, `weights` = i pesi correnti.
  - `SNP-03` `reading` dello snapshot e di `today` hanno per fase gli stessi `count`/`total` di `GET /api/pots/pipeline-summary?year=Y`; `total` esclude Canceled.
  - `SNP-04` `deals` dello snapshot: nessuna riga per la Draft, una per la Canceled; una riga per proposal anche con due versioni non Draft (versione di riferimento).
  - `SNP-05` dopo lo snapshot: cambio di fase di una proposal, cambio dei pesi (`PUT /api/app-settings/stage-weights`, poi ripristino) e cancellazione di una proposal → `today` cambia; `deals`, `total` e `weighted` dello snapshot identici a prima; la proposal cancellata è ancora nello snapshot.
  - `SNP-06` `label` di 81 caratteri e `label: 42` → `400 SNAPSHOT_RULE`; `year=27` → `400`; `asOf=<uuid inesistente>` e `asOf=abc` → `404`.
  - `SNP-07` `POST …/retry` → `201`, `kind: 'month_end'`, `asOf` = `lastMonthEnd(oggi a Roma)`, `takenBy.id` = admin; un secondo `retry` → `409 SNAPSHOT_EXISTS`; la lista ha `failedMonthEnd: null`. Se lo snapshot di quella fine mese esiste già all'avvio della suite (stack clonato), il caso verifica solo il `409`.
  - `SNP-08` `reading` con un anno il cui target ha una revisione programmata nel futuro: `target` è quello in vigore a `asOf`, `coverage` e `toBeIdentified.total`/`.weighted` coerenti con `total`/`weighted`.
  - `SNP-09` `PUT`, `PATCH`, `DELETE /api/pipeline-snapshots/<id>` → `404`.
  - `SNP-10` (Review Focus 3, 5) una proposal con `currency_rate` 0 (scritto con `sql()`) ha `feeEur === feeOriginal`; una senza cliente ha `clientName: null`.
  - `SNP-11` (Review Focus 4) lista e `reading` per un anno senza proposal: `deals: 0`, `total: 0`, fasi a zero, `200`.
  - `SNP-12` (Review Focus 2) due `POST …/retry` in parallelo (`Promise.all`) su una fine mese senza snapshot, dopo averla tolta con `sql()` se il setup l'ha creata: uno `201`, l'altro `409` (`SNAPSHOT_EXISTS` o `SNAPSHOT_BUSY`), un solo `month_end` per quella data. Il `DELETE` di setup è solo nel test.
- [ ] **Step 2: Verificare il fallimento:** `node --check test-api.js`.
- [ ] **Step 3: Implementare il servizio** con le firme sopra. `takeSnapshot`: pesi da `pipeline_stage_weights` (default 1 · 70 · 90 · 100), `INSERT … RETURNING`, poi `INSERT INTO pipeline_snapshot_deals (snapshot_id, …) SELECT $1, d.* FROM (${dealRowsSql()}) d`. `takeMonthEnd`: `withTransaction` con il lock, controllo dell'esistenza, `takeSnapshot`; in `catch` (non per `skipped`) un `INSERT INTO pipeline_snapshot_runs` con `query` fuori dalla transazione, poi `throw`. Liste e letture: un solo passaggio SQL per snapshot sulle righe dell'anno, aggregato con `aggregateDeals`; nome di `takenBy` e degli owner con `LEFT JOIN users` (`first_name || ' ' || last_name`, come le altre rotte).
- [ ] **Step 4: Implementare le rotte** (`isUuid` da `api/src/lib/input-rules.js`, `yearError` come in `pots.js`); `retry` usa `lastMonthEnd(todayInRome())` e mappa `skipped` a `409` con il codice del `reason`; un errore di cattura va a `next(err)`.
- [ ] **Step 5: Controlli rapidi, poi la suite:** `cd api && npm test && cd .. && node --check test-api.js && git add -A && git commit -m "feat(pipeline-reporting): snapshot service and routes"`, poi `git status --porcelain api test-api.js` e `git rev-parse HEAD` riportati, poi `scripts/run-tests.sh` (unica eccezione di §6.2: il prodotto del task è un controllo di `test-api.js`). Atteso: `SNP-01…12` verdi; nel log nessun `Unexpected error`.
- [ ] **Step 6: Documenti e guardie:** la riga Docs; in `CLAUDE.md` una riga nel blocco File structure, dopo `planning-assistant.js`: `api/src/routes/pipeline-snapshots.js — /api/pipeline-snapshots + /api/pipeline-reporting, requireAuth, requireAdmin: month-end and on-request deal snapshots, readings "as of". Full narrative: [docs/api/pipeline-snapshots.md](docs/api/pipeline-snapshots.md).` (aggiungere anche `pipeline-snapshots` all'elenco delle rotte di `api/src/routes/` e a quelle con un `docs/api` file); pin di `scripts/claude-md-guard.test.js` rimisurati; `npx vitest run scripts/claude-md-guard.test.js scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js js/lib/test-cases-parse.test.js scripts/save-contract-guard.test.js` verde. Commit `docs(pipeline-reporting): snapshot routes documented, guard pins`.

**Docs:** `docs/api/pipeline-snapshots.md` (nuovo: rotte e forme, regole, codici d'errore, le due decisioni di Spec §7), `docs/api/services.md` (`pipeline-snapshots.js`), `handbook/restricted/ARCHITECTURE.md` §6 (cinque rotte), `handbook/restricted/TEST_CASES.md` (`SNP-01…12`), `CLAUDE.md` (File structure).

---

### Task 4: Job di fine mese

**Files:**
- Create: `api/src/services/pipeline-snapshot-worker.js`, `api/src/services/pipeline-snapshot-worker.test.js`
- Modify: `api/src/index.js` (avvio accanto a `profile-worker`)

**Interfaces:**
- Consumes: Task 2 (`monthEndDue`, `lastMonthEnd`), Task 3 (`monthEndState`, `takeMonthEnd`), `todayInRome`.
- Produces: `tickOnce({ now = new Date(), state = monthEndState, take = takeMonthEnd } = {}) -> Promise<{ ran: boolean, asOf, result? }>`; `start()` (setInterval 60 s, `unref()`, flag `busy`, `console.log('[pipeline-snapshot-worker] started (tick every 60 s)')`).

- [ ] **Step 1: Test che falliscono** in `pipeline-snapshot-worker.test.js`, con `state` e `take` finti (nessun DB):
  - `now = 2027-01-01T00:01:00+01:00`, stato `{ hasSnapshot: false, failure: null }` → `take` chiamato una volta con `{ asOf: '2026-12-31', trigger: 'automatic', userId: null }`, `ran: true`;
  - stato con `failure` → `take` non chiamato (nessun retry automatico);
  - stato con `hasSnapshot: true` → non chiamato;
  - `now = 2027-01-09T10:00:00+01:00` → non chiamato (oltre i 7 giorni);
  - `take` che lancia → `tickOnce` rifiuta con lo stesso errore (il tick di `start()` lo scrive con `console.warn` e prosegue).
- [ ] **Step 2: Eseguire per vedere il fallimento:** `cd api && node --test src/services/pipeline-snapshot-worker.test.js`.
- [ ] **Step 3: Implementare** `tickOnce` (giorno = `todayInRome(now)`, `asOf = lastMonthEnd(giorno)`, `state(asOf)`, `monthEndDue`, poi `take`) e `start()`; in `index.js` `require('./services/pipeline-snapshot-worker').start()` dopo quello del worker dei profili.
- [ ] **Step 4: Eseguire i test:** il comando dello Step 2 verde, e `cd api && npm test` verde.
- [ ] **Step 5: Commit** `feat(pipeline-reporting): month-end snapshot worker`.

**Docs:** `docs/api/pipeline-snapshots.md` (sezione del job: tick, fine mese bersaglio, finestra di 7 giorni, fallimento, retry su richiesta), `docs/api/services.md` (`pipeline-snapshot-worker.js`), `handbook/restricted/production-checklist.md` (il job parte con l'API; dopo un fermo oltre 7 giorni la fine mese si prende solo con Retry).

---

## Decisioni aperte

1. **Il worker si prova con `state` e `take` iniettati, senza DB.** Alternativa scartata: un controllo di `test-api.js` che sposta l'orologio del server. Perché: il tempo dell'API non si controlla dall'esterno; la presa vera è già provata da `retry` (`SNP-07`, `SNP-12`).
2. **`addDays` e `previousMonthEnd` solo nel modulo date del server.** Alternativa scartata: gemelli in `js/lib/dates.js`. Perché: nessun consumatore client in questo ciclo; `todayInRome` è già solo server.
3. **`SNP-12` toglie con `sql()` lo snapshot di fine mese creato dal setup.** Alternativa scartata: saltare il caso della concorrenza. Perché: è la sola prova dell'indice unico e del lock; il `DELETE` vive solo nel test, non in una rotta.
4. **Quattro task, esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i task dipendono l'uno dall'altro (PROCESS.md §6.1).

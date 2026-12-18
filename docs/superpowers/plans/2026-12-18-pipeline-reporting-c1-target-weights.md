# Pipeline reporting, ciclo 1: target della pipeline e pesi di fase — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ogni anno di pipeline ha una storia di target in EUR (obbligatorio alla creazione), i pesi di fase sono una configurazione globale, e Master Data li mostra e li modifica.

**Architecture:**
- Migrazione 041: `pipeline_year_targets` (append-only) e `pipeline_stage_weights` (riga unica registrata nel contratto di salvataggio, modello 040).
- Regole pure in `api/src/lib/pipeline-reporting.js`, `effectiveDateError` nei due moduli date; rotte in `pipeline-years.js` e `app-settings.js`.
- `master-pipelines.html` + `js/pages/master-pipelines.js` ottengono colonna, form, storico, card dei pesi; la logica pura nuova va in `js/lib/pipeline-targets.js`.

**Tech Stack:** Node 24, Express, PostgreSQL 16, `node:test`, vitest + jsdom, Vue 3 da CDN; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-18-pipeline-reporting-c1-target-weights-design.md`
**Branch:** `pipeline-reporting-c1-target-weights`
**Risk class:** high-risk — migrazione DB, permessi (scritture riservate agli admin), money (target in EUR)

**Task indipendenti:** no. Il Task 1 produce le tabelle usate da 3 e 4; il Task 2 produce le regole usate da 3, 4 e 5; i Task 5-8 consumano le API dei Task 3 e 4 e lavorano sugli stessi due file di pagina. → esecuzione **nativa** (PROCESS.md §6.1).

**Simboli rimossi o rinominati:** nessuno. Tutti i test che creano anni (`grep -rln 'pipeline-years' js/lib scripts api/src test-api.js`) cambiano perché il target diventa obbligatorio (Task 3).

## Global Constraints

- **Pesi:** SIP 1 · Expected 70 · Anticipated 90 · Committed 100; interi 0–100, non decrescenti; Draft e Canceled 0 e non modificabili. Errori `400 { error, field, code: 'SETTING_RULE' }`; `409 STALE` su versione vecchia.
- **Target:** EUR, `amount > 0`, controllato con `amountError(value, 'EUR', 'Pipeline target')`; un numero, mai una stringa. Errori `400 MONEY_RULE` / `400 DATE_RULE`.
- **Data di efficacia:** oggi o futura; "oggi" sul server è il giorno di calendario in `Europe/Rome`; il selettore usa `min` = il giorno locale. Messaggio: `Effective date must be today or later.`
- **Revisioni:** append-only (nessun `UPDATE`/`DELETE` nelle rotte); a parità di data vince la inserita per ultima; `reason` obbligatorio dopo `trim` tranne per la prima revisione (creata con l'anno).
- **Copia fissa (inglese):** `Set a target to see the gap`, `Initial target · set when the pipeline was created`, `Enter the 2028 target to create the pipeline.`, `Today or later. Earlier dates can't be chosen, so the target in force on a past date never changes.`, `Save new stage weights?`, `Applies to every pipeline. Reports show a Weighted reading; snapshots keep the weights in force when they were taken.`, `Must be at least 95%, the Expected weight.` (il valore e la fase variano).
- **Fuori ciclo:** le voci e i pulsanti di phasing restano; il link "Open in Pipeline reporting" è disabilitato e senza `href`; nessun gemello client della libreria di calcolo (solo la validazione dei pesi, Task 5).
- **Frontend:** token dei colori, testi in inglese, nessuno script inline, ogni scrittura con `apiSave`, importi con `formatMoney`/`readMoneyInput`/`formatMoneyInput`, date da `js/lib/dates.js`, `?v=N` bumpato in ogni riferimento dei file versionati toccati.
- **Infrastruttura:** la migrazione 041 si applica al main stack solo dopo il merge, con backup e conferma; durante il ciclo solo `scripts/run-tests.sh` e lo stack di branch. Mai `-v` né `docker compose down/up` sul main.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree `git worktree add .claude/worktrees/pipeline-reporting-c1-target-weights -b pipeline-reporting-c1-target-weights` (PROCESS.md §6.1b), poi `.env` copiato da main, `npm ci` nella radice e in `api/`. Durante i task si lanciano solo i file di test toccati (§6.2).

## Review Focus

1. **Importo enorme o con troppi decimali** (`1e15`, `100.123`): deve rispondere 400 `MONEY_RULE`, non 500 per overflow di `NUMERIC(14,2)` (Task 3).
2. **Anno legacy senza revisioni** in `GET /api/pipeline-years`, `…/targets` e nella pagina: `target: null`, nessun errore, "Set a target to see the gap" (Task 3, 5).
3. **Mezzanotte tra UTC e Roma:** alle `2026-12-18T23:30Z` "oggi" a Roma è il 19; una data del 18 è nel passato (Task 2).
4. **Cancellazione di un anno con la sola revisione iniziale:** ora che ogni anno ne ha una, `DELETE` deve continuare a funzionare quando non ci sono proposal né POT (Task 3).
5. **Utente non admin:** `GET /api/pipeline-years` senza `target`/`scheduledTarget`, e `POST …/targets`, `PUT …/stage-weights` rifiutati con 403 (Task 3, 4).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: Migrazione 041 e registrazione dell'entità dei pesi

**Files:**
- Create: `api/src/db/migrations/041_pipeline_target_weights.sql`
- Modify: `api/src/services/saved-entities.js` (snapshot e voce `pipeline_stage_weights`, accanto a `team_assistant_settings`)
- Test: `api/src/services/saved-entities.test.js` se esiste, altrimenti nessuno (la migrazione la prova il Task 3/4 su `run-tests.sh`)

**Interfaces:**
- Produces: tabelle `pipeline_year_targets(id, pipeline_year_id, amount, effective_date, reason, entered_at, entered_by)` e `pipeline_stage_weights(id, sip, expected, anticipated, committed, version, updated_at, updated_by)`; entità `'pipeline_stage_weights'` con snapshot `{ id, sip, expected, anticipated, committed, version, updatedAt, updatedBy }`.

- [ ] **Step 1: Scrivere la migrazione** nel formato della 040 (`BEGIN`/`COMMIT`, `IF NOT EXISTS`, `ON CONFLICT DO NOTHING`): colonne, vincoli e indice dello Spec §2; riga dei pesi `(1, 1, 70, 90, 100)`; `CHECK` di ordine sui pesi.
- [ ] **Step 2: Registrare l'entità** in `saved-entities.js` con `staleMessage: 'These weights were changed by someone else since you opened them.'` e `notFoundMessage: 'Stage weights not found'`.
- [ ] **Step 3: Verificare che la migrazione si applichi due volte** in un Postgres usa-e-getta (`docker run --rm postgres:16` o lo stack di `scripts/run-tests.sh` dopo il Task 3): la seconda applicazione non dà errori. Per il main stack: non toccarlo.
- [ ] **Step 4: Commit** `feat(pipeline-reporting): migration 041, stage weights entity`.

**Docs:** `docs/db/migrations.md` (riga della 041), `docs/api/services.md` (nuova entità registrata), `handbook/restricted/ARCHITECTURE.md` (elenco tabelle/entità, se le cita).

---

### Task 2: Regole pure e date

**Files:**
- Create: `api/src/lib/pipeline-reporting.js`, `api/src/lib/pipeline-reporting.test.js`
- Modify: `api/src/lib/dates.js` (+ `dates.test.js`), `js/lib/dates.js` (+ `dates.test.js`); `?v=N` di `js/lib/dates.js` in ogni pagina che lo carica

**Interfaces:**
- Produces (server, `pipeline-reporting.js`): `targetInForce(revisions: {amount, effectiveDate, enteredAt}[], date: 'YYYY-MM-DD') -> revision|null`; `weightedAmount(stageTotals: {sip, expected, anticipated, committed}, weights) -> number`; `toBeIdentified(target: number|null, shown: number) -> {gap, over, surplus}`; `coverage(total, target) -> number|null`; `validateWeights(w) -> {error, field}|null`.
- Produces (`api/src/lib/dates.js`): `effectiveDateError(date, today) -> string|null`; `todayInRome(now = new Date()) -> 'YYYY-MM-DD'` (via `Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' })`).
- Produces (`js/lib/dates.js`): `effectiveDateError(date, today)` identica, `todayLocal(now = new Date()) -> 'YYYY-MM-DD'`, entrambe con il ponte `window.*`.

- [ ] **Step 1: Test che falliscono** in `pipeline-reporting.test.js`, con i valori dello Spec: `targetInForce` con revisione futura ignorata e, a parità di data, la `enteredAt` più recente; `weightedAmount({sip:1000,expected:1000,anticipated:1000,committed:1000},{1,70,90,100}) === 2610 / ...` (calcolare Σ totale × peso / 100 = 1000×(1+70+90+100)/100 = 2610); `toBeIdentified(100, 40)` → `{gap:60, over:false, surplus:0}`, `toBeIdentified(100, 130)` → `{gap:0, over:true, surplus:30}`, `toBeIdentified(null, 5)` → gap `null`; `coverage(1325, 1000) === 1.33`, `coverage(5, null) === null`; `validateWeights({sip:1,expected:70,anticipated:90,committed:100}) === null`, `{…anticipated:60}` → `field: 'anticipated'` con `Must be at least 70%, the Expected weight.`, `{…committed:101}` e `{…sip:-1}` e `{…sip:1.5}` rifiutati.
- [ ] **Step 2: Test in `dates.test.js`** (server e client): `effectiveDateError('2026-12-18','2026-12-18') === null`, `('2026-12-17','2026-12-18')` → il messaggio fisso, `('2026-02-30', …)` e `('', …)` → un errore di data non valida; `todayInRome(new Date('2026-12-18T23:30:00Z')) === '2026-12-19'` e `new Date('2026-12-18T22:30:00Z')` → `'2026-12-18'` (Review Focus 3).
- [ ] **Step 3: Eseguire per vedere il fallimento:** `cd api && node --test src/lib/pipeline-reporting.test.js src/lib/dates.test.js`; `npx vitest run js/lib/dates.test.js`.
- [ ] **Step 4: Implementare** le funzioni con le firme sopra; `effectiveDateError` valida il giorno con `toIso` prima di confrontare le stringhe; `validateWeights` controlla gli interi 0–100 e poi l'ordine nell'ordine SIP, Expected, Anticipated, Committed, citando il peso precedente nel messaggio.
- [ ] **Step 5: Eseguire i test** dello Step 3 e `npx vitest run js/lib/dates-guard.test.js js/lib/foundations-guard.test.js` (verdi dopo il bump dei `?v=N`).
- [ ] **Step 6: Commit** `feat(pipeline-reporting): target and weight rules, effective date check`.

**Docs:** `docs/api/lib.md` (`pipeline-reporting.js`, `dates.js`), `docs/js/lib.md` (`dates.js`).

---

### Task 3: Rotte dei target in `pipeline-years.js`

**Files:**
- Modify: `api/src/routes/pipeline-years.js`; `test-api.js` (ogni creazione di anno e i nuovi casi); `api/src/scripts/seed-smoke.js` (la `POST` passa `target`); ogni altro file di `grep -rln 'pipeline-years' js/lib scripts api/src test-api.js` che crea anni
- Test: nuovi casi in `test-api.js` (id nuovi, unici: `scripts/test-api-ids-guard.test.js`)

**Interfaces:**
- Consumes: `amountError` (`money-rules.js`), `effectiveDateError`, `todayInRome` (Task 2), `targetInForce`, tabelle del Task 1.
- Produces: `POST /api/pipeline-years {year, active?, target}`; `GET /api/pipeline-years` con, per gli admin, `target: {amount, effectiveDate}|null` e `scheduledTarget: {amount, effectiveDate}|null`; `GET /api/pipeline-years/:id/targets -> [{id, amount, change, effectiveDate, reason, enteredAt, enteredBy: {id, name}|null, status: 'inForce'|'scheduled'|'past'}]`; `POST /api/pipeline-years/:id/targets {amount, reason, effectiveDate} -> 201` con lo stesso elenco.

- [ ] **Step 1: Casi `test-api.js` che falliscono** (nuovi id), uno per riga: creazione senza `target` → 400 `MONEY_RULE`; con `target: 1e15` e `100.123` → 400 (Review Focus 1); con `target: 12000000` → 201 e `GET …/targets` ha una revisione con `reason: null` e `status: 'inForce'`; `POST …/targets` con data di ieri → 400 `DATE_RULE`, con `reason: '  '` → 400, con data futura → 201 e `scheduledTarget` in `GET`; due revisioni con la stessa data → vince la seconda; anno legacy (creare la riga con SQL dal test o con un anno precedente senza revisioni, se il banco di prova lo consente; altrimenti coprirlo in `pipeline-years` con un test del solo helper) → `target: null` e `GET …/targets` `[]` (Review Focus 2); `DELETE` di un anno nuovo senza proposal né POT → 200 (Review Focus 4); un utente non admin: `GET` senza `target`, `POST …/targets` 403 (Review Focus 5).
- [ ] **Step 2: Aggiornare i casi esistenti** che creano anni (74 occorrenze di `pipeline-years` in `test-api.js`; solo le `POST`) perché passino `target: 1000000`; stesso per `seed-smoke.js`.
- [ ] **Step 3: Implementare** nella rotta: `POST /` valida `year`, `amountError(target, 'EUR', 'Pipeline target')` e inserisce anno e prima revisione (`effective_date = todayInRome()`, `reason` null) in una `withTransaction`; `GET /` per gli admin carica con una sola query le revisioni di tutti gli anni, calcola `target` con `targetInForce(…, todayInRome())` e `scheduledTarget` come la prima con data futura; `GET /:id/targets` ordina per `effective_date DESC, entered_at DESC` e calcola `change` rispetto alla revisione precedente in ordine di data e `status`; `POST /:id/targets` fa `SELECT … FOR UPDATE` sull'anno, valida importo, `trim(reason)` non vuoto e `effectiveDateError`, inserisce e risponde 201 con l'elenco.
- [ ] **Step 4: Verificare** `cd api && npm test` e `node --check test-api.js`, poi **una volta** `scripts/run-tests.sh` (con `git status --porcelain api/` e `git rev-parse HEAD` prima, come da §6.2), cercando `Unexpected error` nel log. Atteso: tutti i casi nuovi e i vecchi verdi.
- [ ] **Step 5: Commit** `feat(pipeline-reporting): pipeline target revisions API`.

**Docs:** `docs/pages/config.md` (rotte e regole dei target), `handbook/restricted/ARCHITECTURE.md` (rotte di `pipeline-years`), `handbook/restricted/TEST_CASES.md` (casi nuovi), CLAUDE.md (riga `pipeline-years.js` del blocco File structure).

---

### Task 4: Rotte dei pesi in `app-settings.js`

**Files:**
- Modify: `api/src/routes/app-settings.js`; `test-api.js` (casi nuovi)

**Interfaces:**
- Consumes: `validateWeights` (Task 2), entità `pipeline_stage_weights` (Task 1), `versionedWrite`, `respondSaveError`.
- Produces: `GET /api/app-settings/stage-weights -> {sip, expected, anticipated, committed, version, updatedAt, updatedBy: {name}|null}`; `PUT /api/app-settings/stage-weights {sip, expected, anticipated, committed, version}` → stesso corpo.

- [ ] **Step 1: Casi `test-api.js` che falliscono:** `GET` → default 1/70/90/100; `PUT` valido con la versione letta → 200 e `version` + 1; `PUT` con `anticipated < expected` → 400 `SETTING_RULE` con `field: 'anticipated'`; `PUT` con versione vecchia → 409 `STALE`; `PUT` con un valore 101 → 400; un non admin → 403 su entrambi. Alla fine il test ripristina i default.
- [ ] **Step 2: Implementare** le due rotte sul modello di `/team-assistant` (`GET` che tollera la riga mancante con i default e `version: 0`; `PUT` con `validateWeights` prima, poi `versionedWrite(pool, {type: 'pipeline_stage_weights', id: 1, expectedVersion: req.body.version, userId, action: 'update', write})`).
- [ ] **Step 3: Verificare** `cd api && npm test` e `node --check test-api.js` (il run di `run-tests.sh` del Task 3 è l'unico del ciclo salvo il Gate 1).
- [ ] **Step 4: Commit** `feat(pipeline-reporting): stage weights API`.

**Docs:** `docs/api/app-settings.md` (due rotte), `handbook/restricted/ARCHITECTURE.md`, `handbook/restricted/TEST_CASES.md`, CLAUDE.md (riga `app-settings.js`).

---

### Task 5: Fondamenta del client e colonna "Pipeline target"

**Files:**
- Create: `js/lib/pipeline-targets.js`, `js/lib/pipeline-targets.test.js`
- Modify: `js/api.js` (`Api.pipelineYears.targets`, `Api.stageWeights.get`), `js/pages/master-pipelines.js`, `master-pipelines.html`, `css/…` della pagina se serve; `?v=N` di ogni file versionato toccato in tutte le pagine che lo caricano
- Test: `js/lib/pipeline-targets.test.js`, `js/lib/master-pipelines-pot-input-guard.test.js` e `js/lib/master-data-save-guard.test.js` (verdi)

**Interfaces:**
- Consumes: `GET /api/pipeline-years` con `target`/`scheduledTarget` (Task 3), `validateWeights` come specifica (Task 2).
- Produces (`js/lib/pipeline-targets.js`, con ponte `window.*`): `validateWeights(w) -> {error, field}|null` (stessa regola e stessi messaggi della versione server); `targetChange(amount, previousAmount|null) -> {delta: number|null, pct: number|null}`; `sinceLabel(target) -> string` ("since Dec 1, 2026" da `js/lib/dates.js`); `STAGE_TILES` = elenco delle sei tessere `{key, label, fixed}`.

- [ ] **Step 1: Test che falliscono:** `pipeline-targets.test.js` con gli stessi casi di `validateWeights` del Task 2 (parità: un test legge i casi da una tabella condivisa nel file e li confronta con `api/src/lib/pipeline-reporting.js` via `createRequire`, per tenere i due messaggi uguali), `targetChange(12000000, 10000000)` → `{delta: 2000000, pct: 20}`, `targetChange(100, null)` → `{delta: null, pct: null}`, `sinceLabel` di una revisione.
- [ ] **Step 2: Eseguire** `npx vitest run js/lib/pipeline-targets.test.js` (fallisce).
- [ ] **Step 3: Implementare il modulo** e registrare `Api.pipelineYears.targets(id)` / `Api.stageWeights.get()` (sole letture; le scritture usano `apiSave`).
- [ ] **Step 4: Pagina:** nella tabella (`master-pipelines.html`) colonna "Pipeline target" tra Visibility e POT target: importo con `formatMoney(…, 'EUR', activeCurrencies)` e `sinceLabel`; "Scheduled <data>" se `scheduledTarget`; per `target === null` il testo `Set a target to see the gap` con il pulsante "Set target". Riga "nuovo anno": campo **Target (EUR)** obbligatorio (`readMoneyInput`, `NaN` rifiutato con `moneyFormatExample`), Create disabilitato finché è vuoto con l'hint `Enter the 2028 target to create the pipeline.`; la `POST` invia `{ year, active: false, target: <numero> }`. Lo stesso valore appare nella card smartphone. Confronto con PR-2 e PR-3 (`source/MDPipelinesTarget.dc.html`) riportato nel commit.
- [ ] **Step 5: Verificare** `npx vitest run js/lib/pipeline-targets.test.js js/lib/master-pipelines.test.js js/lib/master-data-guard.test.js js/lib/master-data-save-guard.test.js js/lib/money-guard.test.js js/lib/foundations-guard.test.js`.
- [ ] **Step 6: Commit** `feat(pipeline-reporting): pipeline target column and required target on new year`.

**Docs:** `docs/pages/config.md` (colonna, riga nuovo anno), `docs/js/lib.md` (`pipeline-targets.js`), CLAUDE.md (riga `js/lib/` solo se l'indice cambia).

---

### Task 6: Modifica del target e storico

**Files:**
- Modify: `js/pages/master-pipelines.js`, `master-pipelines.html`, `js/lib/pipeline-targets.js` (+ test)

**Interfaces:**
- Consumes: `GET`/`POST /api/pipeline-years/:id/targets` (Task 3), `todayLocal` (Task 2), `targetChange` (Task 5).
- Produces: pannelli inline sotto la riga per Edit pipeline target e Target history, gestiti da stato di pagina (`targetForm`, `targetHistoryFor`).

- [ ] **Step 1: Test che falliscono** in `pipeline-targets.test.js`: `canSubmitTarget({amountText, reason, effectiveDate}, today)` (nuova, esportata) è falso con importo vuoto o non valido, motivo vuoto/solo spazi o data nel passato, vero altrimenti; `isScheduled(effectiveDate, today)`.
- [ ] **Step 2: Implementare** `canSubmitTarget`/`isScheduled` e, nella pagina: matita → form inline (importo corrente come riferimento, `<cg-date-picker>` con `min` = `todayLocal()`, motivo obbligatorio con il testo "saved in the target history", hint di copia fissa, nota "scheduled" per una data futura, "Update target" abilitato solo se `canSubmitTarget`); `apiSave('POST', '/pipeline-years/' + id + '/targets', { amount, reason, effectiveDate })` e, a successo, adotta l'elenco risposto e ricarica `target`; orologio → storico sotto la riga con pill In force / Scheduled, importo, variazione, motivo (la prima: `Initial target · set when the pipeline was created`), chi e quando, dal più recente. "Set target" di un anno legacy apre lo stesso form. Un 400 del server (`MONEY_RULE`/`DATE_RULE`) si mostra sotto il campo.
- [ ] **Step 3: Verificare** `npx vitest run js/lib/pipeline-targets.test.js js/lib/master-pipelines-pot-input-guard.test.js js/lib/dates-guard.test.js js/lib/money-guard.test.js`; confronto con PR-4 e PR-5 riportato nel commit.
- [ ] **Step 4: Commit** `feat(pipeline-reporting): edit pipeline target and target history`.

**Docs:** `docs/pages/config.md`, `handbook/public/manual.md` (come si imposta un target), `handbook/restricted/TEST_CASES.md`.

---

### Task 7: Card dei pesi di fase

**Files:**
- Modify: `js/pages/master-pipelines.js`, `master-pipelines.html`, `css/…` della pagina se serve

**Interfaces:**
- Consumes: `GET`/`PUT /api/app-settings/stage-weights` (Task 4), `validateWeights`, `STAGE_TILES` (Task 5), `showConfirm` (`core.js`).
- Produces: card "Stage weights" sotto la lista (sei tessere, Edit weights, Save con conferma).

- [ ] **Step 1: Test che falliscono** in `pipeline-targets.test.js`: `weightsDiff(old, next) -> [{key, from, to}]` (nuova) elenca solo i campi cambiati; `canSaveWeights(draft, stored)` falso se invariato o non valido.
- [ ] **Step 2: Implementare** `weightsDiff`/`canSaveWeights` e la card: sei tessere nei colori di fase (`--pipeline-<stage>-bg/-color`; Draft e Canceled fissi con "outside every total"), "Edit weights" → input con suffisso %, errore inline sul campo restituito da `validateWeights`, Save disabilitato finché non valido o invariato; Save → `showConfirm` con titolo `Save new stage weights?` e l'elenco vecchio → nuovo da `weightsDiff`; poi `apiSave('PUT', '/app-settings/stage-weights', { …draft, version })` e adozione della risposta; un `409 STALE` mostra il messaggio con l'azione Reload (ricarica la card). Testo `Applies to every pipeline…` e "Last changed by <name> on <data>".
- [ ] **Step 3: Verificare** `npx vitest run js/lib/pipeline-targets.test.js js/lib/master-data-save-guard.test.js js/lib/tokens.test.js`; confronto con PR-2, PR-6 e PR-6b riportato nel commit.
- [ ] **Step 4: Commit** `feat(pipeline-reporting): stage weights card`.

**Docs:** `docs/pages/config.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`.

---

### Task 8: Link senza destinazione, schermi piccoli e chiusura

**Files:**
- Modify: `master-pipelines.html`, `js/pages/master-pipelines.js`, CSS della pagina; nuovo test in `js/lib/master-pipelines-pot-input-guard.test.js` o in un file dedicato `js/lib/master-pipelines-target-ui.test.js`

**Interfaces:**
- Consumes: i pannelli e la card dei Task 5–7.

- [ ] **Step 1: Test che falliscono** (leggono `master-pipelines.html` come servita): il menu "⋯" di riga e della card smartphone contiene "Open in Pipeline reporting" come `<button disabled>` o `<span aria-disabled="true">` senza `href` e senza `@click` che navighi; la testata POT contiene lo stesso link senza `href`; le voci Proposal phasing e Project phasing e i due pulsanti della testata POT sono ancora presenti.
- [ ] **Step 2: Implementare** il link nel menu (prima del divisore, voce disabilitata con il suo hint) e nella testata POT (un solo link secondario accanto ai pulsanti esistenti).
- [ ] **Step 3: Schermi piccoli (PR-8):** tablet in una colonna con i due target impilati e le azioni in "⋯"; smartphone: card con target e Edit target come bottom sheet (stesso form del Task 6). Riportare nel commit il confronto con PR-8 e `docs/scripts/shoot.md` per i controlli visivi, se il Gate 2 li richiede.
- [ ] **Step 4: Verificare** `npx vitest run js/lib/master-pipelines-target-ui.test.js js/lib/master-data-guard.test.js js/lib/page-head-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js scripts/save-contract-guard.test.js scripts/decision-ledger-guard.test.js`.
- [ ] **Step 5: Commit** `feat(pipeline-reporting): Open in Pipeline reporting link, small-screen layout`.

**Docs:** `docs/pages/config.md` (stato corrente della pagina), `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`, `handbook/restricted/ARCHITECTURE.md`.

---

## Criteri di accettazione

Quelli dello Spec (`## Criteri di accettazione`, voci 1–13) valgono tali e quali; ogni task del Piano li prova con i test indicati, e il Gate 2 di `/finish-cycle` li legge dallo Spec.

## Decisioni aperte

1. **La validazione dei pesi ha un gemello client (`js/lib/pipeline-targets.js`) con test di parità.** Alternativa scartata: validare solo sul server, mostrando l'errore dopo il Save. Perché: lo Spec vuole Save disabilitato e l'errore inline mentre si digita; il resto della libreria di calcolo resta solo server (decisione 5 dello Spec).
2. **Una sola esecuzione di `scripts/run-tests.sh` nel ciclo (Task 3), poi il Gate 1.** Alternativa scartata: un run per ogni task API. Perché: PROCESS.md §6.2.
3. **Esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i task non sono indipendenti (§6.1) e i Task 5–8 toccano gli stessi due file di pagina.

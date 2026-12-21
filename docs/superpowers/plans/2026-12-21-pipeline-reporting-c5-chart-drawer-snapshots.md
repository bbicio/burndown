# Pipeline reporting, ciclo 5: grafico, drawer della storia del deal, Take snapshot, tab Snapshots — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** completare `pipeline-reporting.html` con il grafico di evoluzione, il drawer della storia del deal, Take snapshot e il tab Snapshots (Target history, banner del fine mese fallito con Retry), più la rotta di lettura della storia del deal e i link di Master Data.

**Architecture:**
- Backend: una libreria pura `api/src/lib/deal-history.js` (fee dalla `structure` del registro, eventi di fase), `readDealHistory` nel servizio degli snapshot, la rotta `GET /api/pipeline-reporting/deal-history`, `stages` negli elementi della lista, un limite di frequenza su `POST /api/pipeline-snapshots`.
- Frontend: due moduli puri nuovi in `js/lib/` (modello del grafico, modello del drawer) più `tab` e righe della tabella in `pipeline-reporting-view.js`; la pagina rende i modelli in SVG e markup Vue, scrive con `apiSave`.
- Nessuna migrazione, nessuna libreria nuova, nessun CDN nuovo.

**Tech Stack:** Express + PostgreSQL, `node:test`; Vue 3 da CDN, ES module in `js/lib/`, vitest + jsdom; SVG inline.

**Spec:** `docs/superpowers/specs/2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots-design.md`
**Branch:** `pipeline-reporting-c5-chart-drawer-snapshots`
**Risk class:** high-risk — permessi (rotta admin nuova, scrittura Take snapshot raggiungibile da un pulsante, limite di frequenza), file condivisi caricati da più pagine (`js/api.js`)

**Task indipendenti:** sì per i Task 1, 3, 4, 5 e 9 (file diversi, interfacce scritte qui). Il Task 2 usa il Task 1. I Task 6, 7 e 8 toccano gli stessi tre file della pagina e vanno in sequenza: il 6 dopo il 5, il 7 dopo il 3 e il 6, l'8 dopo il 2, il 4 e il 7. Il Task 10 viene per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole** (da passare a ogni implementatore e revisore dei Task 6-10, con la richiesta di un confronto tavola-markup): `docs/superpowers/design/Pipeline-Reporting/boards/` PR-09, PR-13, PR-14, PR-19, PR-21, PR-24, PR-25b, PR-25f, PR-25g, PR-25h; sorgenti `source/PipelineReporting.dc.html` (stati `drawer=true`, `modal=true`, `tab=snapshots`, `state=nosnap / failedsnap / weights / scheduled`) e `source/PipelineReportingResponsive.dc.html`; note in `boards/index.html`. PR-20 è la variante scartata.

## Global Constraints

- **Accesso:** ogni rotta nuova o toccata è `requireAuth, requireAdmin`; la pagina resta admin/sysadmin.
- **Pesi mai sul singolo deal:** drawer, timeline e linea del fee mostrano solo valori reali; il solo dato di peso ammesso nel drawer è "Weight in force N%" sulle voci di snapshot (PR-13).
- **Testo:** inglese; l'etichetta di uno snapshot, il testo dell'errore registrato e ogni nome vengono dal server e si rendono solo con `{{ }}`, mai `v-html`; nessun `alert()`/`confirm()` nativo.
- **Scritture:** solo `window.apiSave(method, path, body)` di `js/lib/save.js`; nessun metodo `Api.*` di scrittura nuovo.
- **Money:** `formatMoney(v, 'EUR', currencies, { rounded: true })` e `formatMoneyCompact(v, 'EUR', currencies)` di `js/lib/money.js`; nessun `Intl.NumberFormat`.
- **Date:** `formatDayText(iso)` di `js/lib/dates.js`; forma breve = la stessa senza ", YYYY" (come `shortDay` in `pipeline-reporting-view.js`).
- **Token:** solo `var(--…)`, colori di fase `--pipeline-<stage>-bg/-color`, anche negli attributi `fill`/`stroke` dell'SVG.
- **Cache-busting:** chi modifica un file versionato porta ogni suo `?v=N` nel repo allo stesso nuovo `N` (`grep -rn '<file>?v=' --include=*.html .`, e per i moduli anche `grep -rn "<file>?v=" js`).
- **Backend:** nessuna migrazione; `api/src/lib/*.test.js` con `cd api && node --test src/lib/<file>`.
- **vitest su questo host:** dal tool PowerShell, mai dal cwd `c:/…` di Git Bash.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; SQL di preparazione dati solo sul DB dello stack di branch (`scripts/test-branch.sh`, porta 5433), mai su `pdash-db`.
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-c5-chart-drawer-snapshots -b pipeline-reporting-c5-chart-drawer-snapshots` dal checkout principale su `main` (PROCESS.md §6.1b); `.env` copiato da main; `npm ci` nella radice e in `api/`. Durante i task solo i file di test toccati (§6.2); `scripts/run-tests.sh` solo nel Task 2, al suo passo verde.

## Review Focus

1. **Proposta con più versioni, una cancellata:** la storia comprende le righe della versione cancellata (presa da `pipeline_snapshot_deals`) e non mescola i `from`/`to` di due versioni diverse (Task 1, Task 2).
2. **Proposta cancellata o tornata in Draft aperta dalla riga Removed:** la rotta risponde 200 con `current: null` e nome dall'ultima riga nota; il drawer mostra "Not in the pipeline" e nessun "Open cost grid" (Task 2, Task 4).
3. **Revisione del target con data uguale a quella di una colonna, o due revisioni fra le stesse due colonne:** la colonna usa il target in vigore quel giorno (≤); un rombo per revisione, mai un rombo per la revisione iniziale (Task 3).
4. **Take snapshot con un As of di uno snapshot, o mentre l'invio è in corso:** pulsante disabilitato, nessuna seconda `POST` (Task 7).
5. **Testo d'errore del fine mese lungo o con markup (`<img onerror>`):** banner con al più 160 caratteri, resi come testo, intero nel `title` (Task 6).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `api/src/lib/deal-history.js` — fee dalla struttura, eventi di fase

**Files:**
- Create: `api/src/lib/deal-history.js`, `api/src/lib/deal-history.test.js`

**Interfaces:**
- Produces (CommonJS):
  - `structureFee(snapshot) -> number`: `Σ role.days × (role.rate_override ?? role.hourly_rate ?? 0)` su `snapshot.structure.phases[].tasks[].roles[]`, diviso per `Number(snapshot.currency_rate) || 1`, arrotondato al centesimo; numeri anche da stringhe NUMERIC; struttura assente → 0.
  - `stageEvents(rows) -> Event[]`; `rows`: `[{ entityId, version, id, action, at, userName, snapshot }]` in qualsiasi ordine; ordina per `(entityId, version, id)`, ignora `action === 'delete'`. Per versione: riga `create` con `snapshot.pipeline !== 'Draft'` → `{ type: 'versionCreated', at, versionId, versionLabel, stage, by, fee }`; riga con `pipeline` diverso dalla precedente della stessa versione: Draft → non Draft = `{ type: 'published', at, versionId, versionLabel, stage, by, fee }`, non Draft → non Draft = `{ type: 'stage', at, versionId, versionLabel, from, to, by, feeBefore, feeAfter }`, → Draft nessun evento. `by` = `userName` (può essere `null`), `fee`/`feeBefore`/`feeAfter` da `structureFee`, `versionLabel` = `snapshot.label`. Risultato ordinato per `at` decrescente.
  - `inStageSince(events, versionId, stage) -> { date: string|null, recorded: boolean }`: `at` dell'evento più recente della versione che la porta in `stage` (`to`, o `stage` di `published`/`versionCreated`); nessuno → `{ date: null, recorded: false }`.

- [ ] **Step 1: Test** (`node:test`, helper `row(entityId, version, action, pipeline, roles, extra)`):
  - `structureFee`: ruolo `{ days: 2, rate_override: '100' }` + `{ days: 1, rate_override: null, hourly_rate: 50 }` con `currency_rate: 2` → `125`; `currency_rate: 0` → `250`; nessuna `structure` → `0`; `0.1 × 3` → `0.3`.
  - `stageEvents`: v1 `create` Draft → `update` SIP → `update` Expected (fee 100 → 120) dà `published` (SIP) e `stage` SIP → Expected con `feeBefore: 100, feeAfter: 120`, ordinati dal più recente; `update` → Draft e `delete` non producono eventi; un `create` di v2 in Expected → `versionCreated`; righe di v1 e v2 alternate nel tempo non mescolano i `from` (v2 Committed dopo v1 Expected non dà Expected → Committed su v2); righe date in ordine casuale danno lo stesso risultato.
  - `inStageSince`: dopo `stage` → Expected il suo `at`; solo `versionCreated` in Expected → il suo `at`; nessun evento → `{ date: null, recorded: false }`; evento di un'altra versione ignorato.
- [ ] **Step 2:** `cd api && node --test src/lib/deal-history.test.js` → FAIL (modulo mancante).
- [ ] **Step 3: Implementare** le tre funzioni in `api/src/lib/deal-history.js`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): deal history rules (fee from structure, stage events)`.

**Docs:** `docs/api/lib.md` (`deal-history.js`: le tre funzioni, la regola del fee di `/budgets` senza la voce del ratecard).

---

### Task 2: Rotta della storia del deal, `stages` nella lista, limite su Take snapshot

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js`, `api/src/routes/pipeline-snapshots.js`, `test-api.js`, `docs/api/pipeline-snapshots.md`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - elementi di `GET /api/pipeline-snapshots` e delle risposte `201` delle due `POST` con `stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } }` (quelle di `aggregateDeals` in `itemOf`);
  - `readDealHistory(costGridId) -> answer | null` nel servizio, con la forma di Spec §5.1 (`costGridId, proposalName, clientName, ownerName, pot, current, inStageSince, historyStartsAt, events`); `null` → 404;
  - `GET /api/pipeline-reporting/deal-history?costGridId=<uuid>` (`isUuid` altrimenti `400`);
  - `POST /api/pipeline-snapshots` oltre 5 richieste accettate per utente in 10 minuti → `429 { error: 'Too many snapshots in a short time. Try again in a few minutes.', code: 'SNAPSHOT_RATE' }`; il conteggio avviene dopo la validazione dell'etichetta e prima della scrittura (`createLimiter` di `api/src/lib/rate-limit.js`, chiave `req.user.id`).

- [ ] **Step 1: `readDealHistory`.** Query, in questo ordine:
  1. id delle versioni: `SELECT id FROM cost_grid_versions WHERE cost_grid_id = $1 UNION SELECT version_id FROM pipeline_snapshot_deals WHERE cost_grid_id = $1`;
  2. righe `change_log` `WHERE entity_type = 'cost_grid_version' AND entity_id = ANY($ids::text[])` con il nome di `users` → `stageEvents`; `historyStartsAt` = `min(at)` o `null`;
  3. righe di `pipeline_snapshot_deals` della proposta con l'intestazione (`as_of`, `kind`, `label`, pesi) → eventi `{ type: 'snapshot', date, snapshotId, kind, label, stage, feeEur, weight }` (peso della fase, `null` per Canceled);
  4. `current`: `dealRowsSql()` filtrato `WHERE d.cost_grid_id = $1` (nessun filtro d'anno), `null` senza riga;
  5. nome, cliente, owner: dalla proposta con cliente e owner live; senza proposta, dall'ultima riga di snapshot (`proposal_name`, `client_name`, owner `null`); senza snapshot, `snapshot.name` della riga `cost_grid` più recente del registro (`entity_type = 'cost_grid'`, `entity_id` = `costGridId`); altrimenti `null`;
  6. POT per `current.pipelineYear`: `pots` con `client_id` = cliente, altrimenti con `client_group_id` = gruppo del cliente; nome = nome del cliente o del gruppo; `null` senza `current` o senza POT;
  7. `inStageSince(events, current.versionId, current.stage)` quando `current` c'è, altrimenti `{ date: null, recorded: false }`.
  Nessuna versione, nessuna riga e nessuna proposta → `null`. `events` = registro + snapshot, ordinati per data decrescente (`at` o `date`).
- [ ] **Step 2: Rotta e limite** in `api/src/routes/pipeline-snapshots.js`; `stages` in `itemOf`.
- [ ] **Step 3: `test-api.js`**, dentro `testPipelineSnapshots`/`testSnapshotPhasing` o in una funzione nuova chiamata dopo di loro:
  - `SNP-20` ogni elemento di `GET /api/pipeline-snapshots?year` ha `stages` con le cinque chiavi e Σ `total` delle quattro fasi aperte = `total` al centesimo.
  - `SNP-21` `deal-history`: un `user` → 403; `costGridId=abc` → 400; UUID sconosciuto → 404; su una proposta di prova portata da SIP a Expected con il Save (`PUT /api/cost-grids/:id/versions/:vId`), l'evento `stage` ha `from: 'SIP'`, `to: 'Expected'`, `by` non nullo, `feeBefore`/`feeAfter` numeri, e `inStageSince.recorded === true`.
  - `SNP-22` dopo un `POST /api/pipeline-snapshots`, la storia di quella proposta ha un evento `snapshot` con `snapshotId` dello snapshot preso.
  - `SNP-23` come admin, fino a 6 `POST /api/pipeline-snapshots` con etichetta valida: compare un `429` con `code: 'SNAPSHOT_RATE'`, e il numero di snapshot in `GET /api/pipeline-snapshots` non cresce con la risposta 429. Va eseguito per ultimo fra i casi che prendono snapshot.
- [ ] **Step 4:** `cd api && npm test && cd .. && node --check test-api.js` → verde; commit `feat(pipeline-reporting): deal history route, stage totals in snapshot list, snapshot rate limit`.
- [ ] **Step 5:** `git status --porcelain api test-api.js && git rev-parse HEAD` (output riportato), poi `scripts/run-tests.sh` (PROCESS.md §6.2): log senza `Unexpected error`, `SNP-20..23` verdi. Un fallimento si corregge con un commit nuovo e un nuovo run.

**Docs:** `docs/api/pipeline-snapshots.md` (riga della rotta nuova e sua forma, `stages` negli elementi, il limite `SNAPSHOT_RATE`, la sezione "Decisions fixed for the next cycles" aggiornata: il lettore della storia esiste; il POT del drawer e la sua regola).

---

### Task 3: `js/lib/pipeline-evolution-chart.js` — modello del grafico

**Files:**
- Create: `js/lib/pipeline-evolution-chart.js`, `js/lib/pipeline-evolution-chart.test.js`

**Interfaces:**
- Consumes: elementi della lista con `stages` (Task 2); lettura `today` (`{ asOf, stages, weights }`); storia del target di `GET /api/pipeline-years/:id/targets` (`{ amount, effectiveDate, reason, enteredAt, status }`, dalla più recente).
- Produces: `CHART_BOX = { width: 1000, height: 300, left: 64, right: 880, top: 36, bottom: 260 }` e `buildEvolutionChart({ snapshots, today, targets, reading, asOf, currencies }) -> model`, bridge `window.buildEvolutionChart`. Coordinate in unità del `viewBox` `0 0 1000 300`.
  - `columns`: `[{ id, isToday, dateText, valueText, value, x, width, segments: [{ stage, value, y, height }], selected, ariaLabel }]` — gli ultimi 12 `month_end` per `asOf` crescente, poi Today (`id: 'today'`, `dateText` "Today · Dec 21"); segmenti dal basso Committed, Anticipated, Expected, SIP; in `weighted` valore di fase = `cents(total × peso del suo snapshot / 100)`; `selected` = `id === asOf`; `ariaLabel` come Spec §4.
  - `ticks`: quattro `{ y, label }` (0, ⅓, ⅔, massimo compatto); `max` = massimo fra valori e target disegnati × 1,1, arrotondato a un multiplo di 1, 2 o 5 × 10ⁿ.
  - `target`: `null` senza revisioni, altrimenti `{ steps: [{ x1, x2, y }], milestones: [{ x, y, label, title }], scheduled: null | { x1, x2, y, x, label, title, dateText }, endLabel, endY }` — target di una colonna = revisione con `effectiveDate ≤` data della colonna (a parità, `enteredAt` più recente); rombo per ogni revisione non iniziale con data fra due colonne, sul punto medio; `label` "Sep 30 · € 11,0M → € 12,0M"; `title` = motivo; `scheduled` dalla revisione `status: 'scheduled'` più vicina, "Scheduled · Jan 1 · € 12,0M → € 12,5M", con uno spazio in più a destra dopo Today; `endLabel` "Target € 12.000.000" del target in vigore oggi.
  - `weightMarkers`: solo in `weighted`, `[{ x, title }]` fra colonne adiacenti con pesi diversi; `title` "Weights changed: 5 · 70 · 90 · 100 → 1 · 70 · 90 · 100".
  - `todayX`: x della linea tratteggiata dopo Today.

- [ ] **Step 1: Test** (fixture con la forma reale delle risposte, chiavi dei pesi minuscole `sip/expected/anticipated/committed`):
  - solo `month_end` disegnati, nell'ordine; 14 fine mese → 12 colonne + Today; nessuno snapshot → la sola colonna Today.
  - Total: valore della colonna = Σ quattro fasi; Weighted: con pesi 5/70/90/100 su uno snapshot e 1/70/90/100 sull'altro, ogni colonna usa i suoi.
  - `selected` sulla colonna dell'`asOf`; `asOf` di un `on_request` → nessuna colonna selezionata.
  - target: revisione iniziale prima della prima colonna → nessun rombo e gradino costante; revisione con data uguale a quella di una colonna → quella colonna usa il nuovo importo; due revisioni fra le stesse colonne → due rombi; revisione dopo l'ultimo fine mese e prima di oggi → rombo fra l'ultima colonna e Today; `scheduled` presente con una revisione futura, assente senza; nessuna revisione → `target: null`.
  - `weightMarkers`: vuoto in Total; uno solo fra le due colonne con pesi diversi in Weighted.
  - `max ≥` valore massimo e importo massimo del target; quattro tick.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-chart.test.js` → FAIL.
- [ ] **Step 3: Implementare** con import `formatMoney`, `formatMoneyCompact` da `./money.js?v=<N corrente>` e `formatDayText` da `./dates.js?v=<N corrente>`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): evolution chart model`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-chart.js`: colonne, gradini, pietre miliari, programmata, "W").

---

### Task 4: `js/lib/pipeline-deal-history.js` — modello del drawer

**Files:**
- Create: `js/lib/pipeline-deal-history.js`, `js/lib/pipeline-deal-history.test.js`

**Interfaces:**
- Consumes: la risposta della rotta del Task 2 (Spec §5.1).
- Produces: `buildDealHistory(answer, { todayIso, currencies }) -> { header, tiles, line, items, recordedFrom, costGridHref }`, bridge `window.buildDealHistory`:
  - `header`: `{ name, meta }`, `meta` = "<cliente> · <POT> POT · owner <owner>" ("No POT"; owner omesso se `null`).
  - `tiles`: `{ stage: string|null, stageText, fee, feeOriginal: string|null, since, sinceSub }` — `current` nullo → `stage: null`, `stageText` "Not in the pipeline", `fee` "—"; `feeOriginal` solo con valuta ≠ EUR (`formatMoney(feeOriginal, currency, …)`); `since` = data o "Not recorded", `sinceSub` "History starts <data>" o "No history recorded".
  - `line`: `{ enough, points: [{ x, y, stage, dateText, title }], labels }` in un box 0..520 × 0..90, scala temporale; punti = snapshot, `published`, `versionCreated`, `feeAfter` di `stage`, più oggi da `current`; `enough` false sotto due punti.
  - `items`: `[{ kind: 'today'|'snapshot'|'stage'|'published'|'versionCreated', dateText, title, sub, stage, fee }]` dal più recente, testi di Spec §5.2 ("today"; "month-end snapshot" / "on-request snapshot · <label>" con "Weight in force N%"; "stage change" con "Moved by <nome> · fee <prima> → <dopo>"; "created" con "Published by <nome>"; "version <label> created" con "by <nome>"); `nome` `null` → "unknown user"; l'etichetta della versione nel `title` solo se la risposta ha eventi di più versioni.
  - `recordedFrom`: "Stage changes are recorded from <data>." quando `historyStartsAt` è più recente della voce più vecchia, altrimenti `null`.
  - `costGridHref`: `/costgrid.html?cgId=<enc>&verId=<enc>` di `current`, `null` senza.

- [ ] **Step 1: Test:** `current` nullo (Review Focus 2); valuta USD con `feeOriginal`; "Not recorded" con e senza `historyStartsAt`; un punto solo → `enough: false`; ordine e testi delle voci; `by: null`; etichetta di versione mostrata solo con due versioni; `recordedFrom` presente quando uno snapshot è più vecchio della prima riga del registro; nessun valore pesato in `items` (nessun campo con "weighted").
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-deal-history.test.js` → FAIL.
- [ ] **Step 3: Implementare** (stessi import del Task 3).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): deal history view model`.

**Docs:** `docs/js/lib.md` (`pipeline-deal-history.js`).

---

### Task 5: `tab` nell'URL, righe della tabella Snapshots, `Api.pipelineReporting.dealHistory`

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`, `js/api.js`, `js/lib/api-pipeline-reporting.test.js`, ogni `.html` con `js/api.js?v=` e con `js/lib/pipeline-reporting-view.js?v=` (bump)

**Interfaces:**
- Produces:
  - `resolveReportingState` restituisce `tab: 'snapshots'` per `url.tab === 'snapshots'`, `'overview'` per ogni altro valore; `reportingSearch` aggiunge `tab=snapshots` solo per quel valore.
  - `buildSnapshotRows(snapshots, failedMonthEnd, currencies) -> [{ key, asOfText, kindText, kind, late, failed, label, takenText, takenBy, deals, total, weighted, weights }]` dal più recente; `takenText` = "<data> · <HH:MM>" nel giorno e nell'ora di Europe/Rome (`toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' })` per il giorno ISO da passare a `formatDayText`, `toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })` per l'ora); `takenBy` = nome o "Automatic"; `weights` "1 · 70 · 90 · 100"; con `failedMonthEnd` una riga `failed: true` al suo posto per data, `takenText` "Attempted <data> · <HH:MM>", numeri `null`. Bridge `window.buildSnapshotRows`.
  - `Api.pipelineReporting.dealHistory(costGridId)` → `apiFetch('/pipeline-reporting/deal-history?costGridId=' + encodeURIComponent(costGridId))`.

- [ ] **Step 1: Test** (in `api-pipeline-reporting.test.js` il conto di `apiFetch(` passa da 3 a 4 e `dealHistory` entra nella lista dei metodi): `tab` `snapshots` / `clients` / `phasing` / `<script>` / assente; `reportingSearch` con e senza `tab`; `buildSnapshotRows` con Late, senza `takenBy` ("Automatic"), con la riga fallita fra due snapshot, `takenAt` alle 23:30 UTC mostrato col giorno di Roma; `Api.pipelineReporting.dealHistory('a b')` chiama il path con `a%20b`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js js/lib/api-pipeline-reporting.test.js` → FAIL.
- [ ] **Step 3: Implementare** e fare i bump dei `?v=`.
- [ ] **Step 4:** stesso comando più `js/lib/nav-shell-guard.test.js js/lib/foundations-guard.test.js scripts/save-contract-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): snapshots tab state, table rows, deal history API method`.

**Docs:** `docs/js/lib.md` (`pipeline-reporting-view.js`: `tab`, `buildSnapshotRows`); `docs/js/shared-libs.md` (`Api.pipelineReporting.dealHistory`).

---

### Task 6: Pagina — tab accessibili, tab Snapshots, Target history, banner del fallimento

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Boards:** PR-19, PR-24 (schede), PR-25f.

**Interfaces:**
- Consumes: Task 5 (`tab`, `buildSnapshotRows`); `Api.pipelineYears.targets(id)`.
- Produces: nello stato Vue `targets` (storia dell'anno, cache per anno), `statusMessage` (riga `role="status"`), `selectTab(tab)`, e `invalidateAfterWrite()` che svuota cache delle liste di snapshot (tutti gli anni), letture `…|today` e cache del drawer (`this._historyCache`, creata qui vuota), usata dai Task 7 e 8.

- [ ] **Step 1: Test di sorgente:** quattro tab con `id` e `aria-controls`; due `role="tabpanel"` con `aria-labelledby`; tabindex mobile (`:tabindex` legato al tab selezionato); Clients/Phasing `aria-disabled="true"` senza handler di attivazione; tasti ←/→/Home/End gestiti sul `tablist`; nessun `v-html`; il testo dell'errore del banner con `{{ }}` e `:title`; il banner è fuori dai due pannelli e condizionato a `state.asOf === 'today'`; Retry usa `apiSave('POST', '/pipeline-snapshots/retry')`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL sui nuovi test.
- [ ] **Step 3: Implementare:**
  - tab (Spec §3), `selectTab` aggiorna `state.tab` e l'URL senza ricaricare;
  - caricamento della storia del target nella promessa di `load()` (anno → `id` da `years`);
  - pannello Snapshots (Spec §7): riga del lucchetto, tabella da `buildSnapshotRows`, nota dei pesi, card Target history (pallini, pill, motivo o "Initial target · set when the pipeline was created", "Entered <data> by <nome>", stato vuoto con il link a Master Data), sotto 768px schede (PR-24), stato "No snapshots yet." (il pulsante Take first snapshot arriva nel Task 7);
  - banner (Spec §7) con il testo d'errore troncato a 160 caratteri; Retry con gli esiti `ok` / `SNAPSHOT_EXISTS` (entrambi `invalidateAfterWrite()` + `load` col Compare esplicito + `statusMessage`) / `SNAPSHOT_BUSY` e altri (messaggio sotto il banner); pulsante disabilitato durante l'invio;
  - `statusMessage` azzerato a ogni `selectYear`/`selectAsOf`/`selectCompare`.
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/page-head-guard.test.js js/lib/money-guard.test.js js/lib/dates-guard.test.js scripts/save-contract-guard.test.js scripts/security-headers-guard.test.js` → PASS; bump di `css/pipeline-reporting.css?v=` e `js/pages/pipeline-reporting.js?v=`.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Snapshots tab, target history, failed month-end banner`.

**Docs:** `docs/pages/pipeline-reporting.md` (tab e tastiera, tab Snapshots, Target history, banner e Retry, cache dopo una scrittura).

---

### Task 7: Pagina — grafico di evoluzione e Take snapshot

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Boards:** PR-09, PR-14, PR-21, PR-24 (pulsante in fondo), PR-25b, PR-25g, PR-25h.

**Interfaces:**
- Consumes: Task 3 (`buildEvolutionChart`, `CHART_BOX`), Task 6 (`invalidateAfterWrite`, `statusMessage`, `targets`); la pagina carica `js/lib/pipeline-evolution-chart.js?v=1`.

- [ ] **Step 1: Test di sorgente:** la card Evolution sta fra la card della barra e quella dei Movimenti; `<svg viewBox="0 0 1000 300" role="group">`; colonne `role="button" tabindex="0"` con `:aria-label`, `@click` e `@keydown` Invio/Spazio verso `selectAsOf`; il pulsante "Take snapshot" della testata è `:disabled` quando `readOnly` o `controlsDisabled` e ha `:title`; la modale ha `role="dialog"`, `aria-modal="true"`, input con `maxlength="80"`; l'invio usa `apiSave('POST', '/pipeline-snapshots', …)`; "Take first snapshot" nella riga di PR-25b; nessun `v-html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL sui nuovi test.
- [ ] **Step 3: Implementare:**
  - lettura `today` caricata anche quando As of è uno snapshot (Spec §3); `chart` computed da `buildEvolutionChart`; card Evolution con legenda e sottotitolo di Spec §4; SVG con `<pattern>` a strisce per SIP, colonne, valori, gradini, rombi pieni/vuoti con `<title>`, tratto tratteggiato programmato, "W" con `<title>`, linea di Today, etichetta finale; fascia di selezione; scheletro durante il caricamento; sotto 768px etichette di valori e pietre miliari nascoste via CSS;
  - pulsante Take snapshot in testata (testo da 1280px, icona con `aria-label` sotto); riga PR-25b con il testo di Spec §6 e Take first snapshot; pulsante a tutta larghezza in fondo al pannello Snapshots sotto 768px;
  - modale (Spec §6): focus sul campo all'apertura, Esc e Cancel chiudono e riportano il focus al pulsante d'origine; invio con pulsante disabilitato; esiti `ok` (chiusura, `invalidateAfterWrite()`, `load` col Compare esplicito, `statusMessage` "Snapshot of <data> taken."), `rule` (messaggio sotto il campo), `error` con `status === 429` (testo di Spec §6), `unknown` (`UNKNOWN_MESSAGE` con Reload), altro `error` (messaggio del server).
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/money-guard.test.js js/lib/tokens.test.js js/lib/foundations-guard.test.js scripts/security-headers-guard.test.js` → PASS; bump dei `?v=` dei file della pagina.
- [ ] **Step 5:** commit `feat(pipeline-reporting): evolution chart and Take snapshot`.

**Docs:** `docs/pages/pipeline-reporting.md` (grafico, clic, Take snapshot, modale, riga di stato; tolta la frase "no space is reserved" sui cicli successivi).

---

### Task 8: Pagina — drawer della storia del deal

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Boards:** PR-13, PR-24 (drawer a tutto schermo).

**Interfaces:**
- Consumes: Task 2 (rotta), Task 4 (`buildDealHistory`), Task 5 (`Api.pipelineReporting.dealHistory`), Task 6 (`_historyCache`); la pagina carica `js/lib/pipeline-deal-history.js?v=1`.

- [ ] **Step 1: Test di sorgente:** nei Movimenti il nome del deal è un `<button>` che chiama `openDeal(d.costGridId, $event)` in ogni riga, Removed compresa, e la pagina non ha più `href` verso `costgrid.html` fuori dal drawer; il drawer ha `role="dialog"`, `aria-modal="true"`, `aria-labelledby`; "Open cost grid" ha `target="_blank"` e `rel="noopener"` ed è condizionato a `costGridHref`; nessun `v-html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL sui nuovi test.
- [ ] **Step 3: Implementare** (Spec §5.2): `openDeal` salva l'elemento d'origine, apre, carica (cache per `costGridId`), scheletro, errore con Retry nel drawer; intestazione, tessere (due sul telefono), linea del fee in SVG `viewBox="0 0 520 110"` con pallini nei colori di fase e "Not enough history for a line yet.", timeline con punto navy / quadrato grigio / punto magenta e pill di fase, riga `recordedFrom`, "Open cost grid ↗"; 560px a destra con velo, a tutto schermo sotto 768px con freccia indietro "Movements"; focus al pulsante di chiusura, Tab confinato nel drawer, Esc e velo chiudono, focus restituito al nome del deal.
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/money-guard.test.js js/lib/tokens.test.js` → PASS; bump dei `?v=` dei file della pagina.
- [ ] **Step 5:** commit `feat(pipeline-reporting): deal history drawer`.

**Docs:** `docs/pages/pipeline-reporting.md` (drawer; il nome del deal non è più un link); `handbook/restricted/TEST_CASES.md` (sezione "Pipeline reporting" estesa: grafico e clic, Take snapshot e limite, tab Snapshots, banner e Retry, drawer con e senza storia, telefono); `handbook/public/manual.md` (Pipeline reporting: grafico, storia di un deal, Take snapshot, tab Snapshots); `js/lib/test-cases-parse.test.js` solo se fissa un conteggio.

---

### Task 9: Master Data — "Open in Pipeline reporting"

**Files:**
- Modify: `master-pipelines.html`, `js/pages/master-pipelines.js` (se serve un computed per l'anno della testata), `docs/prd/master-data.md`, `docs/pages/config.md`
- Create: `js/lib/master-pipelines-reporting-link.test.js` (nessun test esistente fissa "Not available yet.")

**Boards:** PR-7a e PR-7b di Master Data (`boards/PR-07a.html`, `boards/PR-07b.html`) per la forma della voce e del link.

- [ ] **Step 1: Test di sorgente:** i due item del menu "⋯" sono `<a class="dropdown-item mdp-menu-item" :href="'/pipeline-reporting.html?year=' + <anno della riga>">` senza `disabled`; il link della testata dei POT targets ha `:href` con l'anno della pagina; nessun "Not available yet." rimasto.
- [ ] **Step 2:** `npx vitest run js/lib/master-pipelines-reporting-link.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `js/pages/master-pipelines.js?v=` se modificato.
- [ ] **Step 4:** stesso comando più `js/lib/page-head-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(master-data): open a pipeline year in Pipeline reporting`.

**Docs:** `docs/prd/master-data.md` (via "shown disabled until that page exists": il link apre Pipeline reporting sull'anno); `docs/pages/config.md` (le tre voci).

---

### Task 10: Verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 6-9 che la verifica corregge; PNG in `shots/pipeline-reporting-c5/` (non tracciata)

**Boards:** tutte quelle elencate in testa.

- [ ] **Step 1:** `scripts/test-branch.sh up` (dal worktree; porte 8081/3001/5433), device fidato per lo shoot come in `docs/scripts/shoot.md`.
- [ ] **Step 2: PR-25b** prima di ogni snapshot: `MSYS_NO_PATHCONV=1 node scripts/shoot.mjs --base http://localhost:8081 --url '/pipeline-reporting.html?year=2027' --out shots/pipeline-reporting-c5/nosnap --widths 1440,1024,390 --settle 3000 --full`; con `--eval-file` il drawer di una proposta DEMO (storia del registro senza snapshot, criterio 6).
- [ ] **Step 3: Dati sul DB dello stack di branch** (`psql -h 127.0.0.1 -p 5433`, mai `pdash-db`): target 2027 da Master Data del branch con una revisione futura; quattro `POST /api/pipeline-snapshots` intervallati da modifiche alle proposte DEMO 2027 (avanzamento, Won, Canceled, cambio di fee) e da un cambio dei pesi prima dell'ultimo; poi `UPDATE pipeline_snapshots SET kind = 'month_end', as_of = <fine mese passato>` su tre di essi con date diverse, uno `on_request` lasciato; una riga `INSERT INTO pipeline_snapshot_runs (as_of, trigger, error) VALUES (<ultimo fine mese>, 'automatic', 'database timeout')` dopo aver portato a una data diversa lo snapshot di quel fine mese, se c'è; una revisione del target con data passata inserita con SQL per avere un rombo fra due colonne. Le scritture di modifica valgono solo per questo DB.
- [ ] **Step 4: Foto** a 1440, 1024, 390: PR-09 (Total), PR-25g (`reading=weighted&asOf=<id>`), PR-25h; PR-14 (modale aperta via `--eval-file`) e la riga di stato dopo l'invio; PR-13 e PR-24 (drawer); PR-19 e PR-24 (`tab=snapshots`); PR-25f (banner e riga Failed); PR-21.
- [ ] **Step 5:** rileggere ogni PNG con `Read`, confrontarlo con la sua tavola, correggere le differenze nei file dei Task 6-9 con i loro test, rifotografare; riportare nel messaggio di chiusura il confronto tavola per tavola e le differenze accettate con il motivo (anche in `docs/pages/pipeline-reporting.md`). Commit `fix(pipeline-reporting): visual verification against boards` se ci sono correzioni. Lo stack resta acceso (lo decide `/finish-cycle` Gate 2).

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **`inStageSince(events, versionId, stage)` invece della firma `(events, versionId, firstRowAt)` dello Spec §2.** Alternativa scartata: passare la data della prima riga. Perché: la data della riga `create` è già nell'evento `versionCreated`, e la fase serve per riconoscere l'ultimo ingresso; `historyStartsAt` resta un campo a parte della risposta.
2. **Il limite di Take snapshot conta solo le richieste con un'etichetta valida.** Alternativa scartata: contare anche quelle rifiutate con `SNAPSHOT_RULE`. Perché: un errore di battitura non deve consumare un tentativo, e i casi esistenti di `test-api.js` che mandano etichette rifiutate non devono spostare `SNP-23`.
3. **Ora di "Taken" con `toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome' })`.** Alternativa scartata: ora locale del browser. Perché: gli snapshot hanno la data di Roma (`todayInRome`), e l'ora deve stare sullo stesso giorno della data mostrata.
4. **Dati della verifica preparati riscrivendo `kind` e `as_of` di snapshot presi via API sul DB del branch.** Alternativa scartata: inserire righe a mano in tutte e quattro le tabelle. Perché: lo snapshot via API porta deal e phasing coerenti; solo la data e il tipo cambiano, e solo su quel DB (Spec, decisione 18).
5. **Esecuzione subagent-driven, implementatori su Sonnet.** Alternativa scartata: nativa. Perché: dieci task, cinque indipendenti, una rotta nuova e la classe high-risk; una revisione per task conviene.

# Pipeline reporting, ciclo 7 (tab Phasing, uscite phasing di Master Data nascoste) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il tab Phasing di `pipeline-reporting.html` (tabella datata, Forecast evolution, deal senza date, tablet e phone) e le uscite phasing di Master Data nascoste dietro `MD_PHASING_ENTRIES_ENABLED`.

**Architecture:**
- Nessun cambio di backend: la pagina legge `GET /api/pipeline-reporting/phasing` (nuovo `Api.pipelineReporting.phasing`) più `deals` e `pots` alla stessa data.
- Il calcolo sta in due moduli puri: `js/lib/pipeline-phasing.js` (righe, filtri, totali, serie del Forecast, barre del phone) e `js/lib/pipeline-forecast-chart.js` (geometria SVG del grafico).
- La pagina disegna toolbar, tabella, popover, grafico e la vista phone; Master Data spegne le uscite con una costante.

**Tech Stack:** Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-29-pipeline-reporting-c7-phasing-design.md`
**Branch:** `pipeline-reporting-c7-phasing`
**Risk class:** high-risk — money o valute (totali per valuta, conversione in EUR, `formatMoney`/`formatMoneyCompact`) e file condiviso caricato da più pagine (`js/api.js`)

**Task indipendenti:** 1, 2 e 6. 3 dopo 1 e 2; 4 dopo 3; 5 dopo 4; 7 per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** `docs/superpowers/design/Pipeline-Reporting/boards/PR-18.html`, `PR-23.html`, `PR-07a.html`, `PR-07b.html`; sorgenti `source/PipelineReporting.dc.html` (`tab=phasing`) e `source/PipelineReportingResponsive.dc.html` (`view=phasing`). Implementatori e revisori dei Task 3-7 le aprono e riportano il confronto tavola-markup.

## Global Constraints

- **Backend:** nessuna rotta, migrazione o test di backend cambia; `test-api.js` invariato.
- **Lettura:** `GET /api/pipeline-reporting/phasing?year=&asOf=today|<snapshotId>&kind=proposal|project`; entità `{ costGridId, entityId, name, stage, currency, currencyRate, phased, months: { 'YYYY-MM': { hours, amountOriginal, amountEur } } }`; per `kind=project` `entityId` = id del progetto.
- **Righe:** Canceled esclusi ovunque (righe, chip, conteggi, grafico, barre); Draft non arriva. Cliente dal deal con lo stesso `costGridId`; POT da `assignDeals(deals, pots, clientGroups)` di `js/lib/pipeline-clients.js`.
- **Forecast:** snapshot `kind === 'month_end'` con `phasingRecorded`, `asOf` nell'anno della pipeline e `≤` As of; se As of è prima del 1° gennaio dell'anno, quelli con `asOf` nei 12 mesi prima del 1° gennaio. On-request mai. Sempre in EUR, filtri della tabella applicati. Linea As of navy piena fino a `closedUntil`, tratteggiata dopo; linee dei fine mese grigie tratteggiate, label "As of <Mon D>".
- **Deal senza date:** solo Proposal, entità con `phased: false`, pulsante "N deals without dates are not phased" assente con N = 0.
- **Copy (inglese, esatta):** "Real values · weighting not applied here yet"; "This snapshot has no phasing recorded."; "No proposals in Pipeline <year>." / "No projects in Pipeline <year>."; "No rows match the current filters."; "N of M proposals shown · rounded to the unit" (projects in Project); "Converted to € at the version rate"; "No <year> month has passed yet, so every line is a forecast. Past months will be drawn in solid ink from January."; phone "<year> by month · all in EUR" e "Tap a month to see its proposals. Real values · weighting not applied here yet."; Master Data "Manage pipeline years and POT targets.".
- **URL:** `tab=phasing`, `phk=project` (assente = proposal), `amt=orig` (assente = eur); filtri fuori dall'URL; Total / Weighted e Compare with non cambiano il tab.
- **Link:** proposta `/costgrid.html?cgId=<costGridId>&verId=<entityId>`, progetto `/portfolio.html?projectId=<entityId>`, `encodeURIComponent`, `target="_blank" rel="noopener"`.
- **Valori:** reali; importi solo con `formatMoney`/`formatMoneyCompact` di `js/lib/money.js` e il codice valuta della riga, mai `Intl.NumberFormat`; celle senza simbolo con l'importo completo nel `title`, "—" per zero.
- **Testo e dati:** `{{ }}` e `<title>` SVG con binding di testo, mai `v-html`; nessun `alert()`/`confirm()`; nessuno script inline.
- **Token:** solo `var(--…)`; chip e pill su `--pipeline-<stage>-bg/-color`; classi nuove con prefisso `.pr-ph-`.
- **Small screens:** tablet 768–1279px tabella a scorrimento con prima colonna `position: sticky`; phone < 768px barre e bottom sheet, nessun grafico, target touch 44px.
- **Cache-busting** (valori su `main` a `ef056b37`): `js/api.js` 28→29 (ogni pagina che lo carica, `grep -rl "api.js?v=28" --include=*.html .`); `js/lib/pipeline-reporting-view.js` 8→9; `js/pages/pipeline-reporting.js` 17→18; `css/pipeline-reporting.css` 14→15; `js/lib/master-pipelines.js` 2→3; `js/pages/master-pipelines.js` 4→5; moduli nuovi `?v=1`; ogni riferimento, test inclusi (`js/lib/master-data-guard.test.js`, `js/lib/pipeline-reporting-page.test.js`), allo stesso valore.
- **Esclusi:** Total / Weighted sul phasing (solo `.pr-ph-reserved`); export; rimozione delle viste phasing di Master Data o delle rotte `/api/reporting/*phasing`; ogni voce di `docs/BACKLOG.md`.
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file toccati più le guardie indicate.
- **Edit dei file:** con Edit/Write, mai PowerShell `Set-Content` sui `.html` (BOM); verifica con `git diff --stat` = `--ignore-cr-at-eol`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; verifica visiva con `scripts/test-branch.sh` (porte 8081/3001/5433), SQL solo sul DB del branch.
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-c7-phasing -b pipeline-reporting-c7-phasing` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice.

## Review Focus

1. **Risposta in ritardo:** cambiare As of (o Proposal | Project) mentre una lettura del phasing o del Forecast è in volo non deve mostrare i numeri della selezione vecchia: le letture passano da un `createRequestCounter` proprio del tab (Task 3).
2. **Proposta senza cliente o deal mancante:** un'entità il cui `costGridId` non è in `deals`, o un deal con `clientId` null, dà una riga con cliente "—" e nessun POT, non un errore; il filtro Client non la offre (Task 2).
3. **Valuta senza decimali in Original currency:** una riga JPY accanto a righe EUR e GBP dà tre righe Total separate e celle JPY senza decimali (Task 2 per i totali, Task 3 per il formato).
4. **Anno non iniziato:** As of = Today con anno = anno prossimo prende i fine mese dei 12 mesi prima del 1° gennaio, `closedUntil` è null e la nota "No <year> month has passed yet…" è visibile (Task 2, Task 4).
5. **Due progetti dello stesso deal:** in Project restano due righe distinte (chiave `entityId`), entrambe con il cliente del deal d'origine e lo stesso POT (Task 2).

---

### Task 1: `Api.pipelineReporting.phasing` e URL del tab

**Files:**
- Modify: `js/api.js`, ogni `.html` che carica `js/api.js?v=28`, `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`, `pipeline-reporting.html` (solo i `?v=`)

**Interfaces:**
- Produces: `Api.pipelineReporting.phasing(year, asOf, kind)` → `apiFetch('/pipeline-reporting/phasing?year=…&asOf=…&kind=…')` con `encodeURIComponent`; lo stato di `parseReportingUrl`/`resolveReportingState`/`reportingSearch` porta `phk: 'proposal' | 'project'` e `amt: 'eur' | 'orig'`, `tab` accetta `'phasing'`.

- [ ] **Step 1: Test** in `pipeline-reporting-view.test.js`: `parseReportingUrl('?tab=phasing&phk=project&amt=orig')` dà `tab: 'phasing', phk: 'project', amt: 'orig'`; valori sconosciuti di `phk`/`amt` → `'proposal'`/`'eur'`; `reportingSearch` omette `phk=proposal` e `amt=eur` e scrive `tab=phasing&phk=project&amt=orig`; i casi esistenti per `tab=clients`/`snapshots` invariati.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3:** implementare; aggiungere il metodo in `js/api.js` (lettura, nessun `apiSave`); bump `js/api.js` 28→29 in ogni pagina e `pipeline-reporting-view.js` 8→9.
- [ ] **Step 4:** stesso comando più `js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/save-contract-guard.test.js js/lib/pipeline-reporting-page.test.js` → PASS. Un `Api.*` nuovo senza chiamante può far fallire `save-contract-guard` solo per i metodi di scrittura: questo è di lettura.
- [ ] **Step 5:** commit `feat(pipeline-reporting): phasing reading API method and Phasing tab URL state`.

**Docs:** `docs/js/shared-libs.md` (`Api.pipelineReporting.phasing`), `docs/pages/pipeline-reporting.md` (parametri URL `phk`, `amt`).

---

### Task 2: modulo `js/lib/pipeline-phasing.js`

**Files:**
- Create: `js/lib/pipeline-phasing.js`, `js/lib/pipeline-phasing.test.js`

**Interfaces:**
- Consumes: `assignDeals(deals, pots, clientGroups)` di `js/lib/pipeline-clients.js` (ES `import`).
- Produces (ognuno anche come `window.<nome>`):
  - `phasingRows({ reading, deals, pots, clientGroups })` → `Row[]`, `Row = { key, kind, costGridId, entityId, versionId, name, stage, currency, currencyRate, phased, clientId, clientName, potId, months }` (`key` = `entityId`; `versionId` = `entityId` per proposal, null per project; `months` = quello della lettura).
  - `filterRows(rows, { stages = [], clientId = '', potId = '' })`.
  - `stageCounts(rows)` → `{ SIP, Expected, Anticipated, Committed }`.
  - `filterOptions(rows)` → `{ clients: [{ id, name }], pots: [{ id, name }] }`, ordinati per nome, senza null.
  - `phasingTotalsByCurrency(rows, months, mode)` → `[{ currency, count, months: { 'YYYY-MM': n }, total }]`; `mode 'eur'` una riga `EUR` da `amountEur`; `'orig'` una riga per valuta da `amountOriginal`, EUR per prima poi alfabetico.
  - `undatedDeals(rows, deals)` → `[{ costGridId, versionId, name, clientName, stage, feeEur }]` (proposal, `phased === false`), per nome.
  - `forecastWindow(snapshots, { year, asOfIso })` → gli snapshot del Forecast (regola dei Global Constraints), per `asOf` crescente.
  - `forecastSeries({ main, others, asOfIso, year, filters, deals, pots, clientGroups })` → `{ months, main: { label, closedUntil, points }, lines: [{ id, label, points }] }`, `points = [{ month, amountEur }]` sulle righe filtrate; `closedUntil` = ultimo `YYYY-MM` dell'anno interamente prima del mese di `asOfIso`, null se nessuno.
  - `monthBars(rows, months, asOfIso)` → `[{ month, amountEur, past }]`; `monthProposals(rows, month)` → righe con `amountEur` del mese > 0, decrescenti.

- [ ] **Step 1: Test** (dati inline, deal in EUR, GBP e JPY): Canceled scartato; cliente e POT dal deal (POT di cliente vince sul POT di gruppo); Review Focus 2 e 5; `filterRows` con fasi vuote = tutte; `stageCounts` sulle righe filtrate per cliente/POT; `phasingTotalsByCurrency` `eur` (una riga) e `orig` (EUR, GBP, JPY in quest'ordine, Review Focus 3); `undatedDeals` solo `phased: false`; `forecastWindow`: anno in corso (fine mese di gennaio e febbraio, As of 15 marzo → due; uno di aprile escluso), on-request escluso, `phasingRecorded` false escluso, anno non iniziato (As of 2026-12-29, anno 2027 → fine mese da 2026-01-31 a 2026-11-30, Review Focus 4); `closedUntil` = `'2027-02'` per As of `2027-03-15`, null per As of `2026-12-29`; `monthBars` con `past`; `monthProposals` ordinato. **Parità:** su un insieme senza filtro POT `phasingTotalsByCurrency(rows, months, 'eur')` dà gli stessi totali di `phasingTotals` di `js/lib/master-pipelines.js` sulle stesse righe mappate, e `filterRows` per fase e cliente le stesse righe di `filterPhasingRows`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-phasing.test.js` → FAIL.
- [ ] **Step 3:** implementare; nessun `Intl`, nessun formato di importi nel modulo; date confrontate come stringhe ISO `YYYY-MM-DD`/`YYYY-MM`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js js/lib/dates-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): pure phasing rows, totals and forecast series`.

**Docs:** `docs/js/lib.md` (voce `pipeline-phasing.js`).

---

### Task 3: pagina — tab, caricamento, toolbar, tabella, deal senza date

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 1 (`Api.pipelineReporting.phasing`, `state.phk`, `state.amt`), Task 2 (tutte le funzioni via `window.`); `createRequestCounter`, gli snapshot già caricati, `nowDeals`/le letture `deals` e `pots` esistenti.
- Produces: dati `phasing: { cache: {}, loading, error }` con chiave `` `${year}|${asOf}|${kind}` ``, `phFilter: { stages: [], clientId: '', potId: '' }`; metodi `ensurePhasing()`, `retryPhasing()`, `readPhasing(asOf, kind)` (cache + counter); computed `phReading`, `phRows`, `phFiltered`, `phTotals`, `phUndated`, `phNoRecording`; `selectPhasingKind(kind)`, `selectPhasingAmounts(amt)` che scrivono l'URL con `replaceState`.

- [ ] **Step 1: Test:** il test esistente "Phasing aria-disabled / Coming soon" (righe ~24-37) diventa: Phasing selezionabile come Clients, `Coming soon` non più nella pagina; `selectTab('phasing')` cambia tab (righe ~1063, ~1946 aggiornate); `#pr-panel-phasing` con `role="tabpanel"`; toolbar con Proposal | Project, quattro chip senza Canceled, Client, POT, Clear, All in EUR | Original currency, `.pr-ph-reserved`, nota dei valori reali; pulsante del contatore con `v-if` su Proposal e N > 0 e popover chiuso da Esc con focus restituito; tabella con prima colonna `.pr-ph-name`, righe Total per valuta, link con `target="_blank" rel="noopener"`, celle con `:title`; banner con Retry su errore; "This snapshot has no phasing recorded."; Review Focus 1 (una risposta del counter vecchio non scrive `phasing.cache` visibile); nessun `v-html` né `/api/exports` nel pannello.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §3, §5.1, §5.2, §5.4 per la toolbar compatta e la colonna sticky, §5.6); aggiungere `<script type="module" src="js/lib/pipeline-phasing.js?v=1">` prima di `js/pages/pipeline-reporting.js`; bump `js/pages/pipeline-reporting.js` 17→18 e `css/pipeline-reporting.css` 14→15 in ogni riferimento.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js js/lib/page-head-guard.test.js scripts/security-headers-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Phasing tab table, filters and undated deals`.

**Docs:** `docs/pages/pipeline-reporting.md` (tab Phasing: letture, cache, toolbar, tabella, popover, stati).

---

### Task 4: Forecast evolution

**Files:**
- Create: `js/lib/pipeline-forecast-chart.js`, `js/lib/pipeline-forecast-chart.test.js`
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (`forecastWindow`, `forecastSeries`), Task 3 (`readPhasing`, `phFilter`); il ResizeObserver della pagina (`js/pages/pipeline-reporting.js:441-443`).
- Produces: `buildForecastChart({ series, width, height, currencies })` → `{ width, height, xTicks: [{ x, label }], yTicks: [{ y, label }], lines: [{ id, label, path, dashed, kind: 'snapshot' | 'main' }], mainSolidPath, mainDashedPath, points: [{ x, y, title }], note }` (`note` = la copy "No <year> month has passed yet…" quando `closedUntil` è null, altrimenti null; tick Y con `formatMoneyCompact(…, 'EUR', currencies)`); computed `phForecast` nella pagina.

- [ ] **Step 1: Test** del modulo: dodici tick X Jan–Dec; tick Y su `0` e sul massimo arrotondato; una `path` per snapshot (`dashed`), linea principale divisa in `mainSolidPath` fino a `closedUntil` e `mainDashedPath` dopo (Review Focus 4: tutta tratteggiata con `closedUntil` null e `note` valorizzata); senza snapshot solo la principale; `title` dei punti con data della lettura, mese e importo formattato; larghezza 320 e 1200 senza coordinate fuori dal box. Test di pagina: `<svg>` del Forecast con `<title>` per punto (binding di testo), legenda una voce per linea, assente su phone (`v-if="!phone"`), letture del Forecast con lo stesso counter del Task 3.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-forecast-chart.test.js js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §5.3, tablet §5.4 altezza minore); `<script type="module" src="js/lib/pipeline-forecast-chart.js?v=1">`; `?v=` della pagina restano quelli del Task 3.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Forecast evolution chart`.

**Docs:** `docs/pages/pipeline-reporting.md` (Forecast evolution); `docs/js/lib.md` (voce `pipeline-forecast-chart.js`).

---

### Task 5: phone — barre mensili e bottom sheet

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js`

**Interfaces:**
- Consumes: Task 2 (`monthBars`, `monthProposals`), Task 3 (`phFiltered`, `phUndated`, `phFilter`); i bottom sheet esistenti (`.pr-sheet-scrim`, `css/pipeline-reporting.css:693-697`).
- Produces: dato `phSheet: null | 'filters' | 'undated' | { month }`; metodi `openPhSheet(which)`, `closePhSheet()`.

- [ ] **Step 1: Test:** con `phone` la tabella e il grafico non ci sono; menu "Proposal phasing ▾" con Proposal / Project; "Filters" apre il bottom sheet con fasi, Client, POT e valuta; la riga del contatore apre l'elenco; dodici barre con `formatMoneyCompact` e `is-past`; il tocco su un mese apre il sheet con le proposte decrescenti e i link; Esc chiude e il focus torna all'elemento d'origine; copy esatta delle due note; target 44px (`min-height: 44px` sulle barre e sui pulsanti del pannello phone).
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §5.5); casi manuali PRO-64… in `TEST_CASES.md` (tab da URL, parità con Master Data, snapshot con e senza phasing, filtri e valuta, deal senza date, Forecast in anno in corso e non iniziato, tablet, phone) e conteggio nel parse test.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js scripts/doc-paths-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Phasing tab on phones`.

**Docs:** `docs/pages/pipeline-reporting.md` (phone); `handbook/public/manual.md` (Pipeline reporting, Phasing); `handbook/restricted/TEST_CASES.md`.

---

### Task 6: Master Data — uscite phasing nascoste

**Files:**
- Modify: `js/lib/master-pipelines.js`, `master-pipelines.html`, `js/pages/master-pipelines.js`, `js/lib/master-pipelines-target-ui.test.js`, `js/lib/master-pipelines-reporting-link.test.js`, `js/lib/master-pipelines.test.js`, `js/lib/master-data-guard.test.js`, `handbook/restricted/TEST_CASES.md`

**Interfaces:**
- Produces: `export const MD_PHASING_ENTRIES_ENABLED = false` con `window.MD_PHASING_ENTRIES_ENABLED`; proprietà `phasingEntries` del componente, letta dai `v-if`.

- [ ] **Step 1: Test:** `MD_PHASING_ENTRIES_ENABLED === false`; il test "the phasing entries stay" diventa "the phasing entries are behind MD_PHASING_ENTRIES_ENABLED": ogni `go({ … phasing: … })` del menu riga, del menu card e della testata POT, il menu `.mdp-phasing-menu` e i pulsanti `.mdp-phasing-btn` stanno in un elemento con `v-if="phasingEntries"`, insieme al separatore che precede le voci nel menu card; il livello `level === 'phasing'` e l'Export XLS restano; `parseMdpUrl('?year=2026&phasing=proposal')` invariato; il link della testata POT è `'/pipeline-reporting.html?year=' + year + '&tab=phasing'`, quelli dei menu invariati (`master-pipelines-reporting-link.test.js`); sottotitolo "Manage pipeline years and POT targets."; `?v=` 3 e 5.
- [ ] **Step 2:** `npx vitest run js/lib/master-pipelines-target-ui.test.js js/lib/master-pipelines-reporting-link.test.js js/lib/master-pipelines.test.js js/lib/master-data-guard.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §6); bump `js/lib/master-pipelines.js` 2→3 e `js/pages/master-pipelines.js` 4→5; `MD-15` apre la vista phasing da `?year=2026&phasing=proposal` e verifica che menu e testata non hanno voci phasing.
- [ ] **Step 4:** stesso comando più `js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js` → PASS.
- [ ] **Step 5:** commit `feat(master-data): hide the phasing entry points behind MD_PHASING_ENTRIES_ENABLED`.

**Docs:** `docs/pages/config.md` (Pipelines & POTs: interruttore, link della testata con `tab=phasing`, sottotitolo); `handbook/public/manual.md` (Master Data, phasing ora in Pipeline reporting); `handbook/restricted/TEST_CASES.md` (`MD-15`).

---

### Task 7: verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 3-6 che la verifica corregge; PNG in `shots/pipeline-reporting-c7-phasing/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (una branch stack per volta; non toccare quella di un'altra sessione).
- [ ] **Step 2: Dati solo sul DB del branch:** un deal non EUR, un deal senza date, due progetti dello stesso deal; due snapshot on request via `POST /api/pipeline-snapshots` su `http://localhost:8081`, poi sul DB del branch (`psql` sulla porta 5433, mai `pdash-db`) `UPDATE pipeline_snapshots SET kind = 'month_end', as_of = <due fine mese passati>` per farli entrare nel Forecast. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: tab Phasing Proposal con Forecast a tre linee; Original currency; popover dei deal senza date; Project; As of su uno snapshot; phone con le barre e il sheet di un mese; Master Data lista con il menu "⋯" aperto e la testata POT.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con PR-18, PR-23, PR-07a, PR-07b; correggere nei file dei Task 3-6 con i loro test e rifotografare; differenze accettate in `docs/pages/pipeline-reporting.md` con il motivo. Commit `fix(pipeline-reporting): Phasing tab visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: money e valute (totali per valuta, EUR, formati) e `js/api.js`, file condiviso caricato da più pagine; §6.1b.
2. **Esecuzione subagent-driven, implementatori su Sonnet, coordinatore e revisione finale su Opus.** Alternativa scartata: nativa. Perché: sette task, tre indipendenti (1, 2, 6), interfacce fra moduli puri e pagina; §6.1.
3. **Geometria del grafico in un modulo a sé (`js/lib/pipeline-forecast-chart.js`).** Alternativa scartata: dentro `pipeline-phasing.js` o nella pagina. Perché: stesso schema di `pipeline-evolution-chart.js`, testabile senza DOM.
4. **Il tab ha un `createRequestCounter` proprio per phasing e Forecast.** Alternativa scartata: riusare quello di `load()`. Perché: le letture del tab partono a sé e non devono annullare quelle dell'Overview, come `_clientsCounter` del 6a.
5. **Verifica del Forecast con snapshot on request trasformati in `month_end` sul solo DB del branch.** Alternativa scartata: aspettare il primo fine mese. Perché: il primo snapshot di fine mese con phasing è del 2026-12-31; il DB del branch è usa e getta.
6. **Pagina divisa in tre task (tabella; grafico; phone).** Alternativa scartata: un solo task di pagina. Perché: un revisore può respingere il grafico o il phone approvando la tabella.

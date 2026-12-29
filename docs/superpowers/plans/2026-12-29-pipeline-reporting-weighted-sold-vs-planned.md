# Pipeline reporting: Weighted in tutta la pagina e vista "Sold vs planned" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Total / Weighted vale in Phasing, Forecast, Clients (solo il Total), Over the year e drawer Deal history, con i pesi storici; il grafico del Phasing ha la vista Sold vs planned.

**Architecture:**
- Backend: tabella `pipeline_stage_weight_history` (migrazione 044) scritta dal PUT dei pesi; `weightsAt` pura; `weight`/`weights` aggiunti alle risposte di `deal-history`, `phasing`, `year-grid`.
- Frontend: un helper `weighAmount` e i pesi passati come parametro ai moduli puri (`weights` null = Total); la pagina passa i pesi della lettura e disegna note, selettori e la nuova vista.
- Geometria della nuova vista accanto a quella del Forecast, in `js/lib/pipeline-forecast-chart.js`.

**Tech Stack:** Express + PostgreSQL 16 (`node:test`, `test-api.js`), Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-29-pipeline-reporting-weighted-sold-vs-planned-design.md`
**Branch:** `pipeline-reporting-weighted-svp`
**Risk class:** high-risk — migrazione, scrittura su una rotta esistente (`PUT /api/app-settings/stage-weights`), money (importi pesati, `formatMoney`)

**Task indipendenti:** 1 e 3. 2 dopo 1; 4 e 5 dopo 3; 6 dopo 4; 7 dopo 2, 4 e 5; 8 dopo 6 e 7; 9 per ultimo.

**Simboli rimossi o rinominati:** nessuna funzione, rotta o metodo `Api.*`; si rimuove solo il markup `.pr-ph-reserved` (Task 7), con i test che lo citano (`grep -rln 'pr-ph-reserved' js/lib scripts`).

**Tavole:** `docs/superpowers/design/Pipeline-Reporting/boards/PR-18.html` (Phasing, Forecast), `PR-23.html` (Phasing tablet/phone), `PR-15.html`, `PR-16.html`, `PR-17.html`, `PR-22.html` (Clients: By client, No POT, By owner, tablet/phone), `PR-13.html` (Deal history), `PR-19.html` (Snapshots). Nessuna tavola per Sold vs planned: segue lo stile della card Forecast di PR-18. Implementatori e revisori dei Task 7-9 aprono le tavole e riportano il confronto tavola-markup.

## Global Constraints

- **Regola del pesato:** `amount × weights[stage] / 100` per SIP, Expected, Anticipated, Committed; `weights` null → importo reale; pesi `{ sip, expected, anticipated, committed }` interi 0-100. Canceled e Draft esclusi dove lo sono oggi. Totali = somma delle celle pesate; arrotondamento solo in visualizzazione.
- **Pesi di ogni data:** Phasing e Sold vs planned `reading.weights`; linee del Forecast i `weights` di ogni snapshot della lista snapshot; Over the year `yearGrid.weights` (correnti); drawer il `weight` di ogni voce e `current.weight`.
- **Raggiungimento POT:** sempre su Committed + Anticipated reali, in entrambe le letture.
- **Copy (inglese, esatta):** nota pesi "Weighted · SIP <s> · Exp <e> · Ant <a> · Com <c> %"; Forecast "Weights differ between these dates · each line is read with its own weights"; Clients colonna "Weighted", intestazione "POT achievement · C + A · real values"; Over the year "Weighted fee"; tooltip interruttore "Snapshots show both Total and Weighted"; `title` di cella "<pesato> weighted · <reale> real"; selettori "Forecast evolution" | "Sold vs planned", "Cumulative" | "Monthly"; legenda "Proposals", "Projects"; riepilogo "Proposals € X · Projects € Y · Difference € Z"; vuoto "No project phasing in <year>.". In Total la nota "Real values · weighting not applied here yet" non compare più.
- **URL:** `phc=svp` (assente = forecast), `phm=monthly` (assente = cumulative); `reading` come oggi.
- **Sold vs planned:** insiemi indipendenti (tutte le righe proposal con phasing filtrate; tutte le righe project filtrate, cliente/POT/stage dal proposal d'origine), nessun abbinamento; sempre EUR; desktop e tablet, mai sul phone.
- **Denaro:** solo `formatMoney`/`formatMoneyCompact` di `js/lib/money.js`, mai `Intl.NumberFormat`.
- **Testo e dati:** binding di testo e `<title>` SVG, mai `v-html`; nessuno script inline; nessun `alert()`/`confirm()`.
- **Token:** solo `var(--…)`; linee `--chart-phasing` (Proposals) e `--chart-committed` (Projects); classi nuove `.pr-svp-`.
- **Migrazione:** `api/src/db/migrations/044_pipeline_stage_weight_history.sql`, idempotente (`CREATE TABLE IF NOT EXISTS`, seed solo a tabella vuota), dentro `BEGIN`/`COMMIT` come 041.
- **Cache-busting** (valori su `main` a `fa89cbde`): `js/lib/pipeline-reporting-view.js` 9→10; `js/lib/pipeline-phasing.js` 1→2; `js/lib/pipeline-forecast-chart.js` 1→2; `js/lib/pipeline-clients.js` 3→4 (anche l'`import` in `js/lib/pipeline-phasing.js`); `js/lib/pipeline-year-grid.js` 1→2; `js/lib/pipeline-deal-history.js` 3→4; `js/pages/pipeline-reporting.js` 18→19; `css/pipeline-reporting.css` 15→16; un solo bump per file nel branch; ogni riferimento, test inclusi (`js/lib/pipeline-reporting-page.test.js`), allo stesso valore.
- **Esclusi:** actuals; raggiungimento pesato; export; UI dei pesi o della loro storia in Master Data; pesi per deal/POT; rimozione delle viste phasing di Master Data; Sold vs planned sul phone; ogni voce di `docs/BACKLOG.md`.
- **Test:** vitest dal tool PowerShell, solo i file toccati più le guardie indicate; backend `cd api && node --test src/lib/<file>.test.js`; `scripts/run-tests.sh` ai Task 1 e 2 (prima `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD`, entrambi nel rapporto).
- **Edit dei file:** con Edit/Write, mai PowerShell `Set-Content` sui `.html` (BOM).
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; migrazione applicata solo al DB del branch (`scripts/test-branch.sh`, porta 5433) e da `run-tests.sh`; SQL mai su `pdash-db`.
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-weighted-svp -b pipeline-reporting-weighted-svp` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.

## Review Focus

1. **Cambio pesi a metà storia:** un deal con un evento prima e uno dopo un PUT dei pesi mostra nel drawer due pesi diversi; i punti precedenti non cambiano dopo il PUT (Task 1 `weightsAt`, Task 2 SNP-33).
2. **Stage Canceled o Draft in una voce di storia:** `weight` null, il drawer mostra l'importo reale e nessun NaN (Task 2, Task 5).
3. **Snapshot vecchio senza phasing in Weighted:** il messaggio "This snapshot has no phasing recorded." resta e nessuna nota pesi compare (Task 7).
4. **Pesi tutti a 100:** Weighted = Total al centesimo in ogni vista; la nota dei pesi compare comunque (Task 4, Task 5).
5. **Progetto in valuta diversa dal proposal:** in Sold vs planned conta il suo `amountEur`, pesato con lo stage del proposal d'origine (Task 4).

---

### Task 1: storia dei pesi (migrazione, PUT, `weightsAt`)

**Files:**
- Create: `api/src/db/migrations/044_pipeline_stage_weight_history.sql`
- Modify: `api/src/routes/app-settings.js:207-223`, `api/src/lib/pipeline-reporting.js`, `api/src/lib/pipeline-reporting.test.js`, `test-api.js` (`testStageWeights`)

**Interfaces:**
- Produces: tabella `pipeline_stage_weight_history (id UUID PK DEFAULT gen_random_uuid(), sip, expected, anticipated, committed SMALLINT NOT NULL + CHECK di 041, effective_from TIMESTAMPTZ NOT NULL, entered_by UUID REFERENCES users(id) ON DELETE SET NULL)`, indice `(effective_from DESC)`; `weightsAt(history, at)` → `{ sip, expected, anticipated, committed }` (history: `[{ sip, expected, anticipated, committed, effectiveFrom }]`, `effectiveFrom` ISO o `'-infinity'`; `at` ISO; storia vuota → `DEFAULT_WEIGHTS` 1/70/90/100), esportata da `api/src/lib/pipeline-reporting.js`.

- [ ] **Step 1: Test** in `pipeline-reporting.test.js`: `weightsAt` con righe `-infinity` (1/70/90/100) e `2026-06-01T10:00:00Z` (1/60/80/100), non ordinate: `at` `2026-05-31T23:59:59Z` → 70/90; `2026-06-01T10:00:00Z` → 60/80 (confine incluso); `2027-01-01` → 60/80; storia vuota → default. `test-api.js`: **SW-06** dopo un PUT accettato le righe di `pipeline_stage_weight_history` crescono di una e l'ultima ha i pesi inviati; **SW-07** un PUT rifiutato (400 e 409) non aggiunge righe; **SW-08** la tabella ha almeno una riga con `effective_from = '-infinity'`.
- [ ] **Step 2:** `cd api && node --test src/lib/pipeline-reporting.test.js` → FAIL.
- [ ] **Step 3:** migrazione (seed `INSERT … SELECT sip, expected, anticipated, committed, '-infinity' FROM pipeline_stage_weights WHERE NOT EXISTS (SELECT 1 FROM pipeline_stage_weight_history)`, più il seed 1/70/90/100 se `pipeline_stage_weights` è vuota); `weightsAt`; nel `write` del PUT, dopo l'UPDATE, `INSERT INTO pipeline_stage_weight_history (sip, expected, anticipated, committed, effective_from, entered_by) VALUES ($1,$2,$3,$4, NOW(), $5)`.
- [ ] **Step 4:** stesso comando → PASS; poi `scripts/run-tests.sh` → verde (SW-01..SW-08).
- [ ] **Step 5:** commit `feat(pipeline-reporting): stage weight history written on every weights save`.

**Docs:** `handbook/restricted/ARCHITECTURE.md` §6 (tabella), `docs/db/migrations.md` (044), `docs/api/app-settings.md` (il PUT aggiunge una riga di storia), `docs/api/lib.md` (`weightsAt`).

---

### Task 2: pesi nelle risposte di `deal-history`, `phasing`, `year-grid`

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js` (`readDealHistory` `:426`, `readPhasing` `:389`, `readYearGrid` `:335`), `test-api.js` (`testDealHistory`, `testPipelineSnapshots`)

**Interfaces:**
- Consumes: `weightsAt` (Task 1).
- Produces: ogni evento del change log in `deal-history.events` ha `weight` (intero, o null per uno stage fuori dai quattro; stage = `e.stage ?? e.to`); `current.weight` (pesi correnti, null se `current` è null); le voci `snapshot` invariate; `phasing` risponde con `weights` (dello snapshot via `weightsOf`, o `currentWeights` per Today); `year-grid` risponde con `weights` correnti.

- [ ] **Step 1: Test** `test-api.js`: **SNP-33** un deal con un cambio di stage prima e uno dopo un PUT dei pesi: i due eventi hanno il `weight` dello stage con i pesi in vigore al loro `at`, e rileggendo dopo un secondo PUT non cambiano; i pesi iniziali vengono ripristinati alla fine; **SNP-34** `phasing?asOf=today` ha `weights` uguale a `GET /api/app-settings/stage-weights` (senza `version`), e `asOf=<snapshotId>` ha i pesi di quello snapshot; **SNP-35** `year-grid` ha `weights` correnti.
- [ ] **Step 2:** `scripts/run-tests.sh` → FAIL su SNP-33..35.
- [ ] **Step 3:** una sola query della storia per richiesta (`SELECT … FROM pipeline_stage_weight_history`), mappata a `effectiveFrom` ISO (`'-infinity'` letto come stringa).
- [ ] **Step 4:** `scripts/run-tests.sh` → verde.
- [ ] **Step 5:** commit `feat(pipeline-reporting): weights in the deal history, phasing and year grid answers`.

**Docs:** `docs/api/pipeline-snapshots.md` (campi `weight`, `current.weight`, `weights`), `handbook/restricted/ARCHITECTURE.md` §5 se descrive i campi.

---

### Task 3: `weighAmount`, nota dei pesi, URL `phc`/`phm`

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`, `pipeline-reporting.html` (solo `?v=`), `js/lib/pipeline-reporting-page.test.js` (solo `?v=`)

**Interfaces:**
- Produces (anche `window.*`): `weighAmount(amount, stage, weights)` → number; `weightsNoteText(weights)` → `'Weighted · SIP 1 · Exp 70 · Ant 90 · Com 100 %'`; `parseReportingUrl`/`resolveReportingState`/`reportingSearch` portano `phc: 'forecast' | 'svp'` e `phm: 'cumulative' | 'monthly'`.

- [ ] **Step 1: Test:** `weighAmount(100000, 'Anticipated', { sip: 1, expected: 70, anticipated: 90, committed: 100 })` = 90000; `weights` null → 100000; uno stage fuori dai quattro (es. `'Canceled'`) → `amount` invariato; `weightsNoteText` con i pesi sopra dà la copy esatta; `parseReportingUrl('?tab=phasing&phc=svp&phm=monthly')` → `phc: 'svp', phm: 'monthly'`; valori sconosciuti → default; `reportingSearch` omette i default.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline-reporting-view.js` 9→10.
- [ ] **Step 4:** stesso comando più `js/lib/pipeline-reporting-page.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): weighAmount, weights note and Sold vs planned URL state`.

**Docs:** `docs/js/lib.md` (voce `pipeline-reporting-view.js`), `docs/pages/pipeline-reporting.md` (parametri `phc`, `phm`).

---

### Task 4: `pipeline-phasing.js` pesato e `soldVsPlannedSeries`

**Files:**
- Modify: `js/lib/pipeline-phasing.js`, `js/lib/pipeline-phasing.test.js`

**Interfaces:**
- Consumes: `weighAmount` (Task 3, ES `import` da `./pipeline-reporting-view.js?v=10`).
- Produces: parametro finale opzionale `weights = null` in `phasingTotalsByCurrency(rows, months, mode, weights)`, `monthBars(rows, months, asOfIso, weights)`, `monthProposals(rows, month, weights)`; `forecastSeries({ …, weights, lineWeights })` dove `weights` pesa la linea As of e `lineWeights` è `{ [snapshotId]: weights }`, più `weightsDiffer: boolean`; `phasingCell(row, month, mode, weights)` → `{ amount, real }` (per tabella e `title`); `soldVsPlannedSeries({ proposalRows, projectRows, months, weights, mode })` → `{ months: [{ month, proposals, projects, proposalsMonth, projectsMonth, difference }], totals: { proposals, projects, difference } }` (EUR da `amountEur`; `mode 'cumulative'` → `proposals`/`projects` cumulati, `'monthly'` → uguali ai valori del mese; `difference = projects − proposals` sulla stessa base del punto).

- [ ] **Step 1: Test:** con pesi 1/70/90/100: totali e barre pesati per stage e Total invariato con `weights` null; Original currency pesata per valuta; `forecastSeries` con due snapshot dai pesi diversi → ogni linea pesata con i suoi, `weightsDiffer` true, false con pesi uguali; `soldVsPlannedSeries`: un proposal SIP senza progetto entra solo in Proposals; un progetto il cui proposal è Committed entra in Projects pesato al 100%; Review Focus 4 (pesi 100 → uguale a Total) e 5 (progetto USD usa `amountEur`); cumulative vs monthly su tre mesi; `projectRows` vuoto → `projects` 0 ovunque.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-phasing.test.js` → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline-phasing.js` 1→2 e l'import di `pipeline-clients.js` a `?v=4`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): weighted phasing figures and the Sold vs planned series`.

**Docs:** `docs/js/lib.md` (voce `pipeline-phasing.js`).

---

### Task 5: Clients, Over the year e drawer pesati (moduli)

**Files:**
- Modify: `js/lib/pipeline-clients.js`, `js/lib/pipeline-year-grid.js`, `js/lib/pipeline-deal-history.js` e i loro `.test.js`

**Interfaces:**
- Consumes: `weighAmount` (Task 3).
- Produces: `clientsByPot({ …, weights = null })`, `potDetails({ …, weights = null })`, `clientsByOwner({ …, weights = null })`: con `weights` ogni oggetto con `total`/`totalText` ha `weighted`/`weightedText` (somma pesata), `committed`/`anticipated`/`achievementPct` invariati; `yearGridRows(grid, { …, weights = null })`: ogni riga ha `feeShown` e `feeTitle` (`"<pesato> weighted · <reale> real"` con pesi, la fee reale senza); `buildDealHistory(answer, { todayIso, currencies, weighted = false })`: con `weighted` tessera Fee, punti di Fee over time e fee della timeline sono `fee × weight / 100` (voce con `weight` null → reale), `title` con l'importo reale; il commento `:3` riscritto.

- [ ] **Step 1: Test:** Clients con pesi: `weighted` = somma pesata, `achievementPct` identico a `weights` null; owner idem; Over the year: `feeShown` pesato con lo stage attuale e `title` con entrambi; drawer: due voci con `weight` 70 e 60 pesano diversamente, voce con `weight` null resta reale (Review Focus 2); `weighted` false = output di oggi.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-clients.test.js js/lib/pipeline-year-grid.test.js js/lib/pipeline-deal-history.test.js` → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline-clients.js` 3→4, `pipeline-year-grid.js` 1→2, `pipeline-deal-history.js` 3→4.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): weighted totals for Clients, the year grid and the deal history`.

**Docs:** `docs/js/lib.md` (voci dei tre moduli).

---

### Task 6: geometria di Sold vs planned

**Files:**
- Modify: `js/lib/pipeline-forecast-chart.js`, `js/lib/pipeline-forecast-chart.test.js`

**Interfaces:**
- Consumes: l'output di `soldVsPlannedSeries` (Task 4).
- Produces: `buildSoldPlannedChart({ series, width, height, currencies, asOfMonth })` → `{ box, yTicks, xLabels, lines: [{ key: 'proposals'|'projects', d }], months: [{ month, x, w, past, ariaLabel, title }] }`, stessa scatola e margini di `buildForecastChart` (`forecastBox`); `ariaLabel` `"<Mon YYYY> · Proposals € … · Projects € … · Difference € …"` con `formatMoney` EUR arrotondato.

- [ ] **Step 1: Test:** scala Y su max(proposals, projects); due path; `past` per i mesi prima di `asOfMonth`; `ariaLabel` esatto per un mese; larghezza sotto 480px con il margine sinistro di `forecastBox`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-forecast-chart.test.js` → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline-forecast-chart.js` 1→2.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Sold vs planned chart geometry`.

**Docs:** `docs/js/lib.md` (voce `pipeline-forecast-chart.js`).

---

### Task 7: pagina — Weighted in Phasing, Forecast, Clients, Over the year, drawer, Snapshots

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (campi delle risposte), Task 3, 4, 5.
- Produces: computed `readingWeights` (`state.reading === 'weighted' ? <pesi della lettura del tab> : null`) passato ai moduli; `.pr-ph-reserved` rimosso; nota pesi in Phasing e Clients; interruttore `disabled` con `title` sul tab Snapshots.

- [ ] **Step 1: Test** in `pipeline-reporting-page.test.js` (stile dei test esistenti): in Weighted la tabella del Phasing mostra l'importo pesato e il `title` con entrambi; la nota "Real values…" non c'è e c'è la nota pesi, nel Phasing e in Clients; in Total nessuna delle due note; Clients ha la colonna "Weighted" e l'intestazione "POT achievement · C + A · real values"; Over the year intitola "Weighted fee"; con `state.tab === 'snapshots'` i due pulsanti sono `disabled` con il `title` esatto e `state.reading` non cambia; Review Focus 3; `.pr-ph-reserved` assente.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare; i pesi delle linee del Forecast dalla lista snapshot; nota "Weights differ…" sotto il grafico quando `weightsDiffer`; bump `pipeline-reporting.js` 18→19 e `pipeline-reporting.css` 15→16.
- [ ] **Step 4:** stesso comando più `js/lib/nav-shell-guard.test.js js/lib/page-head-guard.test.js scripts/security-headers-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Total / Weighted across Phasing, Clients, Over the year and the deal history`.

**Docs:** `docs/pages/pipeline-reporting.md` (Phasing, Clients, Movements over the year — riscrivere "independent of … Total / Weighted" —, drawer, Snapshots), `handbook/restricted/TEST_CASES.md` (casi nuovi PRO-72… e PRO esistenti che dicono "Real values"), `handbook/public/manual.md` (Total / Weighted nei tab).

---

### Task 8: pagina — vista Sold vs planned

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 3 (`phc`, `phm`), Task 4 (`soldVsPlannedSeries`), Task 6 (`buildSoldPlannedChart`), `readPhasing(asOf, kind)` e `_phasingCounter` esistenti.
- Produces: `selectPhasingChart(phc)`, `selectSvpMode(phm)` (stato, `replaceState`); computed `svpSeries`, `svpChart`; lettura del tipo mancante all'apertura.

- [ ] **Step 1: Test:** `?tab=phasing&phc=svp&phm=monthly` apre la vista in Monthly; aprire Sold vs planned con solo `proposal` in cache chiede `kind=project` una volta; una risposta tardiva della selezione precedente non sostituisce le linee; lettura fallita → banner con Retry nella card, Forecast intatto; nessuna riga project → "No project phasing in <year>."; riepilogo con la copy esatta; con `phone` nessuna delle due viste.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (stessa card, `ResizeObserver` già usato dal Forecast, aree mese con `tabindex="0"`, `<title>` e `aria-label`); nessun nuovo bump (già fatti al Task 7).
- [ ] **Step 4:** stesso comando più `js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Sold vs planned view in the Phasing chart`.

**Docs:** `docs/pages/pipeline-reporting.md` (Sold vs planned), `handbook/restricted/TEST_CASES.md` (casi Sold vs planned), `handbook/public/manual.md`, `docs/prd/pipeline.md` §4.10.

---

### Task 9: verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 7-8 che la verifica corregge; PNG in `shots/pipeline-reporting-weighted-svp/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree; applicare la migrazione 044 al DB del branch (`psql` porta 5433, `-v ON_ERROR_STOP=1`), mai `pdash-db`.
- [ ] **Step 2: Dati solo sul DB del branch:** un PUT dei pesi via `http://localhost:8081` fra due cambi di stage di un deal; un proposal SIP senza progetto e uno Committed con progetto; uno snapshot on request. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: Phasing in Total e Weighted; Forecast in Weighted; Sold vs planned Cumulative e Monthly; Clients in Weighted; Over the year in Weighted; drawer in Weighted; tab Snapshots con l'interruttore disabilitato; phone del Phasing in Weighted.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con le tavole dell'intestazione; correggere nei file dei Task 7-8 con i loro test e rifotografare; differenze accettate in `docs/pages/pipeline-reporting.md` con il motivo. Commit `fix(pipeline-reporting): weighted views and Sold vs planned visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: migrazione, scrittura su rotta esistente e importi; §6.1b.
2. **Esecuzione subagent-driven, implementatori su Sonnet, coordinatore e revisione finale su Opus.** Alternativa scartata: nativa. Perché: nove task, backend e frontend, interfacce fra moduli puri e pagina; §6.1.
3. **Backend diviso in due task (storia dei pesi; campi nelle risposte).** Alternativa scartata: un solo task. Perché: un revisore può respingere i campi delle risposte approvando la storia.
4. **`weighAmount` in `pipeline-reporting-view.js`.** Alternativa scartata: un modulo nuovo. Perché: lì vivono già i calcoli del pesato dell'Overview; nessun file in più da caricare.
5. **`buildSoldPlannedChart` in `pipeline-forecast-chart.js`.** Alternativa scartata: un modulo a sé. Perché: stessa scatola e margini del Forecast, già condivisi da `forecastBox`.
6. **Un solo bump per file nel branch, fatto dal primo task che lo tocca.** Alternativa scartata: un bump per task. Perché: regola di cache-busting del progetto; più bump nello stesso branch non servono.
7. **PRD aggiornato nel Task 8 invece che a Gate 5.** Alternativa scartata: lasciarlo a `/sync-docs`. Perché: "docs in the tasks"; il Task 8 chiude il comportamento visibile.

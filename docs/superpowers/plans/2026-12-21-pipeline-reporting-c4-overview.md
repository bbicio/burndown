# Pipeline reporting, ciclo 4: shell della pagina e Overview — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** una pagina `pipeline-reporting.html`, riservata ad admin e sysadmin, che per un anno di pipeline e una data "as of" mostra l'Overview (Compare with, tessere, barra per fase, Movimenti con riconciliazione), raggiungibile da una voce di menu dopo Planning.

**Architecture:**
- Tre moduli puri in `js/lib/`, testati con vitest: `pipeline-movements.js` (classificazione), `pipeline-reporting-view.js` (URL, Compare, pill dell'anno, modello di tessere e barra) e `formatMoneyCompact` in `money.js`.
- La pagina Vue (`js/pages/pipeline-reporting.js`) legge le rotte del ciclo 2 tramite `Api.pipelineReporting` e rende i modelli dei moduli; nessuna modifica al backend.
- `js/nav.js` guadagna un campo `roles` facoltativo sulle voci principali.

**Tech Stack:** Vue 3 da CDN, ES module in `js/lib/`, vitest + jsdom; nessuna dipendenza nuova, nessun CDN nuovo.

**Spec:** `docs/superpowers/specs/2026-12-21-pipeline-reporting-c4-overview-design.md`
**Branch:** `pipeline-reporting-c4-overview`
**Risk class:** high-risk — money (`formatMoneyCompact` in `js/lib/money.js`), file condivisi caricati da più pagine (`js/nav.js`, `js/lib/icons.js`, `js/api.js`, `js/lib/money.js`), permessi (voce di menu filtrata per ruolo)

**Task indipendenti:** sì per i Task 1-5 (moduli e file diversi, nessuna interfaccia in comune). Il Task 6 usa i Task 1, 3 e 5; il Task 7 usa i Task 2, 4 e 6; il Task 8 viene per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole** (da passare a ogni implementatore e revisore, con la richiesta di un confronto tavola-markup): `docs/superpowers/design/Pipeline-Reporting/boards/` PR-01, PR-09, PR-10, PR-11, PR-12a, PR-12b, PR-21, PR-25a…PR-25e, PR-25g; sorgenti `source/PipelineReporting.dc.html`, `source/PipelineReportingNav.dc.html`, `source/PipelineReportingResponsive.dc.html`; note in `boards/index.html` e `source/Section - Pipeline Reporting.dc.html`.

## Global Constraints

- **Accesso:** pagina, voce di menu e dati solo per `admin` e `sysadmin`; un `user` vede la navigazione di prima e viene rimandato da `/pipeline-reporting.html` a `/pipeline.html`.
- **Backend:** nessun file sotto `api/` cambia; nessuna migrazione.
- **Pesi mai sul singolo deal:** i Movimenti mostrano solo `feeEur` reali.
- **Testo:** inglese; l'etichetta di uno snapshot solo con binding di testo (`{{ }}`), mai `v-html`; nessun `alert()`/`confirm()` nativo.
- **Money:** ogni importo con `formatMoney` / `formatMoneyCompact` di `js/lib/money.js` e il codice `'EUR'`; nessun `Intl.NumberFormat` fuori da `money.js`. Coverage: `toLocaleString(currencyInfo('EUR', currencies).locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + 'x'` → "1,33x".
- **Date:** `formatDayText(iso)` di `js/lib/dates.js` ("Nov 30, 2026"); la forma breve delle variazioni ("vs Nov 30") è la stessa senza ", YYYY".
- **Pagina:** shell `#app-shell` / `#nav-container` / `#app-main`, testata `.ph`, `v-cloak`, `js/sidebar-state.js` bloccante nell'`<head>`, `js/lib/icons.js` prima di `nav.js`, nessuno script inline né `on…=`, ogni `<script>` classico `defer`, le CDN con versione esatta + `integrity` + `crossorigin` copiati da `profile-jobs.html`.
- **Cache-busting:** chi modifica un file versionato porta ogni suo `?v=N` nel repo allo stesso nuovo `N` (`grep -rn '<file>?v=' --include=*.html .`).
- **Token:** solo `var(--…)` in CSS e JS; colori di fase `--pipeline-<stage>-bg/-color`.
- **vitest su questo host:** dal tool PowerShell (o da un path `C:/…`), mai dal cwd `c:/…` di Git Bash.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; la verifica visiva usa `scripts/test-branch.sh` (porte 8081/3001).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-c4-overview -b pipeline-reporting-c4-overview` dal checkout principale su `main` (PROCESS.md §6.1b), poi `.env` copiato da main e `npm ci` nella radice. Durante i task si lanciano solo i file di test toccati (§6.2).

## Review Focus

1. **Snapshot su richiesta preso oggi con As of = Today:** è un candidato di Compare (precede il "now" della lettura live) e, senza fine mese, diventa il predefinito; mai escluso perché ha la stessa data di oggi (Task 3).
2. **Proposta con versione di riferimento cambiata fra le due date** (nuova versione, stesso `costGridId`): un solo deal, nella riga della sua fase, mai un Removed più un New (Task 2).
3. **Importi con centesimi su molti deal:** Σ righe = total(As of) − total(Compare) al centesimo, anche con valori come 0,1 + 0,2; il totale della riconciliazione è quello della funzione, non una somma rifatta nel template (Task 2).
4. **Selezioni rapide** (cambio di anno o As of prima che arrivino le risposte): la vista mostra i dati dell'ultima selezione, mai quelli di una precedente arrivati dopo (Task 6, test sul contatore di richiesta).
5. **Valori dell'URL ostili o sbagliati** (`year=abc`, `asOf=<script>`, `compare` uguale ad `asOf`, `reading=WEIGHTED`): ripiego sul predefinito, nessun valore riflesso nel DOM senza binding di testo (Task 3, Task 6).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `formatMoneyCompact` in `js/lib/money.js`

**Files:**
- Modify: `js/lib/money.js`, `js/lib/money.test.js`, ogni `.html` con `js/lib/money.js?v=` (bump)

**Interfaces:**
- Produces: `formatMoneyCompact(amount: number, code: string, currencies: Array) -> string`, esportata e con il bridge `window.formatMoneyCompact`.

- [ ] **Step 1: Test** in `money.test.js`, `describe('formatMoneyCompact')`, con la lista `C` del file:
  - `formatMoneyCompact(12000000, 'EUR', C)` → `'€ 12,0M'`; `2400000` → `'€ 2,4M'`; `15949999` → `'€ 15,9M'`; `1000000` → `'€ 1,0M'`.
  - `850000` → `'€ 850K'`; `999499` → `'€ 999K'`; `999500` → `'€ 1,0M'` (l'arrotondamento non produce "1000K").
  - sotto mille: `650` → `formatMoney(650, 'EUR', C, { rounded: true })`.
  - negativo: `-180000` → `'€ -180K'` come resa `Intl` del segno (il chiamante mette il proprio segno su `Math.abs`).
  - `USD` → `'$ 2.4M'` (locale en-US); non numerico → `'€ 0'`.
- [ ] **Step 2:** `npx vitest run js/lib/money.test.js` → FAIL (`formatMoneyCompact is not a function`).
- [ ] **Step 3: Implementare** con `numberFormat(info.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })` sui milioni e `{ maximumFractionDigits: 0 }` sulle migliaia, simbolo come `formatMoney`; soglia del milione sul valore già arrotondato a migliaia.
- [ ] **Step 4:** stesso comando → PASS; `npx vitest run js/lib/money-guard.test.js js/lib/foundations-guard.test.js` → PASS.
- [ ] **Step 5:** bump di ogni `js/lib/money.js?v=N` allo stesso `N+1`; commit `feat(money): formatMoneyCompact for compact EUR amounts`.

**Docs:** `docs/js/lib.md` (`money.js`: `formatMoneyCompact`, M con un decimale, K sotto il milione, importo pieno sotto mille).

---

### Task 2: `js/lib/pipeline-movements.js`

**Files:**
- Create: `js/lib/pipeline-movements.js`, `js/lib/pipeline-movements.test.js`

**Interfaces:**
- Consumes: righe di `GET /api/pipeline-reporting/deals` (`{ costGridId, versionId, proposalName, versionLabel, stage, clientName, currency, feeOriginal, feeEur, … }`).
- Produces:
  - `MOVEMENT_ROWS`: `[{ key, label, hint }]` in quest'ordine — `lost` "Lost" "Moved to Canceled"; `won` "Won" "Reached Committed"; `new` "New" "Entered the totals: created, left Draft or Canceled, or moved from another year"; `advanced` "Advanced" "Moved to a later stage"; `movedBack` "Moved back" "Moved to an earlier stage"; `valueChanged` "Value changed" "Same stage, different EUR amount (fee or exchange rate)"; `removed` "Removed" "Deleted, moved back to Draft, or moved to another pipeline year".
  - `classifyMovements(compareDeals, asOfDeals) -> { rows: [{ key, label, hint, count, delta, deals: [{ costGridId, versionId, proposalName, clientName, fromStage, toStage, delta, note }] }], total }` — regole di Spec §4; `fromStage`/`toStage` `null` se assente; `versionId` di As of, altrimenti di Compare; `note` `'exchange rate only'` o `null`; deal per `Math.abs(delta)` decrescente, poi `proposalName`.
  - bridge `window.classifyMovements`, `window.MOVEMENT_ROWS`.

- [ ] **Step 1: Test** (helper `deal(id, stage, feeEur, extra)`):
  - una prova per riga: Expected 100 → Canceled = `lost` −100; Anticipated 100 → Committed 120 = `won` +20; assente → SIP 50 = `new` +50; SIP 10 → Expected 15 = `advanced` +5; Committed 100 → Anticipated 90 = `movedBack` −10; Expected 100 → Expected 110 = `valueChanged` +10; Expected 100 → assente = `removed` −100.
  - cambio di fase a fee invariato: SIP 10 → Expected 10 = `advanced`, `count` 1, `delta` 0; Anticipated 100 → Committed 100 = `won`, `delta` 0; Expected 100 → Expected 100 = nessuna riga.
  - Won alla lettera: assente → Committed 70 = `won` +70; Canceled 40 → Committed 40 = `won` +40.
  - Canceled 40 → Expected 40 = `new` +40; Canceled → Canceled, Canceled → assente, assente → Canceled = nessuna riga.
  - `costGridId` uguale con `versionId` diverso: un solo deal in `valueChanged`, `versionId` quello di As of.
  - nota: Expected USD `feeOriginal` 1000 / `feeEur` 900 → Expected USD `feeOriginal` 1000 / `feeEur` 910 = `valueChanged` +10 con `note: 'exchange rate only'`; `feeOriginal` 1100 → `note: null`.
  - `rows.length === 7` sempre, chiavi nell'ordine di `MOVEMENT_ROWS`, `count` 0 e `delta` 0 sulle righe vuote.
  - **riconciliazione su dati generati:** 200 iterazioni con un PRNG a seme fisso (es. mulberry32), 30 `costGridId` con fase casuale fra le cinque o assente e `feeEur` con centesimi; `total` e la somma dei `delta` delle righe sono uguali, e uguali al centesimo a `sum(asOf) − sum(compare)` sulle quattro fasi aperte, con le somme arrotondate a ogni addizione come `aggregateDeals` (`api/src/lib/pipeline-reporting.js`).
  - `0.1 + 0.2`: Expected 0.1 e SIP 0.2 nuovi → `total === 0.3`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-movements.test.js` → FAIL (modulo mancante).
- [ ] **Step 3: Implementare.** `cents = v => Math.round(v * 100) / 100`; contributo = `feeEur` per SIP/Expected/Anticipated/Committed, 0 altrimenti; rango SIP 0 < Expected 1 < Anticipated 2 < Committed 3; regole nell'ordine della tabella di Spec §4.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): movement classification`.

**Docs:** `docs/js/lib.md` (`pipeline-movements.js`: righe, priorità, contributo, riconciliazione al centesimo).

---

### Task 3: `js/lib/pipeline-reporting-view.js` — URL, Compare, pill dell'anno

**Files:**
- Create: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`

**Interfaces:**
- Consumes: elementi di `GET /api/pipeline-snapshots` (`{ id, asOf, kind, label, takenAt, … }`), di `GET /api/pipeline-years` (`{ year, active, offers }`); `resolvePipelineYear` da `./pipeline-year.js` (import ES).
- Produces:
  - `parseReportingUrl(search: string) -> { year: number|null, asOf: string|null, compare: string|null, reading: string|null, tab: string|null }` (valori grezzi, `year` intero solo se `/^\d{4}$/`).
  - `resolveReportingState({ url, years: number[], snapshots, storedYear, currentYear }) -> { year, asOf: 'today'|id, compare: id|null, reading: 'total'|'weighted', tab: 'overview' }`.
  - `reportingSearch(state, snapshots) -> string` — `?year=Y` più i soli parametri diversi dal predefinito (`asOf` ≠ `today`, `compare` ≠ `defaultCompare`, `reading` ≠ `total`).
  - `compareCandidates(snapshots, asOf: 'today'|id) -> snapshot[]` — precedenti al punto As of per (`asOf`, `takenAt`), dal più recente; con `'today'` tutti.
  - `defaultCompare(snapshots, asOf) -> id|null` — Spec §3.
  - `yearPill(py, currentYear) -> 'Hidden'|'Closed'|'Current'` — `active === false` → `Hidden`; altrimenti `year < currentYear` → `Closed`; altrimenti `Current` (tavola PR-12b; "Hidden" è la parola di Master Data per `active = false`).
  - `offersLabel(py) -> string` — `'1 offer'`, `'N offers'`, `''` senza numero (come `js/pages/pipeline.js`).
  - bridge `window.*` di ognuna.

- [ ] **Step 1: Test:**
  - `parseReportingUrl('?year=2027&asOf=abc&compare=def&reading=weighted&tab=overview')` → i valori; `?year=abc` → `year: null`.
  - `resolveReportingState`: anno dell'URL non disponibile → `storedYear`, poi `currentYear`, poi `years[0]`; `asOf` sconosciuto o `'<script>'` → `'today'`; `compare` sconosciuto, uguale ad `asOf` o successivo → `defaultCompare`; `reading: 'WEIGHTED'` → `'total'`; `tab: 'clients'` → `'overview'`.
  - `compareCandidates`: con `asOf` = id di uno snapshot del 2026-10-31, esclusi gli snapshot del 2026-10-31 presi dopo di lui e tutti quelli successivi; con `'today'` incluso uno snapshot `on_request` con data di oggi.
  - `defaultCompare`: fine mese 2026-11-30 e on request 2026-12-10, As of today → l'id del 2026-11-30; solo on request 2026-12-21, As of today → quell'id; nessun candidato → `null`; As of = fine mese 2026-11-30 con fine mese 2026-10-31 → 2026-10-31.
  - `reportingSearch`: stato tutto predefinito → `'?year=2027'`; `reading: 'weighted'` → `'?year=2027&reading=weighted'`.
  - `yearPill`: `{ year: 2028, active: false }` → `Hidden`; `{ year: 2025, active: true }`, 2026 → `Closed`; `{ year: 2026, active: true }`, 2026 → `Current`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3: Implementare** nel modulo; il confronto fra snapshot usa le stringhe ISO di `asOf` e `takenAt`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): URL state, compare default and year pill`.

**Docs:** `docs/js/lib.md` (`pipeline-reporting-view.js`: parte URL/Compare/pill).

---

### Task 4: `js/lib/pipeline-reporting-view.js` — modello di tessere e barra

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`

**Interfaces:**
- Consumes: due risposte di `GET /api/pipeline-reporting/reading` (`now`, `then` o `null`); `formatMoney`, `formatMoneyCompact`, `currencyInfo` da `./money.js`, `formatDayText` da `./dates.js` (import ES).
- Produces:
  - `buildTiles({ now, then, reading: 'total'|'weighted', currencies }) -> { tiles: Tile[], weightsNote: string|null }`, `Tile = { key: 'target'|'committed'|'amount'|'coverage'|'gap', label, value, sub, link: { text, href }|null, change: { text, arrow: '▲'|'▼'|null, tone: 'good'|'bad'|'neutral' }|null, over: boolean, note: string|null }`.
  - `buildStageBar(now, reading) -> { empty: boolean, scale, achievement: string|null, segments: [{ stage, count, value, pct, legend }], gap: { value, pct }|null, target: { label, pct }|null, ariaLabel }` — segmenti nell'ordine Committed, Anticipated, Expected, SIP.

- [ ] **Step 1: Test** con i dati del brief (Pipeline 2027, target 12.000.000; fasi C 6/2.400.000, A 9/3.000.000, E 14/4.500.000, SIP 22/6.000.000; pesi 1/70/90/100; Compare Nov 30 con Total 15.500.000, Weighted 8.112.050, Committed 2.140.000, coverage 1,30, stesso target) e `C` EUR it-IT:
  - Total: target `value '€ 12.000.000'`, `sub 'In force since Sep 30, 2026'`, `change.text 'No change vs Nov 30'`, `tone 'neutral'`; committed `sub '20% of target · 6 deals'`, `change.text '+ € 260.000 vs Nov 30'`, `arrow '▲'`, `tone 'good'`; amount `label 'Total amount'`, `sub '51 deals in four stages'`, `'+ € 400.000 vs Nov 30'`; coverage `value '1,33x'`, `sub 'Total amount / target · always on total'`, `change.text '+0,03x vs Nov 30'`; gap `label 'Over target · total'`, `value '+ € 3.900.000'`, `sub '33% above target'`, `over: true`, `change '+ € 400.000 vs Nov 30'` `tone 'good'`.
  - Weighted: amount `label 'Weighted amount'`, `value '€ 8.310.000'`, `sub 'Weights 1 · 70 · 90 · 100 %'`, `'+ € 197.950 vs Nov 30'`; gap `label 'To be identified · weighted'`, `value '€ 3.690.000'`, `sub '31% of target still to find'`, `change '− € 197.950 vs Nov 30'`, `arrow '▼'`, `tone 'good'`.
  - `then: null` → ogni `change` `null`.
  - senza target (`now.target null`): target `value 'No target set'`, `link { text: 'Set it in Master Data', href: '/master-pipelines.html' }`; committed `sub '6 deals'`; coverage e gap `value '—'`, `change null`.
  - target cambiato (then 11.000.000, now 12.000.000 dal 2026-09-30): gap `note 'Target changed € 11,0M → € 12,0M on Sep 30, 2026: part of this change is the target, not the deals'`; target `change '+ € 1.000.000 vs …'` `tone 'neutral'`.
  - target solo ad As of: gap `note 'Target set on <data>'`, `change null` su target, committed-% resta, coverage e gap senza `change`.
  - pesi diversi (then SIP 5): `weightsNote` non nullo in Weighted (`'Weights differ between these dates · each date is read with its own weights: Nov 30 5 · 70 · 90 · 100 %, Dec 17 1 · 70 · 90 · 100 %'`), `null` in Total.
  - `buildStageBar(now, 'total')`: `scale === 15.900.000 × 1.04`, `achievement '133%'`, `gap null`, `target.label 'Target € 12,0M'`; `'weighted'`: `scale === 12.000.000 × 1.04`, segmento Anticipated `value 2.700.000` e `legend '(€ 3.000.000 × 90%)'`, `gap.value 3.690.000`; senza target `target null`, `gap null`, `scale` = importo × 1.04; zero deal → `empty: true`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL sui nuovi test.
- [ ] **Step 3: Implementare.** Variazioni con il segno davanti (`'+ '` / `'− '`, U+2212) su `formatMoney(Math.abs(d), 'EUR', currencies, { rounded: true })`, `'No change vs …'` a 0; il verso favorevole del gap è la diminuzione di (target − importo mostrato); percentuali intere con `Math.round`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): tile and stage bar models`.

**Docs:** `docs/js/lib.md` (`pipeline-reporting-view.js`: `buildTiles`, `buildStageBar`).

---

### Task 5: Voce di menu, icona, metodi `Api`

**Files:**
- Modify: `js/nav.js` (`NAV_MAIN`, `buildNavHtml`), `js/lib/icons.js`, `js/api.js`, `js/lib/nav-model.test.js`, `js/lib/icons.test.js` se elenca le icone, ogni `.html` con `js/nav.js?v=`, `js/lib/icons.js?v=`, `js/api.js?v=` (bump)

**Interfaces:**
- Produces: voce `{ id: 'pipelinereporting', label: 'Pipeline reporting', href: '/pipeline-reporting.html', icon: 'reporting', roles: ['admin', 'sysadmin'] }`; icona `reporting` (`<path d="M2 13.5h12M2.5 11l3.2-3.4 2.6 2L13.5 4M10.5 4h3v3" stroke="currentColor" …/>` nello stile delle altre); `Api.pipelineReporting.snapshots(year)` → `GET /pipeline-snapshots?year=`, `.reading(year, asOf)` → `GET /pipeline-reporting/reading?year=&asOf=`, `.deals(year, asOf)` → `GET /pipeline-reporting/deals?year=&asOf=` (parametri con `encodeURIComponent`).

- [ ] **Step 1: Test** in `nav-model.test.js`: `user` → `labels` `['Pipeline', 'Portfolio', 'Planning']` (test esistente, invariato); `admin` e `sysadmin` → le prime quattro etichette sono `['Pipeline', 'Portfolio', 'Planning', 'Pipeline reporting']`; con `tab = 'pipelinereporting'` la voce ha `aria-current="page"`; `'reporting'` aggiunta alla lista di "defines every icon the navigation uses". Un test di sorgente su `js/api.js`: i tre metodi esistono e usano solo `apiFetch` senza `method`.
- [ ] **Step 2:** `npx vitest run js/lib/nav-model.test.js` → FAIL.
- [ ] **Step 3: Implementare:** filtro `NAV_MAIN.filter(it => !it.roles || it.roles.includes(user.role))`; icona; metodi.
- [ ] **Step 4:** `npx vitest run js/lib/nav-model.test.js js/lib/icons.test.js js/lib/nav-layout-guard.test.js js/lib/nav-shell-guard.test.js js/lib/nav-tooltip.test.js js/lib/nav-behavior.test.js scripts/save-contract-guard.test.js` → PASS.
- [ ] **Step 5:** bump dei tre file su tutte le pagine; commit `feat(nav): admin-only Pipeline reporting entry`.

**Docs:** `docs/js/nav.md` (campo `roles` delle voci principali, la voce nuova), `docs/js/shared-libs.md` (`Api.pipelineReporting`), `handbook/public/manual.md` (riga "Pipeline reporting" nella tabella del menu, visibile ad amministratori).

---

### Task 6: Pagina: shell, testata, dati, stati generali

**Files:**
- Create: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 1 (`formatMoneyCompact`), Task 3 (`resolveReportingState`, `reportingSearch`, `compareCandidates`, `yearPill`, `offersLabel`), Task 5 (`Api.pipelineReporting`, voce di menu); `readStoredPipelineYear`, `storePipelineYear` da `js/lib/pipeline-year.js`; `Api.pipelineYears.list()`, `Api.currencies.active()` (EUR it-IT come ripiego, come `js/pages/master-currencies.js`).
- Produces: stato Vue `{ loading, error, years, snapshots, state, now, then, nowDeals, thenDeals }` e il metodo `load()` che il Task 7 rende.

- [ ] **Step 1: Test di sorgente** (`readFileSync` della pagina, con gli script di `js/pages/` inline grazie a `scripts/lib/page-source.setup.mjs`): radice Vue con `v-cloak`; nessun `v-html`; tre tab `Clients`, `Phasing`, `Snapshots` con `aria-disabled="true"` e `title="Coming soon"`; nessun testo `Take snapshot`; `initNav('pipelinereporting')` seguito dal rimando `['admin', 'sysadmin'].includes(user.role)` → `/pipeline.html`; la pagina carica `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-movements.js`, `js/lib/pipeline-year.js`, `js/lib/money.js`, `js/lib/dates.js` con `?v=`. Test di comportamento della sequenza: un'unità `latest(token)` (o il meccanismo scelto) scarta la risposta di una richiesta superata.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Pagina:**
  - testata `.ph` (PR-09/12a/12b): titolo "Pipeline reporting"; sottotitolo `Pipeline <Y> · as of <formatDayText(now.asOf)>` + `· read only` con `asOf` ≠ `today`; menu anno (righe "Pipeline Y", `offersLabel`, pill `yearPill`, riga dell'anno scelto evidenziata); menu As of (Today, poi snapshot dal più recente, pill "On request" ed etichetta con `{{ }}`); controllo segmentato Total / Weighted; tab Overview attivo, gli altri disabilitati.
  - caricamento: `Promise.all([Api.pipelineYears.list(), Api.pipelineReporting.snapshots(year), Api.currencies.active()])` → `resolveReportingState` → `Promise.all` di `reading`/`deals` per As of e, se c'è, Compare; cache `Map` per `${year}|${asOf}`; contatore di richiesta; `history.replaceState(null, '', reportingSearch(state, snapshots))`; `storePipelineYear(year)` al cambio d'anno.
  - stati: scheletri PR-25a (`@media (prefers-reduced-motion: reduce)` senza animazione); banner d'errore PR-25e con Retry, nessun numero; banner di sola lettura PR-11 "Viewing the <data> snapshot · read only · Back to today".
  - CSS: segmentato e menu con i token; da 1024px la testata della tavola, sotto quella di PR-21 (anno e As of affiancati, switch a tutta larghezza, tab che scorrono).
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/page-head-guard.test.js js/lib/nav-shell-guard.test.js js/lib/foundations-guard.test.js scripts/security-headers-guard.test.js scripts/cdn-integrity-guard.test.js scripts/nginx-serve.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): page shell, header and data loading`.

**Docs:** nuovo `docs/pages/pipeline-reporting.md` (stato corrente: testata, URL, caricamento, stati); riga di `pipeline-reporting.html` nella tabella Pages di `CLAUDE.md` (con il link al file); `docs/css/stylesheets.md` (`css/pipeline-reporting.css`); `handbook/restricted/ARCHITECTURE.md` solo se una sua sezione guardata elenca le pagine (`npx vitest run scripts/architecture-guard.test.js` lo dice).

---

### Task 7: Overview: Compare, tessere, barra, Movimenti

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` se fissa un conteggio

**Interfaces:**
- Consumes: Task 2 (`classifyMovements`, `MOVEMENT_ROWS`), Task 3 (`compareCandidates`, `defaultCompare`), Task 4 (`buildTiles`, `buildStageBar`), stato del Task 6.

- [ ] **Step 1: Test di sorgente:** le righe dei Movimenti vengono da `classifyMovements` (nessuna somma rifatta nel template: il totale mostrato è `movements.total`); il nome del deal è un `<a>` verso `costgrid.html?cgId=…&verId=…` tranne nella riga `removed`; il pulsante di riga ha `aria-expanded`; la barra ha `role="img"` e `:aria-label`; il link "Set it in Master Data" punta a `/master-pipelines.html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL sui nuovi test.
- [ ] **Step 3: Overview** nell'ordine di Spec §5, copia esatta dalle tavole PR-09/10/11 e dalla sorgente:
  - **Compare with:** menu dei `compareCandidates`, voce "<data> · month-end before" per il predefinito di tipo fine mese; disabilitato con "No earlier snapshot to compare with".
  - **Tessere** da `buildTiles` (cinque in riga da 1024px, due colonne sotto 768px con la tessera gap a tutta larghezza); `weightsNote` sotto le tessere.
  - **Barra** da `buildStageBar`: titolo "Progress to target", sottotitolo "Total amount by stage, against the pipeline target" / "Each stage total × its weight, against the pipeline target", `achievement` + "achievement · total|weighted", SIP a strisce, tratteggio, tacca, legenda, nota "Fees only, in EUR (other currencies at each version's rate). Draft and Canceled are outside every total. Coverage is always Total amount / target."; con `empty` il messaggio di PR-25d.
  - **Movimenti:** titolo "Movements", sottotitolo "<data Compare> → <data As of>", "Real values (fees) · each deal counts once, in the first row that applies"; righe `label` + `hint`, `count`, `delta` (— a 0); dettaglio con nome, cliente, pill `pipelineBadge` "da → a" ("—" per `null`), `delta`, `note`; riconciliazione "Total amount <then.total> → <now.total> · the rows above add up to this change <movements.total>" e "Weighted amount <then.weighted> → <now.weighted> · <Δ>", con la nota dei pesi quando differiscono. Senza Compare: "Movements appear once there is an earlier snapshot to compare with."
  - **Stati:** PR-25b riga "No snapshots yet. The first one is taken automatically at the end of the month."; PR-25c; PR-25d.
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/money-guard.test.js js/lib/dates-guard.test.js js/lib/tokens.test.js js/lib/test-cases-parse.test.js scripts/handbook-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Overview tiles, stage bar and movements`.

**Docs:** `docs/pages/pipeline-reporting.md` (Overview: tessere, barra, Movimenti, stati, parti dei cicli 5-7); `handbook/restricted/TEST_CASES.md` (sezione nuova "Pipeline reporting — Overview": voce di menu per ruolo, rimando, URL condivisibile, Compare, tessere senza target, Movimenti e riconciliazione, sola lettura, stati, smartphone).

---

### Task 8: Verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file del Task 6/7 che la verifica corregge; PNG in una cartella non tracciata (`shots/pipeline-reporting/`)

- [ ] **Step 1:** `scripts/test-branch.sh up`; device fidato per lo shoot come in `docs/scripts/shoot.md` (container API dello stack di branch).
- [ ] **Step 2: PR-25b** prima di ogni snapshot: `MSYS_NO_PATHCONV=1 node scripts/shoot.mjs --base http://localhost:8081 --url '/pipeline-reporting.html?year=2027' --out shots/pipeline-reporting/nosnap --widths 1440,1024,390 --settle 3000 --full`.
- [ ] **Step 3: Dati:** target 2027 da Master Data (stack di branch) con data di oggi; `POST /api/pipeline-snapshots` con etichetta "Baseline"; foto PR-25c (`asOf=<id>`). Poi, sulle proposte DEMO 2027: un avanzamento, una a Committed, una Canceled, un cambio di fee, una nuova proposta; foto PR-09 (Today, Total), PR-10 (`reading=weighted`, riga New espansa via `--eval-file`), PR-11 (`asOf=<id>` con un secondo snapshot o Compare a mano).
- [ ] **Step 4:** anno 2028 creato da Master Data con target → foto PR-25d; `--eval-file` che fa fallire `fetch` delle rotte di reporting e richiama `load()` → foto PR-25e.
- [ ] **Step 5:** rileggere ogni PNG e confrontarlo con la tavola corrispondente; correggere le differenze nei file dei Task 6/7 (con i loro test), poi rifotografare; riportare nel messaggio di chiusura il confronto tavola per tavola e le differenze accettate. Commit `fix(pipeline-reporting): visual verification against boards` se ci sono correzioni. Non chiudere lo stack (lo decide `/finish-cycle` Gate 2).

**Docs:** none — la verifica non cambia comportamento; le correzioni aggiornano i documenti dei Task 6/7 se cambiano ciò che descrivono.

## Decisioni aperte

1. **Pill dell'anno secondo la tavola PR-12b, non secondo `pipeline.html`:** `active = false` → Hidden, anno passato → Closed, altrimenti Current (Spec §3 aggiornato di conseguenza). Alternativa scartata: la regola di `pipeline.html` (Current = anno scelto, Closed = `active = false`), che la prima stesura dello Spec indicava di riusare. Perché: la tavola distingue Closed da Hidden e Master Data chiama "Hidden" un anno con `active = false`; l'anno scelto resta evidenziato dalla riga.
2. **Pill "da" vuota ("—") per un deal assente alla data di confronto, senza le note "created Dec 2" / "left Draft Dec 11" di PR-10.** Alternativa scartata: pill "New" o "Draft" e la data. Perché: le righe dei deal non dicono se il deal era in Draft, creato o in un altro anno, né quando; la storia viene da `change_log` nel ciclo 5.
3. **Testi di aiuto di New e Removed estesi** rispetto a PR-10 ("…left Draft or Canceled, or moved from another year"; "…moved back to Draft…"). Alternativa scartata: la copia della tavola. Perché: la tavola descrive meno casi di quelli che le righe contengono (Spec §4, decisioni 3 e 5).
4. **Valuta dell'Overview caricata con `Api.currencies.active()`, senza `js/api-sync.js`.** Alternativa scartata: caricare `api-sync.js` per `loadCurrenciesFromApi()`. Perché: la pagina non usa altro di quel file; stesso schema di `master-currencies.js`.
5. **Esecuzione subagent-driven.** Alternativa scartata: nativa. Perché: i Task 1-5 sono indipendenti, il ciclo tocca molti file e la classe è high-risk, quindi una revisione per task conviene.

# Pipeline reporting, ciclo Baseline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** per un anno Upcoming, una colonna "Baseline" prima di gennaio nel grafico Evolution (Stacked, Lines, Table, Mix) e, in Movements · Between dates, l'elenco dei deal dell'anno al posto del confronto.

**Architecture:**
- Un modulo puro nuovo, `js/lib/pipeline-upcoming.js`, decide se l'anno è Upcoming e costruisce l'elenco dei deal.
- La serie Evolution porta un elemento `baseline`, che chart, lines e righe della tabella disegnano come prima colonna.
- La pagina calcola `upcoming` dal `todayIso` della lettura live, scarta il confronto e mostra l'elenco.
- Nessun file sotto `api/`.

**Tech Stack:** Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-22-pipeline-reporting-baseline-design.md`
**Branch:** `pipeline-reporting-baseline`
**Risk class:** high-risk — money o valute: `upcomingDealList` somma i `feeEur` e formatta gli importi nella valuta del deal

**Task indipendenti:** 1 e 2 (file diversi, nessuna interfaccia fra loro). 3 dopo 2; 4 dopo 2 e 3; 5 dopo 1 e 4; 6 per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** nessuna tavola per la colonna Baseline né per l'elenco. Riferimenti di stile: la colonna Today del grafico Evolution e la tabella della griglia Over the year sulla pagina attuale, e le tavole della card Movements `docs/superpowers/design/Pipeline-Reporting/boards/PR-09.html`, `PR-21.html`, `PR-24.html`. Implementatori e revisori dei Task 4-6 ricevono questi riferimenti e riportano il confronto.

## Global Constraints

- **Upcoming:** anno del pipeline > anno di `todayIso` (data della lettura live, Europe/Rome); senza `todayIso`, falso. Un anno iniziato resta identico a oggi.
- **Scritture e server:** nessuna scrittura, nessuna rotta nuova, nessun file sotto `api/`.
- **Baseline:** sempre la lettura live (`todayReading`), `id: 'today'`; la linea del target e le milestone non cambiano; la frase "<year> has not started yet." resta.
- **Elenco:** fasi SIP, Expected, Anticipated, Committed (Canceled escluso); ordine Committed, Anticipated, Expected, SIP, poi `feeEur` decrescente, poi nome; Fee = `formatMoney(feeEur, 'EUR', currencies, { rounded: true })`; valuta originale nel `title`; `clientName` null → "—"; "No deals in <year> yet." senza deal.
- **Valori:** `formatMoney` di `js/lib/money.js` (oggi `?v=8`), mai `Intl.NumberFormat`.
- **Testo:** inglese; nomi di deal e clienti solo con `{{ }}`, mai `v-html`; nessun `alert()`/`confirm()`.
- **Token:** solo `var(--…)`; pill di fase su `--pipeline-<stage>-bg/-color`.
- **Cache-busting:** ogni file versionato modificato porta ogni suo `?v=N` allo stesso nuovo `N` (`grep -rn '<file>?v=' --include=*.html .`, import fra moduli `js/lib`, test che fissano i tag). Valori su `main` a `f63477a4`: `pipeline-evolution-series.js?v=2`, `pipeline-evolution-chart.js?v=11`, `pipeline-evolution-lines.js?v=8`, `pipeline-reporting-view.js?v=6`, `pipeline-reporting.js?v=14`, `pipeline-reporting.css?v=11`. Un modulo che cambia solo la riga di import (perché importa un modulo bumpato) va bumpato anche lui.
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file di test toccati più le guardie indicate.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; verifica visiva solo sullo stack di branch (`scripts/test-branch.sh`, porte 8081/3001/5433).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-baseline -b pipeline-reporting-baseline` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice (nessun cambio backend, quindi niente `npm ci` in `api/`).

## Review Focus

1. **Anno Upcoming con As of su uno snapshot di un altro anno** (il menu As of lo permette): l'elenco usa i deal di quello snapshot con l'anno richiesto, magari zero, con "No deals in <year> yet."; la Baseline del grafico resta selezionabile e un clic riporta a Today (Task 5).
2. **31 dicembre / 1° gennaio:** con `todayIso` `2026-12-31` il 2027 è Upcoming; con `2027-01-01` non lo è più e il grafico torna al Today di gennaio (Task 1, Task 4).
3. **Deal in USD con lo stesso `feeEur` di uno in EUR:** ordine stabile per nome; `title` con l'importo in USD (Task 1).
4. **Weighted con Baseline in Mix:** le quote della Baseline seguono la lettura pesata come le altre colonne (Task 2).
5. **Lettura di Compare che arriva per un anno Upcoming:** scartata, quindi le tile non mostrano "vs <data>" e nessuna riconciliazione compare (Task 5).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `js/lib/pipeline-upcoming.js` — Upcoming ed elenco dei deal

**Files:**
- Create: `js/lib/pipeline-upcoming.js`, `js/lib/pipeline-upcoming.test.js`

**Interfaces:**
- Consumes: righe di deal di `GET /api/pipeline-reporting/deals` (`{ costGridId, proposalName, stage, clientId, clientName, currency, currencyRate, feeOriginal, feeEur }`), costruite a mano nelle fixture; `formatMoney` da `./money.js?v=8`.
- Produces (bridge `window.isUpcomingYear`, `window.upcomingDealList`):
  - `isUpcomingYear(year: number, todayIso: string|null) -> boolean`.
  - `upcomingDealList(deals: Deal[], { weighted: number|null, currencies }) -> { rows, total, totalText, weightedText }`; `rows[k] = { costGridId, name, clientName, stage, short, feeText, title }`, `short` `SIP`/`Exp`/`Ant`/`Com`; `total` numero (somma `feeEur`), `totalText`/`weightedText` con `formatMoney(…, 'EUR', currencies, { rounded: true })` (`weightedText` null quando `weighted` è null).

- [ ] **Step 1: Test** (`pipeline-upcoming.test.js`):
  - `isUpcomingYear(2027, '2026-12-22') === true`; `(2026, '2026-12-22') === false`; `(2025, '2026-12-22') === false`; `(2027, null) === false`; Review Focus 2: `(2027, '2026-12-31') === true`, `(2027, '2027-01-01') === false`.
  - `upcomingDealList`: un Canceled escluso; ordine Committed, Anticipated, Expected, SIP; a pari fase `feeEur` decrescente; Review Focus 3: a pari fase e pari `feeEur` un deal USD e uno EUR in ordine di nome, il `title` del deal USD con l'importo `feeOriginal` in USD e il codice `USD`, quello EUR `''`; `clientName: null` → `'—'`; `total` = somma; `totalText`/`weightedText` formattati; nome `<b>x</b>` restituito com'è; lista vuota → `rows: []`, `total: 0`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-upcoming.test.js` → FAIL.
- [ ] **Step 3: Implementare** i due export con il bridge `window.*`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): upcoming year rule and deal list`.

**Docs:** `docs/js/lib.md` (`pipeline-upcoming.js`).

---

### Task 2: Serie e righe della tabella con la Baseline

**Files:**
- Modify: `js/lib/pipeline-evolution-series.js`, `js/lib/pipeline-evolution-series.test.js`, `js/lib/pipeline-reporting-view.js` (`buildEvolutionRows`), `js/lib/pipeline-reporting-view.test.js`, `pipeline-reporting.html` (bump)

**Interfaces:**
- Produces:
  - `buildEvolutionSeries({ …parametri di oggi, upcoming: boolean })` → in più `baseline: null | { kind: 'baseline', label: 'Baseline', source: 'today', snapshotId: 'today', asOf: todayIso, stages, total, lost, weights, target: null, onRequest: [] }`, con `stages`/`total`/`lost` calcolati da `today` come per un mese con dati (stessa `readStages`, Weighted e `showLost` inclusi). `upcoming` assente o falso → `baseline: null` e risultato identico a oggi.
  - `buildEvolutionRows(series, …)` → con `series.baseline` una prima riga `{ id: 'today', kind: 'baseline', dateText: 'Baseline · <shortDay(asOf)>', label: '', cells, selected: asOf === 'today' }` prima di ogni altra riga.

- [ ] **Step 1: Test:** serie con `upcoming: true`, `year: 2027`, `todayIso: '2026-12-22'` → `baseline` con le fasi della lettura e i dodici mesi `source: null`; Review Focus 4: con `reading: 'weighted'` le quote (`share`) della Baseline sono quelle pesate; `showLost` → `baseline.lost`; `upcoming: false` → `baseline: null` e mesi identici al risultato senza il parametro; `buildEvolutionRows` con baseline → prima riga `kind: 'baseline'`, `dateText` `'Baseline · Dec 22'`, celle in Amount e in Mix, `selected` con `asOf: 'today'`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-series.test.js js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `pipeline-evolution-series.js?v=` e `pipeline-reporting-view.js?v=` in ogni riferimento (grep, import inclusi).
- [ ] **Step 4:** stesso comando più `js/lib/pipeline-reporting-page.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Baseline item in the Evolution series and table`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-series.js`, `buildEvolutionRows`).

---

### Task 3: Colonna Baseline in Stacked e Lines

**Files:**
- Modify: `js/lib/pipeline-evolution-chart.js`, `js/lib/pipeline-evolution-chart.test.js`, `js/lib/pipeline-evolution-lines.js`, `js/lib/pipeline-evolution-lines.test.js`, `pipeline-reporting.html` (bump)

**Interfaces:**
- Consumes: Task 2 (`series.baseline`).
- Produces:
  - `buildEvolutionChart(…)` → con `series.baseline`, `months[0]` è la colonna Baseline (`id: 'today'`, `kind: 'baseline'`, `label: 'Baseline'`, `sub: shortDay(asOf)`, stessa forma delle altre colonne con dati, larga come un mese) e i dodici mesi seguono; in più `separatorX: number|null` (bordo fra Baseline e gennaio). La scala Y comprende la Baseline. Nessun gradino di target sulla Baseline. `todayX` resta `null` per un anno Upcoming.
  - `buildEvolutionLines(…)` → con `series.baseline`, la prima banda è la Baseline con un punto per fase (e Lost con `showLost`), `hits[0].id === 'today'`; nessun segmento verso gennaio finché gennaio non ha dati; `separatorX` come sopra.
  - Senza `series.baseline` entrambi i modelli sono identici a oggi.

- [ ] **Step 1: Test** (in entrambi i file): con baseline, tredici bande, la prima `id: 'today'` con etichetta `'Baseline'` e `sub` `'Dec 22'`; `separatorX` fra la prima e la seconda banda; la scala ha `max` ≥ totale della Baseline; con revisioni del target i gradini partono dalla banda di gennaio; Lines: punti della Baseline, nessun path che la unisca a un mese vuoto; senza baseline output uguale a quello prodotto dalla stessa serie senza il campo (non regressione).
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-chart.test.js js/lib/pipeline-evolution-lines.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `pipeline-evolution-chart.js?v=` e `pipeline-evolution-lines.js?v=` ovunque.
- [ ] **Step 4:** stesso comando più `js/lib/pipeline-reporting-page.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Baseline column in the Stacked and Lines views`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-chart.js`, `pipeline-evolution-lines.js`).

---

### Task 4: Pagina — Baseline nel grafico

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 1 (`isUpcomingYear`), Task 2, Task 3; la pagina carica `js/lib/pipeline-upcoming.js?v=1` come modulo prima dello script della pagina.
- Produces: computed `upcoming` (`isUpcomingYear(state.year, todayIso)`), passato a `buildEvolutionSeries`; nel template la colonna Baseline (etichetta "Baseline" con la data, separatore `separatorX`, classe di colonna selezionata quando As of è Today) in Stacked e Lines, la riga Baseline in Table; clic, hover, focus, popover e dettaglio fissato con `id: 'today'` come la colonna Today.

- [ ] **Step 1: Test:** `upcoming` vero per `state.year` 2027 e `todayIso` `'2026-12-22'`, falso per 2026; Review Focus 2: falso con `todayIso` `'2027-01-01'` e `state.year` 2027; `series` riceve `upcoming`; template con l'etichetta della Baseline, il separatore e la riga Baseline; `selectEvo('today')` dalla colonna Baseline imposta As of a Today; anno in corso invariato (nessuna colonna Baseline); nessun `v-html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `pipeline-reporting.js?v=` e `pipeline-reporting.css?v=`; nessun BOM/U+FFFD in `.html`, `git diff --stat` uguale a `--ignore-cr-at-eol`.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js scripts/cdn-integrity-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Baseline column of an upcoming year in the Evolution card`.

**Docs:** `docs/pages/pipeline-reporting.md` (Evolution: colonna Baseline); la voce di `pipeline-reporting.html` in `handbook/restricted/ARCHITECTURE.md` (modulo `pipeline-upcoming.js`).

---

### Task 5: Pagina — elenco in Between dates

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (conteggio)

**Interfaces:**
- Consumes: Task 1 (`upcomingDealList`), Task 4 (`upcoming`).
- Produces: computed `upcomingList` (`upcomingDealList(nowDeals.deals, { weighted: reading Weighted ? now.weighted : null, currencies })`, null quando `upcoming` è falso); con `upcoming` vero e vista Between dates la card mostra la tabella dell'elenco al posto delle righe di movimento e della riconciliazione; Compare with nascosto; `then`/`thenDeals` messi a null dopo il caricamento quando `upcoming` è vero (la lettura di Compare è scartata); "No deals in <year> yet." senza righe; sotto 768px Client nel `title` del nome ("<name> · <client>").

- [ ] **Step 1: Test:** con `upcoming` vero, tabella con `<th scope="col">` Deal, Client, Stage, Fee e `<th scope="row">` con `<button>` che chiama `openDeal`; Review Focus 5: dopo un `load()` con una lettura di Compare, `then` e `thenDeals` sono null e le tile non hanno "vs"; Compare with assente dal template quando `upcoming` è vero; Review Focus 1: As of su uno snapshot con zero deal dell'anno → "No deals in 2027 yet."; riga di totale con "Total amount" e, in Weighted, "Weighted"; anno in corso con confronto e righe di movimento invariati; testo dei dati solo con `{{ }}`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare** (Spec §4); `?v=` della pagina e del CSS restano quelli del Task 4 (bump di branch); casi PRO nuovi in `TEST_CASES.md` (Baseline nel grafico, clic sulla Baseline, elenco di Between dates, As of su uno snapshot, niente confronto, drawer dall'elenco, anno in corso invariato, schermi piccoli) e il conteggio in `js/lib/test-cases-parse.test.js`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js js/lib/tokens.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js scripts/doc-paths-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): deal list of an upcoming year in Between dates`.

**Docs:** `docs/pages/pipeline-reporting.md` (Movements: elenco di un anno Upcoming); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md` (Pipeline reporting); `handbook/restricted/TEST_CASES.md`.

---

### Task 6: Verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 4-5 che la verifica corregge; PNG in `shots/pipeline-reporting-baseline/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433; una branch stack per volta).
- [ ] **Step 2: Dati solo sul DB del branch** (`127.0.0.1:5433`): proposte dell'anno successivo a quello di oggi in fasi diverse, una in USD, una Canceled; uno snapshot on-request preso con `POST /api/pipeline-snapshots` su `http://localhost:8081`, per avere un As of diverso da Today. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: anno Upcoming in Stacked, Lines, Table, Mix (Total e Weighted), popover sulla Baseline; Between dates con l'elenco; As of sullo snapshot; drawer aperto dall'elenco; anno in corso come non regressione.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con la colonna Today, con la griglia Over the year e con PR-09/PR-21/PR-24, correggere nei file dei Task 4-5 con i loro test, rifotografare; riportare il confronto e le differenze accettate (anche in `docs/pages/pipeline-reporting.md`). Commit `fix(pipeline-reporting): Baseline visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`, categoria money o valute.** Alternativa scartata: `standard`, come proposto in chat. Perché: §6.1b mette "money o valute" fra le categorie `high-risk` e, nel dubbio, vale la classe più alta; `upcomingDealList` somma importi e li formatta nella valuta del deal. Nato scrivendo il Piano.
2. **Sei task, due di pagina (grafico; elenco).** Alternativa scartata: un solo task di pagina. Perché: un revisore può respingere l'elenco approvando il grafico, ed E1/E2 hanno mostrato che un task di pagina unico diventa il più grande del ciclo.
3. **Esecuzione subagent-driven, implementatori su Sonnet.** Alternativa scartata: nativa. Perché: sei task, due indipendenti, interfacce fra serie, viste e pagina; §6.1 per un ciclo con task indipendenti.
4. **Nessun `npm ci` in `api/` e nessun `scripts/run-tests.sh`.** Alternativa scartata: eseguirli per prudenza. Perché: nessun file sotto `api/` né `test-api.js`; `/finish-cycle` Gate 1 decide sui path.

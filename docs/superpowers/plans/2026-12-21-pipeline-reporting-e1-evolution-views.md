# Pipeline reporting, ciclo E1: viste di Evolution e pill degli anni — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** portare la card Evolution di `pipeline-reporting.html` su un asse fisso gennaio–dicembre con tre viste (Stacked, Lines, Table), Amount | Mix, on-request e Lost opzionali, dettaglio per fase (popover, dettaglio fissato, bottom sheet), e correggere le pill degli anni.

**Architecture:**
- Un modello puro nuovo `js/lib/pipeline-evolution-series.js` costruisce i 12 mesi; tre rese ne derivano: la geometria Stacked (`pipeline-evolution-chart.js`, adattata), la geometria Lines (modulo nuovo `pipeline-evolution-lines.js`) e le righe Table (`buildEvolutionRows` in `pipeline-reporting-view.js`).
- La pagina aggiunge controlli, stato `evo` nell'URL, popover e dettaglio; nessuna richiesta nuova, nessun backend.

**Tech Stack:** Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom, SVG a mano.

**Spec:** `docs/superpowers/specs/2026-12-21-pipeline-reporting-e1-evolution-views-design.md`
**Branch:** `pipeline-reporting-e1-evolution-views`
**Risk class:** standard — solo frontend, nessuna rotta né scrittura, nessun file condiviso fra pagine (`js/api.js` non cambia)

**Task indipendenti:** 1 e 2 (file diversi). 3, 4 dopo 2; 5 dopo 1 e 2 (stesso file di 1); 6 dopo 3, 4, 5; 7 dopo 6; 8 per ultimo.

**Simboli rimossi o rinominati:** `MAX_COLUMNS` di `js/lib/pipeline-evolution-chart.js` (l'asse è fisso). Test che lo usano: nessuno lo importa (`grep -rln 'MAX_COLUMNS' js/lib scripts api/src test-api.js` → solo il modulo stesso). La firma di `buildEvolutionChart` cambia (riceve la serie): il suo test e `js/pages/pipeline-reporting.js` sono nei Files del Task 3 e del Task 6.

**Tavole:** nessuna tavola di Claude Design per queste viste (Spec, decisione 10). Riferimento: mock-up https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR (opzione E per Lines) e lo stile di `docs/superpowers/design/Pipeline-Reporting/boards/PR-09.html`, `PR-21.html`, `PR-24.html`. Implementatori e revisori dei Task 6-8 ricevono questi riferimenti e riportano il confronto.

## Global Constraints

- **Accesso:** la pagina resta admin/sysadmin; nessuna rotta nuova.
- **Asse:** sempre 12 mesi, gennaio–dicembre dell'anno scelto; snapshot di fine mese di altri anni mai disegnati; Today solo nell'anno "Current", nella colonna del suo mese finché quel mese non ha uno snapshot di fine mese.
- **Draft:** non compare in nessuna vista.
- **Testo:** inglese; etichette e nomi dal server solo con `{{ }}` o `textContent`, mai `v-html`; nessun `alert()`/`confirm()`.
- **Money:** `formatMoney(v, 'EUR', currencies, { rounded: true })` e `formatMoneyCompact(v, 'EUR', currencies)` di `js/lib/money.js`; nessun `Intl.NumberFormat`.
- **Date:** `formatDayText(iso)` di `js/lib/dates.js`; forma breve senza ", YYYY".
- **Token:** solo `var(--…)`, colori di fase `--pipeline-<stage>-bg/-color`, anche negli attributi SVG.
- **Weighted:** totale di fase × peso dello snapshot / 100, arrotondato al centesimo; mai su un singolo deal; Lost mai pesato.
- **Mix:** quote delle quattro fasi aperte che sommano a 100% per mese; in Mix nessun target, rombo o revisione programmata.
- **Cache-busting:** ogni file versionato modificato porta ogni suo `?v=N` allo stesso nuovo `N` (`grep -rn '<file>?v=' --include=*.html .`).
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file di test toccati.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; dati della verifica solo sul DB dello stack di branch (porta 5433).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-e1-evolution-views -b pipeline-reporting-e1-evolution-views` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice (in `api/` non serve: nessun file backend).

## Review Focus

1. **Gennaio di un anno nuovo:** il 1° gennaio dell'anno "Current", prima che esista lo snapshot di dicembre, Today sta in gennaio e dicembre dell'anno prima non compare (Task 2).
2. **Uno snapshot di fine mese preso in ritardo (Late) o con `asOf` di fine mese ma `takenAt` del mese dopo:** cade nel mese del suo `asOf` (Task 2).
3. **Mese con totale zero in Mix, e Lost con totale aperto zero:** quote `null` mostrate "—", nessuna divisione per zero (Task 2, Task 5).
4. **Più on-request nello stesso giorno:** colonne sottili affiancate senza sovrapporsi, ordinate per `takenAt` (Task 3).
5. **Popover e bottom sheet con un'etichetta on-request lunga o con markup:** testo, mai markup; il popover resta dentro la card (Task 7).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: Pill degli anni e parametri della card nell'URL

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`

**Interfaces:**
- Produces:
  - `yearPill(py, currentYear) -> 'Hidden'|'Closed'|'Current'|'Upcoming'`.
  - `parseReportingUrl(search)` restituisce anche `evo` (stringa o null), `mix`, `ondemand`, `lost` (stringhe o null).
  - `resolveReportingState(...)` restituisce anche `evo: { view: 'stacked'|'lines'|'table', mix: boolean, onRequest: boolean, lost: boolean }`; un valore sconosciuto ripiega (`view` → `'stacked'`, flag → `false`; un flag vale `true` solo per `'1'`).
  - `reportingSearch(state, snapshots)` aggiunge `evo=lines|table`, `mix=1`, `ondemand=1`, `lost=1` solo se diversi dal default, dopo i parametri attuali.

- [ ] **Step 1: Test:** `yearPill` con anno passato/corrente/futuro/inattivo (`{ year: 2027, active: true }` con `currentYear` 2026 → `'Upcoming'`); `?evo=lines&mix=1&ondemand=1&lost=1` → stato e round trip identico; `?evo=pie&mix=yes` → default e `reportingSearch` senza quei parametri; nessun parametro `evo` quando `view === 'stacked'`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `js/lib/pipeline-reporting-view.js?v=` (oggi 2) in `pipeline-reporting.html`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Upcoming year pill, Evolution view parameters in the URL`.

**Docs:** `docs/js/lib.md` (`yearPill`, i quattro parametri).

---

### Task 2: `js/lib/pipeline-evolution-series.js` — serie dei 12 mesi e dettaglio

**Files:**
- Create: `js/lib/pipeline-evolution-series.js`, `js/lib/pipeline-evolution-series.test.js`

**Interfaces:**
- Consumes: elementi della lista degli snapshot `{ id, asOf, kind, label, takenAt, weights: { sip, expected, anticipated, committed }, total, weighted, stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } } }`; lettura `today` `{ asOf, stages, weights, total, weighted }`; storia del target `{ amount, effectiveDate, enteredAt, status, reason }` dalla più recente.
- Produces (bridge `window.buildEvolutionSeries`, `window.columnDetail`):
  - `buildEvolutionSeries({ year, currentYear, todayIso, snapshots, today, targets, reading, includeOnRequest, showLost }) -> { months, isCurrentYear, hasData }` con la forma di Spec §3: `months[i] = { month: 1..12, label: 'Jan'.., source: 'snapshot'|'today'|null, asOf, snapshotId, stages: [{ stage, amount, share }], total, lost: { amount, share }|null, weights, target: number|null, onRequest: [{ id, asOf, label, takenAt, stages, total, lost, weights }] }`; `stages` in ordine Committed, Anticipated, Expected, SIP; `snapshotId` = id dello snapshot o `'today'`.
  - `columnDetail(item, { reading, mix, currencies }) -> { title, rows: [{ stage, amountText, shareText, weightText }], totalText, targetText, gapText }` (Spec §3; `title` "May 31, 2027" o "Today · Dec 21" o la data dell'on-request con l'etichetta).

- [ ] **Step 1: Test** (fixture con la forma reale; chiavi dei pesi minuscole, di `stages` maiuscole):
  - 12 mesi sempre, anche senza snapshot; uno snapshot `month_end` del 2026-12-31 non entra nel 2027; uno `on_request` non è mai `source: 'snapshot'`.
  - Today: `year === currentYear`, `todayIso` 2027-05-14, nessuno snapshot di maggio → maggio `source: 'today'`; con lo snapshot del 2027-05-31 presente maggio è `'snapshot'`; `year !== currentYear` → nessun mese `'today'`.
  - Review Focus 1: `todayIso` 2027-01-01, snapshot del 2026-12-31 presente → gennaio `'today'`, nessun mese del 2026.
  - Review Focus 2: snapshot con `asOf` 2027-03-31 e `takenAt` 2027-04-03 → marzo.
  - Weighted: due snapshot con pesi 5/70/90/100 e 1/70/90/100 → ogni mese usa i suoi; quote che sommano a 1 al millesimo.
  - Review Focus 3: mese con totale 0 → `share` `null`; `showLost` con Canceled 0 → `lost.amount` 0.
  - On-request: due del 2027-05-12 e uno del 2027-06-02 → maggio ne ha due ordinati per `takenAt`, giugno uno; senza `includeOnRequest` vuoti.
  - Target: revisione efficace 2027-04-15 → aprile usa il nuovo importo (fine mese ≥ data), marzo il vecchio.
  - `columnDetail`: importi, quote, peso solo in Weighted, gap e "Over target", "No target".
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-series.test.js` → FAIL.
- [ ] **Step 3: Implementare** (import da `./money.js?v=` e `./dates.js?v=` con la `N` che usa `pipeline-evolution-chart.js`).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Evolution series of the twelve months`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-series.js`).

---

### Task 3: Stacked sulla serie (`pipeline-evolution-chart.js`)

**Files:**
- Modify: `js/lib/pipeline-evolution-chart.js`, `js/lib/pipeline-evolution-chart.test.js`

**Interfaces:**
- Consumes: Task 2 (`months`).
- Produces: `buildEvolutionChart({ series, targets, reading, mix, asOf, currencies, width }) -> { months: [{ month, label, dateText, source, id, x, width, hitX, hitW, segments, valueText, selected, isToday, ariaLabel, onRequest: [{ id, x, width, segments, title, selected }] }], ticks, max, target, weightMarkers, todayX, box }`. `target`/`weightMarkers` come oggi ma sulle 12 fasce; `target` `null` in Mix. Mesi vuoti: `segments` vuoto, `valueText` `''`.

- [ ] **Step 1: Test:** 12 fasce con `x` crescente a passo costante; mese vuoto senza segmenti; Today `isToday` con `dateText` "Today · May 14"; Mix: ogni colonna piena alta come il plot, `valueText` in percentuale, `target` null, nessun `weightMarkers`; on-request: due nello stesso giorno con `x` diversi e senza sovrapposizione (Review Focus 4), posizione dentro la fascia proporzionale al giorno del mese; `ariaLabel` di un mese con le quattro fasi; `selected` sulla fascia dell'`asOf` e sull'on-request selezionato. Il test esistente sui rombi e sulla revisione programmata resta, adattato alle fasce.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-chart.test.js` → FAIL.
- [ ] **Step 3: Implementare**; togliere `MAX_COLUMNS`; bump di `js/lib/pipeline-evolution-chart.js?v=` (oggi 3).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): stacked Evolution on the twelve-month axis, Mix and on-request columns`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-chart.js`: asse fisso, Mix, on-request).

---

### Task 4: `js/lib/pipeline-evolution-lines.js` — geometria di Lines

**Files:**
- Create: `js/lib/pipeline-evolution-lines.js`, `js/lib/pipeline-evolution-lines.test.js`

**Interfaces:**
- Consumes: Task 2 (`months`); `chartBox(width)` di `pipeline-evolution-chart.js`.
- Produces (bridge `window.buildEvolutionLines`): `buildEvolutionLines({ series, targets, reading, mix, showLost, asOf, currencies, width }) -> { lines: [{ stage, points: [{ month, x, y, title }], path, dashed, endLabel: { x, y, text } }], onRequestDots: [{ id, stage, x, y, title }], target: { path }|null, hits: [{ month, id, x, width, selected, ariaLabel }], ticks, box }`. `stage` in `'Committed'|'Anticipated'|'Expected'|'SIP'|'Lost'`; `dashed` true per SIP.

- [ ] **Step 1: Test:** quattro linee (cinque con `showLost`); punti solo nei mesi con dati; etichetta all'ultimo mese con dati; etichette separate di almeno 16 unità in verticale quando i valori finali sono vicini; Mix: `y` fra 0 e 100%, nessun `target`; on-request come punti con `x` dentro la fascia del mese; `hits` 12 con `selected` sul mese dell'`asOf`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-evolution-lines.test.js` → FAIL.
- [ ] **Step 3: Implementare.**
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Evolution lines model`.

**Docs:** `docs/js/lib.md` (`pipeline-evolution-lines.js`).

---

### Task 5: `buildEvolutionRows` — righe della vista Table

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`

**Interfaces:**
- Consumes: Task 2.
- Produces (bridge `window.buildEvolutionRows`): `buildEvolutionRows(series, { reading, mix, showLost, asOf, currencies }) -> { columns: ['Committed','Anticipated','Expected','SIP', 'Total'|'Weighted', 'Target'?, 'Lost'?], rows: [{ id, kind: 'month'|'onRequest'|'today', dateText, label, cells: [string], selected }] }`; righe dalla più recente; mesi vuoti esclusi; on-request intercalati per data; in Mix celle percentuali e niente colonna Target.

- [ ] **Step 1: Test:** ordine dalla più recente con un on-request fra due mesi; mese futuro assente; Mix senza Target; Lost come ultima colonna; quota `null` → "—" (Review Focus 3); riga `selected` sull'`asOf`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `pipeline-reporting-view.js?v=` di nuovo.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Evolution table rows`.

**Docs:** `docs/js/lib.md` (`buildEvolutionRows`).

---

### Task 6: Pagina — controlli, tre viste, pill Upcoming

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 1 (`evo`, pill), Task 2 (`buildEvolutionSeries`), Task 3, Task 4, Task 5; la pagina carica `js/lib/pipeline-evolution-series.js?v=1` e `js/lib/pipeline-evolution-lines.js?v=1` prima dello script della pagina.
- Produces: computed `series`, `stacked`, `lines`, `evoRows`; metodi `setEvoView(view)`, `setEvoMix(on)`, `setEvoOnRequest(on)`, `setEvoLost(on)` (aggiornano `state.evo` e l'URL con `syncUrl`, senza ricaricare); `selectEvo(id)` = `selectAsOf(id)` più `pinnedDetail = id` (usato dal Task 7).

- [ ] **Step 1: Test di sorgente e di comportamento:** due gruppi `aria-pressed` e due checkbox nella testata della card; "Show Lost" solo con `evo.view` lines o table; i `set*` scrivono `state.evo` e chiamano `syncUrl` senza `load`; Stacked, Lines (`<svg>` con `role="group"`) e Table (`<table>` con `<th scope="col">`) condizionati a `evo.view`; fasce e righe con `role="button"`/`tabindex="0"`/`:aria-label` e Invio/Spazio su `selectEvo`; pill `is-upcoming` con regola CSS a token; nessun `v-html`; le frasi di Spec §7 per l'anno senza snapshot ("No month-end snapshot of …", "… has not started yet.").
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare** (Spec §4.1-4.3, §5, §6, §7); `currentYear` della pagina è l'anno di oggi in Europe/Rome, già usato per le pill.
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-reporting-page.test.js js/lib/money-guard.test.js js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js` → PASS; bump di `css/pipeline-reporting.css?v=` e `js/pages/pipeline-reporting.js?v=`.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Evolution views Stacked, Lines, Table with Mix, on-request and Lost`.

**Docs:** `docs/pages/pipeline-reporting.md` (Evolution: asse, viste, controlli, URL, pill).

---

### Task 7: Pagina — popover, dettaglio fissato, bottom sheet

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (`columnDetail`), Task 6 (`selectEvo`, `pinnedDetail`).
- Produces: `hoverDetail` (popover), `pinnedDetail` (id), `closeDetail()`; sotto 768px il dettaglio è un bottom sheet.

- [ ] **Step 1: Test di comportamento:** focus su una fascia → popover con `role="tooltip"` legato da `aria-describedby`; Esc lo nasconde; il popover non prende il focus; clic → `selectAsOf` e regione `role="region"` fra card e Movimenti con ✕ che chiama `closeDetail`; un nuovo As of da menu chiude il dettaglio; a larghezza < 768 il dettaglio è `role="dialog"` `aria-modal="true"` con focus sul pulsante di chiusura e ritorno del focus alla fascia; Review Focus 5: un'etichetta `<img src=x onerror=1>` resa come testo nel popover e nel bottom sheet, il popover posizionato entro i bordi della card.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare** (Spec §4.4).
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js js/lib/tokens.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js` → PASS; bump dei `?v=` della pagina.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Evolution column detail — popover, pinned detail, bottom sheet`.

**Docs:** `docs/pages/pipeline-reporting.md` (dettaglio); `docs/prd/pipeline.md` §4.10 (Evolution: asse annuale, tre viste, Mix, on-request, Lost, dettaglio; pill Upcoming); `handbook/public/manual.md` (Pipeline reporting, Evolution); `handbook/restricted/TEST_CASES.md` (casi PRO nuovi per viste, Mix, on-request, Lost, dettaglio, pill; il conteggio fissato in `js/lib/test-cases-parse.test.js` aggiornato).

---

### Task 8: Verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 6-7 che la verifica corregge; PNG in `shots/pipeline-reporting-e1/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433; non smontare lo stack di un'altra sessione).
- [ ] **Step 2: Dati solo sul DB del branch** (`127.0.0.1:5433`): snapshot presi con `POST /api/pipeline-snapshots` su `http://localhost:8081` (limite per utente: alternare admin e sysadmin), poi resi `month_end` con `as_of` ai fine mese di gennaio–novembre 2026 per l'anno 2026 (anno "Current"), tre on-request lasciati tali in due mesi (due nello stesso giorno), almeno un deal Canceled; un cambio dei pesi fra due fine mese.
- [ ] **Step 3: Foto** a 1440, 1024, 390 dell'anno 2026 e del 2027 ("Upcoming", vuoto): Stacked, Lines, Table × Amount/Mix; on-request inclusi; Show Lost; popover (`--eval-file` con focus su una fascia); dettaglio fissato; bottom sheet a 390.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con il mock-up e lo stile di PR-09/PR-21/PR-24, correggere nei file dei Task 6-7 con i loro test, rifotografare; riportare il confronto e le differenze accettate (anche in `docs/pages/pipeline-reporting.md`). Commit `fix(pipeline-reporting): E1 visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **`buildEvolutionChart` riceve la serie invece della lista degli snapshot e perde `MAX_COLUMNS`.** Alternativa scartata: tenere la firma e filtrare dentro il modulo. Perché: Spec decisione 9, una sola regola dei mesi nella serie; la vecchia firma duplicherebbe la logica di Today e on-request.
2. **`buildEvolutionRows` in `pipeline-reporting-view.js`, accanto a `buildSnapshotRows`.** Alternativa scartata: dentro il modulo della serie. Perché: segue la tabella del tab Snapshots, e la serie resta un modello senza testo di colonne.
3. **Etichette delle linee distanziate di almeno 16 unità.** Alternativa scartata: nessuna separazione. Perché: con fasi vicine le etichette si sovrapporrebbero; è lo stesso criterio del mock-up.
4. **Classe di rischio standard.** Alternativa scartata: high-risk. Perché: nessuna rotta, scrittura o permesso cambia, e nessun file condiviso fra pagine viene toccato.
5. **Esecuzione subagent-driven, implementatori su Sonnet.** Alternativa scartata: nativa. Perché: otto task con interfacce fra modelli e pagina; una revisione per task trova gli scarti fra Task 2 e i Task 3-6 prima che la pagina li unisca.

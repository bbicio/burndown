# Portfolio: Sold, Spent e Variance dalle ore vendute dei task — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** card e righe progetto e programma del portfolio e tile Budget della Program Dashboard mostrano venduto, speso, variance e percentuale con la stessa definizione del tile Budget della Dashboard del progetto.

**Architecture:**
- Una funzione pura `projectMoney` in `js/lib/portfolio-calc.js` definisce fee venduta e speso.
- La usano tre consumatori:
  - `computeKpis` (Dashboard del progetto);
  - `projectMetrics` (Program Dashboard), che perde il fallback alla fee della proposta;
  - `cardData`/`programSummary` di `js/pages/portfolio.js`.
- Il tile Budget della Program Dashboard legge una nuova `programTotals().moneyPct`.

**Tech Stack:** Vue 3 da CDN, moduli ES sotto `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-30-portfolio-sold-from-tasks-design.md`
**Branch:** `portfolio-sold-from-tasks`
**Risk class:** high-risk — money (importi venduti e spesi) e file condivisi caricati da più pagine (`js/lib/portfolio-calc.js` da `portfolio.html` e `program.html`, importato da `program-calc.js` e `project-report-calc.js`)

**Task indipendenti:** no. Il Task 2 e il Task 3 usano `projectMoney` del Task 1; il 2 e il 3 non condividono file.

**Simboli rimossi o rinominati:**
- `cardData` perde i campi `hasPhasing` e `totalPhasing`, sostituiti da `hasBudget` e `totalSold`.
- `programSummary` perde `grandEst`, sostituito da `grandSold`.
- `projectMetrics` non legge più `deps.pipelineBudget`.
- I file che li usano, cercati con `grep -rln 'totalPhasing\|grandEst\|hasPhasing\|pipelineBudget' js/lib scripts api/src test-api.js`:
  - `js/lib/program-calc.js` e `js/lib/program-calc.test.js` (`pipelineBudget`);
  - `js/lib/portfolio-calc.js` e `js/lib/portfolio-calc.test.js`, per `hasPhasingEur`, un campo del burndown che non cambia.
- Oltre a quelli: `portfolio.html` e `js/pages/portfolio.js` per i campi della card, `js/pages/program.js` per `pipelineBudget`.

**Tavole:** nessuna. Nessun elemento nuovo: cambiano solo i valori delle celle esistenti.

## Global Constraints

- **Venduto:** `soldMoney` = Σ `soldHours × hourlyRate` delle risorse dei task con `billable !== false`. Niente PTC, niente fallback a `getPipelineBudget`. Un `soldHours` o `hourlyRate` mancante vale 0.
- **Speso:** `spentMoney` = Σ `hours × (findRate(r, cfg) ?? 0)` sulle righe di `billableData(rows, cfg)`, senza filtro sui mesi del progetto né sulla data.
- **Budget presente:** `hasBudget` = `soldMoney > 0`.
- **Percentuale:** sempre `spentPercent(speso, venduto)` (`null` senza venduto → "No budget", barra `'none'`).
- **Etichette esistenti invariate:** "Sold", "Spent", "Variance", "No budget", "N% spent", "No actuals available", "% consumed". Nessun testo nuovo.
- **Importi:** solo `formatMoney`/`fmtVar` con la valuta della riga (`cfg.currency || 'EUR'`, o `commonCurrency` per il programma).
- **Cache-busting:**
  - `js/lib/portfolio-calc.js` `?v=8 → 9`, in `portfolio.html`, `program.html`, nei due `import` di `js/lib/program-calc.js` e nei tre di `js/lib/project-report-calc.js`;
  - `js/lib/program-calc.js` `?v=4 → 5`, in `portfolio.html` e `program.html`;
  - `js/pages/portfolio.js` `?v=3 → 4`, in `portfolio.html` e nell'attesa di `js/lib/portfolio-smartsheet.test.js:73`;
  - `js/pages/program.js` `?v=1 → 2`, in `program.html`.
- **Fuori scope:** `pinnedSummary`, la linea pianificata dei burndown, `budgetBadgeHtml`, barra e Vs time delle righe della Program Dashboard, i dati DEMO.
- **Modifiche ai file:** solo con Edit/Write, mai `node -e` né `Get-Content`/`Set-Content` su HTML.

## Review Focus

1. **Progetto senza `tasks`** (`cfg.tasks` assente o `null`): `billableTasks` fa `cfg?.tasks.filter` e lancerebbe un errore. `projectMoney` risponde venduto 0 senza eccezioni e la card mostra "—" (Task 1, test).
2. **Risorsa senza `hourlyRate` o `soldHours`:** oggi `computeKpis` darebbe `NaN`; il venduto la conta 0 (Task 1, test).
3. **Riga di consuntivo senza data o fuori dai mesi del progetto:** entra nello speso, come nella Dashboard; la card prima la scartava (Task 1, test).
4. **Programma con tutti i figli senza venduto ma con consuntivi:** Sold "—", Spent = somma, Variance "—", "No budget" (Task 3, test sul calcolo puro).
5. **Progetto con venduto e senza date:** Sold visibile, Duration "—" (Task 3, guardia sul template).

---

### Task 1: `projectMoney` e `computeKpis`

**Files:**
- Modify: `js/lib/portfolio-calc.js` (`computeKpis` righe 9-30; nuova export con bridge `window.projectMoney` accanto agli altri bridge)
- Modify: `js/lib/program-calc.js` (righe 6 e 9: `?v=8 → 9`), `js/lib/project-report-calc.js` (righe 5, 6, 139: `?v=8 → 9`), `portfolio.html:842`, `program.html:273`
- Test: `js/lib/portfolio-calc.test.js`

**Docs:** `docs/js/lib.md` (voce `portfolio-calc.js`: `projectMoney`, unica definizione di venduto e speso per Dashboard, Program Dashboard e card).

**Interfaces:**
- Produces: `projectMoney(cfg, rows, { billableTasks, billableData, findRate }) → { soldMoney: number, spentMoney: number, hasBudget: boolean }`, export ES e `window.projectMoney`.
- `computeKpis` mantiene firma e campi di ritorno.

- [ ] **Step 1: test** in `js/lib/portfolio-calc.test.js`, `describe('projectMoney', …)`, con `billableTasks`/`billableData` finti che riproducono quelli di `js/core.js:184-195`. Casi:
  - due task, uno `billable: false`: `soldMoney` conta solo il billable (es. 10 h × 100 + 5 h × 80 = 1400), `hasBudget: true`;
  - righe di un task non billable escluse dallo speso; una riga datata fuori dai mesi del progetto e una con `date: null` incluse (Review Focus 3);
  - `findRate` che risponde `null` → quella riga vale 0;
  - `cfg` senza `tasks`: `{ soldMoney: 0, hasBudget: false }`, nessuna eccezione (Review Focus 1);
  - risorsa senza `hourlyRate` → contributo 0, non `NaN` (Review Focus 2);
  - `cfg` con `costGridRef` e nessuna ora venduta: `soldMoney` 0.
- [ ] **Step 2: test** `computeKpis`: per lo stesso `cfg` e le stesse righe, `feesOnly === projectMoney(...).soldMoney` e `consumedEur === projectMoney(...).spentMoney`. I test esistenti di `computeKpis` restano invariati.
- [ ] **Step 3:** `npx vitest run js/lib/portfolio-calc.test.js` (da PowerShell) → FAIL: `projectMoney` non definita.
- [ ] **Step 4:** implementare `projectMoney`.
  - Legge i task come `cfg && cfg.tasks ? billableTasks(cfg) : []`, così `billableTasks` non vede mai un `cfg.tasks` assente.
  - Usa `(r.soldHours || 0) * (r.hourlyRate || 0)`.
  - `computeKpis` prende `feesOnly` e `consumedEur` da lì. Il resto della funzione non cambia.
  - Bump di `?v=` dei sei riferimenti dei Files.
- [ ] **Step 5:** `npx vitest run js/lib/portfolio-calc.test.js js/lib/program-guard.test.js js/lib/project-report-calc.test.js` → PASS.
- [ ] **Step 6: Commit** `feat(portfolio): projectMoney, one definition of sold and spent`.

### Task 2: Program Dashboard

**Files:**
- Modify: `js/lib/program-calc.js` (`projectMetrics` righe 57-93, `programTotals` righe 98-108)
- Modify: `js/pages/program.js:19` (`deps` senza `pipelineBudget`)
- Modify: `program.html:53-64` (tile Budget), `program.html:274` (`program-calc.js?v=5`), `program.html:281` (`pages/program.js?v=2`), `portfolio.html:843` (`program-calc.js?v=5`)
- Test: `js/lib/program-calc.test.js`, `js/lib/program-guard.test.js`

**Docs:**
- `docs/pages/program.md`: tile Budget sugli importi, nessun fallback alla fee della proposta.
- `docs/prd/reporting.md`: la parte della Program Dashboard (tile Budget, venduto dei progetti).
- `handbook/public/manual.md`: il capitolo della Program Dashboard.
- `handbook/restricted/TEST_CASES.md`: casi del tile Budget e del progetto senza ore vendute, con i conteggi di `js/lib/test-cases-parse.test.js`.

**Interfaces:**
- Consumes: `projectMoney` (Task 1), importata in `program-calc.js` da `./portfolio-calc.js?v=9`.
- Produces:
  - `projectMetrics(cfg, rows, { findRate, billableTasks, billableData, today })`, stessi campi di ritorno di oggi;
  - `programTotals(metrics)` aggiunge `moneyPct: number | null`.

- [ ] **Step 1: test** in `program-calc.test.js`:
  - il caso della riga 40 diventa `it('sells 0 for a project without sold hours even when its proposal has a fee')`, con `pipelineBudget: () => ({ fee: 900 })` ancora passato nelle `deps` → `soldMoney === 0`, `hasBudget === false`;
  - `programTotals` di due metriche `{ soldMoney: 1000, spentMoney: 250, soldHours: 10, spentHours: 8 }` e `{ soldMoney: 0, spentMoney: 50, soldHours: 0, spentHours: 1 }` → `moneyPct === 30` e `consumptionPct === 90`;
  - `programTotals([])` → `moneyPct === null`.
- [ ] **Step 2: test** in `program-guard.test.js`: il tile Budget di `program.html` (il blocco che contiene `pg-tile-label">Budget`) legge `totals.moneyPct` per lo stato della barra, la larghezza e "% spent", e non legge `consumptionPct`; il tile Hours legge ancora `totals.consumptionPct`. `js/pages/program.js` non contiene `pipelineBudget`.
- [ ] **Step 3:** `npx vitest run js/lib/program-calc.test.js js/lib/program-guard.test.js` → FAIL.
- [ ] **Step 4:** implementare:
  - `projectMetrics` prende `soldMoney`/`spentMoney` da `projectMoney`;
  - `programTotals` calcola `moneyPct = spentPercent(spentMoney, soldMoney)`;
  - modificare tile Budget, `deps` e i tre `?v=`;
  - aggiornare i Docs.
- [ ] **Step 5:** `npx vitest run js/lib/program-calc.test.js js/lib/program-guard.test.js js/lib/test-cases-parse.test.js scripts/` → PASS.
- [ ] **Step 6: Commit** `feat(program): Budget tile on amounts, no proposal-fee fallback`.

### Task 3: card e righe del portfolio

**Files:**
- Modify: `js/pages/portfolio.js`:
  - `programSummary`, righe 1008-1027;
  - `cardData`, righe 1034-1062;
  - `cardSpentPct`, righe 1107-1109.
- Modify: `portfolio.html`:
  - card programma, righe 141-147;
  - card progetto, righe 170-178;
  - figli del pannello, righe 212-213;
  - riga programma della List, righe 251-258;
  - righe figlie della List, righe 276-283;
  - righe progetto della List, righe 300-307;
  - riga 855: `pages/portfolio.js?v=4`.
- Modify: `js/lib/portfolio-smartsheet.test.js:73` (`?v=4`)
- Test: `js/lib/portfolio-guard.test.js`, `js/lib/portfolio-calc.test.js`

**Docs:**
- `docs/pages/portfolio.md`: card e righe da `projectMoney`, le date non nascondono Sold, programma come `programTotals`.
- `docs/prd/reporting.md`:
  - riga 30: la nota sulla divergenza diventa la regola unica;
  - riga 41: card progetto;
  - riga 67: header programma.
- `handbook/public/manual.md`: card e List del portfolio.
- `handbook/restricted/TEST_CASES.md`: casi card, List e programma, con i conteggi.

**Interfaces:**
- Consumes: `projectMoney` (Task 1) tramite `window.projectMoney`, chiamata con `{ billableTasks, billableData, findRate }` globali di `js/core.js`.
- Produces:
  - `cardData(cfg) → { hasData, hasDuration, hasBudget, totalSold, totalSpent, totalVar, budgetBadgeHtml }`;
  - `programSummary(cfgs) → { grandSold, grandSpent, grandVar, hasBudget, currency }`.

- [ ] **Step 1: test** in `portfolio-calc.test.js`, `describe('programSummary rule')`, su una funzione pura nuova `sumProjectMoney(list) → { soldMoney, spentMoney, hasBudget }` (export e bridge in `portfolio-calc.js`, usata da `programSummary`). Due figli, uno senza venduto con speso 50 e uno con 1000/250 → `{ soldMoney: 1000, spentMoney: 300, hasBudget: true }`. Tutti senza venduto → `hasBudget: false` con speso sommato (Review Focus 4).
- [ ] **Step 2: test** di sorgente in `portfolio-guard.test.js`:
  - `portfolio.html` non contiene `totalPhasing`, `hasPhasing` né `grandEst`;
  - la cella Sold della card progetto non contiene `hasDuration` (Review Focus 5);
  - `cardData` e `programSummary` in `js/pages/portfolio.js` chiamano `projectMoney`;
  - `cardSpentPct` usa `totalSold`;
  - `pinnedSummary` legge ancora `cfg.phasing`.
- [ ] **Step 3:** `npx vitest run js/lib/portfolio-calc.test.js js/lib/portfolio-guard.test.js` → FAIL.
- [ ] **Step 4:** implementare `sumProjectMoney`, `cardData`, `programSummary`, `cardSpentPct` e i sei punti del template secondo la Spec §3.
  - Sold: "—" senza `hasBudget`.
  - Spent progetto: "—" senza `hasData`.
  - Variance: progetto `hasBudget && hasData`, programma `hasBudget`.
  - Barra: `spentPercent`.
  - In più: bump di `?v=4`, aggiornamento dei Docs.
- [ ] **Step 5:** `npx vitest run js/lib/portfolio-calc.test.js js/lib/portfolio-guard.test.js js/lib/portfolio-smartsheet.test.js js/lib/test-cases-parse.test.js scripts/` → PASS; poi `npm test` → PASS.
- [ ] **Step 6:** verifica visiva sullo stack del branch con `scripts/shoot.mjs`:
  - pagine: portfolio in Card e List, e la Program Dashboard di un programma DEMO;
  - larghezze: 1440 e 1024;
  - PNG riletti: DEMO Arden Developer Hub 2026 mostra Sold, Variance e barra; un progetto HITA mostra gli stessi importi di prima, a meno dei centesimi.
- [ ] **Step 7: Commit** `feat(portfolio): cards and program rows from sold hours`.

## Decisioni aperte

1. **`sumProjectMoney` pura in `portfolio-calc.js` per la somma del programma.** Alternativa scartata: somma scritta dentro `programSummary`, senza test. Perché: la regola del programma (speso dei figli senza budget incluso) va provata come quella di `programTotals`.
2. **`projectMoney` non chiama `billableTasks` quando `cfg.tasks` manca.** Alternativa scartata: correggere `billableTasks` in `js/core.js`. Perché: `core.js` è caricato da ogni pagina e il suo `?v=` è legato da `foundations-guard`; il ciclo resta sui file del portfolio.
3. **Risorse senza tariffa o ore valgono 0 anche nella Dashboard del progetto.** Alternativa scartata: tenere il `NaN` di oggi in `computeKpis`. Perché: una sola definizione; nessun dato reale ha questi campi mancanti.
4. **Esecuzione nativa (§6.1).** Alternativa scartata: subagent-driven. Perché: tre task fortemente sequenziali sugli stessi moduli, nessuna migrazione, nessuna API; il Piano dichiara i task non indipendenti.
5. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: §6.1b mette in `high-risk` money e file condivisi da più pagine; `portfolio-calc.js` è entrambi.

# Portfolio: Sold, Spent e Variance dalle ore vendute dei task — design spec

**Date:** 2026-12-30
**Brief started:** 2026-12-30 21:55
**Brief:** `docs/superpowers/briefs/2026-12-30-portfolio-sold-from-tasks-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** no

## 1. Fatti verificati

Sul codice, a `main` `0b60da90`: il comportamento attuale è quello del Brief, sezione "Comportamento attuale", con le sue citazioni. In più:

- `spentPercent(spent, sold)` (`js/lib/portfolio-calc.js:264`) risponde `null` quando `sold` non è > 0, e `spentBarState(null)` è `'none'`.
- `commonCurrency(cfgs)` (`js/lib/portfolio-calc.js:238`) risponde la valuta comune o `'EUR'`.
- `js/lib/program-calc.js` importa già da `./portfolio-calc.js?v=8`.
- `js/lib/program-calc.test.js:40` prova il fallback alla fee della proposta ("falls back to the pipeline budget fee when tasks carry no budget").

Sul DB principale, il 2026-12-30, in sola lettura:
- sui 10 progetti con phasing il totale del phasing e la fee dei task billable coincidono al centesimo;
- non esiste nessun task non billable;
- i consuntivi di quei progetti cadono tutti nei mesi del progetto.

Il cambio non sposta i loro numeri oltre l'arrotondamento.

## 2. Una sola definizione di venduto e speso

Nuova funzione pura in `js/lib/portfolio-calc.js`, con il suo bridge `window.projectMoney`:

```js
projectMoney(cfg, rows, { billableTasks, billableData, findRate })
  → { soldMoney, spentMoney, hasBudget }
```

- `soldMoney` = Σ `soldHours × hourlyRate` sulle risorse dei task di `billableTasks(cfg)`.
- `spentMoney` = Σ `hours × (findRate(r, cfg) ?? 0)` sulle righe di `billableData(rows, cfg)`, senza limite di mesi.
- `hasBudget` = `soldMoney > 0`.

Nessun PTC e nessun fallback alla fee della proposta. Tre consumatori:

1. `computeKpis` (Dashboard del progetto) prende `feesOnly` e `consumedEur` da `projectMoney`. Formule identiche a oggi: nessun valore della Dashboard cambia.
2. `projectMetrics` (Program Dashboard) prende `soldMoney` e `spentMoney` da `projectMoney` e perde il fallback a `pipelineBudget`. `pipelineBudget` esce dalle dipendenze di `projectMetrics` e da `deps` in `js/pages/program.js:19`.
3. `cardData` e `programSummary` del portfolio (sezione 3).

## 3. Portfolio

**Card e righe progetto** (`cardData`, `js/pages/portfolio.js:1034`)
- `cardData` restituisce `hasData`, `hasDuration`, `hasBudget`, `totalSold`, `totalSpent`, `totalVar`, più `budgetBadgeHtml` invariato:
  - `totalSold` e `totalSpent` vengono da `projectMoney(cfg, rowsDelProgetto, deps)`;
  - `totalVar` = `totalSold − totalSpent`.
- Escono `hasPhasing` e `totalPhasing`.
- **Sold:** `formatMoney(totalSold)` se `hasBudget`, altrimenti "—". Non dipende più da `hasDuration`.
- **Spent:** `formatMoney(totalSpent)` se `hasData`, altrimenti "—", con il badge "No actuals available" di oggi.
- **Variance:** `fmtVar(totalVar)` con `varColor` se `hasBudget && hasData`, altrimenti "—".
- **Barra ed etichetta:** `cardSpentPct(card)` = `spentPercent(totalSpent, totalSold)`; senza budget "No budget" e barra vuota, come oggi.
- Le quattro posizioni del template (card, figli del pannello programma, righe figlie della List, righe progetto della List) leggono i nuovi campi. Duration resta com'è.

**Card e riga programma** (`programSummary`, `js/pages/portfolio.js:1008`)
- `programSummary(cfgs)` somma `projectMoney` dei figli e restituisce `{ grandSold, grandSpent, grandVar, hasBudget, currency }`:
  - `grandVar` = `grandSold − grandSpent`;
  - `hasBudget` = `grandSold > 0`;
  - la valuta resta `commonCurrency(cfgs)`.
- Non risponde più `null` per un programma senza mesi. Un figlio senza budget porta il suo speso e nessun venduto: è la stessa regola di `programTotals`, quindi card programma e Program Dashboard mostrano gli stessi totali.
- **Sold:** "—" se `!hasBudget`. **Spent:** sempre la somma, come oggi. **Variance:** "—" se `!hasBudget`. **Barra:** `spentPercent(grandSpent, grandSold)`.
- I template della card programma (`portfolio.html:141-147`) e della riga programma della List (`portfolio.html:251-258`) leggono `grandSold` al posto di `grandEst`.

`pinnedSummary` (tabella Summary) resta sul phasing.

## 4. Program Dashboard

- `programTotals(metrics)` aggiunge `moneyPct = spentPercent(spentMoney, soldMoney)`.
- Il tile Budget (`program.html:53-64`) usa `totals.moneyPct` per barra, stato del colore e "% spent".
- `consumptionPct` (ore) resta per il tile Hours, le righe della lista, la riga totale e Vs time.

## 5. Test e documenti

**Test vitest**
- `js/lib/portfolio-calc.test.js`:
  - `projectMoney`: task e righe non billable esclusi; righe fuori dai mesi del progetto contate; tariffa mancante = 0; nessun fallback alla proposta; `hasBudget` falso con venduto 0;
  - `computeKpis` dà gli stessi `feesOnly`/`consumedEur` di prima.
- `js/lib/program-calc.test.js`:
  - il test del fallback diventa "a project without sold hours sells 0 even when its proposal has a fee";
  - `programTotals.moneyPct`.
- Una guardia di sorgente (in `js/lib/portfolio-calc.test.js` o in un file nuovo accanto): il template di `portfolio.html` non legge più `totalPhasing` né `grandEst`, e il tile Budget di `program.html` legge `moneyPct`.

**Cache-busting**
- Bump di `?v=N` per `js/lib/portfolio-calc.js`, `js/lib/program-calc.js`, `js/pages/portfolio.js` e `js/pages/program.js` in ogni riferimento, compresi gli `import` fra moduli `js/lib/`.

**Documenti**
- `docs/prd/reporting.md`:
  - riga 30: la nota sulla divergenza diventa la regola unica;
  - riga 41: la card;
  - riga 67: header programma;
  - la Program Dashboard: tile Budget e fallback.
- `docs/pages/portfolio.md` e `docs/pages/program.md`.
- `docs/js/lib.md`: `projectMoney`.
- `handbook/public/manual.md`: card e Program Dashboard.
- `handbook/restricted/TEST_CASES.md`: i casi della card e del tile, con i conteggi di `js/lib/test-cases-parse.test.js`.

## File Structure

| File | Cambio |
|---|---|
| `js/lib/portfolio-calc.js` | `projectMoney`; `computeKpis` la usa |
| `js/lib/portfolio-calc.test.js` | test di `projectMoney` e guardia |
| `js/lib/program-calc.js` | `projectMetrics` senza fallback, `programTotals.moneyPct` |
| `js/lib/program-calc.test.js` | fallback invertito, `moneyPct` |
| `js/pages/portfolio.js` | `cardData`, `programSummary`, `cardSpentPct` |
| `portfolio.html` | template di card, righe e programma |
| `js/pages/program.js` | `deps` senza `pipelineBudget` |
| `program.html` | tile Budget su `moneyPct` |
| pagine e moduli che citano i file sopra con `?v=N` | bump |
| `docs/prd/reporting.md`, `docs/pages/portfolio.md`, `docs/pages/program.md`, `docs/js/lib.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` | documenti |

## Criteri di accettazione

1. **Progetto senza phasing** — un progetto con ore vendute e nessun phasing (DEMO Arden Developer Hub 2026) mostra su card e List Sold = Σ ore vendute × tariffa dei task billable, Variance = Sold − Spent e la barra "N% spent".
2. **Card = Dashboard** — per lo stesso progetto Sold, Spent e percentuale della card coincidono con fee venduta, speso e percentuale del tile Budget della Dashboard.
3. **Senza venduto** — un progetto senza ore vendute mostra Sold "—", Variance "—", barra vuota e "No budget", anche con un phasing.
4. **Speso billable** — le ore di un task non billable e quelle fuori dai mesi del progetto danno lo stesso Spent su card e Dashboard.
5. **Senza date** — un progetto con ore vendute e senza Duration mostra comunque Sold.
6. **Programma** — card e riga programma del portfolio mostrano Sold, Spent e Variance uguali alla somma dei figli e una barra Σ Spent / Σ Sold, e coincidono con il tile Budget della Program Dashboard dello stesso programma.
7. **Nessun fallback** — nella Program Dashboard un progetto senza ore vendute vende 0 anche se la sua proposta ha una fee.
8. **Tile Budget** — il tile Budget della Program Dashboard mostra barra e "% spent" = speso / venduto in importo; il tile Hours mostra ancora la percentuale sulle ore.
9. **Invariati** — la tabella Summary, le linee pianificate dei burndown e i valori della Dashboard del progetto restano quelli di prima.
10. **Test** — `npm test` verde, guardie incluse.
11. **Documenti** — i file della sezione 5 descrivono il comportamento.

## Scope escluso

Dal Brief, confermato il 2026-12-30:
- la tabella Summary e la linea pianificata dei burndown, che restano sul phasing;
- la correzione dei dati DEMO;
- i programmi con valute miste;
- barra e Vs time delle righe della Program Dashboard;
- la sezione Phasing di project-config;
- `budgetBadgeHtml`.

## Decisioni aperte

1. **Sold = sole fee dei task billable, senza PTC.** Alternativa scartata: fee + PTC. Perché: scelta dell'utente; Spent non contiene mai PTC (B-072).
2. **Nessun fallback alla fee della proposta, tolto anche dalla Program Dashboard.** Alternativa scartata: fallback ovunque, oppure lasciare ogni vista com'è. Perché: scelta dell'utente; la Dashboard del progetto non lo ha.
3. **Spent = ore billable su tutto il consuntivo.** Alternativa scartata: cambiare solo Sold. Perché: scelta dell'utente.
4. **Tile Budget della Program Dashboard sugli importi.** Alternativa scartata: lasciarlo sulle ore. Perché: scelta dell'utente.
5. **Le date del progetto non nascondono più Sold.** Alternativa scartata: mantenere il vincolo di `hasDuration`. Perché: presentato nel design e approvato; la Dashboard non dipende dalle date.
6. **Spent e Variance "—" senza consuntivi.** Alternativa scartata: Spent 0 e Variance = venduto. Perché: presentato nel design e approvato; tiene il badge "No actuals available" coerente con le cifre.
7. **`computeKpis` passa da `projectMoney`.** Alternativa scartata: lasciarla con la sua copia della formula. Perché: presentato nel design e approvato; una sola definizione per le tre viste.
8. **Card programma con la regola di `programTotals`** (un figlio senza budget porta il suo speso). Alternativa scartata: escludere dal programma lo speso dei figli senza budget. Perché: presentato nel design e approvato; card programma e Program Dashboard coincidono per costruzione.

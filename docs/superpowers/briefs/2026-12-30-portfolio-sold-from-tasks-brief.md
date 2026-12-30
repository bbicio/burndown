# Brief — Portfolio: Sold, Spent e Variance dalle ore vendute dei task, come la Dashboard

**Brief started:** 2026-12-30 21:55 (ora approssimata dell'avvio di `/feature-brief`; il file è scritto alle 22:07)
**Scenario:** 2 (evoluzione)
**Origine:** domanda dell'utente del 2026-12-30 sui progetti DEMO Arden: Sold e Variance vuoti, nessuna barra di spesa, Spent valorizzato. Causa: la card legge `projects.phasing`, che i progetti DEMO non hanno.

## Comportamento attuale (main a `b654aa5d`)

**Card e righe progetto del portfolio** (`portfolio.html`, `js/pages/portfolio.js`)
- `cardData(cfg)` (`js/pages/portfolio.js:1034-1062`):
  - Sold = `totalPhasing`, la somma di `cfg.phasing[ym]` sui mesi del progetto (riga 1048), mostrata solo se `hasPhasing && hasDuration`;
  - Spent = `totalSpent`, ore × `findRate` di **tutte** le righe di consuntivo del progetto, anche dei task non billable, **limitate ai mesi del progetto** (righe 1035-1047);
  - Variance = `totalPhasing − totalSpent` (riga 1049), mostrata solo se `hasDuration && hasData && hasPhasing`.
- Barra di spesa: `cardSpentPct` = `spentPercent(totalSpent, hasPhasing ? totalPhasing : 0)` (riga 1108). Senza phasing la percentuale è `null`: barra vuota ed etichetta "No budget" (`cardSpentLabel`, riga 1110).
- I consumatori di `cardDataMap`:
  - card progetto: `portfolio.html:170-178`;
  - figli nel pannello del programma: `portfolio.html:212-213`;
  - righe figlie della List: `portfolio.html:276-283`;
  - righe progetto senza programma della List: `portfolio.html:300-307`.
- `cardData` calcola anche `budgetBadgeHtml` (fee + PTC, con fallback alla fee della proposta), ma nessun template lo mostra.

**Card e riga programma del portfolio**
- `programSummary(cfgs)` (`js/pages/portfolio.js:1008-1027`): `grandEst` = somma del phasing dei figli; `grandSpent` = consuntivo di tutte le righe nei mesi; `grandVar = grandEst − grandSpent`; valuta da `commonCurrency(cfgs)`.
- Consumatori:
  - card programma: `portfolio.html:141-147` (Sold, Spent, Variance, barra `spentPercent(grandSpent, grandEst)`);
  - riga programma della List: `portfolio.html:251-258`.

**Dashboard del progetto** (tile Budget)
- `computeKpis` (`js/lib/portfolio-calc.js:9-30`):
  - `feesOnly` = Σ `soldHours × hourlyRate` dei task billable (`billableTasks`, `js/core.js:184`);
  - `consumedEur` = Σ ore × `findRate` delle sole righe billable (`billableData`, `js/core.js:189`), senza limite di mesi.
- Percentuale: `kpiBudgetPct` = `spentPercent(consumedEur, feesOnly)` (`js/pages/portfolio.js:327-330`). Nessun fallback alla proposta; i PTC sono esclusi (B-072).

**Program Dashboard** (`program.html`, `js/lib/program-calc.js`)
- `projectMetrics` (`js/lib/program-calc.js:57-93`):
  - `soldMoney` = fee dai task billable; **se è 0 ripiega sulla fee della versione collegata** (`pipelineBudget`, righe 61-65);
  - `spentMoney` = righe billable × tariffa.
- `programTotals` (righe 98-108) somma i `soldMoney`/`spentMoney` dei progetti; `consumptionPct` è calcolato **sulle ore** (`spentPercent(spentHours, soldHours)`, riga 105).
- Il tile **Budget** (`program.html:53-64`) mostra gli importi, ma la sua barra e il suo "% spent" usano `totals.consumptionPct`, cioè la percentuale sulle ore. Il tile Hours usa la stessa percentuale.

## Comportamento atteso

1. **Sold** sulla card progetto e su ogni riga progetto della List = la fee venduta come nel tile Budget della Dashboard: Σ `soldHours × hourlyRate` dei task billable. Niente PTC, niente fallback alla fee della proposta. Non dipende più dal phasing né dalla presenza delle date del progetto.
2. **Spent** su card e righe progetto = il valore della Dashboard: ore billable × `findRate`, su tutto il consuntivo, senza limite ai mesi del progetto.
3. **Variance** = Sold − Spent, mostrata quando il progetto ha una fee venduta > 0, con il colore di `varColor`.
4. **Barra di spesa ed etichetta** = `spentPercent(Spent, Sold)`. Senza fee venduta: "No budget" e barra vuota, come oggi.
5. **Card e riga programma del portfolio**: Sold, Spent e Variance sono la somma delle stesse grandezze dei figli; la barra è `spentPercent(Σ Spent, Σ Sold)`. La valuta segue la regola attuale (`commonCurrency`).
6. **Program Dashboard**:
   - `projectMetrics` perde il fallback alla fee della proposta: un progetto senza ore vendute ha `soldMoney` 0, come nella Dashboard del progetto;
   - il tile Budget calcola barra e "% spent" sugli importi (`spentMoney / soldMoney`); il tile Hours resta sulla percentuale delle ore.
7. Card progetto, card programma e Program Dashboard mostrano per lo stesso progetto o programma gli stessi Sold e Spent della Dashboard.

## Vincoli

- Nessuna build e nessun nuovo file servito fuori da `js/`/`css/`. Ogni file `js/` modificato aumenta il suo `?v=N` in tutti i riferimenti (CLAUDE.md, "Cache-busting").
- La logica di calcolo va in un modulo puro sotto `js/lib/`, testato con vitest. Card, riga programma e Program Dashboard leggono **una sola** definizione di fee venduta e speso, non tre copie.
- Importi formattati solo con `formatMoney`, passando la valuta della riga (CLAUDE.md, "Money formatting and parsing").
- Testi visibili in inglese.
- Nessuna modifica all'API né al database.
- **Security surface:** no — nessun input, rotta, permesso, dipendenza o nuovo dato utente mostrato; cambia solo un calcolo lato client su dati già caricati.

## Criteri di accettazione

1. Un progetto con ore vendute e nessun phasing (per esempio DEMO Arden Developer Hub 2026) mostra Sold = Σ ore vendute × tariffa dei task billable, Variance = Sold − Spent e una barra con la percentuale "N% spent", sulla card e nella List.
2. Per lo stesso progetto, Sold e Spent della card coincidono con fee venduta e speso del tile Budget della Dashboard, e la percentuale della barra coincide con quella del tile.
3. Un progetto senza ore vendute mostra Sold "—", Variance "—", barra vuota ed etichetta "No budget", anche se ha un phasing.
4. Le ore consuntivate su un task non billable e quelle fuori dai mesi del progetto non cambiano più Spent della card rispetto alla Dashboard.
5. La card e la riga programma del portfolio mostrano Sold, Spent e Variance uguali alla somma dei progetti figli, e una barra `Σ Spent / Σ Sold`.
6. Nella Program Dashboard un progetto senza ore vendute contribuisce 0 al venduto anche se la sua proposta ha una fee.
7. Il tile Budget della Program Dashboard mostra barra e "% spent" uguali a `spentMoney / soldMoney`; il tile Hours mostra ancora la percentuale sulle ore.
8. La tabella Summary dei progetti selezionati e le linee pianificate dei burndown mostrano gli stessi valori di prima del ciclo.

## Fuori scope (confermato dall'utente)

- La tabella Summary dei progetti selezionati: resta sul phasing mese per mese.
- La linea pianificata dei burndown (progetto e programma): resta derivata dal phasing.
- La correzione dei dati DEMO (stato, collegamenti `cg_version_projects`, phasing): operazione dati separata, dopo il ciclo.
- Il comportamento sui programmi con valute miste.
- Nella lista progetti della Program Dashboard, la barra di consumo e "Vs time": restano sulle ore.
- La sezione Phasing di project-config.
- `budgetBadgeHtml` in `cardData`: resta com'è, anche se nessun template lo mostra.

## Domande aperte per `/brainstorming`

- Dove vive la definizione unica di fee venduta e speso: estendere `computeKpis` oppure un helper nuovo condiviso con `projectMetrics`, che ha già la stessa formula.
- La Program Dashboard e la card programma devono diventare identiche anche nel trattamento dei progetti senza fee (esclusi dal denominatore della barra ma con il loro speso nel numeratore, come oggi in `programTotals`)?
- Il campo "Duration" vuoto (progetto senza date) deve ancora nascondere Sold e Variance, come oggi, oppure no? Il Brief propone di no (punto 1 del comportamento atteso).
- La pagina e il PRD (`docs/prd/reporting.md` riga 30, la nota sulla divergenza fra portfolio e Dashboard) vanno riscritti: quali righe del PRD e del manuale descrivono Sold come phasing.

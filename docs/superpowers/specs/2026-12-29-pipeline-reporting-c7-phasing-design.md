# Pipeline reporting, ciclo 7: tab Phasing e uscite phasing di Master Data — design spec

**Date:** 2026-12-29
**Brief started:** 2026-12-28 23:45
**Brief:** `docs/superpowers/briefs/2026-12-28-pipeline-reporting-c7-phasing-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering of user data (nomi di proposte, clienti e progetti in tabella, popover, bottom sheet e `<title>` del grafico, solo binding di testo, mai `v-html`); nessuna rotta nuova o modificata, nessun input salvato

Il tab Phasing di `pipeline-reporting.html` diventa il gemello datato delle viste phasing di Master Data: legge il phasing dell'anno alla data As of, in valori reali, con il grafico **Forecast evolution** e il contatore dei deal senza date. In Master Data le uscite verso le viste phasing si nascondono dietro una costante; codice e URL restano.

## 1. Fatti verificati (2026-12-29, su `main` a `70cad24e`)

- **Tab:** Phasing è inerte (`pipeline-reporting.html:90-91`, `aria-disabled`, "Coming soon"); `TAB_SELECTABLE` lo esclude (`js/pages/pipeline-reporting.js:9`, `:642-644`). Nessun `#pr-panel-phasing`.
- **Lettura:** `GET /api/pipeline-reporting/phasing?year&asOf&kind` (`api/src/routes/pipeline-snapshots.js:117-119`) → `{ asOf, snapshotId, kind, phasingRecorded, months, entities, totals }`; entità `{ costGridId, entityId, name, stage, currency, currencyRate, phased, months: { 'YYYY-MM': { hours, amountOriginal, amountEur } } }`, Canceled inclusi; per `kind=project` `entityId` è l'id del progetto e un progetto senza `projects.phasing` non c'è; `phasingRecorded = false` → nessuna entità (`docs/api/pipeline-snapshots.md:46`). Le entità non hanno cliente né POT.
- **Deal e POT:** `GET /api/pipeline-reporting/deals` (`clientId`, `clientName`, `clientGroupId`, `feeEur` per `costGridId`, Canceled inclusi) e `/pots` (`pots`, `clientGroups`) (`docs/api/pipeline-snapshots.md:47-48`); `assignDeals(deals, pots, clientGroups)` in `js/lib/pipeline-clients.js:38` dà il POT di ogni deal con la regola del tab Clients (un deal con POT di cliente e POT di gruppo conta solo nel POT di cliente).
- **Client:** `Api.pipelineReporting` non ha `phasing` (`js/api.js:208-215`); `js/api.js?v=28` è referenziato da 22 pagine (`grep -rl "api.js?v=28" --include=*.html .`).
- **Grafico esistente:** `buildEvolutionLines` (`js/lib/pipeline-evolution-lines.js:43`) e il ResizeObserver della pagina (`js/pages/pipeline-reporting.js:441-443`); importo compatto `formatMoneyCompact` (`js/lib/money.js:47`).
- **Master Data:** voci phasing nel menu "⋯" riga (`master-pipelines.html:456-457`) e card (`:547-548`, con il separatore a `:546`), menu "Phasing" (`:692-697`) e pulsanti (`:699-700`) della testata POT; link "Open in Pipeline reporting" a `:455`, `:545`, `:691`; sottotitolo "Manage pipeline years, POT targets and phasing." (`:361`); link delle righe `rowHref` (`js/pages/master-pipelines.js:703-707`); filtri e totali `filterPhasingRows`/`phasingTotals` (`js/lib/master-pipelines.js:100`, `:112`).
- **Snapshot con phasing:** nessuno di fine mese ancora; il primo è quello del 2026-12-31.

## 2. Mappa tavole → sezioni

| Tavola | Elemento | Sezione |
|---|---|---|
| PR-18 | toolbar, chip, filtri, valuta, nota valori reali, contatore | §5.1 |
| PR-18 | Forecast evolution | §4 (`forecastSeries`), §5.3 |
| PR-18 | tabella, riga Total, piede | §4 (`phasingRows`, `phasingTotalsByCurrency`), §5.2 |
| PR-23 tablet | toolbar compatta, grafico più basso, tabella a scorrimento con colonna fissa | §5.4 |
| PR-23 phone | menu Proposal ▾, Filters, contatore, barre mensili, tocco su un mese | §4 (`monthBars`), §5.5 |
| PR-7a, PR-7b | uscite phasing di Master Data nascoste | §6 |

## 3. Dati e caricamento

- **API:** `Api.pipelineReporting.phasing(year, asOf, kind)` → `GET /pipeline-reporting/phasing?year=&asOf=&kind=` (lettura, nessun `apiSave`). `js/api.js` passa a `?v=29` in ogni pagina che lo carica.
- **Quando:** all'apertura del tab (anche da URL). Letture alla data As of: `phasing` del tipo scelto, `deals`, `pots`; `deals` e `pots` riusati se già letti per lo stesso anno e As of. Cache per `year|asOf|kind`; cambiare anno o As of la svuota; Proposal | Project legge il tipo mancante.
- **Forecast:** gli snapshot `kind = 'month_end'` con `phasingRecorded` dall'elenco snapshot già caricato dalla pagina, datati dentro l'anno della pipeline e non dopo As of; per un anno non ancora iniziato alla data As of, quelli dei 12 mesi prima del 1° gennaio. Una lettura `phasing` per ciascuno, dello stesso tipo, in parallelo, in cache con la stessa chiave. Gli snapshot su richiesta non entrano. La linea principale è la lettura As of.
- **Errori:** se una lettura fallisce, banner inline con Retry al posto di toolbar, grafico e tabella, nessun numero parziale. As of su uno snapshot con `phasingRecorded = false`: "This snapshot has no phasing recorded." al posto di grafico e tabella.

## 4. Modulo puro `js/lib/pipeline-phasing.js`

ES module con bridge `window.` per ogni export; usa `formatMoney`/`formatMoneyCompact` solo tramite i chiamanti (nessun `Intl`). Funzioni:

- `phasingRows({ reading, deals, pots, clientGroups })` → righe `{ key, kind, costGridId, entityId, versionId, name, stage, currency, currencyRate, phased, clientId, clientName, potId, months }`: entità senza Canceled; cliente dal deal con lo stesso `costGridId` (per Project, quello del deal d'origine); POT da `assignDeals`; `versionId` = `entityId` per Proposal.
- `filterRows(rows, { stages, clientId, potId })` — fasi vuote = tutte.
- `stageCounts(rows)` — conteggi per i chip, sulle righe filtrate per cliente e POT.
- `phasingTotalsByCurrency(rows, months, mode)` — `eur`: una riga EUR (somma di `amountEur`); `original`: una riga per valuta, EUR per prima, con il conteggio.
- `undatedDeals(rows, deals)` — Proposal con `phased: false`, con cliente, fase, `feeEur`; ordinate per nome.
- `forecastSeries({ readings, asOfIso, year, filters, … })` → `{ lines: [{ id, label, dashed, points: [{ month, amountEur }] }], main: { label, closedUntil, points } }`: una linea grigia tratteggiata per snapshot (label "As of <Mon D>"), la principale navy; `closedUntil` = l'ultimo mese chiuso rispetto ad As of (null se nessuno), per disegnarla piena fino lì e tratteggiata dopo. I filtri della tabella valgono per ogni linea.
- `monthBars(rows, months)` → `[{ month, amountEur, past }]` e `monthProposals(rows, month)` → righe con importo del mese, decrescente.

## 5. Pagina

### 5.1 Toolbar (desktop)

Proposal phasing | Project phasing; chip SIP · Expected · Anticipated · Committed con conteggi (`--pipeline-<stage>-bg/-color`); filtri Client e POT con i controlli già presenti nella pagina (non si aggiunge `cg-controls.js`); Clear quando un filtro è attivo; All in EUR | Original currency; uno spazio vuoto riservato (`.pr-ph-reserved`) al futuro Total / Weighted; nota "Real values · weighting not applied here yet". Solo in Proposal e con N > 0: pulsante "N deals without dates are not phased" → popover (nome con link al cost grid, cliente, fase, fee in EUR), chiuso con Esc, clic fuori, focus restituito.

### 5.2 Tabella

Colonne "Proposal · client" / "Project · client" (fissa), Stage, i dodici mesi (passato e corrente evidenziati), Total. Righe Total per valuta in testa. Celle: `formatMoney` senza simbolo nella valuta della riga (in `eur`, EUR), importo completo nel `title`, "—" per zero. Pill della valuta per righe non EUR. Nome: link `target="_blank" rel="noopener"` al cost grid (`/costgrid.html?cgId=&verId=`) o al reporting del progetto (`/portfolio.html?projectId=`). Piede: "N of M proposals shown · rounded to the unit" (o projects), legenda delle valute convertite in `eur`. Vuoto: "No proposals in Pipeline <year>." / "No rows match the current filters.".

### 5.3 Forecast evolution

SVG sopra la tabella, assi Jan–Dec dell'anno, importi sempre in EUR (anche in Original currency, sottotitolo "all in EUR"); linee dei fine mese grigie tratteggiate, linea As of navy piena sui mesi chiusi e tratteggiata dopo; legenda con una voce per linea; `<title>` per punto (data della lettura, mese, importo). Larghezza dal ResizeObserver come il grafico Evolution. Con nessun mese chiuso, la nota della tavola ("No <year> month has passed yet, so every line is a forecast. …"). Senza snapshot con phasing, solo la linea As of.

### 5.4 Tablet (768–1279px)

Toolbar compatta (PR-23): Proposal | Project, "Filters · N" che apre fasi/Client/POT, valuta, "N not phased". Grafico più basso. Tabella con scorrimento orizzontale e prima colonna `position: sticky`.

### 5.5 Phone (< 768px)

"Proposal phasing ▾" (menu Proposal / Project), "Filters" (bottom sheet con fasi, Client, POT, valuta), riga del contatore (bottom sheet con l'elenco). Al posto di grafico e tabella: barre orizzontali dei dodici mesi "<year> by month · all in EUR", importo `formatMoneyCompact`, scala sul mese più alto, mesi passati più chiari; tocco su un mese → bottom sheet con le proposte del mese (nome con link, cliente, fase, importo), decrescente. Nota "Tap a month to see its proposals. Real values · weighting not applied here yet." Nessun Forecast evolution. Target touch 44px.

### 5.6 URL e tab

`TAB_SELECTABLE` include `phasing`; il tab perde `aria-disabled`/"Coming soon" e segue lo schema degli altri (`aria-selected`, tastiera). Parametri: `tab=phasing`, `phk=project` (assente = Proposal), `amt=orig` (assente = EUR), letti e scritti da `js/lib/pipeline-reporting-view.js`; i filtri non vanno nell'URL. Total / Weighted e Compare with non cambiano il tab.

## 6. Master Data

- `export const MD_PHASING_ENTRIES_ENABLED = false;` in `js/lib/master-pipelines.js`, con `window.MD_PHASING_ENTRIES_ENABLED`; letta dal componente come proprietà `data`/computed.
- `v-if` sulla costante per: le due voci del menu riga, le due voci e il separatore che le precede nel menu card, il menu "Phasing" e i due pulsanti della testata POT.
- Il livello `?year=Y&phasing=proposal|project`, con il suo Export XLS, resta raggiungibile e invariato.
- Link "Open in Pipeline reporting" della testata POT → `/pipeline-reporting.html?year=<year>&tab=phasing`; quelli dei menu invariati.
- Sottotitolo della card → "Manage pipeline years and POT targets."
- `?v=` di `js/lib/master-pipelines.js` e `js/pages/master-pipelines.js` alzati ovunque.

## 7. Test, verifica visiva, documenti

- **vitest** `js/lib/pipeline-phasing.test.js`: join cliente/POT (POT di cliente contro POT di gruppo), Canceled esclusi, Project con il cliente del deal d'origine, filtri e conteggi, totali `eur` e `original`, deal senza date, finestra degli snapshot del Forecast (anno in corso, anno non iniziato, snapshot dopo As of esclusi, on-request esclusi), `closedUntil`, barre e proposte del mese. **Parità**: su dati senza filtro POT, `phasingTotalsByCurrency` = `phasingTotals` e `filterRows` = `filterPhasingRows`.
- **URL:** casi `phk`/`amt`/`tab=phasing` nei test di `js/lib/pipeline-reporting-view.js`.
- **Template guard** (nuovo o esteso) su `pipeline-reporting.html`: tab Phasing senza `aria-disabled`, pannello `#pr-panel-phasing`, nessun link `/api/exports` nel pannello, nessun `v-html` nel pannello.
- **Master Data:** i test che verificano le voci e i pulsanti phasing (elenco con `grep -rln 'phasing' js/lib scripts`) vengono aggiornati: a costante spenta le uscite mancano, il livello phasing resta; link della testata con `tab=phasing`.
- **Guard esistenti:** `nav-shell-guard`, `page-head-guard`, `money-guard`, `dates-guard`, `security-headers-guard`, `foundations-guard`, `master-data-guard`, `doc-paths-guard`, `save-contract-guard`.
- **Nessun cambio** a `test-api.js` né ai test del backend.
- **Visiva:** `scripts/shoot.mjs` a 1440, 1024, 390 contro PR-18 e PR-23, PNG riletti.
- **Manuali:** nuovi casi in `handbook/restricted/TEST_CASES.md` per il tab; `MD-15` aggiornato.
- **Documenti:** `docs/pages/pipeline-reporting.md`, `docs/pages/config.md`, `docs/js/lib.md`, `handbook/public/manual.md`.

## Criteri di accettazione

1. **Tab selezionabile** — il tab Phasing si apre con mouse, tastiera e `?tab=phasing`.
2. **Parità con Master Data** — As of = Today, senza filtro POT: righe e importi EUR di Proposal coincidono con la vista Proposal phasing di Master Data per lo stesso anno (Canceled e Draft esclusi da entrambe); idem Project.
3. **Lettura alla data** — As of = snapshot con phasing: tabella e totali dello snapshot; snapshot senza phasing: il messaggio, nessun numero.
4. **Filtri** — chip, Client, POT e valuta filtrano e ricalcolano la riga Total; il POT segue la regola del tab Clients.
5. **Valori reali** — Total / Weighted non cambia nessun numero del tab; la nota dei valori reali è visibile.
6. **Deal senza date** — il contatore conta i deal Proposal con `phased: false`, apre il popover (bottom sheet su phone) e manca con N = 0 e in Project.
7. **Forecast evolution** — il Forecast disegna una linea per ogni snapshot di fine mese con phasing nella finestra di §3 e la linea As of, piena sui mesi chiusi; senza snapshot solo la linea As of.
8. **Small screens** — tablet: tabella a scorrimento con prima colonna fissa; phone: barre mensili e proposte del mese al tocco; 44px.
9. **Nessun export** — il tab non ha pulsanti né link di export.
10. **Uscite di Master Data** — nessuna voce né pulsante phasing nei menu e nella testata POT; `?year=Y&phasing=proposal` apre ancora la vista; il link della testata porta a `tab=phasing`.
11. **Test** — `npm test` verde, guard inclusi; `?v=` allineati.
12. **Documenti** — `docs/pages/pipeline-reporting.md`, `docs/pages/config.md`, `docs/js/lib.md` e `handbook/public/manual.md` descrivono il tab e le uscite nascoste.

## Scope escluso

Total / Weighted sul phasing (solo lo spazio riservato); export dal tab; rimozione delle viste phasing di Master Data, del loro codice, dell'URL e delle rotte `/api/reporting/phasing`/`project-phasing`; ogni modifica al backend; pesi su deal, POT, clienti o phasing; board, scheda POT, pagina e drawer POT.

## Decisioni aperte

1. **Approccio A: modulo nuovo `js/lib/pipeline-phasing.js` e grafico SVG.** Alternativa scartata: riusare `filterPhasingRows`/`phasingTotals` di Master Data, oppure Chart.js. Perché: presentato nel design e approvato dall'utente il 2026-12-28; il codice di Master Data sarà rimosso e Chart.js aggiungerebbe un CDN alla pagina.
2. **Cliente e POT per join lato client con `deals` e `assignDeals`.** Alternativa scartata: aggiungerli alla rotta del phasing. Perché: backend escluso dall'utente; il POT segue la regola del tab Clients e può differire da Master Data su un cliente con POT proprio dentro un gruppo con POT.
3. **Forecast: tutti gli snapshot di fine mese con phasing dell'anno (dei 12 mesi prima, per un anno non iniziato), fino ad As of.** Alternativa scartata: gli ultimi tre, oppure un numero selezionabile. Perché: decisione dell'utente.
4. **Linea As of piena sui mesi chiusi, tratteggiata dopo; linee dei fine mese sempre tratteggiate.** Alternativa scartata: una linea "congelata" dei mesi chiusi, oppure nessuna distinzione. Perché: decisione dell'utente.
5. **Canceled esclusi da righe, chip, conteggi e grafico.** Alternativa scartata: chip Canceled spento di default. Perché: decisione dell'utente.
6. **Deal senza date in un popover, solo in Proposal.** Alternativa scartata: righe in fondo alla tabella, oppure un drawer. Perché: decisione dell'utente.
7. **Solo il link della testata POT di Master Data apre `tab=phasing`.** Alternativa scartata: tutti i link, oppure nessuno. Perché: decisione dell'utente.
8. **Forecast sempre in EUR e assente sul phone.** Alternativa scartata: seguire Original currency. Perché: presentato nel design e approvato dall'utente; valute diverse non si sommano, PR-23 non ha il grafico sul phone.
9. **`phk` e `amt` nell'URL, filtri no.** Alternativa scartata: anche i filtri. Perché: presentato nel design e approvato dall'utente; come Master Data.
10. **Sottotitolo della card di Master Data senza "phasing".** Alternativa scartata: lasciarlo. Perché: presentato nel design (sezione 4) e approvato dall'utente.

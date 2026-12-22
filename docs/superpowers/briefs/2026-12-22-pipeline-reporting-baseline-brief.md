# Brief — Pipeline reporting: Baseline di un anno Upcoming (grafico Evolution e Movements · Between dates)

**Brief started:** 2026-12-22 12:31
**Scenario:** 2 (evoluzione)
**Origine:** decisione dell'utente al Gate 2 del ciclo E2 (`docs/superpowers/reports/2026-12-22-pipeline-reporting-e2-year-grid-finish-cycle.md`, Roadmap notes), merge `9876c85a`.

Un anno **Upcoming** è un anno del pipeline successivo all'anno di oggi in Europe/Rome (esempio: il 2027 visto il 2026-12-22): non ha ancora fine mese propri, ma ha già proposte live.

## Comportamento attuale (main a `b93744c3`)

**Grafico Evolution**
- L'asse ha sempre dodici mesi, gennaio–dicembre (`js/lib/pipeline-evolution-series.js:10`, `:56`).
- La colonna Today esiste solo nell'anno in corso: `todayMonth` vale 0 quando `year !== currentYear` (`js/lib/pipeline-evolution-series.js:52-54`, `:65`). Per un anno Upcoming tutti i mesi hanno quindi `source: null` e `hasData` è falso (`:61-78`, `:94`).
- Gli snapshot `month_end` di un altro anno sono ignorati (`js/lib/pipeline-evolution-series.js:59`; test `js/lib/pipeline-evolution-series.test.js:32`).
- `currentYear` è l'anno del browser (`js/pages/pipeline-reporting.js:43`, passato a `:173`).
- Stacked disegna griglia, asse e dodici bande vuote non interattive con `aria-label` "<Month>: no data" (`pipeline-reporting.html:253-282`; `js/lib/pipeline-evolution-chart.js:154-157`, `:175`). Lines disegna griglia e asse senza linee né punti (`pipeline-reporting.html:318-331`; `js/lib/pipeline-evolution-lines.js:91-93`). Table non ha righe e mostra il testo vuoto (`js/lib/pipeline-reporting-view.js:340-361`; `pipeline-reporting.html:361`).
- La linea del target in vigore e le milestone compaiono se ci sono revisioni del target (`js/lib/pipeline-evolution-chart.js:99`, `:188-208`); senza un mese di Today non c'è la linea di oggi (`:111-112`).
- La frase "<year> has not started yet." (`evoEmptyText`, `js/pages/pipeline-reporting.js:206-215`) compare finché l'anno non ha uno snapshot di fine mese (`pipeline-reporting.html:250`, `:361-363`).
- Nessuna colonna è cliccabile, quindi né popover né clic che imposta As of (`pipeline-reporting.html:268`, `:339`; `js/pages/pipeline-reporting.js:603-638`).
- Il dato live dell'anno esiste già: `GET /api/pipeline-reporting/reading?year=&asOf=today` restituisce i totali per fase delle proposte live di quell'anno (`api/src/services/pipeline-snapshots.js:24-36`, `:212-213`, `:250-268`) e alimenta tile e barra (`js/pages/pipeline-reporting.js:124-126`); la serie lo riceve come `today` ma per un anno Upcoming non lo legge.

**Movements · Between dates**
- Compare with di default è l'ultimo `month_end` della lista globale degli snapshot, di qualunque anno (`js/lib/pipeline-reporting-view.js:31-48`; la lista è globale, `api/src/services/pipeline-snapshots.js:164-175`). Per il 2027 visto il 2026-12-22 è quindi, per esempio, il fine mese del 30 novembre 2026.
- `GET /api/pipeline-reporting/deals?year=2027&asOf=<snapshot>` restituisce le righe di quello snapshot che erano già nel pipeline 2027 (`api/src/services/pipeline-snapshots.js:206-213`).
- `classifyMovements` confronta le due liste per `costGridId` nelle righe lost, won, new, advanced, movedBack, valueChanged e removed (`js/lib/pipeline-movements.js:5-13`, `:23-37`, `:40-73`). Un deal entrato nel 2027 dopo quella data risulta "New", uno uscito "Removed". La card mostra "<data> → <data>", righe con conteggio e delta, e la riconciliazione (`pipeline-reporting.html:447-484`).
- Le tile riportano la variazione "vs <data dello snapshot>" (`js/lib/pipeline-reporting-view.js:122-140`).
- Senza alcuno snapshot compaiono il banner "No snapshots yet…" (`pipeline-reporting.html:138-142`) e il testo vuoto di Movements (`js/pages/pipeline-reporting.js:137-141`).

**Griglia Over the year (ciclo E2, già fatta)**
- Il server decide "Upcoming" confrontando l'anno di `todayInRome()` con `year` (`api/src/lib/pipeline-year-grid.js:23`, `:53`; `api/src/services/pipeline-snapshots.js:237`) e aggiunge una colonna `baseline` live (`api/src/lib/pipeline-year-grid.js:54-94`); il browser la mostra come prima colonna "Baseline" (`js/lib/pipeline-year-grid.js:70-87`).

## Comportamento atteso

Solo per un anno **Upcoming**; un anno iniziato non cambia.

**Grafico Evolution: colonna 0 "Baseline"**
- Prima di gennaio c'è una colonna "Baseline" con i totali live per fase delle proposte dell'anno, la stessa lettura live di tile e barra.
- Si comporta come una colonna Today, in ogni vista:
  - Stacked: una barra;
  - Lines: il primo punto di ogni linea;
  - Table: una riga "Baseline";
  - Mix: le quote per fase.
- Total / Weighted si applica come alle altre colonne.
- Un clic sulla colonna imposta As of a Today; popover e dettaglio fissato funzionano come per la colonna Today.
- La frase "<year> has not started yet." resta.

**Movements · Between dates: elenco al posto del confronto**
- La card Movements elenca tutti i deal dell'anno con nome, cliente, fase e fee attuali, più il totale. Non c'è colonna di variazione né confronto.
- L'elenco è ordinato per fase (Committed, Anticipated, Expected, SIP) e poi per fee decrescente, senza filtri.
- Un clic su un deal apre il drawer della sua storia.
- Compare with è nascosto e le tile non mostrano la variazione "vs <data>".
- La vista Over the year resta com'è.

**Regola di "Upcoming"**
- Anno del pipeline maggiore dell'anno di oggi in Europe/Rome, lo stesso criterio che la griglia E2 usa sul server.

## Vincoli

- Nessuna scrittura; nessuna migrazione.
- La Baseline è sempre la situazione live, mai uno snapshot memorizzato.
- Dati live dalla lettura già esistente (`reading`/`deals` con `asOf=today`); un'eventuale rotta nuova va motivata in `/brainstorming`.
- Draft non compare mai; Canceled resta fuori dai totali come oggi.
- Valori come nel resto della pagina: `formatMoney` di `js/lib/money.js`, nessun `Intl.NumberFormat`; colori di fase dai token `--pipeline-<stage>-bg/-color`; solo `var(--…)`.
- Nomi di deal e clienti solo con `{{ }}`, mai `v-html`; testo in inglese; nessun `alert()`/`confirm()`.
- Cache-busting: ogni file versionato toccato porta tutti i suoi `?v=` allo stesso nuovo N.
- Stesse larghezze già supportate dalla pagina (1440, 1024, 390), senza scroll orizzontale della pagina.
- **Security surface:** yes — rendering of user data (nomi di deal e clienti nell'elenco di Between dates).

## Criteri di accettazione

1. **Baseline nel grafico:** per un anno Upcoming, Evolution mostra una colonna "Baseline" prima di gennaio con i totali live per fase, in Stacked, Lines, Table e Mix; Total / Weighted la cambia come le altre colonne.
2. **Clic e dettaglio:** un clic sulla colonna Baseline imposta As of a Today; popover e dettaglio fissato mostrano i valori per fase.
3. **Anni iniziati invariati:** l'anno in corso e gli anni passati non hanno colonna Baseline in Evolution e mantengono il confronto in Between dates.
4. **Elenco in Between dates:** per un anno Upcoming, Movements · Between dates elenca tutti i deal dell'anno con nome, cliente, fase e fee attuali e il totale, ordinati per fase e poi fee decrescente, senza colonna di variazione.
5. **Niente confronto:** per un anno Upcoming, Compare with non compare e le tile non mostrano "vs <data>".
6. **Drawer:** un clic su un deal dell'elenco apre il drawer della sua storia.
7. **Regola Upcoming:** il passaggio da Upcoming ad anno in corso segue l'anno di oggi in Europe/Rome; il 1° gennaio l'anno non è più Upcoming.
8. **Testo:** nomi di deal e clienti con markup appaiono come testo.
9. **Schermi:** a 1440, 1024 e 390 la colonna Baseline e l'elenco si leggono senza scroll orizzontale della pagina.

## Scope escluso (confermato dall'utente)

- Baseline per l'anno in corso o per anni passati.
- Baseline memorizzata (uno snapshot T0 salvato): resta sempre live.
- Modifiche alla griglia Over the year (ha già la sua colonna Baseline).
- Modifiche alla linea del target e alle milestone.
- Filtro degli snapshot di altri anni nel menu As of.
- Tab Clients e Phasing (cicli 6 e 7).
- Esportazioni.
- Menu dell'anno e pill Upcoming.

## Domande aperte per `/brainstorming`

1. Con As of su uno snapshot di un altro anno (il menu lo permette), un anno Upcoming mostra comunque l'elenco o torna al confronto? E la colonna Baseline del grafico resta selezionabile?
2. Posizione e forma della colonna Baseline nelle viste: larghezza rispetto ai mesi, etichetta sull'asse ("Baseline" più la data?), separazione visiva da gennaio, e la linea del target che oggi parte da gennaio.
3. Lines: un solo punto Baseline con i mesi vuoti; serve un segno che lo distingua da un mese?
4. L'anno di riferimento nel browser: oggi Evolution usa l'anno del browser e la griglia quello di Roma; quale fonte usa la Baseline del grafico, e va allineata con l'elenco di Between dates?
5. Elenco di Between dates: colonne esatte (fee in EUR o nella valuta del deal?), riga dei Canceled (inclusi o esclusi dall'elenco?), stato vuoto ("No deals in <year> yet.") e layout sul telefono.
6. Il banner "No snapshots yet…" e il testo vuoto di Movements quando non esiste alcuno snapshot: come convivono con l'elenco?

Brief ready. Next step: /brainstorming.

# Brief — Pipeline reporting: Weighted nei tab Phasing e Clients, vista "Sold vs planned"

**Brief started:** 2026-12-29 02:40
**Scenario:** 2 (evoluzione)
**Origine:** conversazione del 2026-12-29 dopo il merge del ciclo 7 (`6d325f5b`): l'utente ha notato che Total / Weighted cambia solo l'Overview, ha approvato i pesi nei tab Phasing e Clients con il raggiungimento POT sempre sul reale, e ha chiesto nello stesso ciclo una terza vista del grafico del Phasing che confronti il phasing dei proposal con quello dei progetti **a prescindere dalla conversione** (non solo i proposal con progetto). Precede il ciclo privacy dell'assistant.

## Comportamento attuale (main a `e9622a26`)

**Interruttore Total / Weighted**
- È nella testata della pagina, valido per tutti i tab (`pipeline-reporting.html:68-73`); `setReading` cambia `state.reading` e l'URL, senza richieste (`js/pages/pipeline-reporting.js:1455-1459`).
- Lo usano solo l'Overview (tessere, nota pesi, barra degli stage, grafico Evolution, riconciliazione di Movements "Between dates", lista dell'anno futuro): `buildTiles` in `js/lib/pipeline-reporting-view.js:160-241`, `weighted` passato a `upcomingDealList` (`js/pages/pipeline-reporting.js:367`).
- I pesi di ogni data vengono dagli snapshot: ogni snapshot ha i pesi in vigore quando è stato preso (`weightsOf`, `api/src/services/pipeline-snapshots.js:145`); la lettura live usa `pipeline_stage_weights` (`currentWeights`, `:39-42`). L'Overview legge ogni data con i suoi pesi (nota `weightsNote`, `js/lib/pipeline-reporting-view.js:160-164`).

**Tab Clients**
- Nota "Real values · weighting not applied here yet" (`pipeline-reporting.html:642`).
- Colonne POT target, Committed, Anticipated, Total e "POT achievement · C + A" (`pipeline-reporting.html:857-861`); vista By owner con Committed/Anticipated (`:728-729`).
- Importi da `amounts()` su `feeEur` reale (`js/lib/pipeline-clients.js:85-97`); raggiungimento `achievement(committed + anticipated, target)` (`:141`, `potDetails` `:270-287`; `achievement` in `js/lib/master-pipelines.js:48`).

**Tab Phasing**
- Nota "Real values · weighting not applied here yet" (`pipeline-reporting.html:1095`) e spazio riservato `.pr-ph-reserved` per un interruttore futuro (`:1173`).
- Il riquadro grafico mostra solo **Forecast evolution**, sempre in EUR, non su smartphone (`pipeline-reporting.html:1098-1101`); serie da `forecastSeries` (`js/lib/pipeline-phasing.js:166-182`).
- La tabella mostra **o** Proposal phasing **o** Project phasing (`phk`), mai insieme; ogni tipo è una lettura separata di `GET /api/pipeline-reporting/phasing?kind=` (`api/src/routes/pipeline-snapshots.js:117-130`), messa in cache per `year|asOf|kind`.
- Ogni riga di progetto porta il `costGridId` del proposal da cui viene (`phasingRowsFor`, `api/src/services/pipeline-snapshots.js:47-72`), quindi stage, cliente e POT del suo deal; i filtri Stage/Client/POT valgono già per entrambi i tipi (`filterPhasing`, `js/lib/pipeline-phasing.js:54`).
- Gli snapshot registrano il phasing di **entrambi** i tipi (`phasingRowsFor` scrive proposal e project; `readPhasing` li rilegge per `kind`, `:389-418`); gli snapshot presi prima del ciclo 3 hanno `phasing_recorded = false`.
- Un progetto senza `projects.phasing` non è elencato; i proposal senza date sono nel popover "N deals without dates are not phased".

**Altre viste**
- Movements "Over the year" ignora l'interruttore e mostra sempre i valori reali (`pipeline-reporting.html:449`, `docs/pages/pipeline-reporting.md` "Movements over the year").
- Il drawer Deal history mostra Fee, Fee over time e la timeline a valori reali; l'unico peso mostrato è "Weight in force N%" (`docs/pages/pipeline-reporting.md` "Deal history drawer", `js/lib/pipeline-deal-history.js`).
- La tabella del tab Snapshots mostra già totale e pesato per riga (`buildSnapshotRows`, `js/lib/pipeline-reporting-view.js`, campi `total`, `weighted`, `weights`).

## Comportamento atteso

1. **Phasing in Weighted**: con Weighted scelto, ogni importo del tab Phasing (celle, righe Total, barre smartphone e fogli del mese) è l'importo reale × il peso dello stage del deal, con i pesi della data letta (As of); la nota "Real values…" lascia il posto a una nota con i pesi in vigore. In Total resta come oggi.
2. **Forecast evolution in Weighted**: ogni linea di snapshot è pesata con i pesi registrati in quello snapshot, la linea As of con quelli dell'As of.
3. **Clients in Weighted**: gli importi per POT, per cliente senza POT e per owner sono pesati; **"POT achievement · C + A" resta sempre sui valori reali** in entrambe le letture, e la pagina lo dice.
4. **Movements "Over the year" e drawer Deal history in Weighted** (incluso per decisione dell'utente, 2026-12-29): gli importi che mostrano (nella griglia la colonna Fee; nel drawer la tessera Fee e il grafico Fee over time) sono pesati con il peso dello stage del deal alla data di ciascun punto; le pill di stage restano come sono.
4b. **Dove i pesi non si applicano** (il tab Snapshots, che mostra già entrambe le colonne, ed eventuali altri punti emersi): l'interruttore non viene ignorato in silenzio — la pagina dice che quella vista non dipende dall'interruttore.
5. **Terza vista del grafico del Phasing, "Sold vs planned"**: il riquadro grafico ha due viste, Forecast evolution | Sold vs planned. Sold vs planned disegna due linee sull'anno dell'As of: **tutti** i proposal dell'anno (Canceled e Draft esclusi, come la tabella) e **tutti** i progetti generati da quei proposal, indipendentemente da quali proposal abbiano un progetto. I filtri Stage/Client/POT valgono per entrambe le linee; in Weighted la linea dei proposal è pesata e quella dei progetti è pesata con lo stage del suo deal (stesso criterio del punto 1).
6. Sold vs planned funziona anche con un As of su snapshot che abbia registrato il phasing; su uno snapshot senza phasing mostra lo stesso messaggio del tab.

## Vincoli

- Solo frontend, se i dati bastano: entrambe le letture del phasing e i pesi di ogni data sono già disponibili (vedi sopra). Se `/brainstorming` scopre che serve il backend (per esempio i pesi nella risposta del phasing), il ciclo cambia classe e va detto.
- Denaro solo con `formatMoney`/`formatMoneyCompact` di `js/lib/money.js`; grafico in EUR come il Forecast; mai valute mescolate in un totale.
- Nessun `v-html`, nessuno script inline (CSP); `?v=N` aggiornato su ogni file toccato; testo per l'utente in inglese.
- Le tre viste (desktop, tablet, smartphone) restano coerenti con le tavole PR-18 e PR-23; la vista Sold vs planned su smartphone va decisa (oggi lo smartphone non ha grafici nel Phasing).
- Pagina admin/sysadmin, nessun cambio di permessi.
- **Security surface:** no — nessun input nuovo, nessuna rotta, nessun permesso, nessun dato utente reso in modo nuovo (nomi già resi come testo), nessuna dipendenza.

## Criteri di accettazione

1. **Phasing pesato** — con Weighted, una cella del Phasing vale importo reale × peso dello stage del deal alla data letta, e le righe Total sono la somma delle celle pesate (test su `js/lib/pipeline-phasing.js`).
2. **Total invariato** — con Total, tab Phasing e Clients mostrano gli stessi numeri di oggi (test).
3. **Forecast pesato per data** — in Weighted ogni linea di snapshot usa i pesi registrati in quello snapshot (test con due snapshot dai pesi diversi).
4. **Clients pesato, raggiungimento reale** — in Weighted Committed, Anticipated e Total per POT, per cliente senza POT e per owner sono pesati, e "POT achievement · C + A" è identico a quello in Total (test su `js/lib/pipeline-clients.js`).
5. **Note dei pesi** — in Weighted Phasing e Clients mostrano i pesi in vigore al posto di "Real values · weighting not applied here yet"; dove i pesi non si applicano la pagina lo dice (verifica a mano).
5b. **Over the year e drawer pesati** — in Weighted la colonna Fee della griglia e la tessera Fee / il grafico Fee over time del drawer sono pesati con il peso dello stage alla data di ogni punto; in Total restano come oggi (test su `js/lib/pipeline-year-grid.js` e `js/lib/pipeline-deal-history.js`).
6. **Sold vs planned, insiemi** — la linea proposal somma tutte le righe proposal filtrate, la linea project tutte le righe project filtrate, senza richiedere che un proposal abbia un progetto (test con un proposal senza progetto e un progetto il cui proposal è in un altro stage).
7. **Sold vs planned, filtri e pesi** — Stage/Client/POT cambiano entrambe le linee; in Weighted la linea proposal è pesata (test).
8. **Sold vs planned, snapshot** — con un As of su snapshot con phasing le linee usano quello snapshot; senza phasing compare "This snapshot has no phasing recorded." (test o verifica a mano).
9. **Viste** — desktop, tablet e smartphone verificati con `scripts/shoot.mjs` contro le tavole, PNG letti.
10. **Test** — `npm test` verde; `TEST_CASES.md`, `docs/pages/pipeline-reporting.md`, `docs/prd/pipeline.md` §4.10 e il manuale aggiornati.

## Scope escluso esplicitamente (confermato dall'utente il 2026-12-29)

- Actuals (consuntivi da timesheet) come terza linea di Sold vs planned.
- Modificare i pesi degli stage o la loro storia; pesi per deal o per POT.
- Pesare la percentuale di raggiungimento POT, o aggiungere un raggiungimento pesato.
- Export del tab Phasing.
- Rimozione delle viste phasing di Master Data e delle rotte `/api/reporting/phasing` / `project-phasing`.
- Modifiche al backend, salvo la storia dei pesi e i campi `weights`/`weight` nelle risposte, entrati nel brainstorming del 2026-12-29 per decisione dell'utente (Spec `docs/superpowers/specs/2026-12-29-pipeline-reporting-weighted-sold-vs-planned-design.md`, decisioni 1-2).

## Domande aperte per `/brainstorming`

1. In Clients, Committed e Anticipated pesati accanto a un raggiungimento C + A reale: la riga non torna più a occhio. Mostrare pesato solo il Total? Aggiungere una colonna Weighted invece di sostituire? Come scriverlo.
2. Sold vs planned: linee cumulative o mensili (proposta: cumulative, mensili nel tooltip)? Una riga di delta?
3. Dove si trova il selettore Forecast evolution | Sold vs planned, e se sta nell'URL.
4. Smartphone: Sold vs planned assente, come il Forecast, o una forma ridotta (es. due barre per mese)?
5. Dove i pesi non si applicano: interruttore disattivato con tooltip, o nota nella vista? E il tab Snapshots, che mostra già entrambe le colonne: lasciare l'interruttore attivo senza effetto o disattivarlo?
6. Lo spazio riservato `.pr-ph-reserved` resta vuoto o sparisce, visto che vale l'interruttore della testata?
7. Over the year e drawer: la griglia (`GET /api/pipeline-reporting/year-grid`) e la storia del deal (`deal-history`) portano i pesi di ogni mese/snapshot, o serve il backend (escluso salvo necessità)? Il drawer mostra già "Weight in force N%": basta per pesare ogni punto? La griglia oggi è "indipendente da Total / Weighted" per scelta del ciclo E2: quella frase della documentazione va riscritta.
8. Pesi della lettura live: la risposta del phasing non porta i pesi; vanno presi da `now.weights` (Overview) e, per gli snapshot del Forecast, dalla lista snapshot — confermare che bastino senza toccare l'API.

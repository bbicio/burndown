# Pipeline reporting: Weighted in tutta la pagina e vista "Sold vs planned" — design spec

**Date:** 2026-12-29
**Brief started:** 2026-12-29 02:40
**Brief:** `docs/superpowers/briefs/2026-12-29-pipeline-reporting-weighted-sold-vs-planned-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (`PUT /api/app-settings/stage-weights` scrive anche una riga di storia; `deal-history`, `phasing` e `year-grid` aggiungono campi alla risposta; nessuna rotta nuova, nessun permesso cambiato) e rendering of user data (nomi già resi, solo binding di testo, mai `v-html`)

L'interruttore Total / Weighted della testata vale in ogni vista di `pipeline-reporting.html` dove un importo dipende dallo stage: Phasing (tabella, Forecast, barre del telefono), Clients (solo il Total), Movements "Over the year" (la fee), drawer Deal history. Il raggiungimento POT resta sempre sui valori reali. I pesi diventano storici, così ogni punto è pesato con i pesi in vigore alla sua data. Il riquadro grafico del Phasing ha una seconda vista, **Sold vs planned**, che confronta il phasing di tutti i proposal con quello di tutti i progetti.

## 1. Fatti verificati (2026-12-29, su `main` a `e9622a26`)

- **Interruttore:** `pipeline-reporting.html:68-73`; `setReading` cambia `state.reading` e l'URL, nessuna richiesta (`js/pages/pipeline-reporting.js:1455-1459`). Oggi lo usano solo l'Overview (`buildTiles`, `js/lib/pipeline-reporting-view.js:160-241`) e la lista dell'anno futuro (`js/pages/pipeline-reporting.js:367`).
- **Pesi:** una riga sola, `pipeline_stage_weights` (`api/src/db/migrations/041_pipeline_target_weights.sql:21-31`, seed 1/70/90/100); `PUT /api/app-settings/stage-weights` la aggiorna con `versionedWrite` (`api/src/routes/app-settings.js:207-223`). Ogni snapshot copia i pesi del suo momento (`w_sip`…, `weightsOf`, `api/src/services/pipeline-snapshots.js:145`); la lettura live usa `currentWeights` (`:39-42`). Nessuna storia interrogabile dei pesi.
- **Phasing:** `GET /api/pipeline-reporting/phasing?year&asOf&kind` (`api/src/routes/pipeline-snapshots.js:117-130`, `readPhasing` `api/src/services/pipeline-snapshots.js:389-418`): niente pesi nella risposta. Gli snapshot registrano entrambi i tipi (`phasingRowsFor`, `:47-72`); ogni riga project porta il `costGridId` del proposal d'origine, quindi stage, cliente e POT del deal; i filtri valgono per entrambi i tipi (`filterPhasing`, `js/lib/pipeline-phasing.js:54`). Forecast: `forecastSeries` (`:166-182`), geometria in `js/lib/pipeline-forecast-chart.js`.
- **Clients:** importi da `amounts()` su `feeEur` (`js/lib/pipeline-clients.js:85-97`); raggiungimento `achievement(committed + anticipated, target)` (`:141`, `potDetails` `:257-293`); colonne in `pipeline-reporting.html:857-861` (By client) e `:728-729` (By owner); nota "Real values · weighting not applied here yet" a `:642` e `:1095`; spazio riservato `.pr-ph-reserved` a `:1173`.
- **Over the year:** `readYearGrid` (`api/src/services/pipeline-snapshots.js:335-352`) non legge i pesi; la colonna Fee è la fee di oggi in EUR; le celle sono pill di stage (`js/lib/pipeline-year-grid.js`).
- **Deal history:** le voci da snapshot hanno `weight` (`STAGE_WEIGHT_COLUMN`, `api/src/services/pipeline-snapshots.js:421`, `readDealHistory` `:426`); gli eventi del change log no. `js/lib/pipeline-deal-history.js:3` dichiara "No weighted value is ever produced here"; mostra "Weight in force N%" (`:36`).
- **Snapshots tab:** ogni riga ha già `total` e `weighted` (`buildSnapshotRows`, `js/lib/pipeline-reporting-view.js`).
- **Token grafici:** `--chart-phasing` e `--chart-committed` (`css/tokens.css:129-130`). Ultima migrazione: `043_pipeline_snapshot_phasing.sql`.

## 2. Regola del pesato

`weighAmount(amount, stage, weights)` in `js/lib/pipeline-reporting-view.js`: `amount × weights[stage] / 100` per SIP, Expected, Anticipated, Committed; `amount` invariato quando `weights` è null (lettura Total). Canceled e Draft restano esclusi dove lo sono oggi. Le righe Total sono la somma delle celle pesate. Gli importi pesati sono arrotondati solo alla visualizzazione, come oggi.

## 3. Storia dei pesi (backend)

- **Migrazione `044_pipeline_stage_weight_history.sql`:** tabella `pipeline_stage_weight_history` (`id UUID`, `sip`, `expected`, `anticipated`, `committed` SMALLINT con gli stessi CHECK di `pipeline_stage_weights`, `effective_from TIMESTAMPTZ NOT NULL`, `entered_by UUID REFERENCES users(id) ON DELETE SET NULL`), indice su `effective_from DESC`. La migrazione inserisce una riga con i pesi correnti di `pipeline_stage_weights` (o il seed se manca) ed `effective_from = '-infinity'`, solo se la tabella è vuota. Nessuna rotta aggiorna o cancella una riga.
- **`PUT /api/app-settings/stage-weights`:** dentro la `write` di `versionedWrite`, dopo l'UPDATE, `INSERT` di una riga di storia con `effective_from = NOW()` ed `entered_by = req.user.id`. Validazione, 400/409 e risposta invariate; un PUT rifiutato non scrive storia.
- **`weightsAt(history, at)`** (pura, `api/src/lib/pipeline-reporting.js`): la riga con il più grande `effective_from <= at`; `history` ordinata o no; con storia vuota i pesi di default.
- **Risposte:**
  - `deal-history`: ogni evento del change log ha `weight` = peso del suo stage con `weightsAt(history, at)`; le voci da snapshot tengono il peso registrato; la voce live usa i pesi correnti. Una sola lettura della storia per richiesta.
  - `phasing`: aggiunge `weights` (dello snapshot, o correnti per Today).
  - `year-grid`: aggiunge `weights` correnti.
- Gli snapshot non cambiano.

## 4. Weighted nelle viste (frontend)

- **Phasing.** In Weighted celle, righe Total e piede pesati con `reading.weights`; il `title` della cella dà entrambi gli importi ("€ 90.000 weighted · € 100.000 real"). Original currency: stessa regola per valuta. Telefono: barre e foglio del mese pesati. La nota "Real values · weighting not applied here yet" diventa in Weighted "Weighted · SIP 1 · Exp 70 · Ant 90 · Com 100 %" (pesi della lettura) e sparisce in Total. `.pr-ph-reserved` è rimosso.
- **Forecast evolution.** In Weighted ogni linea di snapshot usa i pesi di quello snapshot (dalla lista snapshot), la linea As of `reading.weights`; se i pesi delle linee differiscono, sotto il grafico la nota "Weights differ between these dates · each line is read with its own weights".
- **Clients.** In Weighted solo il Total diventa pesato e la colonna si chiama "Weighted": righe POT, clienti senza POT, By owner, riga totale e drawer POT (totale; i proposal elencati con la fee reale). Committed, Anticipated e "POT achievement · C + A" restano reali; in Weighted l'intestazione del raggiungimento è "POT achievement · C + A · real values". La nota di `:642` segue la regola del Phasing.
- **Over the year.** In Weighted la colonna Fee è fee × peso corrente (`yearGrid.weights`) dello stage attuale del deal e si intitola "Weighted fee"; il `title` della cella dà anche la fee reale; pill invariate. Sotto 768px la fee nel `title` del nome segue la stessa regola.
- **Drawer Deal history.** In Weighted tessera Fee, grafico Fee over time e fee di ogni voce della timeline sono pesati con il `weight` della voce; l'importo reale nel `title`; "Weight in force N%" resta. Il commento di `js/lib/pipeline-deal-history.js:3` cambia.
- **Snapshots.** Con il tab aperto i due pulsanti dell'interruttore sono `disabled` con `title` "Snapshots show both Total and Weighted"; `state.reading` non cambia.
- L'interruttore non fa partire richieste.

## 5. Vista "Sold vs planned"

- **Selettori.** Nella testata della card del grafico del Phasing un `md-seg` **Forecast evolution | Sold vs planned** (`state.phc`: `'forecast'` | `'svp'`, in URL `phc=svp`, assente il default). In Sold vs planned un secondo `md-seg` **Cumulative | Monthly** (`state.phm`: `'cumulative'` | `'monthly'`, in URL `phm=monthly`). Letti da `parseReportingUrl`, scritti da `reportingSearch`. Desktop e tablet; sul telefono nessuna delle due viste.
- **Dati.** Le letture `proposal` e `project` dell'As of tramite `readPhasing` e la sua cache; aprire Sold vs planned legge solo il tipo mancante, con `_phasingCounter`. Snapshot con `phasingRecorded` false: il messaggio esistente. Lettura fallita: banner con Retry nella card, il resto del tab invariato.
- **Serie pura** `soldVsPlannedSeries({ proposalRows, projectRows, months, weights, mode })` in `js/lib/pipeline-phasing.js`: `proposalRows` sono le righe proposal con phasing filtrate da `filterPhasing`, `projectRows` le righe project filtrate dagli stessi filtri; nessun abbinamento tra le due; importi in EUR, pesati secondo §2 quando `weights` non è null; `mode` `'cumulative'` somma i mesi precedenti. Restituisce per mese `{ month, proposals, projects, proposalsMonth, projectsMonth, difference }` e i totali dell'anno.
- **Grafico** `buildSoldPlannedChart(series, width)` in `js/lib/pipeline-forecast-chart.js`, stessa scatola, margini e `ResizeObserver` di `buildForecastChart`; linee Proposals `--chart-phasing` e Projects `--chart-committed`, legenda; mesi prima del mese dell'As of `is-past`. Ogni mese è un'area con `tabindex="0"`, `<title>` e `aria-label` "<Mon YYYY> · Proposals € … · Projects € … · Difference € …" (mese e cumulato in Cumulative).
- **Riepilogo** in testa alla vista: "Proposals € X · Projects € Y · Difference € Z" sull'anno (`formatMoney`, EUR, arrotondato).
- **Vuoti.** Nessuna riga project: linea Projects a zero e la riga "No project phasing in <year>."; filtri senza righe: lo stato vuoto del tab.

## 6. Test, verifica visiva, documenti

- **Backend:** `api/src/lib/pipeline-reporting.test.js` (`weightsAt`: prima della prima riga, al confine, dopo un cambio, storia vuota); `test-api.js`: un PUT dei pesi aggiunge una riga di storia, un PUT rifiutato no; `deal-history` porta il peso in vigore prima e dopo un cambio; `phasing` e `year-grid` portano `weights`.
- **Frontend (vitest):** `weighAmount`; Phasing pesato e Total invariato; Forecast pesato per snapshot; Clients con solo il Total pesato e raggiungimento identico nelle due letture; Weighted fee della griglia; drawer pesato; `soldVsPlannedSeries` (insiemi indipendenti, filtri, Weighted, Cumulative/Monthly, nessuna riga project); `phc`/`phm` in URL; interruttore disabilitato sul tab Snapshots.
- **Visiva:** nessuna tavola per Sold vs planned; segue lo stile del Forecast di PR-18. `scripts/shoot.mjs` a desktop, tablet e telefono, PNG letti.
- **Documenti:** `docs/pages/pipeline-reporting.md` (anche la frase "Over the year … independent of … Total / Weighted"), `docs/api/pipeline-snapshots.md`, `docs/api/app-settings.md`, `docs/db/migrations.md`, `handbook/restricted/ARCHITECTURE.md` §5/§6, `docs/js/lib.md`, `docs/api/lib.md`, `docs/prd/pipeline.md` §4.10, `handbook/restricted/TEST_CASES.md`, `handbook/public/manual.md`.
- **Classe di rischio:** high-risk (migrazione, scrittura su rotta esistente, molte viste).

## Criteri di accettazione

1. **Storia dei pesi** — dopo la migrazione c'è una riga con i pesi correnti ed `effective_from = -infinity`; ogni PUT accettato aggiunge una riga, uno rifiutato no (`test-api.js`).
2. **Pesi alla data** — `weightsAt` restituisce i pesi in vigore a una data prima, al confine e dopo un cambio (unit test).
3. **Drawer pesato** — in Weighted ogni punto e voce del drawer vale fee × peso in vigore alla sua data; dopo un cambio dei pesi i punti precedenti non cambiano (test API + vitest).
4. **Phasing pesato** — in Weighted una cella vale importo × peso dello stage del deal con i pesi della lettura, le righe Total sono la somma delle celle (vitest); in Total i numeri sono identici a oggi.
5. **Forecast pesato per data** — ogni linea di snapshot usa i pesi di quello snapshot (vitest con due snapshot dai pesi diversi).
6. **Clients** — in Weighted solo il Total è pesato; Committed, Anticipated e raggiungimento identici nelle due letture (vitest).
7. **Over the year** — in Weighted la colonna "Weighted fee" vale fee × peso corrente; pill invariate (vitest).
8. **Snapshots** — con il tab aperto l'interruttore è disabilitato con il suo `title` e la scelta resta (vitest).
9. **Sold vs planned, insiemi e filtri** — le linee sommano indipendentemente tutte le righe proposal e project filtrate (un proposal senza progetto conta solo in Proposals); Stage/Client/POT cambiano entrambe; in Weighted sono pesate (vitest).
10. **Sold vs planned, forma e URL** — Cumulative somma i mesi precedenti, Monthly no; `phc=svp` e `phm=monthly` riaprono la vista (vitest).
11. **Note e stati** — note dei pesi al posto di "Real values…", messaggio dello snapshot senza phasing, banner con Retry, "No project phasing in <year>." (verifica a mano sullo stack del branch).
12. **Viste** — desktop, tablet e telefono verificati con `scripts/shoot.mjs`, PNG letti; sul telefono nessun grafico.
13. **Test** — `npm test` e `scripts/run-tests.sh` verdi, guard inclusi; `?v=` allineati.
14. **Documenti** — i file di §6 descrivono il comportamento.

## Scope escluso

Actuals come linea di Sold vs planned; raggiungimento POT pesato (né sostituto né colonna aggiunta); export del tab Phasing; modifica dei pesi o della loro UI in Master Data, compresa una vista della storia dei pesi; pesi per deal o per POT; rimozione delle viste phasing di Master Data e delle rotte `/api/reporting/phasing` / `project-phasing`; ogni altra modifica al backend oltre a §3; Sold vs planned sul telefono.

## Decisioni aperte

1. **Storia dei pesi in una tabella dedicata, solo in aggiunta.** Alternativa scartata: ricavarla da `change_log`, oppure pesare i punti tra due snapshot con i pesi dello snapshot precedente (solo frontend). Perché: decisione dell'utente (2026-12-29) dopo l'esempio dell'errore nel mese di un cambio pesi; nessun dato di produzione da preservare; `change_log` è un registro di audit, non una sorgente.
2. **Il backend entra solo per la storia dei pesi e i campi `weights`/`weight`.** Alternativa scartata: nessun backend, come confermato nel Brief. Perché: conseguenza della decisione 1, accettata dall'utente.
3. **Clients: solo il Total pesato.** Alternativa scartata: tutti gli importi pesati, oppure una colonna Weighted aggiunta. Perché: decisione dell'utente; Committed e Anticipated sono gli addendi del raggiungimento reale.
4. **Sold vs planned: insiemi indipendenti, nessun abbinamento.** Alternativa scartata: solo i proposal con progetto. Perché: decisione dell'utente; il filtro Stage Committed dà il confronto ristretto.
5. **Cumulative | Monthly selezionabili.** Alternativa scartata: solo cumulative, oppure solo mensili. Perché: decisione dell'utente.
6. **Sold vs planned assente sul telefono.** Alternativa scartata: doppie barre per mese. Perché: decisione dell'utente, coerente con il Forecast e PR-23.
7. **Pesi passati ai moduli puri (`weights` null in Total).** Alternativa scartata: pesare i dati al caricamento. Perché: presentato nel design e approvato dall'utente; i valori reali restano per il raggiungimento e i `title`.
8. **`phc` e `phm` in URL; `.pr-ph-reserved` rimosso; interruttore disabilitato sul tab Snapshots.** Alternativa scartata: selettori non in URL; spazio riservato mantenuto; interruttore attivo senza effetto. Perché: presentato nel design e approvato dall'utente.
9. **Over the year e drawer pesati.** Alternativa scartata: lasciarli reali (proposta iniziale del Brief). Perché: decisione dell'utente alla conferma dello scope escluso.
10. **Classe high-risk.** Alternativa scartata: standard. Perché: migrazione, scrittura su rotta esistente, molte viste; presentato nel design e approvato.

# Brief — Pipeline reporting, ciclo 7: tab Phasing e uscite phasing di Master Data

**Brief started:** 2026-12-28 23:45
**Scenario:** 2 (evoluzione)
**Origine:** serie Pipeline reporting, ciclo 7 (`docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md`, tabella "La serie" e decisione "Phasing di Master Data"); comportamento da `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` §6 (PR-7a, PR-7b), §7.3, §8; tavole PR-18 (desktop) e PR-23 (tablet e smartphone), sorgenti `source/PipelineReporting.dc.html` (`tab=phasing`) e `source/PipelineReportingResponsive.dc.html` (`view=phasing`). Scelto dall'utente il 2026-12-28, dopo il merge del ciclo 6b (`4b0c0681`).

## Comportamento attuale (main a `70cad24e`)

**Pagina `pipeline-reporting.html`**
- Il tab Phasing è inerte: `aria-disabled="true"`, `:tabindex="-1"`, titolo "Coming soon" (`pipeline-reporting.html:90-91`); non esiste un `#pr-panel-phasing` (i pannelli sono overview `:125`, clients `:624`, snapshots `:1046`).
- `TAB_ORDER` contiene `phasing`, `TAB_SELECTABLE` no (`js/pages/pipeline-reporting.js:8-9`); il cambio di tab rifiuta un tab non selezionabile (`:642-644`).
- Anno, As of e Total / Weighted sono già nella testata e nell'URL; il tab Clients mostra la nota "Real values · weighting not applied here yet" (`pipeline-reporting.html:642`).
- La pagina non carica `js/cg-controls.js` (nessun `<cg-select>`); carica `js/lib/pipeline-clients.js?v=2` e `js/pages/pipeline-reporting.js?v=17` (`pipeline-reporting.html:1370-1371`).

**Dati del phasing per la pagina**
- `GET /api/pipeline-reporting/phasing?year&asOf=today|<snapshotId>&kind=proposal|project` (`api/src/routes/pipeline-snapshots.js:117-119`, ciclo 3) restituisce `{ asOf, snapshotId, kind, phasingRecorded, months, entities, totals }`; ogni entità `{ costGridId, entityId, name, stage, currency, currencyRate, phased, months: { 'YYYY-MM': { hours, amountOriginal, amountEur } } }`, Canceled inclusi nelle entità ed esclusi dai totali; un progetto senza `projects.phasing` non è elencato; uno snapshot con `phasingRecorded = false` risponde senza entità (`docs/api/pipeline-snapshots.md:46`).
- Le entità **non** portano cliente né POT; `GET /api/pipeline-reporting/deals` porta `clientId`/`clientName` per deal e `GET /api/pipeline-reporting/pots` le appartenenze ai POT (ciclo 6a).
- `js/api.js` non ha un metodo per questa rotta: `Api.pipelineReporting` ha `snapshots`, `reading`, `deals`, `pots`, `dealHistory`, `yearGrid` (`js/api.js:208-215`).
- Il primo snapshot di fine mese automatico è quello del 2026-12-31 (memoria del ciclo 2); gli snapshot presi prima del ciclo 3 hanno `phasing_recorded = false`.

**Phasing di Master Data (`master-pipelines.html`)**
- Le uscite verso le viste phasing sono ancora visibili:
  - menu "⋯" della riga desktop: "Proposal phasing" e "Project phasing" (`master-pipelines.html:456-457`);
  - menu "⋯" della card phone: le stesse due voci (`:547-548`);
  - testata POT targets: menu "Phasing" sotto 1280px (`:692-697`) e due pulsanti "Proposal phasing" / "Project phasing" (`:699-700`).
- Il link "Open in Pipeline reporting" esiste già nel menu riga, nel menu card e nella testata POT (`:455`, `:545`, `:691`) e porta a `/pipeline-reporting.html?year=<year>`, senza tab.
- La vista phasing (livello `phasing`, `?year=Y&phasing=proposal|project`) ha toolbar Proposal | Project, chip di fase con conteggi, filtri Client e POT (`<cg-select>`), All in EUR | Original currency, tabella con riga Total per valuta, riga "No phasing yet", piede "rounded to the unit" e "Converted to € at the version rate", pulsante Export XLS (`/api/exports/phasing`) (`master-pipelines.html:835-920`); stato in `js/pages/master-pipelines.js:14-25`, `:253-280`, `:664-680`; filtri e totali puri in `js/lib/master-pipelines.js:100` (`filterPhasingRows`) e `:112` (`phasingTotals`). Dati da `Api.reporting.phasing` / `projectPhasing` (`js/api.js:241-242`, rotte `api/src/routes/reporting.js:204-280`). Draft e Canceled sempre esclusi (`docs/pages/config.md:117`).
- Nessuna costante di interruttore per queste uscite; il precedente di stile è `PROJECT_REMOVAL_ENABLED` (`api/src/lib/project-rules.js`).
- Test che toccano il phasing di Master Data: `js/lib/master-pipelines.test.js`, `js/lib/master-data-guard.test.js`, `js/lib/master-pipelines-target-ui.test.js`, `js/lib/master-pipelines-pot-details.test.js` (elenco esatto da `grep -rln` nello Spec); caso manuale `MD-15`.

## Comportamento atteso

**Tab Phasing (PR-18, desktop)**
- Il tab Phasing diventa selezionabile e URL-driven (`tab=phasing`), come Clients e Snapshots.
- Legge il phasing dell'anno alla data As of (Today o lo snapshot scelto), con valori reali: il Total / Weighted della testata non lo cambia; nota "Real values · weighting not applied here yet".
- Toolbar gemella di quella di Master Data: Proposal phasing | Project phasing, chip di fase con conteggi, filtri Client e POT, All in EUR | Original currency; spazio riservato per un futuro interruttore Total / Weighted; nessun export.
- Tabella gemella: colonna proposta · cliente fissa, fase, dodici mesi dell'anno, Total; riga Total per valuta; pill della valuta per i deal non EUR; piede con conteggio righe mostrate, arrotondamento e "Converted to € at the version rate".
- Pulsante contatore "N deals without dates are not phased" che apre l'elenco di quei deal.
- Sopra la tabella, grafico a linee **Forecast evolution**: il phasing mensile dell'anno come era atteso agli ultimi snapshot di fine mese (linee grigie tratteggiate) e oggi (navy); i mesi passati in inchiostro pieno una volta iniziato l'anno; nota quando nessun mese dell'anno è ancora passato.

**Small screens (PR-23)**
- Tablet 1024×768: testata come gli altri tab, toolbar compatta (Filters · N, All in EUR, "N not phased"), grafico sopra la tabella e più basso, tabella con scroll orizzontale e colonna proposta fissa.
- Phone 390×844: menu Proposal phasing ▾ e Filters, contatore dei deal senza date, totali mensili come barre ("2027 by month · all in EUR"); il tocco su un mese elenca le sue proposte; nota sui valori reali.

**Master Data**
- Un interruttore unico (costante, sul modello di `PROJECT_REMOVAL_ENABLED`) nasconde le uscite verso le viste phasing: le due voci del menu "⋯" riga e card, il menu "Phasing" e i due pulsanti della testata POT (PR-7a, PR-7b).
- Il codice delle viste phasing e l'URL `?year=Y&phasing=…` restano funzionanti; il link "Open in Pipeline reporting" resta come unico rimando.

## Vincoli

- Regole dell'app sopra le tavole (brief per Claude Code §2): `js/lib/money.js` per ogni importo (nessun `Intl.NumberFormat`, codice valuta per riga), `js/lib/dates.js`, token di `css/tokens.css` (fasi `--pipeline-<stage>-bg/-color`, nessun hex), shell della pagina, `v-cloak`, nessuno script inline (CSP), `?v=N` allineati su ogni file toccato.
- Pagina admin/sysadmin, come oggi; la rotta del phasing è già `requireAdmin`.
- Draft non compare mai in un report; Canceled fuori dai totali (regola della serie).
- Nessuna modifica al backend: si usano le rotte esistenti dei cicli 3 e 6a; un cambio di rotta solo se `/brainstorming` dimostra che serve.
- Ogni ciclo include tablet e smartphone; un ciclo in un worktree creato da `main` (PROCESS.md §6.1b).
- Lettura visiva con `scripts/shoot.mjs` contro le tavole PR-18 e PR-23.
- **Security surface:** yes — rendering of user data (nomi di proposte, clienti e progetti nella tabella, nell'elenco dei deal senza date, nei tooltip del grafico); nessuna nuova rotta, nessun nuovo input salvato.

## Criteri di accettazione

1. Il tab Phasing è selezionabile con il mouse e la tastiera; `?tab=phasing` apre direttamente il tab; il tab compare in `TAB_SELECTABLE`.
2. Con As of = Today la tabella Proposal mostra le stesse righe (escluso Draft) e gli stessi importi in EUR della vista Proposal phasing di Master Data per lo stesso anno, a parità di filtri; idem Project.
3. Con As of = uno snapshot con phasing registrato, tabella e totali sono quelli dello snapshot; con uno snapshot senza phasing registrato il tab lo dice, senza numeri parziali.
4. I chip di fase, i filtri Client e POT e All in EUR | Original currency filtrano e ricalcolano la riga Total come in Master Data.
5. Total / Weighted della testata non cambia nessun numero del tab; la nota dei valori reali è visibile.
6. Il contatore "N deals without dates are not phased" conta i deal con `phased: false` della lettura e apre il loro elenco; non compare quando N = 0.
7. Il grafico Forecast evolution disegna una linea per Today e una per ciascuno degli snapshot di fine mese scelti dallo Spec; senza snapshot con phasing mostra solo Today.
8. Tablet: tabella con scroll orizzontale e colonna proposta fissa; phone: barre mensili, il tocco su un mese elenca le proposte di quel mese; target touch 44px.
9. Nessun pulsante di export nel tab.
10. In Master Data, con l'interruttore spento, non compaiono le due voci phasing nei menu "⋯" (riga e card), né il menu "Phasing", né i due pulsanti della testata POT; `?year=Y&phasing=proposal` apre ancora la vista phasing.
11. I test che verificavano le uscite phasing di Master Data sono aggiornati; i guard (`nav-shell-guard`, `page-head-guard`, `money-guard`, `dates-guard`, `security-headers-guard`, `foundations-guard`, `master-data-guard`, `doc-paths-guard`) passano; `npm test` verde.
12. `docs/pages/pipeline-reporting.md`, `docs/pages/config.md` e il manuale (`handbook/public/manual.md`) descrivono il nuovo tab e le uscite nascoste.

## Scope escluso esplicitamente (confermato dall'utente il 2026-12-28)

- Total / Weighted applicato al tab Phasing (solo lo spazio riservato nella toolbar).
- Qualsiasi export dal nuovo tab; l'export XLS di Master Data perde la sua unica uscita UI e resta raggiungibile per URL.
- Rimozione delle viste phasing di Master Data, del loro codice, dell'URL `?phasing=` e delle rotte `/api/reporting/phasing` e `/project-phasing`: ciclo successivo.
- Modifiche al backend: granularità e conservazione del phasing negli snapshot, calcolo del phasing del ciclo 3; una modifica di rotta solo se `/brainstorming` ne prova la necessità.
- Dalla serie: pesi su deal, POT, clienti o phasing; modifiche a board, scheda POT, pagina e drawer POT.

## Domande aperte per `/brainstorming`

1. **Cliente e POT delle righe:** le entità della lettura non hanno `clientId` né POT. Join lato client con `deals` (per `costGridId`) e `pots` della stessa lettura, oppure campo aggiunto alla rotta (oggi escluso)? Per `kind=project`, quale cliente: quello del deal di origine?
2. **Forecast evolution:** quanti snapshot di fine mese (gli ultimi tre come nella tavola, o tutti quelli dell'anno)? Una chiamata per snapshot o una lettura dedicata? Da dove vengono i "mesi passati in inchiostro pieno" (la lettura di Today, lo snapshot di fine di quel mese)? SVG come il grafico Evolution o altro?
3. **Canceled:** la lettura include le entità Canceled, Master Data le esclude sempre: mostrarle (chip di fase spento di default) o escluderle?
4. **Deal senza date:** il contatore vale anche per Project (dove ogni progetto elencato è `phased: true`)? L'elenco è un popover, un drawer o righe in fondo alla tabella?
5. **URL:** oltre a `tab=phasing`, entrano nell'URL Proposal | Project, filtri e valuta? Che cosa fa Compare with sul tab (ignorato)?
6. **Rimando da Master Data:** il link "Open in Pipeline reporting" della testata POT deve aprire direttamente `tab=phasing`? Nome e posto della costante (solo browser, es. in `js/lib/master-pipelines.js`), e che cosa resta della testata POT sotto 1280px.
7. **Codice condiviso:** riusare `filterPhasingRows` / `phasingTotals` di `js/lib/master-pipelines.js` o un modulo nuovo della pagina (`js/lib/pipeline-phasing.js`), sapendo che le viste di Master Data saranno rimosse?
8. **Arrotondamento e formato:** la tavola dice "rounded to the euro", Master Data "rounded to the unit" (valute senza decimali); celle con o senza simbolo; formato compatto sulle barre del phone.
9. **Link delle righe:** apertura del cost grid (proposta) e del reporting di progetto come in Master Data (`rowHref`)?
10. **Rischio e modalità** (PROCESS.md §6.1, §6.1b): il ciclo tocca `js/api.js` (nuovo metodo `Api.pipelineReporting.phasing`) e importi in valute diverse.

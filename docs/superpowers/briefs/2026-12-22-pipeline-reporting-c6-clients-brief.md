# Brief — Pipeline reporting, ciclo 6: tab Clients

**Brief started:** 2026-12-22 23:44
**Scenario:** 2 (evoluzione)
**Origine:** serie Pipeline reporting, ciclo 6 (`docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md`, riga 42); comportamento da `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` §7.2, tavole PR-15, PR-16, PR-17, PR-22. Scelto dall'utente il 2026-12-22, dopo il merge del ciclo Baseline (`3dd15c39`).

## Comportamento attuale (main a `89fe92d5`)

**Pagina**
- Il tab Clients esiste ma è inerte: `aria-disabled="true"`, titolo "Coming soon" (`pipeline-reporting.html:88-89`). `TAB_SELECTABLE` contiene solo `overview` e `snapshots` (`js/pages/pipeline-reporting.js:9`, `:554`). L'URL conosce solo `tab=snapshots` (`js/lib/pipeline-reporting-view.js:59`, `:77`; `js/pages/pipeline-reporting.js:432`). Descrizione: `docs/pages/pipeline-reporting.md:30`.
- Anno, As of (Today o uno snapshot) e Total / Weighted sono già nella testata e nell'URL; la nota "Real values (fees) · …" esiste per Movements (`pipeline-reporting.html:454-456`).

**Dati dei deal**
- `GET /api/pipeline-reporting/deals?year&asOf` restituisce, dal vivo o da uno snapshot, per ogni deal: `costGridId`, `versionId`, `proposalName`, `stage`, `clientId`, `clientName`, `clientGroupId`, `ownerId`, `ownerName`, `currency`, `currencyRate`, `feeOriginal`, `feeEur` (`api/src/services/pipeline-snapshots.js:194-201`, `:205-215`; rotta `api/src/routes/pipeline-snapshots.js:87`). Il nome dell'owner è letto oggi anche per uno snapshot.
- Gli snapshot salvano i deal (`pipeline_snapshot_deals`, `api/src/db/migrations/042_*.sql:29-46`) ma **non i POT**: nessun target POT né appartenenza deal → POT.

**POT**
- I target POT stanno in `pots` (un target per anno e per cliente o gruppo, o per `special_label`), lo storico delle modifiche in `pot_history` (`api/src/db/migrations/005_drafts_pipeline_year_pot.sql:29`, `:52`; `011_pot_history_note.sql`; `032_pots_special_target.sql`).
- L'appartenenza di una proposta a un POT (per cliente o per gruppo del cliente della versione di riferimento) è calcolata solo nelle rotte POT: `scopeFilter` in `api/src/routes/pots.js:206`, `:234`; versione di riferimento e fee EUR in `api/src/lib/pot-fee-sql.js:23`, `:38`.
- I POT speciali ("Unassigned / To be Identified", "New Biz") non contano mai una proposta, ma il loro target entra nel totale dei target (B-235, `docs/BACKLOG.md`).
- Il raggiungimento POT (C + A / target) è calcolato da `achievement()` in `js/lib/master-pipelines.js:48`, arrotondato all'intero (B-287).
- Il drawer POT details esiste solo in `master-pipelines.html` (`role=dialog`, riga 786), servito da `GET /api/pots/:id/details` (`api/src/routes/pots.js:295`, `requireAdmin`).

**Giorni nella fase e progetti collegati**
- "In stage since" esiste solo per un deal alla volta, nella storia del deal (`inStageSince`, `api/src/lib/deal-history.js`; usato in `api/src/services/pipeline-snapshots.js:394`).
- I progetti collegati a una versione passano da `cg_version_projects` o `projects.cg_version_id` (`api/src/lib/pot-fee-sql.js:23`); nessuna lettura della pagina li restituisce oggi.

## Comportamento atteso

Il tab Clients si attiva (selezionabile, `tab=clients` nell'URL) e segue il brief di design §7.2 e le tavole PR-15, PR-16, PR-17, PR-22:

- **Interruttore** By client | By owner; **filtri** Stage, Owner, Currency.
- **Solo valori reali:** nessun peso su deal, POT o cliente; la nota quieta "Real values · weighting not applied here yet". Draft non compare mai; Canceled non conta.
- **By client:**
  - una riga per POT, con la pill del tipo (Group / Client) e una pill della valuta quando è straniera;
  - colonne: POT target, Committed, Anticipated, Total amount, raggiungimento POT C + A (barra + %);
  - azioni: **POT details** (il drawer esistente, sola lettura) e **Linked projects** (menu dei progetti → il loro reporting);
  - una riga POT si espande nelle sue proposte: nome (link al cost grid), owner, pill di fase, fee, giorni nella fase corrente.
- **No POT:** senza target né raggiungimento; si espande nei suoi clienti (deal, C, A, Total) e ogni cliente nelle sue proposte, con le stesse colonne di una riga POT (PR-16).
- **Riga totale** uguale al Total amount del pipeline. **Riga di controllo:** "Unallocated target € … = Pipeline target € … − POT targets € …", con la frase "POT targets no longer add up to the pipeline target." quando non tornano.
- **By owner:** owner, deal, Committed, Anticipated, Total amount, quota del Total. Nessuna colonna target.
- **As of:** i deal seguono la data scelta (Today o uno snapshot), come in Overview.
- **Schermi piccoli:** tablet con le colonne e scroll orizzontale dove serve; telefono con le card (PR-22).
- **Stati:** caricamento, errore con Retry, pipeline senza deal, nessun POT.

## Vincoli

- Pagina admin o sysadmin; ogni rotta nuova `requireAuth, requireAdmin`.
- I deal vengono dalla lettura già esistente; la classificazione per POT segue la stessa regola delle rotte POT (cliente o gruppo, versione di riferimento), con una sola implementazione.
- Importi con `formatMoney` (`js/lib/money.js`) e la valuta di ogni riga; date con `js/lib/dates.js`; solo token (`--pipeline-<stage>-bg/-color` per le pill); testo in inglese; nessun `v-html` per i dati.
- La pagina POT di Master Data, il suo drawer, il Pipeline board e la sua scheda POT non cambiano (serie, `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md`, riga 80).
- Cache-busting `?v=N` per ogni file versionato toccato; nessuna build.
- Una rotta nuova va in `handbook/restricted/ARCHITECTURE.md` §5 sul branch (`scripts/architecture-guard.test.js`).
- **Security surface:** yes — route (lettura nuova per POT, progetti collegati e giorni nella fase, se serve), rendering of user data (nomi di POT, clienti, gruppi, proposte, owner, progetti).

## Criteri di accettazione

1. **Tab attivo** — Clients è selezionabile con clic e tastiera, `tab=clients` sta nell'URL e un link con `tab=clients` apre il tab.
2. **By client** — una riga per POT con tipo, target, Committed, Anticipated, Total amount e raggiungimento C + A; una riga No POT senza target.
3. **Espansione** — una riga POT si apre nelle sue proposte (nome con link al cost grid, owner, fase, fee, giorni nella fase); No POT si apre nei clienti e ogni cliente nelle sue proposte.
4. **Totali** — la riga totale è uguale al Total amount del pipeline alla stessa data; la riga di controllo mostra il target non allocato.
5. **By owner** — una riga per owner con deal, Committed, Anticipated, Total amount e quota; nessuna colonna target.
6. **Filtri** — Stage, Owner e Currency restringono le righe e i totali mostrati in modo coerente.
7. **Azioni** — POT details apre il drawer in sola lettura; Linked projects elenca i progetti collegati e apre il loro reporting.
8. **Valori reali** — nessun importo pesato nel tab, anche in Weighted; la nota lo dice.
9. **As of** — con As of su uno snapshot i deal sono quelli di quella data.
10. **Testo** — nomi con markup appaiono come testo.
11. **Schermi** — 1440, 1024 e 390 senza scroll orizzontale della pagina; card su telefono.
12. **Verifica visiva** — PNG a 1440, 1024 e 390 confrontati con PR-15, PR-16, PR-17, PR-22.

## Scope escluso (confermato dall'utente il 2026-12-22)

- **Ogni elemento di `docs/BACKLOG.md`**, compresi B-235 (POT speciali), B-287 (arrotondamento del raggiungimento), B-291/B-304 (focus del drawer POT), B-181 (pill del drawer), B-039 (test dei Canceled nel summary POT).
- I residui della serie: testi della card Pipelines e etichette dei pesi in Master Data (ciclo 1), hardening di `pipeline_snapshot_runs` (ciclo 2), minori cosmetici del ciclo Baseline.
- Tab Phasing (ciclo 7) ed esportazioni.
- Qualunque modifica a pagina e drawer POT di Master Data, Pipeline board e scheda POT; rinomina del POT generale.
- Pesi su deal, POT o clienti; tabella piatta di tutti i deal; avvisi, tassi di conversione, tempo di chiusura.

## Domande aperte per /brainstorming

1. **Target POT con As of su uno snapshot:** target attuali, ricostruiti da `pot_history` alla data, o salvati negli snapshot da ora in poi (migrazione)?
2. **Appartenenza al POT con As of su uno snapshot:** lo snapshot salva `client_id` e `client_group_id` del deal; il gruppo del cliente si legge a quella data o oggi?
3. **POT speciali nel tab** (B-235 resta escluso): mostrarli come righe senza proposte, escluderli dalla lista, o solo nella riga di controllo?
4. **Raggiungimento POT:** riusare `achievement()` di `js/lib/master-pipelines.js` così com'è (arrotondamento intero, B-287 escluso) o una funzione propria del tab?
5. **POT details:** riusare il drawer di `master-pipelines.html` (come, senza cambiarlo) o un drawer in sola lettura proprio della pagina?
6. **Giorni nella fase per ogni proposta:** calcolo server per tutte le proposte dell'anno (rotta nuova) e cosa mostrare con As of su uno snapshot.
7. **Linked projects:** quale lettura li fornisce, e dove porta "il loro reporting" (`portfolio.html` del progetto).
8. **Righe POT di un gruppo:** una proposta di un cliente che ha un POT suo e il cui gruppo ha un POT: dove conta.
9. **Divisione in cicli:** il §7.2 completo (rotta, due viste, due livelli, drawer, menu, telefono) può superare un ciclo; va diviso?

# Portfolio per anno di pipeline, progetti attivi, link di programma con UUID — design spec

**Date:** 2026-12-31
**Brief started:** unknown
**Brief:** nessuno — richiesta in chat, design concordato in `/brainstorming` il 2026-12-31
**Scenario:** 2 (evoluzione)
**Security surface:** no

## 1. Problema

- La Program Dashboard si apre con `?programId=<codice>` (es. `DEMO-VAL27`): il codice del programma finisce nell'URL. L'utente vuole un identificativo alfanumerico come per i progetti (`?projectId=<uuid>`).
- Il Portfolio overview mostra insieme tutti i progetti di tutti gli anni di pipeline, compresi i Completed e i Canceled; non distingue per anno.
- Lo stage che il portfolio mostra e filtra viene da `projects.pipeline`, che può divergere dallo stage della proposal collegata (analisi del 2026-12-31: DEMO Arden vuoto, MEN 26 AURORA `Anticipated` con proposal `Committed`).

## 2. Fatti verificati

Sul codice e sul DB principale, il 2026-12-31, a `main` `2037a094`:

- `programs` ha `id varchar(100)` come chiave primaria: è il codice del programma (`HITA.000001823`, `DEMO-VAL27`). Nessuna colonna UUID. `projects.program_id` la referenzia.
- `GET /api/programs` (`api/src/routes/config.js:74`) restituisce `SELECT id, name FROM programs`.
- Il link alla Program Dashboard si costruisce in: `js/pages/portfolio.js:1127` (`goProgramDashboard(id)`, chiamata da `portfolio.html` righe 154, 200, 261, 348), `portfolio.html:327` e `:348` (`href` con `dashboardProgram.id`), `js/lib/pipeline-clients.js:248` (`versionProjects`, dati da `readYearProjects` in `api/src/services/pipeline-snapshots.js:231`, che legge `p.program_id` e `pg.name`).
- `js/pages/program.js` legge `programId` dall'URL e cerca `getPrograms().find(p => p.id === this.programId)`; se manca, redirect a `/portfolio.html?notice=program-not-found`. I figli sono `config.projects` con `programId === this.programId`.
- `GET /api/projects` legge `PROJECT_COLUMNS` su `PROJECT_FROM` (`api/src/services/saved-entities.js:95-134`), che fa già `LEFT JOIN cost_grid_versions cgv ON cgv.id = p.cg_version_id`; oggi espone `cgv.cost_grid_id AS cg_id`, non `pipeline_year` né `pipeline` della versione.
- `portfolio.html` non chiama `cgSyncFromApi()` (`js/pages/portfolio.js:754`), quindi `getProjectPipeline()` (`js/core.js:239`) ripiega sempre su `projects.pipeline`.
- `js/lib/pipeline-year.js` espone `resolvePipelineYear({ urlYear, storedYear, availableYears, currentYear })`, `readStoredPipelineYear()`, `storePipelineYear(year)` sulla chiave `PDash_pipelineYear`; lo usano `pipeline.html` e `pipeline-reporting.html`. `Api.pipelineYears.list()` restituisce solo gli anni attivi a un non-admin.
- Filtri del portfolio: ricerca, Client, Stage, Status (`sortedFilteredProjects`, `js/pages/portfolio.js:247`); i programmi si formano sui progetti filtrati (`visibleProgramGroups`) e i loro totali (`programStatsMap`) usano solo quei figli; `domPipeline` è lo stage del primo figlio.
- Dati attuali: ogni progetto ha una versione collegata con `pipeline_year` (2026 o 2027); nessun programma ha figli di anni diversi.

## 3. Comportamento atteso

### 3.1 Link di programma con UUID

- Migrazione `047_program_uid.sql`: `ALTER TABLE programs ADD COLUMN uid uuid NOT NULL UNIQUE DEFAULT uuid_generate_v4()`. La chiave primaria e `projects.program_id` non cambiano.
- `GET /api/programs` restituisce `{ id, uid, name }`.
- Ogni link alla Program Dashboard è `/program.html?programId=<uid>`: `goProgramDashboard` riceve l'uid, i due `href` di `portfolio.html` usano `dashboardProgram.uid`, `readYearProjects` restituisce anche `programUid` e `versionProjects` lo usa nell'`href`.
- `program.html` cerca il programma per `uid`. Un valore che non è un uid di un programma esistente (compreso un vecchio codice) porta al redirect `program-not-found` esistente. Nessuna compatibilità con i link a codice.
- I figli continuano a essere scelti per `programId === program.id` (il codice).

### 3.2 Portfolio overview: anno di pipeline

- Un menu anno nella toolbar del Portfolio overview, `Pipeline <anno>`, con gli anni di `Api.pipelineYears.list()` dal più recente.
- Anno iniziale: `resolvePipelineYear` con `?year=` dell'URL, `readStoredPipelineYear()`, l'anno corrente. Scegliere un anno chiama `storePipelineYear` e scrive `?year=` con `history.replaceState`; l'anno è quindi lo stesso di Pipeline e Pipeline reporting.
- Un progetto appartiene all'anno `pipeline_year` della versione collegata (`projects.cg_version_id`). `GET /api/projects` aggiunge `cgv.pipeline_year` e `cgv.pipeline AS version_pipeline` alle colonne; `_apiProjectToLocal` li porta in `pipelineYear` e `versionPipeline`.
- La vista di progetto (`portfolio.html?projectId=`) non è filtrata dall'anno.

### 3.3 Portfolio overview: progetti attivi e "Show all"

- Di default l'overview mostra solo i progetti dell'anno selezionato con status diverso da `Completed` e stage diverso da `Canceled`.
- Una checkbox **Show all** nella toolbar mostra anche i Completed, i Canceled e i progetti senza anno (nessuna versione collegata), oltre a quelli dell'anno selezionato. Non persistita.
- Ricerca, Client, Stage e Status restano e si applicano sopra. Scegliere esplicitamente `Completed` nel filtro Status o `Canceled` nel filtro Stage mostra quei progetti anche senza Show all.
- **Programmi:** la card mostra solo i figli visibili e calcola Sold, ore, rischio e durata solo su quelli (comportamento attuale dei filtri). Un programma senza figli visibili non compare. `N programs · N projects` segue la vista.
- Il menu anno, Show all e i filtri compaiono in "Clear filters" come oggi i filtri: Clear riporta Show all a spento e i filtri a vuoto, non cambia l'anno.

### 3.4 Stage dalla proposal

- Lo stage di un progetto nel portfolio (badge, filtro Stage, esclusione dei Canceled, badge del programma) è `versionPipeline || pipeline`.
- Il badge del programma è lo stage del primo figlio visibile.

## 4. Moduli

- **`js/lib/portfolio-scope.js`** (nuovo, puro, ES module con bridge `window.`):
  - `projectStage(cfg) → string` — `cfg.versionPipeline || cfg.pipeline || ''`;
  - `inPortfolioScope(cfg, { year, showAll, stageFilter, statusFilter }) → boolean` — le regole di §3.2-§3.3 (anno, attivi, Show all, scelta esplicita di Completed/Canceled).
- **`js/pages/portfolio.js`, `portfolio.html`, `css/portfolio.css`:** menu anno, Show all, uso di `inPortfolioScope` in `sortedFilteredProjects` e di `projectStage` dove oggi si usa `getProjectPipeline(p.id) || p.pipeline`; link di programma con l'uid; `portfolio.html` carica `js/lib/pipeline-year.js` e `js/lib/portfolio-scope.js`.
- **`js/pages/program.js`:** lookup per `uid`.
- **`js/api-sync.js`:** `pipelineYear`, `versionPipeline` in `_apiProjectToLocal`.
- **`js/lib/pipeline-clients.js`:** `href` con `programUid`.
- **API:** `api/src/db/migrations/047_program_uid.sql`; `api/src/routes/config.js` (`GET /programs` con `uid`); `api/src/services/saved-entities.js` (`PROJECT_COLUMNS`); `api/src/services/pipeline-snapshots.js` (`readYearProjects` con `pg.uid AS program_uid`).

## 5. Test, verifica, rilascio, documenti

- **Characterization prima del cambio:** test vitest che pinnano l'attuale composizione dei programmi in `visibleProgramGroups` (totali solo sui figli filtrati), così il cambio di filtro non la rompe.
- **vitest:** `portfolio-scope.js` — anno, Completed e Canceled nascosti, Show all, scelta esplicita nei filtri, progetto senza anno, stage dalla versione con ripiego; `pipeline-clients.js` — `href` con l'uid; guardie di pagina (`?v=` concordi, script caricati).
- **API (`test-api.js`):** `GET /api/programs` restituisce `uid` in formato UUID; `GET /api/projects` restituisce `pipeline_year` e `version_pipeline`.
- **Backend unit (`node:test`):** `readYearProjects` se ha test esistenti, con `programUid`.
- **Verifica visiva:** `scripts/shoot.mjs` sullo stack del branch, portfolio a 1440 e 390, PNG riletti.
- **A mano, sullo stack del branch:** cambio anno 2026/2027 coerente con Pipeline; un progetto Completed nascosto e visibile con Show all; link Dashboard di un programma con l'uid; vecchio link a codice → redirect `program-not-found`; link programma dalla tab Clients di Pipeline reporting.
- **Rilascio:** migrazione 047 (applicata dal Gate 4), restart di `pdash-api`.
- **Documenti:** `docs/pages/portfolio.md`, `docs/pages/program.md`, `docs/pages/pipeline-reporting.md`, `docs/js/lib.md`, `docs/db/migrations.md`, `docs/api/config.md`, `handbook/restricted/ARCHITECTURE.md` (§5/§6), `docs/prd/` (area reporting), `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`.

## File Structure

| File | Cambio |
|---|---|
| `api/src/db/migrations/047_program_uid.sql` | colonna `uid` |
| `api/src/routes/config.js` | `GET /programs` con `uid` |
| `api/src/services/saved-entities.js` | `pipeline_year`, `version_pipeline` |
| `api/src/services/pipeline-snapshots.js` | `programUid` |
| `js/lib/portfolio-scope.js` + `.test.js` | regole di scope, pure |
| `js/lib/pipeline-clients.js` + test | `href` con l'uid |
| `js/api-sync.js` | due campi nuovi |
| `js/pages/portfolio.js`, `portfolio.html`, `css/portfolio.css` | menu anno, Show all, stage, link |
| `js/pages/program.js` | lookup per uid |
| `test-api.js` | casi API |
| pagine che citano i file sopra con `?v=N` | bump |
| documenti di §5 | documentazione |

## Criteri di accettazione

1. **Link con UUID** — ogni link alla Program Dashboard (card e lista del portfolio, pannello, vista progetto, tab Clients di Pipeline reporting) apre `program.html?programId=<uuid>` e la pagina mostra il programma giusto.
2. **Vecchio link** — `program.html?programId=DEMO-VAL27` porta al portfolio con la notice `Program not found.`
3. **Anno** — il Portfolio overview mostra solo i progetti delle proposal dell'anno selezionato; l'anno all'apertura è quello scelto in Pipeline; cambiarlo nel portfolio lo cambia anche in Pipeline.
4. **Attivi** — di default non compaiono i progetti Completed né quelli con stage Canceled.
5. **Show all** — con la checkbox compaiono anche Completed, Canceled e progetti senza anno; i filtri Client/Stage/Status/ricerca continuano ad applicarsi.
6. **Programmi** — la card di un programma mostra e somma solo i figli visibili; un programma senza figli visibili non compare.
7. **Stage dalla proposal** — un progetto la cui proposal è Committed mostra Committed anche se `projects.pipeline` dice altro (MEN 26 AURORA).
8. **API** — `GET /api/programs` restituisce `uid`; `GET /api/projects` restituisce `pipeline_year` e `version_pipeline`.
9. **Test** — `npm test`, `scripts/run-tests.sh` verdi, guardie incluse.
10. **Documenti** — i file di §5 descrivono il comportamento.

## Scope escluso

Correzione dei dati di `projects.pipeline` e degli status nel DB; ereditarietà dello stage in `POST /api/projects`; etichetta "Not set" per lo status vuoto; filtro per anno o per attivi dentro `program.html`; filtro per anno nella vista di progetto; chiave primaria UUID per `programs`; compatibilità con i link a codice.

## Decisioni aperte

1. **Colonna `uid` accanto alla chiave a codice.** Alternativa scartata: chiave primaria UUID con `projects.program_id` ri-puntato. Perché: stesso URL con una migrazione di una riga e nessuna route da toccare.
2. **Nessuna compatibilità con i link a codice.** Alternativa scartata: accettare il codice e riscrivere l'URL. Perché: scelta dell'utente, la soluzione non è in produzione.
3. **Anno condiviso con Pipeline e Pipeline reporting tramite `PDash_pipelineYear`.** Alternativa scartata: anno proprio del portfolio, o sempre l'anno corrente. Perché: scelta dell'utente.
4. **Totali del programma solo sui figli visibili.** Alternativa scartata: totali dell'intero programma per l'anno. Perché: scelta dell'utente (opzione a).
5. **Show all include i progetti senza anno.** Alternativa scartata: mostrarli in ogni anno. Perché: presentato nel design e approvato.
6. **La scelta esplicita di `Completed` nel filtro Status o di `Canceled` nel filtro Stage li mostra anche senza Show all.** Alternativa scartata: Show all obbligatorio, con quei filtri che altrimenti non restituiscono nulla. Perché: un filtro che l'utente sceglie e che non mostra niente è un vicolo cieco; decisione nata scrivendo la spec.
7. **`program.html` non filtra per anno né per attivi.** Alternativa scartata: applicare le stesse regole alla Program Dashboard. Perché: la richiesta riguarda il Portfolio overview; decisione nata scrivendo la spec.
8. **Clear filters non cambia l'anno e spegne Show all.** Alternativa scartata: Clear che riporta anche l'anno al corrente. Perché: l'anno è un contesto condiviso fra pagine, non un filtro; decisione nata scrivendo la spec.

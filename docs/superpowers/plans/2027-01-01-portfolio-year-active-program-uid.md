# Portfolio per anno, progetti attivi, link di programma con UUID — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-31-portfolio-year-active-program-uid-design.md`
**Branch:** `portfolio-year-active-program-uid`
**Risk class:** high-risk — migrazione DB (`047_program_uid.sql`)

**Goal:** Link alla Program Dashboard per UUID; Portfolio overview filtrato per anno di pipeline condiviso, senza Completed/Canceled salvo Show all, con lo stage letto dalla proposal.

**Architecture:** Una colonna `programs.uid` accanto alla chiave a codice; `GET /api/projects` espone `pipeline_year` e lo stage della versione collegata. Le regole di scope e il raggruppamento dei programmi vivono in un modulo puro nuovo, `js/lib/portfolio-scope.js`, che `js/pages/portfolio.js` usa.

**Tech Stack:** PostgreSQL 16, Express, Vue 3 CDN, vitest + jsdom, `test-api.js`.

## Global Constraints

- Nessuna compatibilità con i link a codice: un `programId` che non è l'`uid` di un programma porta a `/portfolio.html?notice=program-not-found`.
- Anno: `resolvePipelineYear` / `readStoredPipelineYear` / `storePipelineYear` di `js/lib/pipeline-year.js`; chiave `PDash_pipelineYear` (già nel `keep` Set di `js/core.js`).
- Stage di un progetto = `versionPipeline || pipeline || ''`.
- Status vuoto vale `'Not started yet'` (default di `statusBadgeLarge`), quindi non è mai "Completed".
- Ogni file versionato modificato: bump di ogni suo `?v=N` in tutto il repo (CLAUDE.md "Cache-busting").
- Testo utente in inglese. Etichette esatte: menu `Pipeline <anno>`, checkbox `Show all`.
- Ogni task aggiorna i documenti della sua riga **Docs:** nello stesso commit.

## Review Focus

1. **Programma con figli di anni diversi** (oggi nessuno): la card mostra solo i figli dell'anno selezionato e somma solo quelli — test in Task 4 (`groupPrograms` con figli 2026 e 2027).
2. **Anno salvato non più disponibile** (un non-admin con `PDash_pipelineYear` di un anno disattivato): ripiego sull'anno corrente o sul primo — coperto da `resolvePipelineYear`, verificato a mano in Task 5.
3. **Progetto senza versione collegata ma con `pipeline` Canceled**: escluso di default, visibile con Show all — test in Task 4.
4. **Nome o codice di programma con caratteri da codificare** nella tab Clients: l'`href` usa l'uid, mai il codice — test in Task 3.
5. **Clear filters con Show all acceso e anno 2027**: Show all si spegne, l'anno resta 2027 — test di guardia in Task 5.

## Preparazione del worktree

```bash
git worktree add .claude/worktrees/portfolio-year-active-program-uid -b portfolio-year-active-program-uid
git -C .claude/worktrees/portfolio-year-active-program-uid branch --show-current
cp .env .claude/worktrees/portfolio-year-active-program-uid/.env
cd .claude/worktrees/portfolio-year-active-program-uid && npm ci && (cd api && npm ci)
```

Se il secondo comando non stampa `portfolio-year-active-program-uid`, fermarsi. `.env` non si committa. vitest si lancia da PowerShell (`C:\…`, non `c:/`).

**Indipendenza dei task:** Task 1, 2 e 4 sono indipendenti fra loro; Task 3 usa `uid` di Task 1; Task 5 usa Task 2, 3 e 4. Ogni task porta il suo blocco Interfaces e il suo test; si eseguono in ordine.

---

### Task 1: Colonna `programs.uid` e `GET /api/programs`

**Files:**
- Create: `api/src/db/migrations/047_program_uid.sql`
- Modify: `api/src/routes/config.js:74-80` (`GET /programs`)
- Test: `test-api.js` (`testPrograms`, dopo `PRG-04`)

**Docs:** `docs/db/migrations.md` (voce 047), `docs/api/config.md` (`GET /programs` restituisce `uid`), `handbook/restricted/ARCHITECTURE.md` §5.2 (colonna `uid` di `programs`) e §6 se elenca la risposta della rotta.

**Interfaces:**
- Produces: `programs.uid uuid NOT NULL UNIQUE DEFAULT uuid_generate_v4()`; `GET /api/programs` → `[{ id, uid, name }]` ordinati per `name`.

- [ ] **Step 1: Test API che fallisce** — in `testPrograms`, dopo `PRG-04`:

```js
const list = await api('GET', '/api/programs', null, adminCookie);
const mine = (list.data || []).find(p => p.id === id);
ok(!!mine && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(mine.uid || ''),
  `PRG-05 GET /programs returns a uuid uid (got ${JSON.stringify(mine)})`);
```

- [ ] **Step 2: Migrazione** — `047_program_uid.sql` con la sola `ALTER TABLE` sopra, idempotente (`ADD COLUMN IF NOT EXISTS`).
- [ ] **Step 3: Rotta** — `SELECT id, uid, name FROM programs ORDER BY name`.
- [ ] **Step 4: Verifica** — `node --check api/src/routes/config.js`; la suite API gira una volta sola alla fine (Task 5, Step 8).
- [ ] **Step 5: Commit** — `feat(programs): uid column and uid in GET /api/programs`.

---

### Task 2: Anno e stage della versione in `GET /api/projects`

**Files:**
- Modify: `api/src/services/saved-entities.js:95-128` (`PROJECT_COLUMNS`)
- Modify: `js/api-sync.js:215-240` (`_apiProjectToLocal`)
- Test: `test-api.js` (dopo i casi esistenti di `GET /api/projects`; id nuovi `PY-01`, `PY-02`), `js/lib/api-sync-project-save.test.js` o un test nuovo `js/lib/api-sync-project-local.test.js`

**Docs:** `handbook/restricted/ARCHITECTURE.md` §6 (campi di `GET /api/projects`), `docs/js/api-sync.md` (`_apiProjectToLocal`).

**Interfaces:**
- Produces: ogni elemento di `GET /api/projects` (e `projectSnapshot`) ha `pipeline_year` (intero o `null`) e `version_pipeline` (stringa o `null`); il progetto locale ha `pipelineYear: number|null` e `versionPipeline: string` (`''` se assente).

- [ ] **Step 1: Test che falliscono**
  - `PY-01`: un progetto generato da una versione con `pipeline_year` Y e stage S (usare il setup di un caso esistente che crea progetto da proposal) → l'elemento di `GET /api/projects` ha `pipeline_year === Y` e `version_pipeline === S`.
  - `PY-02`: un progetto creato da sysadmin senza `cgVersionId` → `pipeline_year === null`, `version_pipeline === null`.
  - vitest: `_apiProjectToLocal({ id: 'p', pipeline_year: 2027, version_pipeline: 'Committed' })` → `pipelineYear 2027`, `versionPipeline 'Committed'`; senza i campi → `null`, `''`.
- [ ] **Step 2: Colonne** — aggiungere `cgv.pipeline_year, cgv.pipeline AS version_pipeline` a `PROJECT_COLUMNS` (il join `cgv` c'è già in `PROJECT_FROM`).
- [ ] **Step 3: Mapping** — in `_apiProjectToLocal`: `pipelineYear: p.pipeline_year ?? null`, `versionPipeline: p.version_pipeline || ''`.
- [ ] **Step 4: Verifica** — test vitest del file verdi; `node --check api/src/services/saved-entities.js`; bump di ogni `js/api-sync.js?v=N`.
- [ ] **Step 5: Commit** — `feat(projects): pipeline year and version stage on the project list`.

---

### Task 3: Ogni link alla Program Dashboard usa l'uid

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js:231-250` (`readYearProjects`: `pg.uid AS program_uid`, campo `programUid`)
- Modify: `js/lib/pipeline-clients.js:248` (`href` con `programUid`)
- Modify: `js/pages/portfolio.js:1126-1128` (`goProgramDashboard(uid)`), `portfolio.html` righe 154, 200, 261, 327, 348 (passano/usano l'uid del programma)
- Modify: `js/pages/program.js` (lettura di `programId`, lookup per `uid`)
- Test: `js/lib/pipeline-clients.test.js:450-453`, `js/lib/program-guard.test.js`, `js/lib/portfolio-guard.test.js`

**Docs:** `docs/pages/program.md` (URL `?programId=<uid>`), `docs/pages/portfolio.md`, `docs/pages/pipeline-reporting.md` (link della tab Clients), `docs/api/pipeline-snapshots.md` se descrive i campi dei progetti dell'anno.

**Interfaces:**
- Consumes: `GET /api/programs` → `{ id, uid, name }` (Task 1); `getPrograms()` restituisce quegli oggetti.
- Produces: `readYearProjects` → elementi con `programUid: string|null`; `versionProjects(...)[i].program` = `{ id, name, href: '/program.html?programId=' + encodeURIComponent(programUid) }`.

- [ ] **Step 1: Test che falliscono**
  - `pipeline-clients.test.js`, sostituire `'builds the programme link with an encoded id'` con `'builds the programme link from the programme uid'`: input `{ programId: 'prg 1/x', programUid: '11111111-2222-3333-4444-555555555555', programName: 'Prog' }` → `program` uguale a `{ id: 'prg 1/x', name: 'Prog', href: '/program.html?programId=11111111-2222-3333-4444-555555555555' }`.
  - `program-guard.test.js`: il sorgente di `js/pages/program.js` contiene `p.uid === ` nel lookup e non contiene `p.id === this.programId`.
  - `portfolio-guard.test.js`: nessuna occorrenza di `encodeURIComponent(dashboardProgram.id)` in `portfolio.html`; `goProgramDashboard(` riceve un uid (`row.uid`, `panelRow.uid`, `dashboardProgram.uid`).
- [ ] **Step 2: Servizio** — `readYearProjects` seleziona `pg.uid AS program_uid` e restituisce `programUid: r.program_id ? r.program_uid : null`.
- [ ] **Step 3: Link** — `pipeline-clients.js` usa `p.programUid`; nel portfolio le righe programma portano `uid` (aggiungerlo in `portfolioRows` dove si costruisce `kind: 'program'`, dallo spread di `prog`) e ogni chiamata/`href` usa l'uid.
- [ ] **Step 4: Program Dashboard** — `this.program = getPrograms().find(p => p.uid === this.programId) || null`; i figli restano `p.programId === this.program.id`. Aggiornare il commento sopra la lettura di `programId`.
- [ ] **Step 5: Verifica** — i tre file di test verdi; bump di `?v=N` di `js/lib/pipeline-clients.js` in ogni pagina che lo carica.
- [ ] **Step 6: Commit** — `feat(program): Program Dashboard links by programme uid`.

---

### Task 4: Modulo puro `js/lib/portfolio-scope.js`

**Files:**
- Create: `js/lib/portfolio-scope.js`, `js/lib/portfolio-scope.test.js`

**Docs:** `docs/js/lib.md` (voce nuova del modulo).

**Interfaces:**
- Produces (ES exports + bridge `window.<name>`):
  - `projectStage(cfg) → string` — `cfg.versionPipeline || cfg.pipeline || ''`.
  - `inPortfolioScope(cfg, { year, showAll, stageFilter, statusFilter }) → boolean`.
  - `groupPrograms(cfgs, programs) → [{ ...program, children, domPipeline }]` — `cfgs` già filtrati e ordinati; un gruppo per programma con almeno un figlio, ordinati per `name`; `children` ordinati per `id`; `domPipeline = projectStage(children[0])` del primo figlio con stage, `''` se nessuno.

Regola di `inPortfolioScope`:

```
stage = projectStage(cfg); status = cfg.status || 'Not started yet'
if showAll → true
if cfg.pipelineYear !== year → false            (null compreso)
if status === 'Completed' && !statusFilter.includes('Completed') → false
if stage === 'Canceled' && !stageFilter.includes('Canceled') → false
→ true
```

(I filtri Stage/Status veri e propri restano applicati dalla pagina sopra questo predicato, con `projectStage`.)

- [ ] **Step 1: Characterization** — `groupPrograms` riproduce l'attuale `visibleProgramGroups` (`js/pages/portfolio.js:263-285`): test `'groups only the given children and orders programmes by name'` (due programmi, un figlio orfano di programma inesistente escluso), `'takes the stage of the first child that has one'`.
- [ ] **Step 2: Test di scope** —
  - `'keeps a 2026 started project when 2026 is selected'` → true; stesso progetto con anno 2027 → false;
  - `'hides Completed and Canceled by default'`; `'shows them with showAll'`;
  - `'shows Completed when the Status filter explicitly selects it'`; idem `Canceled` con lo Stage filter;
  - `'hides a project without a linked version unless showAll'` (`pipelineYear: null`);
  - `'reads the stage from the version before the project'`: `{ versionPipeline: 'Committed', pipeline: 'Anticipated' }` → `'Committed'`; `{ versionPipeline: '', pipeline: 'Canceled', pipelineYear: null }` con `showAll` → true, senza → false;
  - Review Focus 1: `groupPrograms` su figli già filtrati per 2026 di un programma che ha anche figli 2027 → `children` contiene solo i 2026.
- [ ] **Step 3: Implementare** i tre export e i bridge.
- [ ] **Step 4: Verifica** — `npx vitest run js/lib/portfolio-scope.test.js` verde.
- [ ] **Step 5: Commit** — `feat(portfolio): pure scope rules for year, active projects and Show all`.

---

### Task 5: Portfolio overview — menu anno, Show all, stage dalla proposal

**Files:**
- Modify: `portfolio.html` (toolbar: menu anno e checkbox; `<script type="module">` di `js/lib/pipeline-year.js?v=1` e `js/lib/portfolio-scope.js?v=1` prima di `js/pages/portfolio.js`; i badge stage che oggi chiamano `getProjectPipeline(row.cfg.id) || row.cfg.pipeline`, righe 162 e 297, e l'header 354)
- Modify: `js/pages/portfolio.js` (`data`, `sortedFilteredProjects`, `visibleProgramGroups`, `portfolioFiltersActive`, `clearPortfolioFilters`, `created`)
- Modify: `css/portfolio.css` (stile del menu anno e della checkbox, con i token)
- Test: `js/lib/portfolio-guard.test.js`
- Modify: ogni pagina che cita con `?v=N` un file versionato toccato qui

**Docs:** `docs/pages/portfolio.md` (anno, Show all, stage dalla proposal, decisioni 5-8 della spec), `docs/prd/` (file d'area del reporting/portfolio), `handbook/public/manual.md` (Portfolio: anno, Show all), `handbook/restricted/TEST_CASES.md` (casi manuali dei criteri 1-7).

**Interfaces:**
- Consumes: `pipelineYear`, `versionPipeline` sul progetto locale (Task 2); `uid` sulle righe programma (Task 3); `projectStage`, `inPortfolioScope`, `groupPrograms` (Task 4); `resolvePipelineYear`, `readStoredPipelineYear`, `storePipelineYear`; `Api.pipelineYears.list()` → `[{ year, ... }]`.
- Produces: `data` `selectedYear: number|null`, `pipelineYears: []`, `portfolioShowAll: false`, `yearMenuOpen: false`.

- [ ] **Step 1: Test di guardia che falliscono** in `portfolio-guard.test.js`:
  - `portfolio.html` carica `js/lib/pipeline-year.js` e `js/lib/portfolio-scope.js` prima di `js/pages/portfolio.js`;
  - il sorgente della pagina contiene `inPortfolioScope(`, `groupPrograms(`, `storePipelineYear(`, il testo `Show all` e `Pipeline {{ selectedYear }}`;
  - `portfolio.html` non contiene più `getProjectPipeline(` (sostituito da `projectStage(`);
  - Review Focus 5: il corpo di `clearPortfolioFilters` imposta `portfolioShowAll = false` e non assegna `selectedYear`.
- [ ] **Step 2: Anno** — in `created`, prima di `loadConfigFromApi`: `Api.pipelineYears.list()` (errore → lista vuota, nessun menu), poi `selectedYear = resolvePipelineYear({ urlYear: Number(params.get('year')) || null, storedYear: readStoredPipelineYear(), availableYears: years.map(y => y.year), currentYear: new Date().getFullYear() })`. `selectYear(y)`: imposta, `storePipelineYear(y)`, `history.replaceState` con `?year=y` conservando gli altri parametri, chiude il menu.
- [ ] **Step 3: Menu** — nella `.ph-toolbar`, un bottone `Pipeline {{ selectedYear }}` con listbox degli anni dal più recente, stesso schema accessibile dei menu di `pipeline-reporting.html` (`role="listbox"`, `role="option"`, Esc chiude); la checkbox `Show all` accanto, `v-model="portfolioShowAll"`.
- [ ] **Step 4: Filtro** — `sortedFilteredProjects` applica `inPortfolioScope(p, { year: this.selectedYear, showAll: this.portfolioShowAll, stageFilter: this.portfolioStageFilter, statusFilter: this.portfolioStatusFilter })` prima dei filtri esistenti; il filtro Stage usa `projectStage(p)`.
- [ ] **Step 5: Programmi e stage** — `visibleProgramGroups` = `groupPrograms(this.sortedFilteredProjects, getPrograms())`; badge stage delle righe e dell'header con `projectStage(cfg)`; `portfolioFiltersActive` include `portfolioShowAll`; `clearPortfolioFilters` spegne `portfolioShowAll`.
- [ ] **Step 6: Bump** — `?v=N` di `js/pages/portfolio.js` e `css/portfolio.css` (anche in `program.html`) e di ogni altro file versionato toccato; `npx vitest run js/lib/portfolio-guard.test.js js/lib/program-guard.test.js js/lib/foundations-guard.test.js` verde.
- [ ] **Step 7: Suite** — `npm test` verde nel worktree.
- [ ] **Step 8: Backend** — pre-check (memoria del progetto): `cd api && npm test`, `node --check` sui file toccati di `api/`, poi `scripts/run-tests.sh`; verdi `PRG-05`, `PY-01`, `PY-02`; nel log nessun `Unexpected error`.
- [ ] **Step 9: Verifica visiva** — `scripts/shoot.mjs` del portfolio a 1440 e 390 sullo stack del branch, PNG riletti (`docs/scripts/shoot.md`).
- [ ] **Step 10: Commit** — `feat(portfolio): pipeline year menu, Show all and stage from the proposal`.

## Criteri di accettazione

Quelli della Spec (`## Criteri di accettazione`), invariati.

## Decisioni aperte

1. **Regole di scope e raggruppamento in un modulo puro nuovo (`portfolio-scope.js`).** Alternativa scartata: aggiungerle a `portfolio-calc.js`. Perché: `portfolio-calc.js` calcola numeri di un progetto, questo decide quali progetti si vedono; un file per responsabilità.
2. **Una sola esecuzione di `scripts/run-tests.sh`, alla fine.** Alternativa scartata: una per ogni task che tocca `api/`. Perché: ogni run costa minuti e i tre casi nuovi sono indipendenti.
3. **Subagent-driven.** Alternativa scartata: nativa. Perché: cinque task con migrazione, API e pagina, con interfacce dichiarate fra task (PROCESS.md §6.1, ciclo grande).

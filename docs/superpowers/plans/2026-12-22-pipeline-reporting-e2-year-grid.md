# Pipeline reporting, ciclo E2: Movements over the year — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** aggiungere alla card Movements di `pipeline-reporting.html` la vista "Over the year": una griglia deal × gennaio–dicembre con la fase a ogni fine mese, alimentata da una rotta di lettura nuova, con ordinamento, filtri e apertura del drawer.

**Architecture:**
- Server: una funzione pura `buildYearGrid` (`api/src/lib/pipeline-year-grid.js`) fa il pivot delle righe di deal degli snapshot `month_end` dell'anno e delle righe live; `readYearGrid(year)` del service legge i dati; `GET /api/pipeline-reporting/year-grid?year=Y` la espone.
- Browser: un modello puro `yearGridRows` (`js/lib/pipeline-year-grid.js`) per righe, ordinamento e filtri; la pagina aggiunge il selettore `Between dates | Over the year`, il caricamento pigro con cache per anno e la tabella.

**Tech Stack:** Node/Express + PostgreSQL (`node:test`, `test-api.js`); Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-22-pipeline-reporting-e2-year-grid-design.md`
**Branch:** `pipeline-reporting-e2-year-grid`
**Risk class:** high-risk — file condiviso caricato da più pagine (`js/api.js` riceve `Api.pipelineReporting.yearGrid`)

**Task indipendenti:** 1, 3 e 4 (file diversi, nessuna interfaccia fra loro). 2 dopo 1; 5 dopo 2, 3 e 4; 6 dopo 5; 7 per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** nessuna tavola di Claude Design per la griglia. Riferimento: mock-up https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR, sezione "Movements over the year", variante 1 (privato: il coordinatore ne trascrive le note per i Task 5-7), e lo stile della card Movements in `docs/superpowers/design/Pipeline-Reporting/boards/PR-09.html`, `PR-21.html`, `PR-24.html`. Implementatori e revisori dei Task 5-7 ricevono questi riferimenti e riportano il confronto.

## Global Constraints

- **Accesso:** la rotta nuova è `requireAuth, requireAdmin`; la pagina resta admin/sysadmin.
- **Scritture:** nessuna.
- **Asse:** 12 mesi, gennaio–dicembre dell'anno scelto; solo snapshot `month_end` dell'anno e, per Today, le righe live; on-request esclusi.
- **Today:** solo se l'anno è quello di `todayInRome()`, nella colonna del suo mese finché quel mese non ha uno snapshot `month_end` proprio.
- **Draft:** non compare mai; un mese in cui il deal era Draft è `null` ("—").
- **Valori:** reali, mai pesati; il fee della colonna Fee in EUR con `formatMoney(v, 'EUR', currencies, { rounded: true })`; nessun `Intl.NumberFormat`.
- **Testo:** inglese; nomi di deal e clienti solo con `{{ }}`, mai `v-html`; nessun `alert()`/`confirm()`.
- **Token:** solo `var(--…)`, colori di fase `--pipeline-<stage>-bg/-color`.
- **Cache-busting:** ogni file versionato modificato porta ogni suo `?v=N` allo stesso nuovo `N` (`grep -rn '<file>?v=' --include=*.html .`, import fra moduli `js/lib`, test che fissano i tag). `js/api.js` è caricato da più pagine: il suo `?v=` cambia in tutte.
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file di test toccati. Backend: `cd api && node --test src/lib/pipeline-year-grid.test.js`; `scripts/run-tests.sh` per `test-api.js` (pre-check di memoria: unit test api, `node --check`, mai insieme a `npm test`).
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; dati della verifica solo sul DB dello stack di branch (porta 5433).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-e2-year-grid -b pipeline-reporting-e2-year-grid` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.

## Review Focus

1. **Proposta cancellata dopo uno snapshot** (nessuna FK): la riga resta nella griglia con i dati degli snapshot e il drawer risponde 404 con il suo banner; la griglia non si rompe (Task 1, Task 5).
2. **Due snapshot `month_end` con `asOf` nello stesso mese** (uno in ritardo): vale quello con `asOf` più recente, poi `takenAt` (Task 1).
3. **Deal senza cliente** (`clientName` `null`): riga mostrata, cliente "—", voce "No client" nel filtro (Task 3).
4. **Cambio di valuta con lo stesso importo**: punto "fee changed"; cambio del solo tasso (EUR diverso, originale uguale): nessun punto (Task 1).
5. **1° gennaio dell'anno in corso**: Today in gennaio, nessuna colonna dell'anno prima, griglia con le sole righe live (Task 1).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `api/src/lib/pipeline-year-grid.js` — pivot della griglia

**Files:**
- Create: `api/src/lib/pipeline-year-grid.js`, `api/src/lib/pipeline-year-grid.test.js`

**Interfaces:**
- Consumes: righe di deal con la forma di `dealOf` (`api/src/services/pipeline-snapshots.js:194`): `{ costGridId, proposalName, stage, clientId, clientName, currency, feeOriginal, feeEur }` più `pipelineYear` (numero).
- Produces: `buildYearGrid({ year, todayIso, monthEnds, live }) -> { year, months, deals }` (CommonJS, `module.exports = { buildYearGrid }`).
  - `monthEnds`: `[{ snapshotId, asOf, takenAt, rows }]` degli snapshot `month_end` (qualunque anno; la funzione tiene quelli con `asOf` nell'anno `year`).
  - `live`: le righe live (tutte, la funzione filtra `pipelineYear === year`).
  - `months[i] = { month, asOf, snapshotId, source: 'snapshot'|'today'|null }`.
  - `deals[j] = { costGridId, name, clientId, clientName, currency, current: { stage, feeOriginal, feeEur, month }, cells }`; `cells[i] = { stage, feeOriginal, feeEur, feeChanged } | null`; ordine `name`, poi `costGridId`. Forma di Spec §3.

- [ ] **Step 1: Test (`node:test`)**, fixture con le righe di deal nella forma reale:
  - 12 mesi sempre; snapshot `month_end` del 2025-12-31 ignorato nel 2026; mese senza snapshot → `source: null` e celle `null`.
  - Today: `todayIso` 2026-05-14, nessuno snapshot di maggio → maggio `source: 'today'`, `asOf` '2026-05-14', `snapshotId` null, celle dalle righe live; con lo snapshot del 2026-05-31 maggio è `'snapshot'`; `year` 2027 con `todayIso` 2026-05-14 → nessun `'today'`.
  - Review Focus 5: `todayIso` 2026-01-01 → gennaio `'today'`, nessun mese del 2025.
  - Review Focus 2: due `month_end` con `asOf` 2026-03-30 e 2026-03-31 → marzo usa il 03-31.
  - Deal comparso in aprile: celle `null` fino a marzo; deal Canceled a giugno: `stage: 'Canceled'` da giugno; deal con `pipelineYear` 2027 nello snapshot di luglio: cella di luglio `null`, riga presente; deal assente da agosto (Draft): `null` da agosto.
  - `feeChanged`: fee originale cambiato rispetto alla cella precedente con dati (saltando un mese `source: null` e una cella `null`) → `true`; Review Focus 4: valuta cambiata con lo stesso importo → `true`; solo `feeEur` cambiato → `false`; prima cella → `false`.
  - `current`: l'ultima cella con dati del deal con il suo `month`; `name`/`clientName`/`currency` da lì.
  - Review Focus 1: un deal presente solo negli snapshot e non nelle righe live → riga presente, `current` dall'ultimo snapshot.
- [ ] **Step 2:** `cd api && node --test src/lib/pipeline-year-grid.test.js` → FAIL.
- [ ] **Step 3: Implementare** (nessun accesso al DB, nessuna data di sistema: `todayIso` arriva dal chiamante).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): year grid pivot of month-end snapshots`.

**Docs:** `docs/api/lib.md` (`pipeline-year-grid.js`).

---

### Task 2: rotta `GET /api/pipeline-reporting/year-grid` e `Api.pipelineReporting.yearGrid`

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js`, `api/src/routes/pipeline-snapshots.js`, `js/api.js`, `test-api.js`, `handbook/restricted/ARCHITECTURE.md`, `docs/api/pipeline-snapshots.md`; ogni pagina che carica `js/api.js?v=` (bump)

**Interfaces:**
- Consumes: Task 1 (`buildYearGrid`); `todayInRome()` di `api/src/lib/dates.js`; `dealRowsSql()` e `dealOf()` del service.
- Produces:
  - `readYearGrid(year) -> Promise<grid>` esportata dal service: una query per gli snapshot `month_end` con `as_of` nell'anno e le loro righe di `pipeline_snapshot_deals` (`pipeline_year` di ogni riga incluso), una per le righe live (`dealRowsSql()`), poi `buildYearGrid({ year, todayIso: todayInRome(), monthEnds, live })`.
  - `GET /api/pipeline-reporting/year-grid?year=Y`, `requireAuth, requireAdmin`; `yearError` → `400 { error }`; risposta = `readYearGrid`.
  - `Api.pipelineReporting.yearGrid(year) -> Promise<grid>` in `js/api.js` (GET `/pipeline-reporting/year-grid?year=` con `encodeURIComponent`, come i quattro metodi di lettura vicini; `docs/js/shared-libs.md` ne conta cinque dopo).

- [ ] **Step 1: Test in `test-api.js`** (id nuovi in sequenza dopo l'ultimo `SNP-`, `scripts/test-api-ids-guard.test.js`): 401 senza cookie; 403 con un `user`; 400 per `year=abc`; 200 con `months.length === 12`, `deals` array, ogni cella `null` o con `stage`, `feeOriginal`, `feeEur`, `feeChanged`; dopo un `POST /api/pipeline-snapshots` lo stato del mese corrente resta `'today'` (lo snapshot è on-request).
- [ ] **Step 2:** pre-check (unit test api, `node --check` dei file toccati) poi `scripts/run-tests.sh` → FAIL sui casi nuovi.
- [ ] **Step 3: Implementare**; bump di `js/api.js?v=` in ogni pagina che lo carica (grep); la rotta in `handbook/restricted/ARCHITECTURE.md` §5 (`scripts/architecture-guard.test.js`).
- [ ] **Step 4:** `scripts/run-tests.sh` → PASS; `npx vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/save-contract-guard.test.js` → PASS (il guard del save contract vuole un chiamante per ogni metodo `Api.*` di scrittura: `yearGrid` è di lettura).
- [ ] **Step 5:** commit `feat(pipeline-reporting): year grid read route`.

**Docs:** `handbook/restricted/ARCHITECTURE.md` §5; `docs/api/pipeline-snapshots.md` (rotta, risposta, Today); `docs/js/shared-libs.md` (`Api.pipelineReporting.yearGrid`).

---

### Task 3: `js/lib/pipeline-year-grid.js` — righe, ordinamento, filtri

**Files:**
- Create: `js/lib/pipeline-year-grid.js`, `js/lib/pipeline-year-grid.test.js`

**Interfaces:**
- Consumes: la risposta della rotta (forma di Task 1), costruita a mano nelle fixture.
- Produces (bridge `window.yearGridRows`, `window.monthsInStage`):
  - `yearGridRows(grid, { sort, stages, client, currencies }) -> { months, rows, clients, total, shown }`, forma di Spec §5.
    - `sort`: `'stage'|'fee'|'months'|'name'` (sconosciuto → `'stage'`); `stages`: array di `'SIP'|'Expected'|'Anticipated'|'Committed'|'Canceled'|'left'` (vuoto o assente = tutte); `client`: `clientId`, `'none'` (senza cliente) o `null` (tutti).
    - `months[i] = { month, label, source, isToday }`, `label` 'Jan'…'Dec' e 'Today' per `source: 'today'`.
    - `rows[k] = { costGridId, name, clientName, feeText, currentStage, left, monthsInStage, cells }`; `cells[i] = { kind: 'stage'|'absent'|'unrecorded', stage, short, compact, feeChanged, title }`; `short` 'SIP'|'Exp'|'Ant'|'Com'|'Lost', `compact` 'S'|'E'|'A'|'C'|'L'.
    - `left`: il deal non ha cella nell'ultima colonna con dati; filtrato dalla voce `'left'`, non dalla sua fase.
    - `title`: "<Month>: <Stage>, <fee originale con formatMoney nella valuta del deal>[, fee changed]", "<Month>: not in the pipeline", "<Month>: no month-end snapshot".
    - `clients`: `[{ id, name }]` distinti dalle righe non filtrate, alfabetici, con `{ id: 'none', name: 'No client' }` in coda se esiste un deal senza cliente.
  - `monthsInStage(deal, months) -> number`: colonne con dati consecutive, dalla più recente in cui il deal ha una cella, con la stessa fase di `current`.

- [ ] **Step 1: Test:** ordinamento `stage` (Committed, Anticipated, Expected, SIP, Canceled, poi `left`; a parità fee decrescente, poi nome), `fee`, `months`, `name`; filtri per fase e `'left'`; filtro cliente e `'none'` (Review Focus 3, cliente "—" in riga); `total`/`shown`; celle `absent` vs `unrecorded`; `title` con fee originale in USD; `monthsInStage` che salta i mesi `source: null`; nome con markup restituito com'è (testo).
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-year-grid.test.js` → FAIL.
- [ ] **Step 3: Implementare** (import da `./money.js?v=` con la `N` del tag della pagina).
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): year grid rows, sort and filters`.

**Docs:** `docs/js/lib.md` (`pipeline-year-grid.js`).

---

### Task 4: parametro `mov` nell'URL

**Files:**
- Modify: `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`, `pipeline-reporting.html` (bump)

**Interfaces:**
- Produces: `parseReportingUrl` restituisce anche `mov` (stringa o null); `resolveReportingState` restituisce `mov: 'between'|'year'` (`'year'` solo per `'year'`, altrimenti `'between'`); `reportingSearch` aggiunge `mov=year` solo con `'year'`, dopo i parametri attuali.

- [ ] **Step 1: Test:** `?mov=year` → `'year'` e round trip identico; `?mov=grid` → `'between'` e nessun `mov` nell'URL; nessun `mov` con `'between'`; i parametri `evo`/`mix`/`ondemand`/`lost` restano dove sono.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js` → FAIL.
- [ ] **Step 3: Implementare**; bump di `js/lib/pipeline-reporting-view.js?v=` in ogni riferimento.
- [ ] **Step 4:** stesso comando più `js/lib/pipeline-reporting-page.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Movements view parameter in the URL`.

**Docs:** `docs/js/lib.md` (`mov` in `pipeline-reporting-view.js`).

---

### Task 5: Pagina — selettore, caricamento, tabella

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (`Api.pipelineReporting.yearGrid`), Task 3 (`yearGridRows`), Task 4 (`state.mov`); `openDeal(costGridId, $event)` esistente; la pagina carica `js/lib/pipeline-year-grid.js?v=1` come modulo prima dello script della pagina.
- Produces: dati `yearGrid: { year, loading, error, data }` (cache `_yearGrids` per anno), computed `gridModel` (`yearGridRows(...)`), metodi `setMovView(view)` (scrive `state.mov` e l'URL con `syncUrl`, carica la griglia se serve), `loadYearGrid(year)`, `retryYearGrid()`; stato `gridSort`, `gridStages`, `gridClient` (usati dal Task 6, default `'stage'`, tutte, `null`).

- [ ] **Step 1: Test di sorgente e di comportamento:** gruppo `aria-pressed` "Between dates | Over the year" nell'intestazione Movements; "Between dates" invariato; `setMovView('year')` chiama `Api.pipelineReporting.yearGrid` una volta per anno e non la richiama al ritorno; cambio d'anno con `mov=year` la richiede per il nuovo anno; errore → banner con Retry che richiama; scheletro durante il caricamento; tabella con `<th scope="col">` (Deal, Client, Fee, 12 mesi con "Today" dove `isToday`), `<th scope="row">` con `<button>` che chiama `openDeal` e riga cliccabile; pill di fase con classi a token, punto "fee changed", "—" e cella tratteggiata; colonna Deal `position: sticky`; contenitore `overflow-x: auto`; nessun `v-html`; Review Focus 1: un `openDeal` che risponde 404 lascia la griglia com'è.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare** (Spec §4: selettore, caricamento, tabella, celle, `title`); bump di `css/pipeline-reporting.css?v=` e `js/pages/pipeline-reporting.js?v=`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Movements over the year grid`.

**Docs:** `docs/pages/pipeline-reporting.md` (Movements: selettore, griglia, caricamento, celle).

---

### Task 6: Pagina — ordinamento, filtri, stati, schermi piccoli

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (conteggio dei casi)

**Interfaces:**
- Consumes: Task 3, Task 5 (`gridSort`, `gridStages`, `gridClient`, `gridModel`).
- Produces: menu "Sort by" (Current stage, Fee, Months in stage, Name), checkbox "Stage" (cinque fasi e "Left the year"), menu "Client" ("All clients", i clienti di `gridModel.clients`), conteggio "N of M deals", "Clear filters"; frasi di stato di Spec §4.

- [ ] **Step 1: Test di comportamento:** ogni controllo cambia `gridSort`/`gridStages`/`gridClient` e le righe; "N of M deals"; "No deals match the filters." con "Clear filters" che ripristina; "No deals in <year>."; le tre frasi dell'anno senza fine mese propri sopra la griglia; sotto 768px Client e Fee assenti dalla tabella e nel `title` del nome, pill con `compact`; controlli che vanno a capo.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3: Implementare** (Spec §4: ordinamento, filtri, stati, sotto 768px); bump dei `?v=` della pagina; casi PRO nuovi in `TEST_CASES.md` (griglia, assenza/mesi non registrati, Today, fee changed, deal usciti, drawer, ordinamento e filtri, URL, testo con markup, schermi piccoli) e il conteggio in `js/lib/test-cases-parse.test.js`.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js js/lib/tokens.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): year grid sort, filters and small screens`.

**Docs:** `docs/pages/pipeline-reporting.md` (ordinamento, filtri, stati, telefono); `docs/prd/pipeline.md` §4.10 (Movements over the year); `handbook/public/manual.md` (Pipeline reporting, Movements); `handbook/restricted/TEST_CASES.md`.

---

### Task 7: Verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 5-6 che la verifica corregge; PNG in `shots/pipeline-reporting-e2/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433; non smontare lo stack di un'altra sessione). Il branch tocca `api/`: lo stack di branch costruisce l'immagine api dal worktree.
- [ ] **Step 2: Dati solo sul DB del branch** (`127.0.0.1:5433`, container `pdash-db-pipeline-reporting-e2-year-grid`): snapshot presi con `POST /api/pipeline-snapshots` su `http://localhost:8081` (un account basta se poi si clonano le righe via SQL), resi `month_end` con `as_of` ai fine mese di gennaio–novembre 2026; fra uno snapshot e l'altro: un deal portato a Canceled, uno spostato al 2027, uno tornato a Draft, un cambio di fee, un deal creato a metà anno. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: anno 2026 con Today in dicembre; anno 2027 vuoto; ordinamento per Fee; filtro "Left the year" tolto; filtro cliente; drawer aperto da una riga.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con il mock-up (variante 1) e lo stile di PR-09/PR-21/PR-24, correggere nei file dei Task 5-6 con i loro test, rifotografare; riportare il confronto e le differenze accettate (anche in `docs/pages/pipeline-reporting.md`). Commit `fix(pipeline-reporting): E2 visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk` per il metodo nuovo in `js/api.js`.** Alternativa scartata: leggere la rotta con `apiFetch` dentro la pagina e restare `standard`. Perché: `Api.pipelineReporting.*` è la convenzione delle letture della pagina, e §6.1b classifica per categoria, non per dimensione della modifica.
2. **Pivot in `api/src/lib/` con `todayIso` passato dal chiamante.** Alternativa scartata: `todayInRome()` dentro la funzione pura. Perché: il test fissa il giorno senza toccare l'orologio.
3. **Due task di pagina (struttura e caricamento; ordinamento, filtri e stati).** Alternativa scartata: un solo task di pagina. Perché: un revisore può respingere i filtri approvando la tabella, e il ciclo E1 ha mostrato che un task di pagina unico diventa il più grande del ciclo.
4. **Esecuzione subagent-driven, implementatori su Sonnet.** Alternativa scartata: nativa. Perché: sette task, tre indipendenti, interfacce fra pivot server, modello del browser e pagina; §6.1 per un ciclo con API nuova e task indipendenti.

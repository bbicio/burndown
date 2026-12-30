# Smartsheet, ciclo 1: creare e collegare il foglio di un progetto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin e sysadmin creano, collegano, aprono e scollegano il foglio Smartsheet di un progetto dalla vista progetto del portfolio; PDash salva il collegamento e, per i fogli creati, la fotografia delle date.

**Architecture:**
- Regole pure in `api/src/lib/smartsheet-sheet.js` (abbinamento, righe, nome, riferimento, colonne).
- Unico chiamante di Smartsheet in `api/src/services/smartsheet.js` (configurazione, `fetch` iniettabile, timeout, errori a testo fisso).
- Rotte in `api/src/routes/smartsheet.js`, montate sotto `/api/projects/:id/smartsheet`, scritture via `versionedWrite` sulla nuova entità `project_smartsheet_link` (migrazione 045).
- In pagina, un modulo puro `js/lib/smartsheet-view.js` per stato e menu, e il menu nella testata di `portfolio.html`.

**Tech Stack:** Express + PostgreSQL 16, `node:test`, `test-api.js` con stub HTTP nel container `test`, Vue 3 da CDN, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md`
**Branch:** `smartsheet-c1-create-link`
**Risk class:** high-risk — migrazione DB (045), permessi (rotte nuove `requireAdmin`), credenziale di un servizio esterno

**Task indipendenti:** 2 e 6 fra loro. 1 prima di tutti; 3 dopo 2; 4 dopo 3; 5 dopo 4; 6 può partire dopo 1 e si integra con l'API del 4 (solo contratto, non codice).

**Simboli rimossi o rinominati:** `canAccess` esce da `api/src/routes/projects.js` e va in `api/src/services/project-access.js` (Task 4); `grep -rln 'canAccess' js/lib scripts api/src test-api.js` dà solo `api/src/routes/projects.js` più il file nuovo.

**Tavole:** nessuna. Il menu segue i `ph-btn` della testata (`portfolio.html` riga 364-367) e i dropdown Bootstrap già usati nella pagina.

**Prerequisito dell'utente, prima del Task 1:** nell'account developer USA, un foglio template con vista Gantt e dipendenze attive e le colonne Task Name (primaria), Start, Finish, Duration, Predecessors, Milestone (casella), PDash task ID; il suo ID e l'ID di un workspace di prova scritti nel `.env` del checkout principale come `SMARTSHEET_TEMPLATE_ID` e `SMARTSHEET_WORKSPACE_ID`, con `SMARTSHEET_TOKEN` (dal file fuori repo) e `SMARTSHEET_SERVICE_ACCOUNT`.

## Global Constraints

- **Permessi:** `POST …/create`, `POST …/link`, `DELETE …/smartsheet` con `requireAuth, requireAdmin`; `GET …/smartsheet` con `requireAuth` più l'accesso al progetto (`canAccess`), altrimenti 404.
- **Codici:** `400 { error, code: 'SMARTSHEET_RULE' }`; `409 { error }` per progetto o foglio già collegato, `409 STALE` da `respondSaveError`; `502 { error, code: 'SMARTSHEET_UNAVAILABLE' }`; `503 { error, code: 'SMARTSHEET_NOT_CONFIGURED' }`.
- **Testi d'errore esatti (inglese):**
  - `Paste a Smartsheet sheet link or sheet ID`
  - `PDash cannot open this sheet. Share it with <SMARTSHEET_SERVICE_ACCOUNT> and try again`
  - `The sheet needs a start and a finish date column`
  - `This sheet is already linked to project <code o nome>`
  - `This project is already linked to a Smartsheet sheet`
  - `The Smartsheet template lacks these columns: <nomi separati da ", ">`
  - `Smartsheet is not available right now. Try again later`
  - `Smartsheet refused the PDash service account`
  - `The sheet could not be created. Try again`
  - `The sheet could not be completed and PDash could not delete it: <nome foglio>`
  - `Smartsheet is not configured`
- **Testi d'interfaccia esatti:** pulsante `Smartsheet`; voci `Create in Smartsheet`, `Link existing sheet…`, `Open in Smartsheet`, `Unlink`; `title="Smartsheet is not configured"`; stato `Not connected` / `Connected · <foglio> · created <data> by <nome>` / `… linked <data> by <nome>`; modale `Link a Smartsheet sheet`, campo `Sheet link or ID`, pulsanti `Link` e `Cancel`; conferma Unlink `Unlink this project from "<foglio>"? The sheet stays in Smartsheet.`; errore Create con `Try again`.
- **Template:** colonne obbligatorie `Task Name`, `Start`, `Finish`, `Duration`, `Predecessors`, `Milestone`, `PDash task ID`.
- **Nome foglio:** `<code> <name>` (solo `<name>` senza codice), al massimo 50 caratteri, oltre il 49° carattere tagliato con `…`.
- **Riferimento accettato:** URL `https://app.smartsheet.com/sheets/<codice>` o `https://app.smartsheet.eu/sheets/<codice>` (query e frammento ignorati), oppure un ID numerico; il codice è alfanumerico.
- **Permalink apribile:** solo `https:` con host `smartsheet.com`, `smartsheet.eu` o un loro sottodominio.
- **Mai nel foglio:** ore, importi, tariffe, ruoli, persone. Righe solo con Task Name, Start, Finish, Milestone, PDash task ID.
- **Token:** mai in una risposta, in una pagina o in un log; nei log solo metodo, percorso senza query e stato HTTP.
- **Testo da Smartsheet:** solo binding di testo, mai `v-html`; nessuno script inline né `on…=`; nessun `alert()`/`confirm()` (`showConfirm` di `js/core.js`); token CSS `var(--…)`, nessun esadecimale.
- **Scritture client:** `apiSave` (`js/lib/save.js`); `409 STALE` con Reload; dopo un successo la pagina adotta la risposta.
- **Cache-busting:** `js/pages/portfolio.js` 1→2; `js/lib/smartsheet-view.js` nuovo a `?v=1`; `css/portfolio.css` +1 se toccato (anche in `program.html`); `js/api.js` 29→30 su ogni pagina se toccato. Un solo bump per file nel branch.
- **Configurazione:** `SMARTSHEET_TOKEN`, `SMARTSHEET_BASE_URL` (default `https://api.smartsheet.com/2.0`), `SMARTSHEET_WORKSPACE_ID`, `SMARTSHEET_TEMPLATE_ID`, `SMARTSHEET_SERVICE_ACCOUNT`; configurato = token, workspace e template non vuoti.
- **Timeout** per chiamata a Smartsheet: 15000 ms.
- **Test:** durante i task solo i file toccati (`npx vitest run <file>` dal tool PowerShell; `cd api && node --test src/<file>`); `scripts/run-tests.sh` solo al Task 5, con prima `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` nel rapporto.
- **Edit dei file:** Edit/Write; mai PowerShell `Set-Content` sui `.html`; mai `node -e`.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; verifiche sullo stack del branch (`scripts/test-branch.sh`) e in `scripts/run-tests.sh`.
- **Esecuzione:** `git worktree add .claude/worktrees/smartsheet-c1-create-link -b smartsheet-c1-create-link` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.

## Review Focus

1. **Project senza proposta collegata** (`cg_version_id` nullo, creato da un sysadmin): Create mette tutti i task in "Other tasks" e non fallisce (Task 2 test, Task 5 SS-03).
2. **Task di progetto senza date:** riga scritta senza Start/Finish; la milestone della fase prende la Finish più tardiva fra i task datati, nessuna milestone se nessuno lo è (Task 2 test).
3. **Riferimento incollato con spazi, query o frammento** (`https://app.smartsheet.com/sheets/abc?view=gantt#x`): riconosciuto; un URL di un altro host o un `javascript:` rifiutato con il testo esatto (Task 2 test).
4. **Smartsheet risponde HTML o un corpo non JSON con stato 500, o non risponde entro il timeout:** 502 col testo fisso, nessun frammento del corpo nella risposta (Task 3 test).
5. **Due Link concorrenti dello stesso foglio su due progetti:** il vincolo `UNIQUE (sheet_id)` fa fallire il secondo con il 409 del foglio già collegato, non con un 500 (Task 4: la violazione `23505` si traduce; Task 5 SS-06).

---

### Task 1: sonda sull'account developer (coordinatore, con l'utente)

**Files:**
- Create: `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c1.mjs` (fuori repo)
- Create: `docs/superpowers/reports/2026-12-30-smartsheet-c1-probe.md`

**Interfaces:**
- Produces: nel rapporto, la forma esatta di quattro chiamate che il Task 3 implementa: copia del template in un workspace (endpoint e corpo), lettura delle colonne, aggiunta di righe padre e figlie (`parentId`), riga milestone accettata con le dipendenze attive (durata `0`, casella, Start = Finish); più il comportamento di `DELETE /sheets/{id}`.

**Docs:** none — il rapporto è il prodotto del task; i documenti tecnici li scrivono i Task 3-6.

- [ ] **Step 1:** controllare il prerequisito (variabili nel `.env` del checkout principale) senza stampare il token: lo script stampa solo `token: set|missing`.
- [ ] **Step 2:** lo script legge il token dal `.env`, copia il template nel workspace con nome `PDash probe <timestamp>`, legge le colonne, scrive una fase, due task figli datati e una milestone in due varianti (a: durata `0` + casella; b: solo casella con Start = Finish), rilegge le righe e stampa per ciascuna Start, Finish, Duration, Milestone ed eventuali errori Smartsheet (codice e messaggio, mai header).
- [ ] **Step 3:** prova `GET /sheets/<codice permalink>` sulla copia e `DELETE /sheets/{id}`; stampa gli stati.
- [ ] **Step 4:** scrivere il rapporto con le quattro forme, la variante di milestone che funziona e i codici d'errore osservati (401 token, 404 foglio). Se nessuna variante di milestone è accettata, il rapporto lo dice e il Task 2 scrive le milestone come righe normali con la casella (Ruling nel ledger).
- [ ] **Step 5: Commit** `docs: Smartsheet C1 probe report`.

### Task 2: regole pure del foglio

**Files:**
- Create: `api/src/lib/smartsheet-sheet.js`, `api/src/lib/smartsheet-sheet.test.js`

**Interfaces:**
- Consumes: il rapporto del Task 1 (forma della milestone).
- Produces:
  - `parseSheetRef(text) → { kind: 'id', id: string } | { kind: 'permalink', code: string } | null`
  - `sheetName(code, name) → string`
  - `buildSheetPlan({ phases, proposalTasks, projectTasks }) → { groups: [{ name, tasks: [{ name, start, finish, pdashTaskId }], milestone: { name, date } | null }] }` — `phases: [{ id, title, sort_order }]`, `proposalTasks: [{ phase_id, name }]`, `projectTasks: [{ id, name, start_date, end_date, sort_order }]` (date `YYYYMMDD` o vuote); in uscita date ISO `YYYY-MM-DD` o `null`.
  - `baselineRows(plan) → [{ kind, name, pdashTaskId, startDate, endDate, sortOrder }]`
  - `missingTemplateColumns(columns) → string[]` (`columns: [{ title }]`)
  - `dateColumns(columns) → { start, finish } | null` (`columns: [{ id, title, type }]`, tipo `DATE` o `ABSTRACT_DATETIME`; Start = colonna data più a sinistra, Finish = la successiva; con meno di due colonne data → `null`)
  - `isOpenablePermalink(url) → boolean`
  - `REQUIRED_COLUMNS`, `OTHER_TASKS = 'Other tasks'`, `MILESTONE_SUFFIX = ' complete'`

**Docs:** `docs/api/lib.md` (una voce per `smartsheet-sheet.js`).

- [ ] **Step 1: test** in `smartsheet-sheet.test.js`:
  - `parseSheetRef`: `'https://app.smartsheet.com/sheets/Ab12cd?view=gantt#x'` → `{ kind:'permalink', code:'Ab12cd' }`; `' 4495029663125380 '` → `{ kind:'id', id:'4495029663125380' }`; `.eu` accettato; `'https://evil.com/sheets/Ab12'`, `'javascript:alert(1)'`, `''`, `'https://app.smartsheet.com/sheets/'` → `null`.
  - `sheetName('LUM27.201', 'CarePath App')` → `'LUM27.201 CarePath App'`; `sheetName(null, 'X')` → `'X'`; un nome di 60 caratteri → lunghezza 50, ultimo carattere `…`.
  - `buildSheetPlan`: due fasi in ordine di `sort_order`; un task abbinato per nome senza distinzione di maiuscole e spazi ai bordi va sotto la sua fase; un task non abbinato va in `Other tasks`, ultimo gruppo; senza task non abbinati `Other tasks` assente; una fase senza task abbinati è omessa; milestone `"<fase> complete"` alla Finish più tardiva; fase con task tutti senza date → `milestone: null`; `phases: []` → solo `Other tasks`; nome di task presente in due fasi → la prima in ordine.
  - `baselineRows`: una riga `phase` con Start minima e Finish massima dei figli, una `task` per task con `pdashTaskId`, una `milestone`; `sortOrder` progressivo da 0.
  - `missingTemplateColumns([{title:'Task Name'},{title:'Start'}])` → `['Finish','Duration','Predecessors','Milestone','PDash task ID']`.
  - `dateColumns`: due colonne `DATE` → `{ start, finish }` con i loro id; una sola → `null`.
  - `isOpenablePermalink`: `https://app.smartsheet.com/sheets/x` vero; `https://app.smartsheet.eu/b/x` vero; `http://app.smartsheet.com/…`, `https://smartsheet.com.evil.io/…`, `javascript:…` falsi.
- [ ] **Step 2:** `cd api && node --test src/lib/smartsheet-sheet.test.js` → FAIL (modulo assente).
- [ ] **Step 3:** implementare il modulo (CommonJS, come gli altri `api/src/lib/`), senza I/O.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(smartsheet): pure sheet rules`.

### Task 3: servizio Smartsheet

**Files:**
- Create: `api/src/services/smartsheet.js`, `api/src/services/smartsheet.test.js`

**Interfaces:**
- Consumes: Task 2 (`REQUIRED_COLUMNS`, `missingTemplateColumns`); le forme del rapporto del Task 1.
- Produces:
  - `smartsheetConfig(env = process.env) → { configured: boolean, baseUrl, token, workspaceId, templateId, serviceAccount }`
  - `createClient({ config, fetchImpl = fetch, timeoutMs = 15000, log = console }) →` oggetto con
    - `getSheet(ref) → { id, name, permalink, columns: [{ id, title, type }] }` (`ref` è un id o un codice permalink)
    - `copyTemplate(name) → { id, name, permalink }`
    - `addRows(sheetId, columns, plan) → void` (prima le righe di fase, poi figli e milestone con `parentId`)
    - `deleteSheet(sheetId) → void`
  - `SmartsheetError` con `status` (400 | 502 | 503), `code` (`SMARTSHEET_RULE` | `SMARTSHEET_UNAVAILABLE` | `SMARTSHEET_NOT_CONFIGURED`) e `message` dai testi esatti; `upstream` (stato HTTP di Smartsheet o `'timeout'`/`'network'`) mai serializzato.
  - Mappatura: 401/403 di Smartsheet su `getSheet` → 400 col testo "PDash cannot open this sheet…"; 404 → stesso testo; 401 altrove → 502 `Smartsheet refused the PDash service account`; 5xx, timeout, rete, JSON non valido → 502 `Smartsheet is not available right now. Try again later`.

**Docs:** `docs/api/services.md` (voce `smartsheet.js`: unico chiamante, timeout, testi fissi, niente token nei log).

- [ ] **Step 1: test** con un `fetchImpl` finto che registra le richieste:
  - `smartsheetConfig({})` → `configured: false`, `baseUrl` = `https://api.smartsheet.com/2.0`; con i tre valori → `true`.
  - ogni richiesta porta `Authorization: Bearer <token>` e va a `<baseUrl>/…`.
  - `getSheet('Ab12')` con risposta 404 → `SmartsheetError` 400 `SMARTSHEET_RULE` con il testo che contiene `serviceAccount`.
  - risposta 500 con corpo `<html>secret-body</html>` → 502; `JSON.stringify(err)` e `err.message` non contengono `secret-body` né il token.
  - `fetchImpl` che non risolve mai, `timeoutMs: 20` → 502 entro il test (`AbortController`).
  - `log` finto: dopo una chiamata fallita, nessuna riga registrata contiene il token né `secret-body`.
  - `addRows`: le righe figlie hanno `parentId` uguale all'id restituito per la riga di fase; nessuna cella con colonne diverse da Task Name, Start, Finish, Milestone, PDash task ID; le righe di fase senza Start/Finish.
- [ ] **Step 2:** `cd api && node --test src/services/smartsheet.test.js` → FAIL.
- [ ] **Step 3:** implementare; gli endpoint e i corpi sono quelli del rapporto del Task 1.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5: Commit** `feat(smartsheet): service client`.

### Task 4: migrazione 045, entità e rotte

**Files:**
- Create: `api/src/db/migrations/045_project_smartsheet.sql`, `api/src/routes/smartsheet.js`, `api/src/services/project-access.js`, `docs/api/smartsheet.md`, `docs/ops/smartsheet.md`
- Modify: `api/src/services/saved-entities.js` (entità `project_smartsheet_link`), `api/src/routes/projects.js` (importa `canAccess`), `api/src/index.js` (monta il router), `docker-compose.yml` (cinque variabili nel blocco `environment` di `api`), `.env.example`, `handbook/restricted/ARCHITECTURE.md` §5 e §6, `docs/db/migrations.md`, `CLAUDE.md` (una riga nell'elenco `api/src/routes/`)

**Interfaces:**
- Consumes: Task 2, Task 3.
- Produces (contratto usato dal Task 5 e dal Task 6):
  - `GET /api/projects/:id/smartsheet` → `{ configured, link: null | { id, sheetId, sheetName, permalink, origin, linkedAt, linkedBy: { id, name }, baselineCount, version } }` (`baselineCount` = righe della fotografia, 0 per un foglio collegato)
  - `POST /api/projects/:id/smartsheet/create` (corpo vuoto) → 201 `{ link }`
  - `POST /api/projects/:id/smartsheet/link` `{ ref }` → 201 `{ link }`
  - `DELETE /api/projects/:id/smartsheet` `{ version }` → 200 `{ link: null }`
- Tabelle:
  - `project_smartsheet_links (id UUID PK DEFAULT uuid_generate_v4(), project_id UUID NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE, sheet_id TEXT NOT NULL UNIQUE, permalink TEXT NOT NULL, sheet_name TEXT NOT NULL, origin TEXT NOT NULL CHECK (origin IN ('created','linked')), linked_by UUID REFERENCES users(id) ON DELETE SET NULL, linked_at TIMESTAMPTZ NOT NULL DEFAULT now(), version INTEGER NOT NULL DEFAULT 0)`
  - `project_smartsheet_baseline (id UUID PK DEFAULT uuid_generate_v4(), link_id UUID NOT NULL REFERENCES project_smartsheet_links(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('phase','task','milestone')), name TEXT NOT NULL, pdash_task_id UUID, start_date DATE, end_date DATE, sort_order INTEGER NOT NULL)`

**Docs:** `handbook/restricted/ARCHITECTURE.md` §5/§6, `docs/db/migrations.md`, `docs/api/smartsheet.md`, `docs/ops/smartsheet.md` (variabili, template, ricreazione del container `api` invece del restart), `.env.example`, `CLAUDE.md`.

- [ ] **Step 1: migrazione** con `CREATE TABLE IF NOT EXISTS` e indice su `project_smartsheet_baseline(link_id)`.
- [ ] **Step 2: entità** `project_smartsheet_link` in `saved-entities.js` (tabella `project_smartsheet_links`, snapshot = la forma `link` del contratto, con `linkedBy.name` da `users.first_name || ' ' || users.last_name`).
- [ ] **Step 3: `canAccess`** spostata senza cambiarla in `api/src/services/project-access.js`; `projects.js` la importa.
- [ ] **Step 4: rotte** in `api/src/routes/smartsheet.js` (`express.Router({ mergeParams: true })`, montato con `app.use('/api/projects/:id/smartsheet', smartsheetRoutes)` prima di `/api/projects`):
  - id non UUID o progetto assente → 404; GET senza accesso → 404.
  - Create e Link senza configurazione → 503 prima di ogni chiamata.
  - Create: legge progetto (`code`, `name`, `cg_version_id`), fasi e task della versione, task di progetto; `buildSheetPlan`; `copyTemplate`; `getSheet` per le colonne; `missingTemplateColumns` → 400 dopo `deleteSheet`; `addRows`; poi `versionedWrite` `create` che inserisce link e baseline. Errore dopo la copia → `deleteSheet` e 502 `The sheet could not be created. Try again`; se anche la cancellazione fallisce → 502 col testo che nomina il foglio.
  - Link: `parseSheetRef` nullo → 400; `getSheet`; `dateColumns` nullo → 400; foglio già in tabella → 409 col codice (o nome) del progetto collegato.
  - Progetto già collegato → 409 prima di ogni chiamata a Smartsheet, per Create e Link.
  - La violazione `23505` sull'INSERT si traduce nel 409 corrispondente (`project_id` o `sheet_id`).
  - DELETE: `versionedWrite` `delete` con `expectedVersion: req.body.version`; la baseline va con `ON DELETE CASCADE`; nessuna chiamata a Smartsheet.
  - Errori: `respondSaveError`, poi `SmartsheetError` → `{ error, code }` col suo stato; il resto 500 con testo generico.
- [ ] **Step 5:** `docker-compose.yml`: `SMARTSHEET_TOKEN: ${SMARTSHEET_TOKEN:-}`, `SMARTSHEET_BASE_URL: ${SMARTSHEET_BASE_URL:-https://api.smartsheet.com/2.0}`, `SMARTSHEET_WORKSPACE_ID: ${SMARTSHEET_WORKSPACE_ID:-}`, `SMARTSHEET_TEMPLATE_ID: ${SMARTSHEET_TEMPLATE_ID:-}`, `SMARTSHEET_SERVICE_ACCOUNT: ${SMARTSHEET_SERVICE_ACCOUNT:-}`; le stesse chiavi commentate in `.env.example`.
- [ ] **Step 6:** documenti della riga **Docs:**; `npx vitest run scripts/architecture-guard.test.js scripts/doc-paths-guard.test.js scripts/claude-md-guard.test.js` → PASS; `cd api && npm test` → PASS.
- [ ] **Step 7: Commit** `feat(smartsheet): migration 045, link entity and routes`.

### Task 5: `test-api.js` con lo stub Smartsheet

**Files:**
- Modify: `test-api.js` (`startSmartsheetStub(4020, state)`, `testSmartsheet()`, chiamata in `main()`), `scripts/run-tests.sh` (variabili nel blocco `api` e `SMARTSHEET_STUB_ENABLED: "1"` nel blocco `test`), `handbook/restricted/TEST_CASES.md` (righe SS-01..SS-10, Auto ✓)

**Interfaces:**
- Consumes: il contratto del Task 4; le forme del Task 1 per le risposte dello stub.
- Produces: stub su `0.0.0.0:4020` che serve `/2.0/sheets/:ref`, la copia, `/rows` e la cancellazione, registra le richieste in `state.requests` e riconosce un token `test-token`; `run-tests.sh` imposta `SMARTSHEET_TOKEN: test-token`, `SMARTSHEET_BASE_URL: http://test:4020/2.0`, `SMARTSHEET_WORKSPACE_ID: "1"`, `SMARTSHEET_TEMPLATE_ID: "2"`, `SMARTSHEET_SERVICE_ACCOUNT: pdash-service@example.test`.

**Docs:** `handbook/restricted/TEST_CASES.md`, `docs/scripts/run-tests.md` (lo stub su 4020).

- [ ] **Step 1: casi** (saltati con un `pass('SS-skip …')` senza `SMARTSHEET_STUB_ENABLED`), progetti creati come sysadmin:
  - `SS-01` GET su un progetto nuovo → `{ configured: true, link: null }`.
  - `SS-02` Create come admin → 201, `origin: 'created'`; lo stub ha ricevuto righe con soli i cinque titoli ammessi e nessun valore di ore, importi, ruoli o persone; `link.baselineCount` > 0; un secondo Create → 409 `This project is already linked to a Smartsheet sheet`.
  - `SS-03` Create su un progetto senza `cg_version_id` → 201, tutte le righe sotto `Other tasks`.
  - `SS-04` Create come plain user → 403; Link come plain user → 403; DELETE come plain user → 403.
  - `SS-05` Link con `ref: 'not a link'` → 400 `SMARTSHEET_RULE` col testo esatto.
  - `SS-06a` Link di un foglio libero su un progetto nuovo → 201, `origin: 'linked'`, `baselineCount: 0`.
  - `SS-06` Link su un secondo progetto dello stesso foglio → 409 `This sheet is already linked to project <code>`.
  - `SS-07` Link di un foglio che lo stub dà 404 → 400 col testo che contiene `pdash-service@example.test`.
  - `SS-08` Link di un foglio con una sola colonna data → 400 `The sheet needs a start and a finish date column`.
  - `SS-09` stub in modalità 500 con corpo `<html>secret-body</html>` → 502; il corpo della risposta non contiene `secret-body` né `test-token`.
  - `SS-10` DELETE con `version` vecchia → 409 `STALE`; con quella giusta → 200 e GET → `link: null`; lo stub non ha ricevuto alcun `DELETE /sheets`.
- [ ] **Step 2:** `cd api && npm test && cd .. && node --check test-api.js`, poi `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` dopo il commit del passo 3; i loro output vanno nel rapporto.
- [ ] **Step 3: Commit** `test(smartsheet): test-api SS cases with a Smartsheet stub`.
- [ ] **Step 4:** `scripts/run-tests.sh` → PASS, log letto anche per `Unexpected error`.

### Task 6: menu Smartsheet nella vista progetto

**Files:**
- Create: `js/lib/smartsheet-view.js`, `js/lib/smartsheet-view.test.js`, `js/lib/portfolio-smartsheet.test.js`
- Modify: `portfolio.html` (testata della vista progetto, modale di Link, `<script type="module" src="js/lib/smartsheet-view.js?v=1">`, `js/pages/portfolio.js?v=2`), `js/pages/portfolio.js`, `css/portfolio.css` se serve (bump anche in `program.html`)

**Interfaces:**
- Consumes: il contratto del Task 4.
- Produces:
  - `smartsheetMenu({ role, status }) → { visible: boolean, disabled: boolean, title: string, items: ('create'|'link'|'open'|'unlink')[] }` — `visible` solo per `admin`/`sysadmin`; `status` null (non ancora caricato) → `items: []`
  - `smartsheetStatusLine(link, fmtDate) → string` — i testi esatti delle Global Constraints
  - `safePermalink(url) → string | null` (stessa regola di `isOpenablePermalink`)
  - bridge `window.smartsheetMenu`, `window.smartsheetStatusLine`, `window.safePermalink`

**Docs:** `docs/pages/portfolio.md`, `docs/prd/reporting.md` (§6, vista progetto), `handbook/public/manual.md` (capitolo della vista progetto), `handbook/restricted/TEST_CASES.md` (righe manuali SS-M1..SS-M4), `docs/js/lib.md` (voce `smartsheet-view.js`), `PRD.md` §3 solo se cambia la navigazione (no).

- [ ] **Step 1: test** `smartsheet-view.test.js`:
  - `role: 'user'` → `visible: false`; `admin` senza link → `items: ['create','link']`; con link → `['open','unlink']`; `configured: false` → `disabled: true`, `title: 'Smartsheet is not configured'`.
  - `smartsheetStatusLine(null)` → `'Not connected'`; un link `created` → `'Connected · Plan · created 30 Dec 2026 by Ada Rossi'` con un `fmtDate` finto.
  - `safePermalink('javascript:alert(1)')` → `null`; `https://app.smartsheet.com/sheets/x` → invariato.
- [ ] **Step 2: test** `portfolio-smartsheet.test.js` sul markup di `portfolio.html` e su `js/pages/portfolio.js`: il pulsante `Smartsheet` è nella riga `ph-actions` con `v-if` legato a `smartsheetMenu`; nessun `v-html` nei nodi Smartsheet; Open usa `target="_blank"` e `rel="noopener"`; le tre scritture passano da `apiSave`; Unlink chiama `showConfirm`; i riferimenti `?v=` di `smartsheet-view.js` e `pages/portfolio.js` sono quelli delle Global Constraints.
- [ ] **Step 3:** `npx vitest run js/lib/smartsheet-view.test.js js/lib/portfolio-smartsheet.test.js` → FAIL.
- [ ] **Step 4:** implementare il modulo e la pagina:
  - all'impostazione di `dashboardProjectId` (`js/pages/portfolio.js` riga 1107) carica `GET …/smartsheet` per admin/sysadmin; un errore lascia `status` nullo e il pulsante assente;
  - stato sotto la testata (`pr-meta`) per admin/sysadmin;
  - Create: spinner nel pulsante; esito non `ok` → messaggio con `Try again`;
  - Link: modale con errore in linea; esito `rule` o `error` mostra `message` lì;
  - Unlink: `showConfirm` col testo esatto, poi `DELETE` con `version`; `conflict` → Reload;
  - dopo `ok`, `status.link` = `data.link`.
- [ ] **Step 5:** stesso comando → PASS; `npx vitest run js/lib/portfolio-guard.test.js js/lib/page-head-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js` → PASS.
- [ ] **Step 6:** verifica visiva sullo stack del branch con `scripts/shoot.mjs` sulla vista progetto (admin, collegato e non collegato; larghezze 1440 e 1024), PNG riletti.
- [ ] **Step 7: Commit** `feat(smartsheet): portfolio project-view menu`.

## Decisioni aperte

1. **La tabella del collegamento ha un `id` proprio e `project_id UNIQUE`.** Alternativa scartata: `project_id` chiave primaria, come scritto nella Spec. Perché: `versionedWrite` blocca e incrementa per `WHERE id = $1`; l'unicità per progetto resta.
2. **La fotografia si lega al collegamento (`link_id … ON DELETE CASCADE`).** Alternativa scartata: `project_id` sulla fotografia e cancellazione esplicita in Unlink. Perché: Unlink e cancellazione del progetto la rimuovono entrambi senza codice in più.
3. **Una fase della proposta senza task di progetto abbinati non va nel foglio.** Alternativa scartata: riga padre vuota con milestone senza data. Perché: le fasi non hanno date proprie e una milestone senza data non ha senso nel Gantt.
4. **La milestone di una fase prende la Finish più tardiva dei suoi task datati; nessuna milestone se nessuno è datato.** Alternativa scartata: data di fine della versione. Perché: è la data che il foglio mostra per quella fase.
5. **Abbinamento per nome senza distinzione di maiuscole e spazi ai bordi; un nome in più fasi va alla prima.** Alternativa scartata: confronto esatto. Perché: i task di progetto nascono dai task della proposta e possono differire solo nella scrittura.
6. **Il caso "non configurato" si prova con test unitari e vitest, non in `test-api.js`.** Alternativa scartata: un secondo container `api` senza variabili. Perché: `run-tests.sh` ha un solo `api`, configurato per lo stub.
7. **Lo stub Smartsheet vive in `test-api.js` sulla porta 4020**, come lo stub LLM sulla 4010. Alternativa scartata: un servizio Docker in più. Perché: segue il precedente e non aggiunge immagini.
8. **`canAccess` passa in `api/src/services/project-access.js`.** Alternativa scartata: copiarne la query nella rotta nuova. Perché: una regola di visibilità del progetto in un posto solo.
9. **Esecuzione subagent-driven con il Task 1 fatto dal coordinatore.** Alternativa scartata: Task 1 a un subagent. Perché: serve il template dell'utente e scrive nell'account developer, un'azione esterna da seguire da vicino.

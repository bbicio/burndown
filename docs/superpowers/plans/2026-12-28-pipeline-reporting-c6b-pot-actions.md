# Pipeline reporting, ciclo 6b (POT details, Linked projects, Days in stage, link della proposta) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** nel tab Clients di `pipeline-reporting.html`, le azioni POT details (drawer in sola lettura) e Linked projects (menu → reporting del progetto), la colonna Days in stage e il nome della proposta come link al cost grid; la riga dei membri di un gruppo senza i clienti che hanno un POT proprio.

**Architecture:**
- La rotta `GET /api/pipeline-reporting/pots` del 6a aggiunge storico dei target alla data, progetti dell'anno, gruppi dei loro clienti e `stageSince` per deal; i giorni li calcola `daysInStage` (puro, `api/src/lib/deal-history.js`).
- `js/lib/pipeline-clients.js` aggiunge link e giorni alle proposte, `projectsByPot` e il modello del drawer `potDetails`.
- La pagina disegna colonna azioni, menu, colonna Days in stage e drawer.

**Tech Stack:** Express + PostgreSQL (`node:test`, `test-api.js`), Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-28-pipeline-reporting-c6b-pot-actions-design.md`
**Branch:** `pipeline-reporting-c6b-pot-actions`
**Risk class:** high-risk — money: somme e scarti di importi in EUR (barra, gap/over del drawer) formattati con `formatMoney`; rotta di lettura estesa con dati di utenti

**Task indipendenti:** 1 e 3. 2 dopo 1; 4 dopo 2 e 3; 5 dopo 4; 6 per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** `docs/superpowers/design/Pipeline-Reporting/boards/PR-15.html`, `PR-16.html`, `PR-22.html`. Implementatori e revisori dei Task 4-6 le aprono e riportano il confronto.

## Global Constraints

- **Rotta:** stessa `GET /api/pipeline-reporting/pots?year=&asOf=`, `requireAuth, requireAdmin`, stessa validazione (400 anno, 404 snapshot); nessuna scrittura, nessuna migrazione; `/pipeline-reporting/deals` non cambia.
- **Data di riferimento:** quella del 6a, `asOf` della risposta (Today = oggi a Roma; snapshot = il suo `as_of`); "fine della data" = `romeDayEnd(asOf)` di `api/src/lib/deal-history.js`.
- **Linked projects:** progetti con `client_id` non nullo collegati (`projects.cg_version_id` o `cg_version_projects`) a una versione con `pipeline_year` = l'anno, qualunque stato, una volta sola; sempre come sono oggi.
- **Gruppo:** un cliente con un POT di cliente fra i POT presenti alla data è escluso da `memberNames` e dai progetti del POT del suo gruppo.
- **Drawer:** cifre del POT intero alla data, **senza filtri** (Canceled fuori), con "Filters are not applied here." quando un filtro è attivo; nessun Edit/Delete.
- **Days in stage:** "N days", "1 day", "0 days"; senza eventi "—" con title "Not recorded"; con eventi title "In <stage> since <formatDayText(day)>".
- **Link:** cost grid `/costgrid.html?cgId=<id>&verId=<id>` e reporting `/portfolio.html?projectId=<id>`, `encodeURIComponent`, `target="_blank" rel="noopener"`.
- **Valori:** reali, mai pesati; `formatMoney(n, 'EUR', currencies, { rounded: true })`, mai `Intl.NumberFormat`; date solo con `js/lib/dates.js` / `api/src/lib/dates.js`.
- **Testo:** inglese; dati solo con `{{ }}`, mai `v-html`; nessun `alert()`/`confirm()`.
- **Token:** solo `var(--…)`; barra e pill su `--pipeline-<stage>-bg/-color`; classi nuove `.pr-cl-days`, `.pr-cl-actions`, `.pr-pot-drawer`.
- **Cache-busting** (valori su `main` a `801c28d5`): `js/lib/pipeline-clients.js` 1→2, `js/pages/pipeline-reporting.js` 16→17, `css/pipeline-reporting.css` 13→14; ogni riferimento (HTML e `js/lib/pipeline-reporting-page.test.js`) allo stesso valore; `js/api.js` invariato.
- **Esclusi:** ogni voce di `docs/BACKLOG.md`; Master Data (pagina, drawer, `GET /api/pots/:id/details`), Pipeline board; azioni su No POT; progetti negli snapshot; filtri nell'URL.
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file toccati più le guardie indicate.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; backend con `scripts/run-tests.sh` (stack effimero), verifica visiva con `scripts/test-branch.sh` (porte 8081/3001/5433).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-c6b-pot-actions -b pipeline-reporting-c6b-pot-actions` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.

## Review Focus

1. **Ingresso nella fase la sera tardi:** un evento a `2026-11-30T23:30:00Z` è il 1° dicembre a Roma; con riferimento `2026-12-01` i giorni sono 0, non 1 (Task 1).
2. **Progetto collegato con entrambi i link** (`cg_version_id` e una riga di `cg_version_projects`) alla stessa versione: compare una volta (Task 2).
3. **Proposta spostata al 2027** (il `pipeline_year` della versione cambia): il suo progetto passa dalla lettura 2026 a quella 2027 (Task 2).
4. **Clic su POT details o Linked projects in una riga POT:** non apre né chiude la riga; Esc nel menu lo chiude e rimette il focus sul pulsante (Task 4).
5. **Cambio di anno o di As of con il drawer aperto:** il drawer si chiude e il focus torna sul controllo usato, nessuna cifra della selezione precedente resta a schermo (Task 5).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `daysInStage` in `api/src/lib/deal-history.js`

**Files:**
- Modify: `api/src/lib/deal-history.js`, `api/src/lib/deal-history.test.js`

**Interfaces:**
- Produces: `daysInStage(sinceIso: string|null, refDay: 'YYYY-MM-DD') -> { day: string|null, days: number|null, recorded: boolean }` — `day` = giorno di Roma di `sinceIso` (`todayInRome(new Date(sinceIso))` di `api/src/lib/dates.js`), `days` = giorni di calendario da `day` a `refDay`, mai negativo; `sinceIso` null → `{ day: null, days: null, recorded: false }`. Esportato accanto a `inStageSince`.

- [ ] **Step 1: Test** (`node:test`): stesso giorno → 0; `2026-11-02T10:00:00Z` → `2026-12-01` = 29; Review Focus 1; attraversamento del cambio d'ora (`2026-10-24T12:00:00Z` → `2026-10-26` = 2); `null` → non registrato; `stageEvents` su righe con il solo `pipeline` nello snapshot (nessuna `structure`) → eventi con fee 0 (pin del comportamento usato dal Task 2).
- [ ] **Step 2:** `cd api; node --test src/lib/deal-history.test.js` → FAIL.
- [ ] **Step 3:** implementare.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): days in stage at a date`.

**Docs:** `docs/api/lib.md` (`deal-history.js`: `daysInStage`).

---

### Task 2: `readPotsAt` esteso (storico, membri, progetti, `stageSince`)

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js` (`readPotsAt`), `api/src/routes/pipeline-snapshots.js` (solo il commento della rotta), `test-api.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (conteggio)

**Interfaces:**
- Consumes: Task 1 (`daysInStage`); `stageEvents`, `inStageSince`, `romeDayEnd`; `readDeals({ year, snapshotId })`.
- Produces — risposta `{ asOf, snapshotId, pots, clientGroups, projects, stageSince }`:
  - `pots[k]` del 6a più `history: [{ changedAt: ISO, oldValue: number|null, newValue: number, note: string|null, changedByName: string|null }]` (righe con `changed_at <= romeDayEnd(asOf)` per uno snapshot, tutte per Today; dalla più recente); `memberNames` di un gruppo senza i clienti che hanno un POT `client` fra i `pots` restituiti;
  - `projects: [{ id, code, name, status, clientId }]` (Global Constraints), ordinati per `code`, poi `name`;
  - `clientGroups`: clienti dei deal **e** dei progetti → gruppo di oggi;
  - `stageSince: { [costGridId]: { day, days, recorded } }` per ogni deal di `readDeals` alla data: una query `change_log` (`entity_type = 'cost_grid_version'`, `entity_id = ANY(versionIds)`, `at <= romeDayEnd(asOf)` solo per uno snapshot), `snapshot` ridotto a `jsonb_build_object('pipeline', l.snapshot->'pipeline')`, poi `stageEvents` → `inStageSince(events, deal.versionId, deal.stage)` → `daysInStage(since.date, asOf)`.
  - `readPotsAt` riceve già `asOfIso` per Today e per uno snapshot (rotta invariata).

- [ ] **Step 1: Characterization** — in `test-api.js`, prima di toccare il servizio: un caso che fissa le chiavi attuali della risposta e di un POT e `memberNames` di un gruppo con un cliente con POT proprio (oggi lo contiene). `scripts/run-tests.sh` → PASS su `main`.
- [ ] **Step 2: test-api** (`SNP-26`…, dopo SNP-25): il caso dello Step 1 aggiornato al comportamento nuovo (cliente escluso, chiavi `projects`/`stageSince`, `history` in ogni POT); `history` di uno snapshot preso prima di una modifica del target non contiene la modifica, Today sì, con `changedByName` e `note`; un progetto generato da una versione dell'anno compare con `clientId` e il gruppo del cliente in `clientGroups`; uno di un'altra annata no; Review Focus 2; Review Focus 3 (cambia `pipeline_year` della versione con il Save della versione o, se il Save non lo permette su una versione con progetti, come sysadmin; la lettura 2027 lo contiene, la 2026 no); `stageSince` di un deal la cui fase è cambiata dopo la creazione → `recorded: true`, `days` 0; 403 per un user invariato. Pulizia con `later()`.
- [ ] **Step 3:** `scripts/run-tests.sh` → i casi nuovi FAIL.
- [ ] **Step 4:** implementare; righe SNP in `TEST_CASES.md` e conteggio.
- [ ] **Step 5:** `cd api; npm test` e `scripts/run-tests.sh` → PASS; `npx vitest run js/lib/test-cases-parse.test.js scripts/handbook-guard.test.js scripts/doc-paths-guard.test.js scripts/architecture-guard.test.js` → PASS.
- [ ] **Step 6:** commit `feat(pipeline-reporting): POT reading with history, projects and days in stage`.

**Docs:** `docs/api/pipeline-snapshots.md` (risposta estesa di `/pipeline-reporting/pots`); `handbook/restricted/TEST_CASES.md`; `handbook/restricted/ARCHITECTURE.md` §5 solo se la riga della rotta descrive la risposta.

---

### Task 3: `js/lib/pipeline-clients.js` — link, giorni, progetti, modello del drawer

**Files:**
- Modify: `js/lib/pipeline-clients.js`, `js/lib/pipeline-clients.test.js`

**Interfaces:**
- Consumes: forme del Task 2 (fixture a mano); `achievement` da `./master-pipelines.js?v=2`; `formatMoney` da `./money.js?v=8`; `formatDayText` da `./dates.js?v=9`.
- Produces (bridge `window.*` per i nuovi):
  - `clientsByPot({ …6a, stageSince = {} })`: ogni proposta (righe POT e clienti di No POT) aggiunge `versionId`, `href`, `daysText`, `daysTitle`; `sub` di un gruppo dai `memberNames` ricevuti (il server li ha già filtrati).
  - `projectsByPot(projects, pots, clientGroups) -> Map<potId, { id, label, status, href }[]>` (Spec §4).
  - `potDetails({ potId, deals, pots, clientGroups, stageSince, currencies }) -> { name, kind, memberText, target, targetText, achievementPct, committed, anticipated, expected, sip, …Text, bar: { c, a, e, s }, gap, over, gapText, proposals, history } | null` — `bar` in percentuale del target, somma troncata a 100, tutti 0 senza target; `gap` = max(0, target − (C + A)), `over` = max(0, (C + A) − target); `memberText` = `memberNames` uniti da ", " (gruppo) o "Client"/"Special"; proposte come in `clientsByPot` più `clientName` per un gruppo; `history[k] = { dateText, fromText, toText, by, note }` (`fromText` "—" con `oldValue` null); `null` per un `potId` sconosciuto.

- [ ] **Step 1: Test:**
  - `href` con `encodeURIComponent` di id e versione; `daysText` "0 days"/"1 day"/"12 days", "—" e `daysTitle` "Not recorded" senza voce in `stageSince`, "In Committed since Dec 1, 2026" con `day: '2026-12-01'`; anche nelle proposte di un cliente di No POT;
  - `projectsByPot`: POT di cliente; POT di gruppo con i progetti dei due clienti del gruppo; cliente con POT proprio → solo nel suo POT; speciale → lista vuota; ordine per codice poi nome; `href` del portfolio;
  - `potDetails`: con `filters` attivi altrove il modello resta quello del POT intero (lo riceve senza filtri); C 900.000, A 1.100.000, target 4.000.000 → `achievementPct` 50, `gap` 2.000.000; C + A > target → `over` e `bar` totale 100; senza target → `achievementPct` null e barra a 0; speciale con storico e nessuna proposta; nota `<b>x</b>` e `changedByName` restituiti come testo;
  - `money-guard`: nessun `Intl.NumberFormat`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-clients.test.js` → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline-clients.js?v=1`→`2` in `pipeline-reporting.html` e nel test della pagina che fissa il tag.
- [ ] **Step 4:** `npx vitest run js/lib/pipeline-clients.test.js js/lib/money-guard.test.js js/lib/dates-guard.test.js js/lib/pipeline-reporting-page.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Clients rows with links, days in stage and POT details model`.

**Docs:** `docs/js/lib.md` (`pipeline-clients.js`: `projectsByPot`, `potDetails`, campi nuovi delle proposte).

---

### Task 4: pagina — colonna azioni, Linked projects, Days in stage, link, card

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (risposta), Task 3 (`window.clientsByPot` con `stageSince`, `window.projectsByPot`); `toggleMenu`/menu `.pr-menu` della pagina; `clientsPots`.
- Produces: computed `potProjects` (`projectsByPot` di `clientsPots`); menu `toggleMenu('clproj:' + potId)` con pulsante `clProjBtn-<potId>`; metodo `openPotDetails(potId, $event)` chiamato dal pulsante POT details (corpo nel Task 5; qui solo il pulsante e un metodo che il Task 5 riempie).

- [ ] **Step 1: Test:** colonna `.pr-cl-actions` con POT details e Linked projects su righe `client`/`group`, solo POT details sulle speciali, nessuna azione su No POT e totale; Review Focus 4 (il clic sui pulsanti non cambia `aria-expanded` della riga; Esc chiude il menu e il focus torna su `clProjBtn-<potId>`); menu `role="listbox"` con voci `<a target="_blank" rel="noopener">` a `/portfolio.html?projectId=`, pill di stato, "Reporting ↗"; menu vuoto con "No linked projects in <year>."; colonna `.pr-cl-days` nelle proposte dei POT e dei clienti di No POT con `:title`; nome della proposta `<a title="Open in the cost grid" target="_blank" rel="noopener">`; con `phone` la card aperta ha i due pulsanti (44px) e ogni proposta "Owner · N days in stage"; nessun `v-html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §5.1-5.3, §5.5); bump `js/pages/pipeline-reporting.js` 16→17 e `css/pipeline-reporting.css` 13→14 in ogni riferimento; nessun BOM/U+FFFD, `git diff --stat` = `--ignore-cr-at-eol`.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Clients row actions, linked projects and days in stage`.

**Docs:** `docs/pages/pipeline-reporting.md` (Clients tab: colonna azioni, menu Linked projects, Days in stage, link, card; via dalle "Accepted differences" le voci rimandate al 6b che questo task chiude).

---

### Task 5: pagina — drawer POT details

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js`

**Interfaces:**
- Consumes: Task 3 (`window.potDetails`), Task 4 (`openPotDetails`); lo schema del drawer Deal history (`_drawerOrigin`, scrim, trappola del focus).
- Produces: dato `potDrawer: { open, potId }`, computed `potDrawerModel` (`potDetails` con `nowDeals.deals`, `clientsPots`, `stageSince`); `closePotDetails()`; un solo drawer aperto alla volta (aprirne uno chiude l'altro).

- [ ] **Step 1: Test:** `<aside class="pr-drawer pr-pot-drawer" role="dialog" aria-modal="true" aria-labelledby>`; intestazione "POT · Pipeline <year>", nome, pill del tipo, `memberText`; nessun Edit/Delete; "<pct>% of <target> target reached by Committed + Anticipated", barra C/A/E/SIP, riquadri Committed, Anticipated, Gap to target / Over target; "Proposals · N"; "Target history" con data, "old → new", chi e nota come testo; "Filters are not applied here." solo con un filtro attivo; Esc e la X chiudono e il focus torna al pulsante POT details; Tab resta nel drawer; con `phone` schermo intero e freccia "Clients"; Review Focus 5 (`selectYear` e il cambio di As of chiudono il drawer); aprire il drawer Deal history lo chiude; nessun `v-html`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §5.4); `?v=` restano quelli del Task 4; casi PRO nuovi in `TEST_CASES.md` (PRO-57… : POT details, drawer alla data, Linked projects, gruppo senza il cliente con POT proprio, Days in stage, link della proposta, telefono) e conteggio.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/money-guard.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js scripts/doc-paths-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): POT details drawer`.

**Docs:** `docs/pages/pipeline-reporting.md` (POT details drawer); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md` (Pipeline reporting, Clients); `handbook/restricted/TEST_CASES.md`.

---

### Task 6: verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 4-5 che la verifica corregge; PNG in `shots/pipeline-reporting-c6b-pot-actions/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (una branch stack per volta).
- [ ] **Step 2: Dati solo sul DB del branch** via `http://localhost:8081`: per l'anno in corso un POT di gruppo con due clienti e un cliente con POT proprio dentro quel gruppo, un POT speciale, progetti generati da proposte dell'anno e uno da una proposta di un altro anno, una proposta che cambia fase, uno snapshot on request seguito da una modifica di un target. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: POT di gruppo aperto con Days in stage e menu Linked projects aperto; No POT su due livelli; drawer POT details (a 390 a schermo intero); card aperta su telefono con le azioni; drawer con As of sullo snapshot.
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con PR-15, PR-16, PR-22; correggere nei file dei Task 4-5 con i loro test e rifotografare; differenze accettate in `docs/pages/pipeline-reporting.md` con il motivo. Commit `fix(pipeline-reporting): POT actions visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: somme e scarti di importi (money) e una rotta con dati di utenti; §6.1b, nel dubbio la classe più alta.
2. **Esecuzione subagent-driven, implementatori su Sonnet, coordinatore e revisione finale su Opus.** Alternativa scartata: nativa. Perché: sei task, due indipendenti, interfacce fra rotta, modulo e pagina; §6.1.
3. **Il drawer si chiude al cambio di anno o di As of.** Alternativa scartata: restare aperto e ricalcolarsi. Perché: il POT può non esistere alla data nuova; è il comportamento più semplice che non mostra cifre di un'altra selezione.
4. **Un solo drawer aperto alla volta (POT details e Deal history si escludono).** Alternativa scartata: drawer sovrapposti. Perché: due `aria-modal` insieme rompono la trappola del focus.
5. **Pagina divisa in due task (azioni, menu e colonna; drawer).** Alternativa scartata: un solo task di pagina. Perché: un revisore può respingere il drawer approvando la tabella, come nel 6a.

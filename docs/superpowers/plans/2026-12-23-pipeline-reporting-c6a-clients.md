# Pipeline reporting, ciclo 6a (tab Clients) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il tab Clients di `pipeline-reporting.html` con By client (POT, speciali, No POT su due livelli), By owner, filtri Stage/Owner/Currency, riga totale e riga di controllo, su desktop, tablet e telefono.

**Architecture:**
- Il server dà, per anno e As of, i POT con il target in vigore alla data (`pot-target-at.js`, puro) e il gruppo di oggi dei clienti: `GET /api/pipeline-reporting/pots`.
- Un modulo puro del browser, `js/lib/pipeline-clients.js`, assegna i deal già caricati dalla pagina (cliente → gruppo → No POT) e costruisce righe, totali e controllo.
- La pagina attiva il tab e disegna le due viste.

**Tech Stack:** Express + PostgreSQL (`node:test`, `test-api.js`), Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-23-pipeline-reporting-c6a-clients-design.md`
**Branch:** `pipeline-reporting-c6a-clients`
**Risk class:** high-risk — route nuova e `js/api.js` caricato da 22 pagine; somme di importi in EUR

**Task indipendenti:** 1 e 3. 2 dopo 1; 4 dopo 2 e 3; 5 dopo 4; 6 per ultimo.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** `docs/superpowers/design/Pipeline-Reporting/boards/PR-15.html`, `PR-16.html`, `PR-17.html`, `PR-22.html`. Implementatori e revisori dei Task 4-6 le aprono e riportano il confronto.

## Global Constraints

- **Rotta:** `GET /api/pipeline-reporting/pots?year=&asOf=`, `requireAuth, requireAdmin`; `asOf` = `today` o id di snapshot; nessuna scrittura, nessuna migrazione.
- **Target alla data:** Today → `pots.amount`; uno snapshot → `potTargetAt` (Spec §3), fine giorno in Europe/Rome; un POT creato dopo la data non compare.
- **Gruppo:** quello di **oggi** del cliente del deal; il cliente è quello della data (riga dello snapshot).
- **Assegnazione:** POT del cliente, altrimenti POT del gruppo, altrimenti No POT; un deal conta una volta; Canceled escluso; Draft non arriva.
- **POT speciali:** righe con il target, importi 0, nessuna espansione, inclusi nei "POT targets" del controllo.
- **Raggiungimento:** `achievement(committed + anticipated, target)` importato da `./master-pipelines.js?v=2`, invariato.
- **Valori:** reali, mai pesati; `formatMoney(n, 'EUR', currencies, { rounded: true })` di `js/lib/money.js`, mai `Intl.NumberFormat`.
- **Testo:** inglese; nomi solo con `{{ }}`, mai `v-html`; nessun `alert()`/`confirm()`.
- **Token:** solo `var(--…)`; pill di fase su `--pipeline-<stage>-bg/-color`; classi di colonna `.pr-cl-table .pr-cl-<col>`.
- **Cache-busting:** valori su `main` a `9dd01533`: `js/api.js?v=27` (22 pagine), `js/pages/pipeline-reporting.js?v=15`, `css/pipeline-reporting.css?v=12`, `js/lib/pipeline-reporting-view.js?v=7`; modulo nuovo `pipeline-clients.js?v=1`. Un bump per file per branch; ogni riferimento (HTML, import, test che fissano i tag) allo stesso valore.
- **Esclusi:** POT details, Linked projects, giorni nella fase, link della proposta (ciclo 6b); ogni voce di `docs/BACKLOG.md`; pagina e drawer POT di Master Data; filtri nell'URL.
- **vitest su questo host:** dal tool PowerShell; durante i task solo i file toccati più le guardie indicate.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; backend con `scripts/run-tests.sh` (stack effimero) e verifica visiva con `scripts/test-branch.sh` (porte 8081/3001/5433).
- **Esecuzione:** `git worktree add .claude/worktrees/pipeline-reporting-c6a-clients -b pipeline-reporting-c6a-clients` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.

## Review Focus

1. **Modifica del target la sera del giorno dello snapshot:** una riga di `pot_history` con `changed_at` `2026-11-30T22:30:00Z` (23:30 a Roma) vale per lo snapshot del 30 novembre; una a `2026-11-30T23:30:00Z` (00:30 del 1° dicembre a Roma) no (Task 1).
2. **Cliente spostato di gruppo dopo lo snapshot:** il deal dello snapshot va nel POT del gruppo di oggi (Task 2, test-api; Task 3).
3. **Filtro che svuota un POT con target:** la riga resta con importi 0 e 0%; quella senza target e senza deal sparisce (Task 3).
4. **Cambio d'anno o di As of mentre la lettura dei POT è in corso:** la risposta superata è scartata (Task 4).
5. **Pipeline senza target:** la riga di controllo dice "No pipeline target set." e la riga totale resta (Task 3, Task 4).

Ogni riga ha il suo test nel task indicato.

---

### Task 1: `api/src/lib/pot-target-at.js` — target di un POT a una data

**Files:**
- Create: `api/src/lib/pot-target-at.js`, `api/src/lib/pot-target-at.test.js`

**Interfaces:**
- Produces: `potTargetAt(pot: { amount: number, created_at: string|Date }, history: { old_value: number|null, new_value: number, changed_at: string|Date }[], dateIso: string|null) -> number|null` — `dateIso` null = Today → `pot.amount`; altrimenti Spec §3 (fine giorno `dateIso` in Europe/Rome; `null` se il POT è stato creato dopo). Usa le funzioni di `api/src/lib/dates.js` per il giorno in Europe/Rome; nessuna nuova regola di date.

- [ ] **Step 1: Test** (`node:test`): senza storico → `amount`; storico 100→200 il 2026-11-10 e 200→300 il 2026-12-05, data `2026-11-30` → 200; data `2026-11-01` → 100 (`old_value` della prima successiva); data `2026-12-10` → 300; `created_at` `2026-12-01T09:00:00Z`, data `2026-11-30` → `null`; Review Focus 1 (le due istanze sopra); `dateIso` null → `amount`.
- [ ] **Step 2:** `cd api; node --test src/lib/pot-target-at.test.js` → FAIL.
- [ ] **Step 3:** implementare.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): POT target at a date`.

**Docs:** `docs/api/lib.md` (`pot-target-at.js`).

---

### Task 2: rotta `GET /api/pipeline-reporting/pots` e `Api.pipelineReporting.pots`

**Files:**
- Modify: `api/src/services/pipeline-snapshots.js` (`readPotsAt`), `api/src/routes/pipeline-snapshots.js`, `js/api.js` (+ `?v=27`→`28` nelle 22 pagine e nei test che fissano il tag), `test-api.js`, `handbook/restricted/ARCHITECTURE.md` §5, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (conteggio)

**Interfaces:**
- Consumes: Task 1 (`potTargetAt`); `snapshotIdOf`, `yearError`, `snapshots.snapshotHeader` della rotta esistente.
- Produces:
  - `readPotsAt({ year: number, snapshotId: string|null, asOfIso: string }) -> Promise<{ pots, clientGroups }>` in `api/src/services/pipeline-snapshots.js` (esportato).
  - Risposta `{ asOf, snapshotId, pots: [{ id, kind: 'client'|'group'|'special', name, clientId, groupId, specialLabel, target, memberNames }], clientGroups: { [clientId]: groupId|null } }`; `pots` ordinati per nome; `clientGroups` per i clienti dei deal dell'anno alla data (`readDeals` della stessa data).
  - `Api.pipelineReporting.pots(year, asOf)` → `apiFetch('/pipeline-reporting/pots?year=…&asOf=…')`, con `encodeURIComponent` come gli altri metodi.

- [ ] **Step 1: test-api** (`SNP-25`…, dopo SNP-24, come sysadmin/admin per il setup e un user per il 403): 403 per un user; 400 per `year=27`; 404 per `asOf=abc` e per un uuid sconosciuto (stesso comportamento di `/deals`); forma di `pots`/`clientGroups`; Review Focus 2: crea un POT di gruppo e uno di cliente, prende uno snapshot on request, cambia il target del POT di cliente e sposta un cliente in un altro gruppo, poi legge `asOf=<snapshot>` → target di prima della modifica e `clientGroups` col gruppo nuovo; `asOf=today` → target nuovo. Pulizia con `later()`.
- [ ] **Step 2:** `scripts/run-tests.sh` → i casi nuovi FAIL.
- [ ] **Step 3:** implementare servizio, rotta e metodo `Api.*`; bump di `js/api.js?v=` in ogni pagina (`grep -rln 'js/api.js?v=27' --include=*.html .`); §5 di ARCHITECTURE con la rotta; righe SNP in `TEST_CASES.md` e conteggio.
- [ ] **Step 4:** `cd api; npm test` e `scripts/run-tests.sh` → PASS; `npx vitest run scripts/architecture-guard.test.js scripts/save-contract-guard.test.js js/lib/test-cases-parse.test.js scripts/handbook-guard.test.js scripts/doc-paths-guard.test.js js/lib/foundations-guard.test.js` → PASS (più ogni test che fissa `js/api.js?v=`, trovato con grep). Nessun BOM/U+FFFD nelle pagine, `git diff --stat` = `--ignore-cr-at-eol`.
- [ ] **Step 5:** commit `feat(pipeline-reporting): POT reading at a date`.

**Docs:** `docs/api/pipeline-snapshots.md` (rotta); `docs/js/shared-libs.md` (`Api.pipelineReporting.pots`); `handbook/restricted/ARCHITECTURE.md` §5; `handbook/restricted/TEST_CASES.md`.

---

### Task 3: `js/lib/pipeline-clients.js` — assegnazione e righe

**Files:**
- Create: `js/lib/pipeline-clients.js`, `js/lib/pipeline-clients.test.js`

**Interfaces:**
- Consumes: deal di `/pipeline-reporting/deals` e `pots`/`clientGroups` di Task 2 (fixture a mano); `achievement` da `./master-pipelines.js?v=2`; `formatMoney` da `./money.js?v=8`.
- Produces (bridge `window.*` per ognuno), con le forme della Spec §4:
  - `applyFilters(deals, { stages: string[], ownerId: string|null, currency: string|null }) -> Deal[]`
  - `assignDeals(deals, pots, clientGroups) -> Map<string, string|null>`
  - `clientsByPot({ deals, pots, clientGroups, filters, pipelineTarget: number|null, currencies }) -> { rows, specials, noPot, total, control }`
  - `clientsByOwner({ deals, filters, currencies }) -> { rows, total }`
  - `filterOptions(deals) -> { stages, owners: { id, name }[], currencies: string[] }`
  - Testi fissi: `control.text` "Unallocated target <u> = Pipeline target <p> − POT targets <t>." (più " POT targets no longer add up to the pipeline target." con `mismatch`); senza target del pipeline `control = null`.

- [ ] **Step 1: Test:**
  - assegnazione: deal con POT di cliente → quel POT; deal di un cliente senza POT il cui gruppo di oggi (`clientGroups`) ha un POT → il POT di gruppo, anche se `deal.clientGroupId` dice un altro gruppo (Review Focus 2); cliente con POT proprio dentro un gruppo con POT → solo il POT del cliente; nessuno → No POT;
  - Canceled escluso; speciali in `specials` con target e importi 0;
  - ordinamenti (righe, clienti di No POT, proposte per fase/fee/nome, owner); `sub` "Group · A, B · 2 deals" e "Client · 1 deal"; `currencies` ['GBP'] per una riga con un deal GBP, `title` della proposta con l'importo in GBP;
  - `total.total` = somma `feeEur` dei deal aperti; `equalsPipeline` vero senza filtri, falso con `stages: ['Committed']`;
  - Review Focus 3: con `stages: ['SIP']` un POT con target e soli deal Committed resta con importi 0 e `achievementPct` 0; un POT senza target e senza deal non c'è;
  - `control`: target 12.000.000, POT 9.300.000 → `unallocated` 2.700.000, `mismatch` vero, testo con la frase; uguali → `mismatch` falso, testo senza frase; invariato da un filtro; Review Focus 5: `pipelineTarget` null → `control` null;
  - deal senza owner → "No owner"; senza cliente → "No client" in No POT; By owner `share` interi;
  - nome `<b>x</b>` restituito com'è.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-clients.test.js` → FAIL.
- [ ] **Step 3:** implementare.
- [ ] **Step 4:** stesso comando più `js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Clients tab rows`.

**Docs:** `docs/js/lib.md` (`pipeline-clients.js`).

---

### Task 4: pagina — tab Clients, By client, totali e controllo

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-view.js`, `js/lib/pipeline-reporting-view.test.js`, `js/lib/pipeline-reporting-page.test.js`

**Interfaces:**
- Consumes: Task 2 (`Api.pipelineReporting.pots`), Task 3 (bridge `window.clientsByPot`, `applyFilters`, `filterOptions`); `nowDeals`, `now.target`, `createRequestCounter` della pagina.
- Produces:
  - URL: `parseReportingUrl`/`resolveReportingState`/`reportingSearch` leggono e scrivono `tab=clients` e `cview=owner` (`state.cview: 'pot'|'owner'`, default `'pot'`).
  - Pagina: `TAB_SELECTABLE` con `'clients'`; dati `clientsPots`, `clientsLoading`, `clientsError`, `clientFilters`, `expanded` (Set di id); computed `clientsModel` (`clientsByPot`); metodo `loadClients()` chiamato alla prima apertura del tab e dopo ogni `load()` con il tab aperto; `<script type="module" src="js/lib/pipeline-clients.js?v=1">` prima dello script della pagina.

- [ ] **Step 1: Test:** view — `tab=clients` e `cview=owner` letti e scritti, valori sconosciuti ai default; pagina — Clients selezionabile e senza "Coming soon", Phasing ancora `aria-disabled`; `loadClients` usa il contatore e Review Focus 4: due chiamate in sequenza, la prima risolta dopo la seconda, resta il modello della seconda; tabella `.pr-cl-table` con le colonne di PR-15, righe POT con `aria-expanded`, righe speciali senza pulsante, riga No POT con i clienti e il secondo livello, riga totale con "Equals the pipeline's Total amount" solo senza filtri, riga di controllo; Review Focus 5: senza target "No pipeline target set."; stati di caricamento, errore con Retry, "No deals in <year>."; nessun `v-html`; classi `.pr-cl-table .pr-cl-<col>`.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-view.test.js js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare (Spec §5, By client ≥ 768px e stati); bump `js/pages/pipeline-reporting.js` 15→16, `css/pipeline-reporting.css` 12→13, `js/lib/pipeline-reporting-view.js` 7→8 in ogni riferimento; nessun BOM/U+FFFD, `git diff --stat` = `--ignore-cr-at-eol`.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/foundations-guard.test.js js/lib/nav-shell-guard.test.js scripts/security-headers-guard.test.js scripts/cdn-integrity-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Clients tab, By client view`.

**Docs:** `docs/pages/pipeline-reporting.md` (tab Clients: By client, No POT, totale, controllo, divergenza da Master Data sul doppio POT); la voce di `pipeline-reporting.html` in `handbook/restricted/ARCHITECTURE.md` (modulo `pipeline-clients.js`, rotta letta).

---

### Task 5: pagina — By owner, filtri, telefono

**Files:**
- Modify: `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`, `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js`

**Interfaces:**
- Consumes: Task 3 (`clientsByOwner`, `filterOptions`, `applyFilters`), Task 4 (stato `cview`, `clientFilters`, tabella).
- Produces: `md-seg` By client | By owner che scrive `cview`; menu Stage (multiplo), Owner e Currency (singoli) sul modello dei menu della griglia Over the year, azzerati al cambio d'anno; vista By owner (PR-17); sotto 768px (`phone`) card per POT e No POT con un'espansione alla volta (PR-22).

- [ ] **Step 1: Test:** il selettore scrive `cview=owner`; tabella By owner con Account owner, Deals, Committed, Anticipated, Total amount, Share of Total amount, riga totale e la frase "POT targets are per client, so By owner has no target column"; i tre menu con `role="listbox"`, Stage multiplo, filtri che cambiano righe e totali e non la riga di controllo; filtri azzerati da `selectYear`; con `phone` card al posto della tabella e una sola card aperta; nota "Real values · weighting not applied here yet" anche in Weighted.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-reporting-page.test.js` → FAIL.
- [ ] **Step 3:** implementare; `?v=` di pagina e CSS restano quelli del Task 4; casi PRO nuovi in `TEST_CASES.md` (tab Clients, By client, un deal un POT, No POT, totali e controllo, By owner, filtri, As of su uno snapshot, telefono) e conteggio.
- [ ] **Step 4:** stesso comando più `js/lib/tokens.test.js js/lib/money-guard.test.js scripts/handbook-guard.test.js js/lib/test-cases-parse.test.js scripts/doc-paths-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipeline-reporting): Clients tab, By owner, filters and phone cards`.

**Docs:** `docs/pages/pipeline-reporting.md` (By owner, filtri, telefono); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md` (Pipeline reporting); `handbook/restricted/TEST_CASES.md`.

---

### Task 6: verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 4-5 che la verifica corregge; PNG in `shots/pipeline-reporting-c6a-clients/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (una branch stack per volta).
- [ ] **Step 2: Dati solo sul DB del branch** via `http://localhost:8081` (o `127.0.0.1:5433`): per l'anno in corso un POT di cliente, uno di gruppo con due clienti, uno speciale, un cliente con POT proprio dentro quel gruppo, un deal in GBP, clienti senza POT con più proposte; uno snapshot on request, poi una modifica del target di un POT. Ogni comando nel rapporto.
- [ ] **Step 3: Foto** a 1440, 1024, 390: By client con un POT aperto; No POT su due livelli; By owner; un filtro attivo; As of sullo snapshot (target di prima); telefono con le card (una aperta).
- [ ] **Step 4:** rileggere ogni PNG con `Read`, confrontarlo con PR-15, PR-16, PR-17, PR-22 e con la tabella Over the year; correggere nei file dei Task 4-5 con i loro test, rifotografare; differenze accettate in `docs/pages/pipeline-reporting.md`. Commit `fix(pipeline-reporting): Clients tab visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/pipeline-reporting.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: rotta nuova, `js/api.js` caricato da 22 pagine (come E2) e somme di importi; §6.1b, nel dubbio la classe più alta.
2. **Esecuzione subagent-driven, implementatori su Sonnet, coordinatore e revisione finale su Opus.** Alternativa scartata: nativa. Perché: sei task, due indipendenti, interfacce fra rotta, modulo e pagina; §6.1.
3. **`asOf` non valido → 404, come `/pipeline-reporting/deals` (`snapshotIdOf`).** Alternativa scartata: 400 come scritto nella Spec §3. Perché: la Spec chiede anche "stesso comportamento di `/deals`", che oggi risponde 404; una regola sola per le letture del router.
4. **Pagina divisa in due task (By client e totali; By owner, filtri e telefono).** Alternativa scartata: un solo task di pagina. Perché: E1/E2 hanno mostrato che un task di pagina unico diventa il più grande del ciclo; un revisore può respingere i filtri approvando la tabella.
5. **`tab=clients`/`cview` gestiti in `pipeline-reporting-view.js` dentro il Task 4.** Alternativa scartata: un task a sé. Perché: cambiamento piccolo che serve solo alla pagina.

# Team assistant: domande sulla pianificazione — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il Team assistant risponde, anche senza progetto scelto, a domande su:
- carico di una persona;
- panoramica dei carichi;
- piano di un progetto;
- domanda per ruolo e lavoro senza owner.

**Architecture:**
- I quattro strumenti sono funzioni pure in `api/src/lib/planning-questions.js`. Chiamano `computePlanningModel` sui dati di `getPlanningData()` e restituiscono risultati compatti con `basis`.
- Un servizio, `api/src/services/planning-questions.js`, prepara il contesto una volta per richiesta.
- `/chat` rende `projectId` facoltativo e sceglie prompt e strumenti in base al progetto.
- Il pannello di `planning.html` permette la chat senza progetto.

**Tech Stack:** Node/Express, `node:test`, Vue 3 da CDN, vitest; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-17-team-assistant-planning-questions-design.md`
**Branch:** `team-assistant-planning-questions`
**Risk class:** high-risk — autenticazione o permessi: la route `/chat` cambia contratto (progetto facoltativo) e resta solo admin; in più manda all'API Anthropic i dati personali di tutte le persone attive

**Task indipendenti:** no.
- I Task 1 e 2 producono il modulo puro che il Task 4 consuma.
- Il Task 3 produce le regole e gli strumenti del prompt che il Task 4 consuma.
- Il Task 5 consuma la nuova forma di `/chat`.

## Global Constraints

- **Capacità:** `WEEKLY_TARGET_HOURS` (32), importata da `api/src/lib/team-load.js`, mai ricopiata.
- **Periodo:**
  - default dal lunedì della settimana di `asOf` per 28 giorni;
  - un solo estremo dato: 28 giorni da quell'estremo;
  - `from > to` o più di 26 settimane: `{ error, fields }`.
- **Granularità:** settimane (`label` = lunedì `YYYY-MM-DD`) fino a 8 settimane, mesi (`label` = `YYYY-MM`) oltre.
- **Passato e futuro:** le settimane passate contano gli actuals, le future il residuo, come le viste.
- **Basis:** ogni risultato porta `basis: { view, from, to, asOf, capacity: 32 }`. `view` vale `'By Owner'`, `'By Project'`, `'By Role'` o `'By Role + By Project'`.
- **Ore:** arrotondate a 1 decimale.
- **Riconoscere persone:**
  - nome completo normalizzato (`normalizeName`), poi alias, poi testo contenuto nel nome, solo se unico tra le risorse **attive**;
  - più risultati: `{ candidates: [{ name, roleLabel }] }`, al massimo 10;
  - nessuno: `{ error: 'not-found' }`;
  - un inattivo trovato per nome completo o alias si usa, con `inactive: true`.
- **Riconoscere progetti:** codice (senza maiuscole), poi nome normalizzato, poi parte del nome se unica; candidates e not-found come per le persone.
- **Limiti delle righe:**
  - `person_load`: 5 progetti × 5 task, più `moreProjects`;
  - `load_overview`: `limit` 1-30, default 10;
  - `project_plan`: 15 task, più `moreTasks`;
  - `role_demand`: 20 ruoli (`moreRoles`), 5 progetti per ruolo (`moreProjects`).
- **Route:**
  - `/chat` resta `requireAuth, requireAdmin`;
  - `projectId` assente o `null` vuol dire senza progetto;
  - stringa vuota, non stringa o più di 64 caratteri: 400 `fields.projectId`;
  - `/rank` invariato, progetto obbligatorio;
  - limiti invariati: 3 giri, 80 s, 20 messaggi.
- **Risposta senza progetto:** `{ reply, params: {}, tables: null, requirement: null, notes: [] }`.
- **Testi UI**, identici:
  - voce della select: `No project — general questions`;
  - invito: `Ask about workload, project plans, role demand or unplanned work. Pick a project to also build its team.`;
  - esempi: `Who is free in the next 4 weeks?`, `Who is overloaded this month?`, `How is project … planned?`, `Which roles have unplanned hours in the next 4 weeks?`.
- **Frontend:**
  - nessuno script inline, nessun `v-html` nuovo;
  - testi in inglese;
  - `?v=` di `js/lib/team-assistant-ui.js` da 7 a 8 e di `js/pages/planning.js` da 4 a 5, una volta sola nel branch, su ogni riferimento (`grep -rn "<file>?v=" --include=*.html --include=*.js . | grep -v node_modules | grep -v .claude/worktrees`).
- **Infrastruttura:** nessun comando Docker lifecycle sul main stack. I test di integrazione girano con `scripts/run-tests.sh`, la verifica visiva sullo stack di branch.
- **Esecuzione:**
  - `git worktree add .claude/worktrees/team-assistant-planning-questions -b team-assistant-planning-questions`, poi `npm ci` nella radice e in `api/`, poi copia di `.env`;
  - modifiche con l'Edit tool;
  - nessun `node -e` o heredoc che contenga barre rovesciate (regex);
  - niente Get-Content/Set-Content sugli HTML.

## Review Focus

1. **Nome di owner che corrisponde a due risorse, o ore registrate sotto un nome non collegato:** le ore non si attribuiscono a nessuno, e `load_overview` le conta in `unlinkedHours`. Lo pinna il Task 1, test `load_overview counts hours under unlinked names, not the placeholder`.
2. **Periodo tutto nel passato** (per esempio "chi era carico a gennaio" a marzo): `freeAvg`/`freeMin` sono `null`, le ore sono gli actuals, nessun errore. Task 1, test `a past-only period gives actuals and null free hours`.
3. **Persona inattiva con lo stesso nome di una attiva** ("Giulia" uscita e "Giulia" presente): il parziale trova solo l'attiva; il nome completo dell'inattiva la trova con `inactive: true`. Task 1, test `resolvePerson prefers active people for partial text`.
4. **Risposta lenta senza progetto, arrivata dopo la scelta di un progetto:** si tiene; arrivata dopo il passaggio a un altro progetto, si scarta. Task 5, test `keepsChat` e `isStaleResponse` con `''`.
5. **Testo di progetti o task con `</planning_data>` o istruzioni:** resta dentro il blocco (escape di `<`) e i risultati degli strumenti arrivano come `tool_result`, mai come prompt di sistema. Task 3, test `escapes < in the planning block`.

---

### Task 1: periodo, riconoscimento, `person_load` e `load_overview`

**Files:**
- Create: `api/src/lib/planning-questions.js`
- Test: `api/src/lib/planning-questions.test.js`

**Docs:** `docs/api/lib.md`: nuova sezione `planning-questions.js` con periodo, riconoscimento, i due strumenti e `basis`.

**Interfaces:**
- Consumes:
  - `computePlanningModel` (`api/src/lib/planning-compute.js`);
  - `getCalendarWeeks`, `isoDate`, `mondayOnOrBefore`, `addDays`, `dateKey` (`planning-calendar.js`);
  - `loadByResource`, `WEEKLY_TARGET_HOURS` (`team-load.js`);
  - `normalizeName`, `matchOwner` (`match-resource.js`).
- Produces:
  - `QuestionContext = { data, people: [{ id, name, status, roleCode, roleLabel, department, family }], roles: [{ code, label, department, family }], matchCtx }`, dove `data` è la forma di `getPlanningData()`;
  - `resolvePeriod({ from, to }, asOf) → { from, to, weeks, grain: 'week'|'month' } | { error, fields }`;
  - `resolvePerson(text, people, matchCtx) → { person } | { candidates } | { error: 'not-found' }`;
  - `resolveProject(text, projects) → { project } | { candidates } | { error: 'not-found' }`, dove `projects` è `[...data.projects.values()]`;
  - `personLoad(ctx, input, { asOf })` → il risultato di Spec §3.2;
  - `loadOverview(ctx, input, { asOf })` → il risultato di Spec §3.3.
  - Ogni strumento restituisce un oggetto serializzabile e non lancia per un input dell'LLM.

- [ ] **Step 1: Scrivi i test che falliscono** in `planning-questions.test.js`, con un `ctx` di prova costruito in memoria (2-3 progetti con task, risorse, actuals, alias, nella forma di `getPlanningData`):
  - `resolvePeriod defaults to 28 days from the Monday of asOf`: con `asOf` `2099-01-14` (mercoledì) → `from 2099-01-12`, `to 2099-02-08`, `grain 'week'`;
  - `resolvePeriod with one end gives 28 days from it` e `refuses from > to and more than 26 weeks` (`fields.from`/`fields.to`);
  - `resolvePeriod switches to months past 8 weeks`;
  - `resolvePerson`: nome completo con accenti e maiuscole diverse; alias; parte unica; due attive → `candidates` (al massimo 10); nessuna → `not-found`;
  - `resolvePerson prefers active people for partial text` (Review Focus 3);
  - `resolveProject`: codice, nome, parte unica, ambiguo, non trovato;
  - `personLoad`:
    - `periods` con `hours`, `free = max(0, 32 − hours)`, `over`;
    - `overloadedWeeks` solo sopra 32;
    - `projects` ordinati per ore, al massimo 5 con 5 task, più `moreProjects`;
    - due nomi di owner della stessa persona si sommano;
    - `basis.view === 'By Owner'`, `basis.capacity === 32`;
    - una persona inattiva ha `inactive: true`;
  - `personLoad returns candidates / not-found / period errors as results` (nessuna eccezione);
  - `a past-only period gives actuals and null free hours` (Review Focus 2);
  - `loadOverview`:
    - include le risorse attive con 0 ore;
    - esclude le inattive;
    - filtri `departments`/`families` senza maiuscole, con un valore sconosciuto → `{ error, fields }` con i valori validi;
    - `sort 'busiest'` per `avgLoad` desc e `'freest'` per `freeAvg` desc, poi nome;
    - `limit` default 10, max 30, fuori range → errore;
    - `totals.people` e `totals.overloaded`;
  - `load_overview counts hours under unlinked names, not the placeholder` (Review Focus 1);
  - `personLoad totals equal the owner projection`: per una persona, la somma di `periods[].hours` è uguale alla somma delle `weekTotals` dei suoi nomi in `computePlanningModel(..., { view: 'owner' })` sugli stessi dati (Spec §4).
- [ ] **Step 2: Esegui** `cd api && node --test src/lib/planning-questions.test.js`. Atteso: FAIL (`Cannot find module './planning-questions'`).
- [ ] **Step 3: Implementa** le funzioni di Interfaces.
  - Gli strumenti By Owner chiamano `computePlanningModel(ctx.data, null, { view: 'owner', projectIds: [...ctx.data.projects.keys()], teams: [], from, to, asOf, pulse: false })` una volta.
  - I periodi mensili sommano le settimane per `monthKey` di `getCalendarWeeks`.
  - `unlinkedHours` sono le ore dei nomi per cui `matchOwner` non dà `alias`/`matched`, esclusa la riga `—`.
- [ ] **Step 4: Esegui** il comando dello Step 2. Atteso: PASS.
- [ ] **Step 5: Commit** `feat(planning-questions): period, name resolution, person_load and load_overview`.

---

### Task 2: `project_plan` e `role_demand`

**Files:**
- Modify: `api/src/lib/planning-questions.js`
- Test: `api/src/lib/planning-questions.test.js`

**Docs:** `docs/api/lib.md`, sezione `planning-questions.js`: i due strumenti.

**Interfaces:**
- Consumes: Task 1 (`QuestionContext`, `resolvePeriod`, `resolveProject`); `capWindow`, `parseTaskDate` (`team-load.js`, `planning-calendar.js`).
- Produces:
  - `projectPlan(ctx, input, { asOf })` → il risultato di Spec §3.4;
  - `roleDemand(ctx, input, { asOf })` → il risultato di Spec §3.5.

- [ ] **Step 1: Scrivi i test che falliscono:**
  - `projectPlan`:
    - `totals` uguali a `sold`/`actuals`/`tbp` del progetto in `computePlanningModel(..., { view: 'project', projectIds: [id] })` sullo stesso periodo;
    - la riga `—` va in `unassignedTbp`, mai in `owners`;
    - più di 15 task → 15 più `moreTasks`;
    - progetto senza task nel modello → `tasks: []` e totali a 0;
    - progetto senza date né date di task → `{ error: 'no-dates' }`;
    - periodo dal minimo tra inizio e `asOf` alla fine, limitato a 104 settimane;
    - `basis.view === 'By Project'`;
    - `candidates`/`not-found` come risultati.
  - `roleDemand`:
    - `hours` per ruolo uguali alla somma di `cells[week].hours` della proiezione `role` sulle settimane del periodo;
    - `unplannedHours` = somma di `weekData[week].byOwner['—']` della proiezione `project` sulle sole settimane **future**;
    - ruoli per codice o label senza maiuscole;
    - ruolo sconosciuto → `{ error, fields: { roles } }` con i valori validi;
    - un ruolo noto senza ore → riga a 0 se richiesto in `roles`;
    - `unplannedOnly` tiene solo `unplannedHours > 0`, ordinati per quelle;
    - al massimo 20 ruoli (`moreRoles`), 5 progetti per ruolo (`moreProjects`);
    - `basis.view === 'By Role + By Project'`.
- [ ] **Step 2: Esegui** `cd api && node --test src/lib/planning-questions.test.js`. Atteso: FAIL sui nuovi test.
- [ ] **Step 3: Implementa** `projectPlan` e `roleDemand`. `roleDemand` fa due chiamate a `computePlanningModel`, `view: 'role'` e `view: 'project'`, con gli stessi `from`/`to`/`asOf`.
- [ ] **Step 4: Esegui** il comando dello Step 2. Atteso: PASS.
- [ ] **Step 5: Commit** `feat(planning-questions): project_plan and role_demand`.

---

### Task 3: prompt diviso e strumenti di pianificazione

**Files:**
- Modify: `api/src/lib/assistant-chat.js` (righe 11-26 `SYSTEM_PROMPT`, 29-61 `TOOLS`, 68-77 `buildContextBlock`, export)
- Test: `api/src/lib/assistant-chat.test.js`

**Docs:** `docs/api/lib.md`, sezione `assistant-chat.js`: regole, blocchi, insiemi di strumenti.

**Interfaces:**
- Produces:
  - `COMMON_RULES`, `TEAM_RULES`, `PLANNING_RULES` (stringhe);
  - `TEAM_TOOLS` (i due schemi di oggi), `PLANNING_TOOLS` (quattro schemi: `person_load`, `load_overview`, `project_plan`, `role_demand`, con i parametri di Spec §3);
  - `buildSystem({ withProject }) → string`: `COMMON_RULES` + (`TEAM_RULES` se `withProject`) + `PLANNING_RULES`;
  - `buildPlanningBlock({ asOf, defaultPeriod, valuesInUse }) → '<planning_data>…</planning_data>'`;
  - `buildContextBlock(summary, params, notes, valuesInUse, { asOf, defaultPeriod })`: il quinto argomento è nuovo e aggiunge `as_of` e `default_period`.
  - `SYSTEM_PROMPT` e `TOOLS` restano esportati come `buildSystem({ withProject: true })` e `[...TEAM_TOOLS, ...PLANNING_TOOLS]`, per chi li usa ancora.

- [ ] **Step 1: Scrivi i test che falliscono:**
  - `COMMON_RULES` contiene le regole di lingua, numeri, nomi di strumenti, label dei ruoli, DATA ed evidenze, già nei test di oggi: spostali;
  - `TEAM_RULES` contiene `rank_team` ed `explain_resource`;
  - `PLANNING_RULES` contiene "32", "By Owner", "By Project", "By Role", la regola dei `candidates` e quella delle ore sotto nomi non collegati;
  - `buildSystem({ withProject: false })` non contiene `rank_team`;
  - `PLANNING_TOOLS` ha quattro nomi, e ogni descrizione nomina la vista e "next 4 weeks";
  - `buildPlanningBlock` contiene `as_of`, `default_period`, `departments_in_use`, `families_in_use`;
  - `escapes < in the planning block`: un valore `</planning_data>` diventa `</planning_data>` (Review Focus 5);
  - `buildContextBlock` con il quinto argomento contiene `as_of`.
  - I test esistenti su `SYSTEM_PROMPT`/`TOOLS` passano invariati.
- [ ] **Step 2: Esegui** `cd api && node --test src/lib/assistant-chat.test.js`. Atteso: FAIL sui nuovi test.
- [ ] **Step 3: Implementa.** `PLANNING_RULES` è il testo delle regole di Spec §5, in inglese.
- [ ] **Step 4: Esegui** il comando dello Step 2. Atteso: PASS.
- [ ] **Step 5: Commit** `feat(assistant-chat): common/team/planning rules and planning tools`.

---

### Task 4: servizio e route `/chat` con progetto facoltativo

**Files:**
- Create: `api/src/services/planning-questions.js`
- Modify: `api/src/routes/planning-assistant.js` (`parseBase` righe 17-23, `/chat` righe 46-106)
- Test: `test-api.js` (in `testPlanningAssistant`, dopo PA-15 e nel blocco stub; `startAssistantStub` riga 4777)

**Docs:**
- `docs/api/planning-assistant.md`: `/chat` senza progetto, i quattro strumenti, la privacy (la panoramica manda nomi e carico di tutte le persone attive);
- `docs/api/services.md`: `planning-questions.js`;
- `handbook/restricted/ARCHITECTURE.md` §5, riga di `/api/planning-assistant/chat`;
- `CLAUDE.md`, voce di `api/src/routes/planning-assistant.js` ("and general planning questions; `projectId` optional on `/chat`");
- `handbook/restricted/TEST_CASES.md`: righe `PA-16..PA-20`, con Auto ✓.

**Interfaces:**
- Consumes:
  - Task 1-2 (`personLoad`, `loadOverview`, `projectPlan`, `roleDemand`, `QuestionContext`);
  - Task 3 (`buildSystem`, `buildPlanningBlock`, `TEAM_TOOLS`, `PLANNING_TOOLS`, `buildContextBlock`);
  - `getPlanningData`, `buildMatchContext`.
- Produces:
  - `prepareGeneral() → Promise<QuestionContext>`, che legge `getPlanningData()` e `resources` join `roles`;
  - `runPlanningTool(ctx, name, input, { asOf }) → object | null` (`null` per un nome non suo).

- [ ] **Step 1: Scrivi i casi che falliscono** in `test-api.js`:
  - fuori dal blocco stub:
    - `PA-16` `projectId: ''` → 400 `fields.projectId`;
    - `PA-16` `/rank` senza `projectId` → 400;
    - `PA-17` un utente non admin → 403 da `/chat` senza progetto.
  - Nel blocco stub, estendi `startAssistantStub` con `state.toolName` (default `'rank_team'`) usato al posto del nome fisso:
    - `PA-18` per ciascuno dei quattro strumenti, `/chat` senza progetto → 200 con `tables === null`, `requirement === null`. Il secondo corpo ricevuto dallo stub contiene un `tool_result` con `"basis"`, e il primo `system` contiene `<planning_data>` e non `rank_team`;
    - `PA-19` `/chat` con progetto: il primo `system` contiene `rank_team` e `person_load`;
    - `PA-20` il conteggio di `change_log` (stessa query di riga 115) è uguale prima e dopo le chiamate `PA-18`.
- [ ] **Step 2: Pre-check e run.** Esegui `cd api && npm test` e `node --check test-api.js`, poi `scripts/run-tests.sh > <log> 2>&1` e leggi il log. Atteso: FAIL sui casi `PA-16..PA-20`.
- [ ] **Step 3: Implementa:**
  - `parseBase(body, { projectRequired })`: `/rank` passa `true`, `/chat` `false`;
  - in `/chat`, con `projectId` l'attuale `prepare` più `buildSystem({ withProject: true })` + `buildContextBlock(..., { asOf, defaultPeriod })`, e strumenti `[...TEAM_TOOLS, ...PLANNING_TOOLS]`; senza, `buildSystem({ withProject: false })` + `buildPlanningBlock(...)` e `PLANNING_TOOLS`;
  - `defaultPeriod` = `resolvePeriod({}, asOf)` (`from`/`to`), `valuesInUse` dai ruoli;
  - `runTool` prova prima `runPlanningTool` su un contesto caricato pigramente (`prepareGeneral()` alla prima chiamata, poi riusato), poi i due strumenti del team;
  - senza progetto la risposta è quella dei Global Constraints.
- [ ] **Step 3b: Aggiorna i documenti** della riga Docs.
- [ ] **Step 4: Esegui** di nuovo lo Step 2. Atteso: PASS, compresi i casi `PA-*` esistenti.
- [ ] **Step 5: Commit** `feat(planning-assistant): general planning questions on /chat without a project`.

---

### Task 5: pannello senza progetto

**Files:**
- Modify: `js/lib/team-assistant-ui.js` (`starterPrompts` riga 39, `isStaleResponse` riga 55, `TEAM_ASSISTANT_HELP` riga 76; nuova `keepsChat`)
- Modify: `planning.html` (righe 422-439, `?v=` alle righe 577 e 592)
- Modify: `js/pages/planning.js` (`taSend` riga 443, watch di `taProjectId`, `taStarters` riga 64)
- Test: `js/lib/team-assistant-ui.test.js`, `js/lib/team-assistant-panel.test.js` (riga 206 e nuovi casi)

**Docs:**
- `docs/pages/planning.md`;
- `docs/prd/notifications.md` §11;
- `handbook/public/manual.md`, capitolo Team assistant, con i quattro tipi di domanda e le 32 h;
- `handbook/restricted/TEST_CASES.md`:
  - `PA-M7`: "Select a project…" diventa "No project — general questions";
  - nuovi `PA-M13..PA-M15`: una domanda per famiglia confrontata con la vista, nome ambiguo, domanda generale poi progetto e team nella stessa chat;
  - la pin del conteggio in `js/lib/test-cases-parse.test.js`.

**Interfaces:**
- Consumes: la risposta di `/chat` del Task 4.
- Produces:
  - `keepsChat(fromId, toId) → boolean`;
  - `starterPrompts(roles, { withProject })`;
  - `isStaleResponse(requested, current, { keepsFromNone })`.

- [ ] **Step 1: Scrivi i test che falliscono:**
  - `keepsChat('', 'p1') === true`; `keepsChat('p1', 'p2')`, `keepsChat('p1', '')` e `keepsChat('', '')` sono `false`;
  - `starterPrompts([], { withProject: false })` è esattamente la lista dei quattro esempi dei Global Constraints; con `withProject: true` è quella di oggi;
  - `isStaleResponse('', 'p1', { keepsFromNone: true }) === false`, `isStaleResponse('', 'p1') === true`, `isStaleResponse('p1', 'p2', { keepsFromNone: true }) === true` (Review Focus 4);
  - `TEAM_ASSISTANT_HELP` ha una voce sulle domande generali che cita le 32 h.
  - Nel panel test:
    - la prima `<option value="">` della select ha il testo `No project — general questions`;
    - la select non ha più `@change="taNewChat()"`;
    - `.ta-composer` non ha `v-if="taProjectId"`;
    - "Calculate team" ha ancora `:disabled="!taProjectId || taBusy"`;
    - l'invito `.ta-hint` ha il testo dei Global Constraints;
    - il testo di riga 206 del test è aggiornato a quello nuovo della pagina, se cambia;
    - `taSend` non esce più su `!this.taProjectId` e manda `projectId: this.taProjectId || null`.
- [ ] **Step 2: Esegui** `npx vitest run js/lib/team-assistant-ui.test.js js/lib/team-assistant-panel.test.js`. Atteso: FAIL.
- [ ] **Step 3: Implementa:**
  - `watch: taProjectId(next, prev) { if (!window.keepsChat(prev, next)) this.taNewChat(); }` al posto di `@change`, senza un secondo `taNewChat` quando il watcher di `taProjectOptions` azzera la selezione;
  - `taSend` passa `{ keepsFromNone: true }` a `isStaleResponse`;
  - `taStarters` usa `{ withProject: !!this.taProjectId }`;
  - bridge `window.keepsChat`;
  - `?v=` dei Global Constraints.
- [ ] **Step 4: Esegui** `npx vitest run js/lib/team-assistant-ui.test.js js/lib/team-assistant-panel.test.js js/lib/test-cases-parse.test.js scripts/`, poi `npm test`. Atteso: PASS.
- [ ] **Step 5: Verifica visiva.**
  - `scripts/test-branch.sh up` dal worktree.
  - `scripts/shoot.mjs` con `--base http://localhost:8081` e `--eval` che apre il Team assistant: `planning.html` a 1400 e 390px, senza progetto. Invocazione in `docs/scripts/shoot.md`.
  - Rileggi i PNG. Controlla: la casella di testo visibile, l'invito, i quattro esempi, "Calculate team" disattivato.
- [ ] **Step 6: Commit** `feat(planning): Team assistant chat without a project`.

## Decisioni aperte

1. **`SYSTEM_PROMPT` e `TOOLS` restano esportati come alias** dell'insieme con progetto. Alternativa scartata: rimuoverli. Perché: i test esistenti di `assistant-chat.test.js` li usano, e un alias evita di riscriverli in questo ciclo.
2. **Il cambio di progetto passa da `@change` a un watcher di `taProjectId`.** Alternativa scartata: `@change` con il valore precedente salvato a mano. Perché: un watcher riceve `prev`/`next` e copre anche l'azzeramento fatto dal watcher dei filtri.
3. **Il contesto degli strumenti si carica pigramente**, alla prima chiamata di uno strumento di pianificazione. Alternativa scartata: caricarlo sempre. Perché: con un progetto, la maggior parte delle chat usa solo `rank_team`.
4. **`PA-18` estende lo stub esistente con `state.toolName`.** Alternativa scartata: un secondo stub dedicato. Perché: lo stub ha già i modi `tool`/`text`/`http500`.

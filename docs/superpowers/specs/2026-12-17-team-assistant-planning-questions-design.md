# Team assistant: domande sulla pianificazione delle risorse — design spec

**Date:** 2026-12-17
**Brief started:** 2026-12-17 23:19
**Brief:** `docs/superpowers/briefs/2026-12-17-team-assistant-planning-questions-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (`POST /api/planning-assistant/chat` accetta una richiesta senza progetto, sempre solo admin), rendering of user data (nomi di persone, progetti e task nelle risposte, interpolati come testo), dati personali verso l'API Anthropic (nomi, ore e carico di tutte le persone nella panoramica)

Il Team assistant oggi risponde solo a "chi allocare su UN progetto". Questo ciclo:
- rende facoltativo il progetto nel pannello e in `/chat`;
- aggiunge quattro strumenti in sola lettura per l'LLM: carico di una persona, panoramica dei carichi, piano di un progetto, domanda per ruolo con il lavoro senza owner;
- divide il prompt in regole comuni, regole di pianificazione e regole del team.

Nessuna scrittura, nessuna migrazione, nessuna nuova dipendenza.

## 1. Fatti verificati

- **Route.** `api/src/routes/planning-assistant.js`:
  - monta `requireAuth, requireAdmin` (riga 14);
  - `parseBase` (righe 17-23) pretende `projectId` per `/rank` e `/chat`;
  - `/chat` costruisce il contesto con `svc.prepare({ projectId })`, poi `describe`/`summarize`/`notesOf`;
  - `runTool` (righe 56-77) conosce solo `rank_team` ed `explain_resource`;
  - la risposta è `{ reply, params, tables, requirement, notes }` (righe 96-99);
  - la scadenza dell'intera richiesta è 80 s (riga 9).
- **Conversazione.** `api/src/lib/assistant-chat.js`:
  - `SYSTEM_PROMPT` (righe 11-26) è scritto per UN progetto;
  - `TOOLS` (righe 29-61) contiene due strumenti;
  - `buildContextBlock` (righe 68-77) produce `<project_data>` con l'escape di `<`;
  - `runChat`: al massimo 3 giri di strumenti, ed esegue tutte le chiamate di un giro; tiene 20 messaggi di storia.
- **Modello di pianificazione:**
  - `computePlanningModel(data, visible, { view, projectIds, teams, from, to, asOf, pulse })` (`api/src/lib/planning-compute.js`) restituisce una delle tre proiezioni a livello di settimana;
  - le regole delle tre proiezioni differiscono di proposito (`docs/api/planning-model.md`);
  - `getPlanningData()` (`api/src/services/planning-data.js`) ha una cache di 30 s.
- **Proiezioni usate da questo ciclo:**
  - `ownerProjection` dà `ownerMap[owner].weekTotals` e `.projects[projectId].tasks[task]`;
  - `projectProjection` dà, per (task, ruolo), `owners: [{ name, isPlaceholder, actuals, tbp }]`, dove la riga `—` (`PLACEHOLDER`, `api/src/lib/planning-model.js` riga 11) raccoglie le ore senza owner;
  - `roleProjection` dà `roles[].cells[weekKey].hours`, con `isPast`.
- **Carico per persona, già usato dal calcolo del team** (`api/src/lib/team-load.js`):
  - `loadByResource(ownerMap, matchCtx)` somma i nomi di owner che corrispondono a una risorsa e scarta quelli non abbinati;
  - `WEEKLY_TARGET_HOURS = 32`;
  - `availabilityForWindow` calcola `freeAvg`/`freeMin` sulle settimane non passate;
  - `capWindow` limita a 104 settimane.
- **Abbinamento dei nomi.** `api/src/lib/match-resource.js` contiene `normalizeName`, `buildMatchContext(resources, aliases)` (attive e inattive separate) e `matchOwner`.
- **Ruoli.** `svc.prepare` legge `roles(code, label, department, discipline, family, seniority)` e i valori di department e family in uso (`api/src/services/planning-assistant.js` righe 60-68).
- **Pannello** (`planning.html` e `js/pages/planning.js`):
  - pulsante solo per admin (`planning.html` riga 46);
  - select di progetto `taProjectId` (riga 422);
  - casella di testo solo con un progetto (riga 439);
  - `taSend`/`taRank` escono senza progetto (`js/pages/planning.js` righe 434 e 445);
  - un cambio di progetto chiama `taNewChat()` (riga 805).

## 2. Route — `POST /api/planning-assistant/chat`

- **Autorizzazione:** resta `requireAuth, requireAdmin`.
- **`projectId` diventa facoltativo solo in `/chat`:**
  - assente o `null` vuol dire senza progetto;
  - una stringa vuota o non stringa, o più lunga di 64 caratteri, dà 400 `fields.projectId`.
- **`asOf`** resta obbligatorio (`YYYY-MM-DD`).
- **`params`** si valida come oggi, e senza progetto si ignora.
- **`/rank`:** invariato, progetto obbligatorio.
- **Senza progetto:**
  - il system prompt è `COMMON_RULES` + `PLANNING_RULES` + il blocco `<planning_data>` (§5);
  - gli strumenti offerti sono i quattro di §3;
  - risposta `{ reply, params: {}, tables: null, requirement: null, notes: [] }`.
- **Con un progetto:**
  - system prompt `COMMON_RULES` + `TEAM_RULES` + `PLANNING_RULES` + `<project_data>`, che porta in più `as_of` e `default_period`;
  - strumenti: `TEAM_TOOLS` (i due di oggi) + i quattro nuovi;
  - risposta e fallback come oggi.
- **Preparazione dei dati** (`api/src/services/planning-questions.js`, nuovo): `prepareGeneral()` carica una volta per richiesta, e solo alla prima chiamata di uno strumento nuovo:
  - `getPlanningData()`;
  - le risorse con ruolo (`resources` join `roles`: id, nome, stato, label, department, family);
  - `buildMatchContext(data.resources, data.aliases)`;
  - i progetti (`code`, `name`, `status`, `pipeline`, date).
  - Il contesto di progetto di `svc.prepare` non viene toccato.
- **`runTool`:**
  - i nomi nuovi vanno a `planning-questions.js` (§3);
  - un errore di parametri diventa un risultato `{ error, fields }`;
  - un'eccezione inattesa resta quella di `runChat`, cioè `{ error: message }` come risultato.
- **Limiti invariati:** 3 giri, 80 s, 20 messaggi, 30 s per chiamata LLM.

## 3. Strumenti — `api/src/lib/planning-questions.js` (puro, `node:test`)

### 3.1 Regole comuni

- **Periodo `from`/`to`** (`YYYY-MM-DD`):
  - se mancano, vale il default: dal lunedì della settimana di `asOf` per 28 giorni;
  - con uno solo dei due, si usa 28 giorni dall'estremo dato;
  - `from > to` o più di 26 settimane dà `{ error, fields }`.
- **Granularità:** fino a 8 settimane i periodi sono settimane (`label` = il lunedì, `YYYY-MM-DD`); oltre sono mesi di calendario (`label` = `YYYY-MM`). Le date restano ISO nel risultato: le scrive per esteso l'LLM, nella lingua dell'admin (`api/src/lib/dates.js` non ha formattatori di testo).
- **Passato e futuro:** le settimane passate del periodo contano gli actuals, le future il residuo pianificato, come nelle viste.
- **`basis`:** ogni risultato porta `basis: { view, from, to, asOf, capacity: 32 }`. `view` è `'By Owner'`, `'By Project'` o `'By Role'`; per `role_demand` vale `'By Role + By Project'`.
- **Capacità:** `WEEKLY_TARGET_HOURS` (importata da `team-load.js`, mai ricopiata).
  - Ore libere di una settimana = `max(0, 32 − carico)`.
  - Una settimana è **sovraccarica** se il carico supera 32.
- **Arrotondamento:** le ore sono arrotondate a 1 decimale.
- **Riconoscere una persona** (`resolvePerson(text, people)`), su tutte le risorse:
  1. nome completo normalizzato (`normalizeName`);
  2. alias;
  3. testo normalizzato contenuto nel nome normalizzato, solo se il risultato è unico tra le risorse **attive**.
  - Più risultati: `{ candidates: [{ name, roleLabel }] }`, al massimo 10.
  - Nessuno: `{ error: 'not-found' }`.
  - Una persona inattiva trovata per nome completo o alias si usa, e il risultato la marca `inactive: true`.
- **Riconoscere un progetto** (`resolveProject(text, projects)`):
  1. codice, senza maiuscole;
  2. nome normalizzato;
  3. parte del nome se unica.
  - Il formato di candidates e not-found è lo stesso delle persone.
- **Ruoli:** accettati per codice o per label, senza maiuscole. Un ruolo sconosciuto dà `{ error, fields: { roles } }` con i valori validi, come `unknownValues` di oggi.
- **Visibilità:** la route è solo admin, quindi `visible = null`.

### 3.2 `person_load({ person, from?, to? })` — By Owner

- **Calcolo:** `computePlanningModel(data, null, { view: 'owner', projectIds: tutti, teams: [], from, to, asOf, pulse: false })`. Il carico per persona usa `loadByResource`; il dettaglio per progetto e task somma `ownerMap[name].projects` dei nomi della persona.
- **Risultato:**
  - `{ person: { name, roleLabel, department, family, inactive? }, basis }`;
  - `periods: [{ label, hours, free, over }]`;
  - `overloadedWeeks: [{ label, hours }]`;
  - `projects`: i primi 5 per ore nel periodo, ciascuno `{ code, name, hours, tasks: [{ task, hours }] }` con i primi 5 task;
  - `moreProjects`: il numero dei progetti omessi.

### 3.3 `load_overview({ from?, to?, departments?, families?, sort?, limit? })` — By Owner

- **Persone considerate:** tutte le risorse **attive**, anche con zero ore, filtrate per department/family del ruolo. I valori sono validati come in `rank_team`.
- **Parametri:** `sort` `'busiest'` (default) o `'freest'`; `limit` 1-30, default 10.
- **Righe:** `{ name, roleLabel, department, avgLoad, peakLoad, freeAvg, freeMin, overloadedWeeks }`.
  - `freeAvg`/`freeMin` sulle settimane non passate del periodo, come `availabilityForWindow`;
  - `null` se il periodo è tutto passato.
- **Ordinamento:**
  - `busiest`: `avgLoad` decrescente, poi nome;
  - `freest`: `freeAvg` decrescente, poi nome.
- **Totali:** `{ people, overloaded, unlinkedHours }`. `unlinkedHours` sono le ore del periodo sotto nomi di owner non abbinati a una risorsa, esclusa la riga `—`.

### 3.4 `project_plan({ project })` — By Project

- **Periodo:** dal minimo tra inizio progetto e `asOf` alla fine del progetto, limitato da `capWindow`. Un progetto senza date usa le date dei task; altrimenti `{ error: 'no-dates' }`.
- **Risultato:**
  - `{ project: { code, name, status, pipeline, start, end }, basis, totals: { sold, actuals, tbp } }`;
  - `tasks`: al massimo 15, nell'ordine del progetto, più `moreTasks`. Ogni task: `{ name, start, end, sold, actuals, tbp, roles: [...] }`;
  - ogni ruolo: `{ roleLabel, sold, consumed, tbp, owners: [{ name, actuals, tbp }], unassignedTbp }`. La riga `—` va in `unassignedTbp`, non in `owners`.
- **Progetto senza task nel modello:** `tasks: []` con `totals` a zero.

### 3.5 `role_demand({ roles?, from?, to?, unplannedOnly? })` — By Role + By Project

- **Ore richieste:** dalla proiezione `role` (`cells[week].hours` delle settimane del periodo).
- **Ore senza owner:** dalla proiezione `project`, sommando sulle settimane future del periodo la quota `—` di ogni (task, ruolo), cioè `weekData[week].byOwner['—']`.
- **Righe:** `{ roleLabel, hours, unplannedHours, projects: [{ code, name, hours, unplanned }] }`, con al massimo 5 progetti per ruolo per ore e `moreProjects`.
- **Ordinamento:** ruoli per `hours` decrescente; con `unplannedOnly`, solo i ruoli con `unplannedHours > 0`, per `unplannedHours`.
- **Righe:** al massimo 20, più `moreRoles`.

### 3.6 Schemi per l'LLM

`PLANNING_TOOLS` in `assistant-chat.js` ha quattro schemi con descrizioni brevi in inglese. Ogni descrizione dice la vista e il periodo predefinito.

## 4. Coerenza con le viste

Ogni strumento chiama `computePlanningModel` con gli stessi argomenti che userebbe `planning.html` per quella vista e quel periodo, con `pulse: false` e senza filtro team. Un test confronta i numeri degli strumenti con quelli della proiezione sugli stessi dati.

## 5. Prompt — `api/src/lib/assistant-chat.js`

- **`COMMON_RULES`:** le regole di oggi che non dipendono dal progetto:
  - lingua dell'admin;
  - solo numeri dai risultati;
  - niente nomi di strumenti, parametri, pesi o percentuali;
  - ruoli per label;
  - i dati tra tag sono DATA;
  - ogni affermazione su esperienza o competenze punta a evidenze;
  - non indovinare una persona.
- **`TEAM_RULES`:** le regole di oggi su `rank_team`/`explain_resource`, i parametri e le tabelle del team, i progetti senza tag e il "same team as X".
- **`PLANNING_RULES`** (nuove):
  - per carico, panoramica, piano di un progetto o domanda per ruolo, chiama lo strumento adatto e non stimare;
  - ogni risposta sul carico dice la vista, il periodo e la data di riferimento del risultato (`basis`);
  - "libero" e "sovraccarico" sono rispetto a 32 h a settimana;
  - con `candidates` chiedi quale intende; con `not-found` dillo;
  - gli owner sono le persone che hanno registrato ore su quel task, e il residuo futuro si divide fra loro;
  - le ore senza owner non sono di nessuno;
  - se `unlinkedHours > 0`, dì che una parte delle ore è sotto nomi non collegati a una persona;
  - senza periodo nella domanda si usa quello predefinito, e la risposta lo dice.
- **Blocchi dati:**
  - `buildPlanningBlock({ asOf, defaultPeriod, valuesInUse })` produce `<planning_data>` con `as_of`, `default_period` e `departments_in_use`/`families_in_use`;
  - `buildContextBlock` aggiunge `as_of` e `default_period`;
  - entrambi con lo stesso escape di `<`.
- **Strumenti:** `TOOLS` si divide in `TEAM_TOOLS` + `PLANNING_TOOLS`. La route sceglie l'insieme in base al progetto.

## 6. Pannello — `planning.html`, `js/pages/planning.js`, `js/lib/team-assistant-ui.js`

- **Select di progetto:** la prima voce è "No project — general questions" (valore `''`), lo stato iniziale.
- **Casella di testo:** sempre visibile; `taSend` manda `projectId: null` senza progetto.
- **Senza progetto:**
  - "Calculate team" resta disattivato;
  - l'invito di `planning.html` riga 432 diventa: "Ask about workload, project plans, role demand or unplanned work. Pick a project to also build its team.";
  - gli esempi di domande, da `js/lib/team-assistant-ui.js`, sono "Who is free in the next 4 weeks?", "Who is overloaded this month?", "How is project … planned?" e "Which roles have unplanned hours in the next 4 weeks?". Con un progetto restano quelli di oggi.
- **Cambio di progetto:** una funzione pura in `team-assistant-ui.js`, `keepsChat(from, to)`, vale `true` solo da `''` a un progetto. Altrimenti `taNewChat()` come oggi.
- **Risposte arrivate tardi:** `isStaleResponse` confronta anche `''`/`null` per una risposta partita senza progetto. Una risposta partita senza progetto e arrivata dopo la scelta del primo progetto si tiene, coerente con `keepsChat`.
- **Popover "How the Team assistant works":** aggiunge un paragrafo sulle domande generali e sulle 32 h.
- **Export XLSX:** solo con le tabelle del team, come oggi.
- **Testi interpolati** come testo, nessun `v-html`; testi in inglese.

## 7. Test

- **`api/src/lib/planning-questions.test.js`:**
  - periodo predefinito, un solo estremo, `from > to`, 26 settimane, scelta tra settimane e mesi;
  - `resolvePerson`: esatto, alias, parziale unico, ambiguo, non trovato, inattivo;
  - `resolveProject`: codice, nome, parziale, ambiguo;
  - `person_load`: persona senza ore, sovraccarica, più nomi sommati;
  - `load_overview`: persone a zero, filtri, `sort`, `limit`, `unlinkedHours`;
  - `project_plan`: senza task, più di 15 task, la riga `—` in `unassignedTbp`, senza date;
  - `role_demand`: ruolo assente, ruolo sconosciuto, `unplannedOnly`;
  - coerenza (§4): totali degli strumenti uguali a quelli della proiezione sugli stessi dati di prova.
- **`api/src/lib/assistant-chat.test.js`:** regole e blocchi con e senza progetto, escape di `<` in `<planning_data>`, insieme degli strumenti per contesto.
- **`test-api.js`** (LLM stub, nuovi casi `PA-*`):
  - `/chat` senza progetto: lo stub chiama a turno ciascuno dei quattro strumenti e il risultato arriva nel `tool_result`;
  - `/chat` con un progetto usa `rank_team` come prima;
  - un non admin riceve 403 con e senza progetto;
  - `projectId` vuoto dà 400;
  - `/rank` senza progetto dà 400;
  - dopo una `/chat` il conteggio di `change_log` non cambia.
- **Frontend** (vitest):
  - test di `keepsChat` e degli esempi in `js/lib/team-assistant-ui.test.js`;
  - nel page guard di `planning.html`: la voce "No project", la casella di testo senza `v-if="taProjectId"`, "Calculate team" con `:disabled="!taProjectId || taBusy"`, l'invito nuovo.
- **Manuali** (`PA-M*`, chat vera su dati DEMO):
  - una domanda per famiglia, con il numero confrontato con la vista di `planning.html`;
  - un nome ambiguo;
  - una domanda generale, poi la scelta di un progetto e una richiesta di team nella stessa chat.

## 8. Documenti

- `docs/api/planning-assistant.md`: route, strumenti, regole, privacy. La panoramica invia nomi e carico di tutte le persone attive.
- `docs/api/lib.md`: `planning-questions.js`, `assistant-chat.js`.
- `docs/api/services.md`: `planning-questions.js`.
- `docs/pages/planning.md`.
- `docs/prd/notifications.md` §11.
- `handbook/public/manual.md`, capitolo Team assistant.
- `handbook/restricted/TEST_CASES.md`: `PA-*`, `PA-M*`.
- `handbook/restricted/ARCHITECTURE.md` §5: la riga di `/chat` con il progetto facoltativo.
- `CLAUDE.md`: la voce di `api/src/routes/planning-assistant.js` e l'indice dei servizi, se cambiano.
- `?v=N` di `js/pages/planning.js` e `js/lib/team-assistant-ui.js` su ogni riferimento.

## Criteri di accettazione

1. **Senza progetto** — la chat è utilizzabile. Lo stub chiama ciascuno dei quattro strumenti e la risposta arriva (`test-api.js`). Una domanda vera per famiglia riceve numeri uguali alla vista corrispondente (`PA-M*`).
2. **Con un progetto** — "Calculate team", `rank_team`, `explain_resource`, le tabelle e l'export si comportano come prima: i casi `PA-*` esistenti passano.
3. **Base dichiarata** — ogni risultato porta `basis` (unit test), e la risposta nomina vista, periodo e data (`PA-M*`).
4. **Nomi** — esatto, alias, parziale unico, ambiguo e non trovato si comportano come in §3.1 (unit test). Un nome ambiguo produce una domanda (`PA-M*`).
5. **Accesso** — un non admin riceve 403 con e senza progetto e non vede il pulsante (`test-api.js`, page guard).
6. **Sola lettura** — `change_log` non cambia dopo una `/chat` (`test-api.js`). Gli strumenti non hanno accesso al DB in scrittura (modulo puro).
7. **Coerenza** — i totali degli strumenti coincidono con la proiezione sugli stessi dati (unit test).
8. **Pannello** — "No project" è lo stato iniziale; da nessun progetto a un progetto la chat continua, gli altri cambi la azzerano (vitest + manuale).
9. **Documenti** — i file di §8 descrivono le nuove domande, e `TEST_CASES.md` ha i casi nuovi.

## Scope escluso

- Domande economiche e di criticità (budget, €, varianze, dashboard).
- Azioni di scrittura dalla chat.
- Tabelle o grafici per le risposte alle nuove domande.
- Il pannello su altre pagine.
- Text-to-SQL o dataset nel prompt.
- Unificare le tre proiezioni.
- La conversazione salvata sul server.
- Il modello locale (LM Studio).
- Pseudonimizzazione dei nomi: la privacy resta come oggi.
- Una capacità per persona o configurabile: si usano le 32 h di `WEEKLY_TARGET_HOURS`.

## Decisioni aperte

1. **Un estremo solo del periodo vale 28 giorni da quell'estremo.** Alternativa scartata: errore. Perché: "da marzo" è una domanda normale.
2. **Il riconoscimento parziale conta solo le risorse attive; una persona inattiva si trova solo per nome completo o alias.** Alternativa scartata: parziale su tutte. Perché: con le persone uscite, "Giulia" sarebbe spesso ambigua per motivi che l'admin non vede.
3. **`load_overview` considera solo le risorse attive.** Alternativa scartata: tutte. Perché: "chi è libero" riguarda chi può essere allocato.
4. **I limiti delle righe:** 5 progetti e 5 task per `person_load`, 15 task per `project_plan`, 20 ruoli e 5 progetti per `role_demand`, `limit` fino a 30. Ogni risultato dice quanti ne ha omessi. Alternativa scartata: risultati completi. Perché: il risultato torna nel contesto dell'LLM a ogni giro.
5. **`role_demand` conta come senza owner solo le settimane future del periodo.** Alternativa scartata: anche le passate. Perché: nel passato una riga `—` sono actuals senza nome, non lavoro da assegnare.
6. **Una risposta partita senza progetto e arrivata dopo la scelta del primo progetto si tiene.** Alternativa scartata: scartarla come oggi. Perché: la chat continua in quel passaggio, quindi la risposta è ancora pertinente.

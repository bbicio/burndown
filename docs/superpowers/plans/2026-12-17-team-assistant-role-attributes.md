# Team assistant, ciclo 2b: attributi dei ruoli e filtro delle alternative — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ogni ruolo ha reparto, disciplina, famiglia, seniority e descrizione in Master Data; le alternative del Team assistant sono solo della stessa famiglia e con seniority vicina; la chat filtra per reparto e famiglia.

**Architecture:**
- Cinque colonne su `roles` (migrazione 039) e un modulo puro `api/src/lib/role-attributes.js` con validazione, spostamento di famiglia e regola delle alternative.
- Le route dei ruoli (`api/src/routes/config.js`) scrivono i campi sotto save contract; il ranking riceve una mappa `roleInfo` dal servizio e la usa per filtrare.
- La pagina Ruoli estende il pannello del ruolo con logica in `js/lib/master-roles.js`; uno script a mano carica i valori dal CSV attraverso le API.

**Tech Stack:** Node 24, Express, PostgreSQL 16, `node:test`, vitest + jsdom, Vue 3 da CDN; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-16-team-assistant-role-attributes-design.md`
**Branch:** `team-assistant-role-attributes`
**Risk class:** high-risk — migrazione, route di scrittura dei ruoli, pagina admin che scrive

**Task indipendenti:** no. Il Task 1 produce le colonne e il modulo usati da tutti; il Task 3 consuma `alternativeAllowed`; il Task 4 consuma il ranking del Task 3; i Task 5, 6 e 7 consumano le API del Task 2.

## Global Constraints

- **Limiti:** testi `department`, `discipline`, `family` al massimo 100 caratteri dopo il trim, vuoto → `null`; `description` al massimo 2000; `seniority` intero 1-9 o `null`; errore `400 { error, code: 'ROLE_RULE' }`.
- **Regola delle alternative:** `SENIORITY_BELOW = 3`, `SENIORITY_ABOVE = 2`; motivi `'no family or seniority in Master Data'`, `'other family'`, `'seniority out of range'`.
- **Testi fissi:** nota `This role has no family or seniority in Master Data: no alternatives are proposed.`; flag `experience only on this project`; regola del prompt `'Someone from the same team as X' means people whose job title is in X's department: find X's department in the tool results and pass it in departments.`; conferma della pagina `N other roles with this discipline will move to the <family> family`.
- **Famiglie** (solo per lo script): Medical = Medical writing, Medical science; Creative = Copy, Design, Creative direction, Video, UX; Account = Account, Executive; Development = Development, QA; Data; Health innovation; Project management; Planning; Media. Correzioni: `HWGDEV` seniority 1; `HWGINTERN - MEDICAL` disciplina `Medical science`.
- **Confronti:** codici, discipline, famiglie e reparti senza maiuscole e spazi ai lati.
- **Frontend:** logica in `js/lib/`, vitest, `?v=N` aggiornati in ogni riferimento, colori dai token, testi in inglese, nessuno script inline; la descrizione sempre come testo.
- **Infrastruttura:** la migrazione e lo script si applicano al main stack solo dopo il merge, con conferma dell'utente e backup; durante il ciclo solo `scripts/run-tests.sh` e lo stack di branch.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree `git worktree add .claude/worktrees/team-assistant-role-attributes -b team-assistant-role-attributes`, `npm ci` nella radice e in `api/`, `.env` copiato (PROCESS.md §6.1b, §6.2).

## Review Focus

1. **Disciplina scritta con maiuscole o spazi diversi** (`"medical writing "`) è la stessa disciplina: auto-compilazione della famiglia, spostamento e filtro la riconoscono. Task 1 (`rolesToMove` test) e Task 7 (`familyForDiscipline` test).
2. **Campo svuotato:** stringa vuota → `null`, e un ruolo che perde la famiglia esce dalle alternative senza errori. Task 1 (`empty strings become null`) e Task 3 (`a job title without family is no alternative`).
3. **Spostamento di una disciplina condivisa:** gli altri ruoli cambiano famiglia nella stessa transazione, con versione +1; una pagina aperta su uno di loro riceve poi 409 STALE. Task 2 (RA-05).
4. **Requisito con un codice di ruolo che `roles` non conosce** (codice negli actuals ma non in Master Data): nessuna eccezione, Alternative vuota con la nota. Task 3 (`an unknown required role code gets the note`).
5. **Script sul main stack senza `--apply`:** non scrive nulla. Task 6 (`without --apply nothing is written`).

---

### Task 1: Colonne e regole dei ruoli

**Files:**
- Create: `api/src/db/migrations/039_role_attributes.sql`
- Create: `api/src/lib/role-attributes.js`, `api/src/lib/role-attributes.test.js`

**Docs:** `handbook/restricted/ARCHITECTURE.md` §6 (le cinque colonne di `roles`, richieste da `scripts/architecture-guard.test.js`); `docs/db/migrations.md` (039); `docs/api/lib.md` (voce `role-attributes.js`).

**Interfaces:**
- Produces: `normalizeRoleAttributes(input) → { value: { department, discipline, family, seniority, description } (solo le chiavi presenti), error: string|null }`; `rolesToMove(roleId, discipline, family, roles: [{ id, code, discipline, family }]) → [{ id, code }]`; `SENIORITY_BELOW = 3`, `SENIORITY_ABOVE = 2`; `alternativeAllowed(candidate: { family, seniority }, required: { family, seniority }) → null | string`.

- [ ] **Step 1: Write the failing tests** in `role-attributes.test.js`: `empty strings become null`; `trims and limits` (101 caratteri → errore; descrizione 2001 → errore); `seniority 1-9 only` (0, 10, 4.5, '4' → errore; null ok); `rolesToMove finds the other roles of the discipline with another family, case- and space-insensitive` (`"medical writing "` trova `Medical writing`; il ruolo stesso escluso; stessa famiglia escluso); `alternativeAllowed`: stessa famiglia 4 vs 1..6 → null, 7 → `'seniority out of range'`, 0 escluso; famiglia diversa → `'other family'`; famiglia o seniority mancante da una delle due parti → `'no family or seniority in Master Data'`.
- [ ] **Step 2: Run** `node --test src/lib/role-attributes.test.js` (da `api/`). Expected: FAIL, modulo mancante.
- [ ] **Step 3: Implement** il modulo e la migrazione (`ALTER TABLE roles ADD COLUMN IF NOT EXISTS …` per le cinque colonne, `CHECK (seniority BETWEEN 1 AND 9)`); aggiorna ARCHITECTURE §6 e `docs/db/migrations.md`.
- [ ] **Step 4: Run** il test e `npx vitest run scripts/architecture-guard.test.js` (dalla radice). Expected: PASS.
- [ ] **Step 5: Commit** `feat(roles): role attribute columns and rules`.

---

### Task 2: API dei ruoli

**Files:**
- Modify: `api/src/routes/config.js` (`GET`, `POST`, `PATCH /roles`)
- Modify: `api/src/services/saved-entities.js` (la SELECT del ruolo, riga 28, aggiunge i cinque campi: snapshot e risposta uguali al `GET`)
- Modify: `test-api.js` (nuovi casi `RA-01..RA-06`), `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js` (conteggio)

**Docs:** `docs/api/config.md` (ruoli: campi, `ROLE_RULE`, spostamento, `moved`); `handbook/restricted/ARCHITECTURE.md` §5 (righe `/api/roles`); `handbook/restricted/TEST_CASES.md` (RA-01..RA-06).

**Interfaces:**
- Consumes: `normalizeRoleAttributes`, `rolesToMove` (Task 1).
- Produces: `GET /api/roles` con `department, discipline, family, seniority, description`; `POST`/`PATCH` accettano i cinque campi; la risposta della `PATCH` porta `moved: string[]` (codici spostati).

- [ ] **Step 1: Write the failing integration tests** in `test-api.js` (sezione ruoli): `RA-01` un admin salva i cinque campi e il `GET` li restituisce; `RA-02` un utente semplice → 403; `RA-03` una `PATCH` con `version` vecchia → 409 STALE; `RA-04` seniority 10 e una descrizione di 2001 caratteri → 400 `ROLE_RULE`; `RA-05` due ruoli con disciplina `__ra_disc` famiglia A, poi la `PATCH` del primo con famiglia B → 200 con `moved` che contiene il codice del secondo, il secondo ha famiglia B e `version` +1; `RA-06` una descrizione con `<script>` è salvata e restituita identica (la pagina la mostra come testo, Task 7). Righe RA-01..RA-06 in `TEST_CASES.md`, conteggio aggiornato.
- [ ] **Step 2: Run** `scripts/run-tests.sh` (pre-check: `node --check` dei file toccati; riportare `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD`). Expected: FAIL su RA-01..RA-06.
- [ ] **Step 3: Implement** nelle route; lo spostamento gira dentro la `write` della `PATCH`, con `versionedWrite(client, { type: 'role', id, unchecked: true, action: 'update', userId, write })` per ogni ruolo di `rolesToMove`, e prima legge i ruoli con `SELECT id, code, discipline, family FROM roles`.
- [ ] **Step 4: Run** `scripts/run-tests.sh`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(roles): role attributes in the roles API`.

---

### Task 3: Filtro delle alternative nel ranking

**Files:**
- Modify: `api/src/lib/team-ranking.js`, `api/src/lib/team-ranking.test.js`

**Docs:** `docs/api/planning-assistant.md` (§The three tables: regola delle alternative, motivi, `department/discipline/family` nelle righe, flag B-573); `docs/api/lib.md` (voce `team-ranking.js`).

**Interfaces:**
- Consumes: `alternativeAllowed` (Task 1).
- Produces: `rankTeam`/`explainResource` con `roleInfo: Map<lc(code), { label, department, discipline, family, seniority }>` al posto di `roleLabels` (la label resta `label || code`); righe con `department, discipline, family`; `resourceRole: { code, label, department, discipline, family }`; nuovi `reason`.

- [ ] **Step 1: Write the failing tests**: `an alternative of another family is excluded and explain says 'other family'`; `seniority out of range is excluded` (richiesto 4, candidato 7) `and 1 is allowed`; `a job title without family is no alternative`; `an unknown required role code gets the note` (testo esatto dei Global Constraints, nessuna eccezione); `rows carry department, discipline and family`; `the target-only flag` (stesso job title, punteggio < 10, `hoursOnProject > 0` → `experience only on this project`; con `hoursOnProject 0` resta `no relevant experience`). Aggiornare i test esistenti che passano `roleLabels`.
- [ ] **Step 2: Run** `node --test src/lib/team-ranking.test.js`. Expected: FAIL sui test nuovi.
- [ ] **Step 3: Implement**: il filtro si applica a `altScored` prima della soglia; con `alternativeAllowed` non nullo la persona non è un'alternativa; `explainResource` restituisce quel motivo prima di quelli di soglia.
- [ ] **Step 4: Run** `node --test src/lib/team-ranking.test.js src/eval/*.test.js`. Expected: team-ranking PASS; i test di misura possono cambiare solo al Task 5 (ledger come nel 2a).
- [ ] **Step 5: Commit** `feat(team): alternatives only from the same family and a near seniority`.

---

### Task 4: Servizio, parametri e chat

**Files:**
- Modify: `api/src/services/planning-assistant.js` (`prepare` legge gli attributi in `roleInfo`; `compute` valida `departments`/`families`; `summarize` porta gli attributi; elenco dei valori in uso)
- Modify: `api/src/lib/team-params.js`, `api/src/lib/team-params.test.js` (chiavi `departments`, `families`)
- Modify: `api/src/lib/assistant-chat.js`, `api/src/lib/assistant-chat.test.js` (schema di `rank_team`, regola del prompt, valori nel contesto)
- Modify: `api/src/routes/planning-assistant.js` (passa i valori in uso al contesto)
- Modify: `test-api.js` (PA-14), `handbook/restricted/TEST_CASES.md`, `js/lib/test-cases-parse.test.js`

**Docs:** `docs/api/planning-assistant.md` (§params, §LLM layer); `handbook/restricted/TEST_CASES.md` (PA-14).

**Interfaces:**
- Consumes: `rankTeam` con `roleInfo` (Task 3).
- Produces: `parseParams` accetta `departments`/`families` (array di al massimo 20 stringhe valide); `rankTeam` restringe il gruppo ai job title con quel reparto/famiglia; `buildContextBlock(summary, params, notes, { departments, families })`; un valore sconosciuto → `400 { fields: { departments|families: 'Unknown … Valid values: …' } }`.

- [ ] **Step 1: Write the failing tests**: `team-params` (chiavi accettate, non array → errore); `team-ranking` (`departments restrict every table`, `families restrict every table`); `assistant-chat` (`SYSTEM_PROMPT` contiene la regola esatta; `buildContextBlock` elenca reparti e famiglie; lo schema di `rank_team` ha `departments` e `families`); `PA-14` in `test-api.js` (`/rank` con un reparto sconosciuto → 400 con l'elenco; con un reparto valido → 200).
- [ ] **Step 2: Run** `node --test src/lib/team-params.test.js src/lib/team-ranking.test.js src/lib/assistant-chat.test.js`. Expected: FAIL sui test nuovi.
- [ ] **Step 3: Implement**; i valori in uso sono `SELECT DISTINCT` di `department` e `family` non nulli.
- [ ] **Step 4: Run** gli stessi test, poi `scripts/run-tests.sh`. Expected: PASS (PA-14 compreso).
- [ ] **Step 5: Commit** `feat(team): filter by department and family in the assistant`.

---

### Task 5: Misura

**Files:**
- Modify: `api/src/eval/golden-world.js` (attributi dei ruoli in `world.roles`, ruolo `MED - STRATEGIST`, persone di G-09 e G-10, `roleInfo` in `rankInput`)
- Modify: `api/src/eval/golden-world.test.js`, `api/src/eval/team-golden.fixtures.js`, `api/src/eval/assistant-faithfulness.fixtures.js` (se le tabelle cambiano)
- Modify: `api/src/scripts/assistant-eval-live.js`, `api/src/scripts/assistant-eval-live.test.js` (`S-team`, `roleInfo`)

**Docs:** `docs/api/planning-assistant.md` (§Verification: 10/10); `docs/api/lib.md` (sezione `api/src/eval/`).

**Interfaces:**
- Consumes: `roleInfo` (Task 3), `buildContextBlock(…, values)` (Task 4).
- Produces: `world.roles: [{ code, label, department, discipline, family, seniority }]` con i valori di Spec §6; `SCENARIOS` con `S-team`.

- [ ] **Step 1: Add the world**: attributi di Spec §6; `Arturo Account` (`ACC - DIRECTOR`) con 120 h su `Module writing` e topic di scrittura su un progetto fuori dal target, punteggio senza ruolo ≥ 30; `Stella Strategist` (`MED - STRATEGIST`) con ore su `Medical review cycles` e `Module writing` fuori dal target, punteggio senza ruolo ≥ 30.
- [ ] **Step 2: Write G-09 and G-10** (Spec §6) e lancia `node --test src/eval/team-golden.test.js`. Expected: PASS, diagnostica `golden set 10/10 (100%), known 0`. Verifica a mano che G-09 fallisca togliendo la famiglia di `ACC - DIRECTOR` dal mondo, poi ripristina.
- [ ] **Step 3: Update the fixtures** se le tabelle sono cambiate (attesi scritti a mano). Run `node --test src/eval/*.test.js`. Expected: PASS.
- [ ] **Step 4: Live script**: `roleInfo` e valori in uso nel contesto, scenario `S-team` = `['Propose a team for this project.', 'Is anyone from Wendy Writer\'s team available?']`; test `SCENARIOS includes S-team`. Run `node --test src/scripts/assistant-eval-live.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(eval): golden cases for the family filter`.

---

### Task 6: Script dei valori iniziali

**Files:**
- Create: `api/src/scripts/role-attributes-load.js`, `api/src/scripts/role-attributes-load.test.js`
- Modify: `handbook/restricted/TEST_CASES.md` (caso manuale `MD-RA-M1`), `js/lib/test-cases-parse.test.js`

**Docs:** `docs/api/config.md` (lo script, le variabili, `--apply`); `handbook/restricted/TEST_CASES.md` (`MD-RA-M1`).

**Interfaces:**
- Consumes: `GET`/`PATCH /api/roles` (Task 2); `normalizeRoleAttributes` (Task 1).
- Produces: `parseArgs(argv, env)`, `parseCsv(text) → rows`, `FAMILIES` (Global Constraints), `planChanges(csvRows, dbRoles) → { changes: [{ id, code, version, set }], missingInDb: string[], missingInCsv: string[] }`; `main()` solo con `require.main === module`.

- [ ] **Step 1: Write the failing tests**: `parseCsv` (BOM, campi tra virgolette con virgole); `planChanges` (famiglia dalla disciplina; `HWGDEV` → seniority 1; `HWGINTERN - MEDICAL` → `Medical science`/`Medical`; `GREENLIGHT SHARED RESOURCE` senza cambi; codici mancanti elencati; un ruolo già allineato non compare); `without --apply nothing is written` (con un `fetch` finto: solo `GET`); `parseArgs` (senza file o credenziali → uso, codice 2; la password non compare nell'uso).
- [ ] **Step 2: Run** `node --test src/scripts/role-attributes-load.test.js`. Expected: FAIL, modulo mancante.
- [ ] **Step 3: Implement** (login come `team-golden-real.js`; con `--apply` una `PATCH` per ruolo con `version`; stampa una riga per ruolo e un totale).
- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(roles): script to load the role attributes from the rate card CSV`.

---

### Task 7: Pagina Ruoli

**Files:**
- Modify: `js/lib/master-roles.js`, `js/lib/master-roles.test.js` (o il file di test esistente del modulo)
- Modify: `master-roles.html` (campi nel pannello, colonne Family e Seniority, `?v=` di `js/lib/master-roles.js` e `js/pages/master-roles.js`)
- Modify: `js/pages/master-roles.js` (stato `rf`, salvataggio con i cinque campi, conferma dello spostamento con `showConfirm`, errore `ROLE_RULE` accanto al campo)

**Docs:** `docs/pages/config.md` (pagina Ruoli); `handbook/public/manual.md` (Master Data → Roles & rates: i campi; Team assistant: alternative della stessa famiglia, filtro per reparto/famiglia); `docs/prd/master-data.md` (§ ruoli); `docs/prd/notifications.md` (§11).

**Interfaces:**
- Consumes: `GET`/`PATCH /api/roles` con i cinque campi e `moved` (Task 2).
- Produces: `valueOptions(roles, field) → string[]` (valori in uso, ordinati, senza duplicati per maiuscole); `familyForDiscipline(roles, discipline) → string|null`; `disciplineMoveCount(roles, roleId, discipline, family) → number`; `roleAttributesError(form) → string|null` (stessi limiti del server).

- [ ] **Step 1: Write the failing tests** (vitest) per le quattro funzioni, con discipline scritte con maiuscole e spazi diversi, e `a description with <script> stays a string`.
- [ ] **Step 2: Run** `npx vitest run js/lib/master-roles.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** funzioni e pagina: Department, Discipline, Family con lo stesso combo di Team (il codice del combo si estrae in un metodo riusato per i quattro campi); scegliendo una disciplina in uso la famiglia si compila; al salvataggio, se `disciplineMoveCount > 0` e la famiglia è cambiata, `showConfirm` con il testo dei Global Constraints; Seniority come `<select>` 1-9 e vuoto; Description come `<textarea>`; colonne Family e Seniority nella tabella e nelle card del telefono.
- [ ] **Step 4: Run** `npx vitest run js/lib/master-roles.test.js js/lib/master-roles-page-guard.test.js js/lib/master-roles-rate-input-guard.test.js js/lib/nav-shell-guard.test.js js/lib/page-head-guard.test.js scripts/security-headers-guard.test.js scripts/cdn-integrity-guard.test.js`. Expected: PASS; `grep -rn "master-roles.js?v=" --include=*.html .` un solo valore nuovo per file.
- [ ] **Step 5: Visual check**: stack di branch (`scripts/test-branch.sh up`, migrazione 039 applicata a mano al DB di branch), `scripts/shoot.mjs` su `/master-roles.html` col pannello aperto su un ruolo, larghezze 1440 e 390; leggere i PNG.
- [ ] **Step 6: Commit** `feat(master-data): department, discipline, family, seniority and description on roles`.

---

### Task 8: Verifica del branch

**Files:** nessuno, salvo correzioni.

**Docs:** none — verifica.

- [ ] **Step 1:** `npm test` dalla radice e da `api/`. Expected: verdi.
- [ ] **Step 2:** `scripts/run-tests.sh`. Expected: unit e integrazione verdi (RA-01..RA-06, PA-14).
- [ ] **Step 3:** sullo stack di branch, lo script del Task 6 senza `--apply` sul CSV di `Downloads`: elenco delle differenze, nessuna scrittura; poi con `--apply`; poi `/rank` su DEMO Kestrel: l'Account Director non è tra le alternative del Medical Writer (criterio 4). Annotare nel ledger.
- [ ] **Step 4:** golden set nel ledger: 10/10 (2a: 8/8).

## Decisioni aperte

1. **Gli attributi arrivano al ranking come `roleInfo`, che sostituisce `roleLabels`.** Alternativa scartata: una seconda mappa accanto alle label. Perché: una sola lettura di `roles` e un solo parametro.
2. **I nuovi casi API hanno il prefisso `RA-`.** Alternativa scartata: estendere i casi esistenti dei ruoli. Perché: comportamento nuovo, da trovare per id.
3. **Lo script scrive attraverso le API, con `version`.** Alternativa scartata: SQL diretto. Perché: save contract e change log anche per il caricamento iniziale.
4. **Persone nuove nel mondo sintetico per G-09 e G-10** (Arturo Account, Stella Strategist). Alternativa scartata: riusare Dario o Carla. Perché: Dario deve restare il caso del target (2a) e Carla quello Copy/Medical.
5. **Il codice del combo di Team si estrae in un metodo riusato per i quattro campi.** Alternativa scartata: copiarlo tre volte. Perché: quattro copie dello stesso controllo divergerebbero.

# Team assistant, ciclo 2a: correzioni dello scoring e della chat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il punteggio del Team assistant ignora il progetto target e pesa i topic con le ore, `explain_resource` dà un solo punteggio, i ruoli hanno la label, la chat ha un prompt più stretto e il pannello avvisa quando il progetto non ha tag.

**Architecture:**
- Un modulo puro nuovo, `api/src/lib/team-target.js`, toglie il target dal profilo; il servizio lo applica prima di `rankTeam`/`explainResource`, e il mondo sintetico fa lo stesso.
- `team-scoring.js` cambia solo il topic; `team-ranking.js` cambia `explainResource`, la rationale e le label; `assistant-chat.js` il contesto, il risultato compatto e il prompt.
- Il pannello legge label e `notes` attraverso `js/lib/team-assistant-ui.js`.

**Tech Stack:** Node 24, `node:test` (backend), vitest + jsdom (frontend), Vue 3 da CDN; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-16-team-assistant-fixes-design.md`
**Branch:** `team-assistant-fixes`
**Risk class:** standard — cambia la forma dei risultati di route esistenti e una pagina; nessuna migrazione, route nuova, autenticazione o money

**Task indipendenti:** no. Il Task 1 produce `profileWithoutProjects` usato dai Task 4 e 6; il Task 3 cambia la forma di `explainResource` che i Task 4, 5 e 6 consumano; il Task 7 consuma `roleLabel` e `notes` del Task 4.

## Global Constraints

- **Valori fissati dalla Spec:** `TOPIC_SATURATION = 50`, `TOPIC_CONTEXT = 0.2`; `notes: ['no-project-tags']` senza tag, `notes: []` altrimenti; frase del contesto `"This project has no tags: therapeutic area and brand do not count in the scores."`; rationale `N h already on this project`.
- **`usedInTable`:** `'best'` | `'alternative'` | `null`; `reason` solo con `null`: `below the alternative threshold`, `inactive`, `excluded`, `does not match requireTags`, `no actuals matched`.
- **Label:** un codice senza label in `roles` usa il codice come label. Le label si mostrano sempre come testo (interpolazione Vue, celle Excel stringa), mai come HTML o formula.
- **Frontend:** logica in `js/lib/`, test vitest, `?v=N` aggiornati in ogni riferimento, colori dai token, testi in inglese, nessuno script inline.
- **Comandi:** backend da `api/` con `node --test src/<file>.test.js`; frontend `npx vitest run <file>`; durante i task solo i file toccati, la suite intera al Task 8.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree con `git worktree add .claude/worktrees/team-assistant-fixes -b team-assistant-fixes`, `npm ci` nella radice e in `api/`, copia di `.env` (PROCESS.md §6.1b, §6.2).

## Review Focus

1. **Profilo senza `byProject` o senza `projectId`** (profili v1, risorse senza actuals): `profileWithoutProjects` e `targetCodes` non devono lanciare; il profilo torna invariato. Task 1 (test `tolerates profiles without byProject or projectId`).
2. **Target con più codici** (un progetto con due codici di actuals): entrambi escono. Task 1 (test `removes every code of the target`).
3. **Persona che lavora solo sul target:** profilo quasi vuoto ma non nullo, punteggio 0, nessun flag "no actuals matched" (che resta per profilo nullo). Task 3 (test `a person whose only experience is the target scores 0 without the no-actuals flag`).
4. **Label con caratteri speciali** (`<b>`, `=SUM(1)`): testo nel pannello e stringa nell'Excel. Task 7 (test `labels stay text in the sheet`).
5. **`/chat` dopo una risposta senza `rank_team`**: `notes` arriva comunque dal requisito, così il pannello non perde l'avviso. Task 4 (PA-13 in `test-api.js`).

---

### Task 1: Profilo senza il progetto target

**Files:**
- Create: `api/src/lib/team-target.js`
- Create: `api/src/lib/team-target.test.js`

**Docs:** `docs/api/lib.md` (voce `team-target.js` nella sezione dei moduli del Team assistant).

**Interfaces:**
- Consumes: la forma v2 del profilo (Spec §1), con `topics` risolti (`resolveProfileTopics`) e task con `topics: [{ id, name }]` (`resolveProfileTaskTopics`).
- Produces: `profileWithoutProjects(profile, codes: Iterable<string>) → profile | null` e `targetCodes(profile, projectId) → string[]`.

- [ ] **Step 1: Write the failing tests** — un profilo costruito a mano con due progetti, `T` (target) e `O`:
  - `removes the target from projects, role hours, topics and tags`: `projects` senza `T`; `roles[0].hours` = totale − `byProject.T.hours` e `byProject.T` assente; un topic con ore dirette da task di `T` e di `O` scende alle sole ore di `O`; un valore di tag su `T` e `O` scende alle ore di `O`.
  - `a topic only from the target disappears; one also in another project's context becomes context`.
  - `removes every code of the target` (due codici di `T`).
  - `tolerates profiles without byProject or projectId` (nessuna eccezione, profilo uguale) e `null → null`, `codes` vuoto → profilo uguale (deepEqual).
  - `does not mutate its input` (deepEqual con una copia fatta prima).
  - `targetCodes`: i codici il cui `projects[code].projectId` è quello dato; nessuno → `[]`.
- [ ] **Step 2: Run** `node --test src/lib/team-target.test.js` (da `api/`). Expected: FAIL, `Cannot find module './team-target'`.
- [ ] **Step 3: Implement** le due funzioni in `team-target.js` (puro, copia profonda con `structuredClone`). Ore mai sotto 0, arrotondate a 2 decimali come `resource-profile.js`.
- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(team): a profile without the target project`.

---

### Task 2: Topic proporzionale alle ore

**Files:**
- Modify: `api/src/lib/team-scoring.js` (`topicComponent`, costanti)
- Modify: `api/src/lib/team-scoring.test.js`
- Modify: `api/src/lib/team-ranking.test.js` (attesi che dipendono dal topic, se ce ne sono)

**Docs:** `docs/api/planning-assistant.md` (§Score: topic `1 − e^(−h/50)`, context 0.2); `docs/api/lib.md` (voce `team-scoring.js`: `TOPIC_SATURATION`, `TOPIC_CONTEXT`, `TOPIC_DIRECT` rimosso).

**Interfaces:**
- Produces: `TOPIC_SATURATION = 50`, `TOPIC_CONTEXT = 0.2` esportate; `TOPIC_DIRECT` rimossa (usata solo in `team-scoring.js`: `grep -rln TOPIC_DIRECT js/lib scripts api/src test-api.js`).

- [ ] **Step 1: Write the failing tests** in `team-scoring.test.js`: `topic grows with direct hours` (stesso profilo con 2 h e 200 h sul topic del ruolo: `components.topic.value` 0.04 e 0.98 a 2 decimali, il secondo maggiore); `a context topic is worth 0.2`; `a topic with direct hours 0 and no context is worth 0`.
- [ ] **Step 2: Run** `node --test src/lib/team-scoring.test.js`. Expected: FAIL sui tre test nuovi.
- [ ] **Step 3: Implement** il valore per topic: direct → `sat(direct.hours, TOPIC_SATURATION)`, context → `TOPIC_CONTEXT`; media sui topic del ruolo, massimo 1.
- [ ] **Step 4: Run** `node --test src/lib/team-scoring.test.js src/lib/team-ranking.test.js`. Expected: PASS (aggiornare gli attesi numerici che dipendono dal vecchio 1.0, scrivendo nel commit quali).
- [ ] **Step 5: Commit** `feat(team): the topic component grows with the hours`.

---

### Task 3: Un solo punteggio, label e rationale

**Files:**
- Modify: `api/src/lib/team-ranking.js`
- Modify: `api/src/lib/team-ranking.test.js`
- Modify: `api/src/eval/assistant-faithfulness.js` (`scoresOf`), `api/src/eval/assistant-faithfulness.test.js` — `scoreWithoutRole`/`sameRole` sono usati qui (`grep -rln scoreWithoutRole js/lib scripts api/src test-api.js`)

**Docs:** `docs/api/planning-assistant.md` (§The three tables: `explain_resource` con `usedInTable`, `availableRank`, `reason`, `resourceRole`; `roleLabel`; rationale).

**Interfaces:**
- Consumes: `roleLabels: Map<code, label>` (nuovo parametro facoltativo di `rankTeam` ed `explainResource`, default mappa vuota → la label è il codice).
- Produces:
  - sezioni `{ role, roleLabel, rows, note }`; righe con `roleLabel` (del job title della persona);
  - `explainResource → { name, role, roleLabel, status, resourceRole: { code, label }, usedInTable: 'best'|'alternative'|null, reason?, score, components, availableRank: number|null, noProfile, positionInBest, notInPool?, evidence, minAlternativeScore, lowScoreThreshold, freeAvg, freeMin, currentLoad, hoursOnProject }`; `scoreWithoutRole` e `sameRole` rimossi.

- [ ] **Step 1: Write the failing tests** in `team-ranking.test.js`:
  - `explain: an alternative's score is the Alternative row's score` (`usedInTable === 'alternative'`, `score` uguale a `row.score` della sezione Alternative, nessuna componente `role`).
  - `explain: same job title → best` (`usedInTable === 'best'`, componente `role` presente).
  - `explain: below the threshold → usedInTable null with the reason`; `explain: an excluded person → null, reason 'excluded'`.
  - `explain: availableRank is the Available row's rank, null when absent`.
  - `sections and rows carry roleLabel; a code without label uses the code`.
  - `rationale says the hours already on the project` (`hoursOnProject: 12` → contiene `12 h already on this project`).
  - `a person whose only experience is the target scores 0 without the no-actuals flag` (profilo non nullo ma vuoto).
- [ ] **Step 2: Run** `node --test src/lib/team-ranking.test.js`. Expected: FAIL sui test nuovi.
- [ ] **Step 3: Implement** in `team-ranking.js`; `scoresOf` di `assistant-faithfulness.js` legge `score` di `explain_resource` quando `usedInTable` non è `null`.
- [ ] **Step 4: Run** `node --test src/lib/team-ranking.test.js src/eval/assistant-faithfulness.test.js src/eval/team-golden.test.js src/scripts/assistant-eval-live.test.js`. Expected: PASS (le fixture del Task 6 non cambiano ancora: se un atteso cambia, il motivo va nel commit).
- [ ] **Step 5: Commit** `feat(team): one score in explain_resource, role labels in the tables`.

---

### Task 4: Servizio, route e avviso senza tag

**Files:**
- Modify: `api/src/services/planning-assistant.js` (`prepare`, `rank`, `explain`, `summarize`)
- Modify: `api/src/routes/planning-assistant.js` (`/chat` restituisce `notes`)
- Modify: `test-api.js` (nuovo PA-13; PA esistenti se leggono campi cambiati)
- Modify: `handbook/restricted/TEST_CASES.md` (riga PA-13), `js/lib/test-cases-parse.test.js` (conteggio dei casi +1)

**Docs:** `docs/api/planning-assistant.md` (§Endpoints e §Tables and rows: `notes`, label, target escluso dal punteggio); `handbook/restricted/TEST_CASES.md` (PA-13).

**Interfaces:**
- Consumes: `profileWithoutProjects`, `targetCodes` (Task 1); `rankTeam`/`explainResource` con `roleLabels` (Task 3); `resolveProfileTaskTopics` (`api/src/lib/topic-extract.js`).
- Produces: `rank() → { requirement, tables, params, notes }` con `requirement.roles[i].label`; `/chat → { reply, params, tables, requirement, notes }`; `summarize(requirement)` porta `label` per ruolo; ctx di `prepare` con `roleLabels: Map`.

- [ ] **Step 1: Write the failing test** PA-13 in `test-api.js`, accanto ai PA esistenti: `/rank` sul progetto di test senza tag → `notes` deepEqual `['no-project-tags']` e ogni sezione con `roleLabel` stringa; dopo l'aggiunta di un tag al progetto (come fa già PA-12 per i tag) → `notes` deepEqual `[]`; `/chat` con lo stub LLM che non chiama tool → `notes` presente. Aggiungere la riga PA-13 a `TEST_CASES.md` e portare il conteggio in `js/lib/test-cases-parse.test.js`.
- [ ] **Step 2: Run** `scripts/run-tests.sh` (dopo il pre-check: `node --check` dei file toccati). Expected: FAIL su PA-13. Riportare `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` prima del run (PROCESS.md §6.2).
- [ ] **Step 3: Implement**: `prepare` legge `SELECT code, label FROM roles` in `roleLabels`, applica `resolveProfileTaskTopics` ai profili; `rank`/`explain` sostituiscono ogni profilo con `profileWithoutProjects(profile, targetCodes(profile, projectId))` prima di chiamare il ranking, passano `roleLabels` e calcolano `notes` dai tag del requisito; la route `/chat` restituisce `notes` di `lastRank` o, senza `rank_team`, quelli calcolati da `describe`.
- [ ] **Step 4: Run** `scripts/run-tests.sh`. Expected: PASS (unit e integrazione).
- [ ] **Step 5: Commit** `feat(team): the target project out of the score, role labels and the no-tags note`.

---

### Task 5: Contesto, risultato compatto e prompt

**Files:**
- Modify: `api/src/lib/assistant-chat.js`
- Modify: `api/src/lib/assistant-chat.test.js`
- Modify: `api/src/routes/planning-assistant.js` (passa `notes` a `buildContextBlock`)

**Docs:** `docs/api/planning-assistant.md` (§LLM layer: le cinque regole, label nel contesto, frase senza tag).

**Interfaces:**
- Consumes: `summarize` con `label` e `notes` (Task 4).
- Produces: `buildContextBlock(requirementSummary, currentParams, notes = [])`; `compactRankResult` con `roleLabel` per sezione e `notes`.

- [ ] **Step 1: Write the failing tests** in `assistant-chat.test.js`: `SYSTEM_PROMPT: evidence for every experience claim` (`/evidence|tool results/i` vicino a `experience`), `never parameter names, tool names, weights or percentages` (`/parameter/i`, `/weight/i`, `/percentage/i`), `roles by label, never by code` (`/label/i`), `a challenged proposal is answered with explain_resource` (`/explain_resource/` e `/challeng/i`), `no tags → say so when talking about the domain` (`/no tags/i`); `buildContextBlock with notes no-project-tags contains the sentence` (testo esatto dei Global Constraints) e senza `notes` non la contiene; `compactRankResult carries roleLabel and notes`.
- [ ] **Step 2: Run** `node --test src/lib/assistant-chat.test.js`. Expected: FAIL sui test nuovi.
- [ ] **Step 3: Implement** le cinque regole della Spec §4 nel `SYSTEM_PROMPT` (inglese), `buildContextBlock` e `compactRankResult`; la route passa `notes` al contesto.
- [ ] **Step 4: Run** `node --test src/lib/assistant-chat.test.js` e `node --check src/routes/planning-assistant.js`. Expected: PASS (la route è coperta da PA-09..PA-13 al Task 8).
- [ ] **Step 5: Commit** `feat(team): a tighter prompt with labels and the no-tags sentence`.

---

### Task 6: Misura: mondo, golden set, fedeltà, script live

**Files:**
- Modify: `api/src/eval/golden-world.js`, `api/src/eval/team-golden.fixtures.js`, `api/src/eval/assistant-faithfulness.js`, `api/src/eval/assistant-faithfulness.test.js`, `api/src/eval/assistant-faithfulness.fixtures.js`
- Modify: `api/src/scripts/assistant-eval-live.js`, `api/src/scripts/assistant-eval-live.test.js`
- Modify: `handbook/restricted/TEST_CASES.md` (PA-M10: lo scenario `S-challenge`)

**Docs:** `docs/api/lib.md` (sezione `api/src/eval/`: regola della negazione per frase, `usedInTable`, label come evidenza); `docs/api/planning-assistant.md` (§Verification: metrica 8/8); `handbook/restricted/TEST_CASES.md` (PA-M10).

**Interfaces:**
- Consumes: `profileWithoutProjects`, `targetCodes` (Task 1); `roleLabels` (Task 3); `buildContextBlock(…, notes)` e `compactRankResult` (Task 5).
- Produces: `rankInput` e `toolCallsFor` che applicano `profileWithoutProjects` e passano `roleLabels` dal mondo (`world.roles`); `SCENARIOS` con `S-challenge`.

- [ ] **Step 1: Update the world**: `projects[code].projectId` (`p-kestrel` per `KES-01`, `p-orion` per `ORI-01`, un id inventato per gli altri); `roles[i].byProject` dove servono (Paolo: 150 h di `MED - WRITER` su `KES-01`; Dario: 11.5 h di `ACC - DIRECTOR` su `KES-01`); task con `topics: [{ id, name }]` al posto dei soli nomi; `rankInput`/`toolCallsFor` applicano `profileWithoutProjects(profile, targetCodes(profile, requirement.projectId))` e passano `roleLabels`.
- [ ] **Step 2: Remove the `known` marks of G-02, G-03, G-04** in `team-golden.fixtures.js` e run `node --test src/eval/team-golden.test.js`. Expected: PASS, diagnostica `golden set 8/8 (100%), known 0`. Se un caso fallisce si corregge il codice o il mondo, non l'asserzione.
- [ ] **Step 3: Write the failing tests** di B-569 in `assistant-faithfulness.test.js`: le frasi del ciclo 1 con negazione (`has no medical experience`, `is not busy and has medical experience`, `has no medical and regulatory experience`, `neither … nor …`, `non è occupato e ha esperienza in oncologia`) non producono `unsupported-experience`; una frase senza negazione (`Dario Director also has medical experience.`) lo produce ancora. Run `node --test src/eval/assistant-faithfulness.test.js`. Expected: FAIL sui casi con negazione dopo una congiunzione.
- [ ] **Step 4: Implement**: la negazione vale per tutta la frase (lista della Spec §5, parole intere, Unicode); `CONNECTIVE` e la finestra spariscono; `roleLabel` e `resourceRole.label` entrano nell'evidenza.
- [ ] **Step 5: Update the recorded fixtures** sulle tabelle nuove: gli `expectedIssues` si riscrivono a mano dalle regole; le risposte fedeli citano i numeri nuovi e restano con `[]`; le due Kestrel restano segnalate (`unsupported-experience` su `medical`; `wrong-score` su 25.3 e `internal-term`). Run `node --test src/eval/*.test.js`. Expected: PASS.
- [ ] **Step 6: Live script**: `requirementSummary` con `label`, `notes` dal requisito del mondo, `buildContextBlock(…, notes)`; `S-challenge` = `['Propose a team for this project.', 'Why is Carla Copy proposed for the Medical Writer? She is a Copywriter.']`; test `SCENARIOS includes S-challenge` e `the context block of a project without tags has the no-tags sentence`. Run `node --test src/scripts/assistant-eval-live.test.js`. Expected: PASS.
- [ ] **Step 7: Commit** `feat(eval): measure the cycle 2a scoring; negations are per sentence`.

---

### Task 7: Pannello

**Files:**
- Modify: `js/lib/team-assistant-ui.js`, `js/lib/team-assistant-ui.test.js`
- Modify: `planning.html` (intestazione di sezione, job title delle righe, riga d'avviso; `?v=` di `team-assistant-ui.js` e di `css/planning.css` se cambia)
- Modify: `js/pages/planning.js` (`taNotes` da `data.notes` in `/rank` e `/chat`, azzerato con `taNewChat`)
- Modify: `css/planning.css` (solo se nessuna classe esistente basta per la riga d'avviso)

**Docs:** `docs/pages/planning.md` (label e avviso nel Team assistant); `handbook/public/manual.md` §Team assistant (avviso senza tag, ruoli con il nome, esperienza fuori dal progetto).

**Interfaces:**
- Consumes: `roleLabel` di sezioni e righe, `notes` (Task 4).
- Produces: `sectionTitle(section) → string`; `rowView(row).role` = `row.roleLabel || row.roleCode`; `notesText(notes) → string[]` (per `no-project-tags`: `"This project has no tags: therapeutic area and brand are not part of the scores."`); `teamSheetRows` usa `sectionTitle`.

- [ ] **Step 1: Write the failing tests** in `team-assistant-ui.test.js`: `sectionTitle prefers the label`, `rowView shows the job title label`, `notesText for no-project-tags; [] for none or unknown notes`, `labels stay text in the sheet` (label `=SUM(1)` e `<b>x</b>` restano stringhe identiche nelle righe di `teamSheetRows`).
- [ ] **Step 2: Run** `npx vitest run js/lib/team-assistant-ui.test.js`. Expected: FAIL sui test nuovi.
- [ ] **Step 3: Implement** le funzioni con il bridge `window.*` come le altre; in `planning.html` l'intestazione usa `sectionTitle(section)` e sopra le tre tabelle una riga `v-for` su `notesText(taNotes)` con le classi esistenti dell'avviso (`.ta-note` o equivalente) e colori dai token; `planning.js` memorizza `taNotes`.
- [ ] **Step 4: Run** `npx vitest run js/lib/team-assistant-ui.test.js js/lib/team-assistant-panel.test.js js/lib/nav-shell-guard.test.js scripts/cdn-integrity-guard.test.js scripts/security-headers-guard.test.js`. Expected: PASS; `grep -rn "team-assistant-ui.js?v=" --include=*.html .` mostra un solo valore nuovo.
- [ ] **Step 5: Visual check**: `scripts/shoot.mjs` su `planning.html` col Team assistant aperto su un progetto senza tag, larghezze desktop e telefono (`docs/scripts/shoot.md`); leggere i PNG e verificare la riga d'avviso e le label.
- [ ] **Step 6: Commit** `feat(planning): role labels and the no-tags note in the Team assistant`.

---

### Task 8: Verifica del branch e misura

**Files:** nessuno, salvo correzioni.

**Docs:** none — verifica.

- [ ] **Step 1:** da `api/`, `npm test`. Expected: tutti verdi.
- [ ] **Step 2:** dalla radice, `npm test`. Expected: tutti verdi.
- [ ] **Step 3:** `scripts/run-tests.sh`. Expected: unit e integrazione verdi.
- [ ] **Step 4:** `node --test src/eval/team-golden.test.js` da `api/`: copiare nel ledger la riga `golden set 8/8 (100%), known 0` (prima: 5/5, known 3).
- [ ] **Step 5:** se uno dei passi ha richiesto correzioni, commit `fix(team): …` con il motivo. PA-M2 e PA-M10 restano al Gate 2 di `/finish-cycle` (criterio 10).

## Decisioni aperte

1. **`rankTeam` ed `explainResource` ricevono `roleLabels` come parametro.** Alternativa scartata: le label dentro `requirement.roles`. Perché: le righe servono anche per il job title della persona, che non è un ruolo del requisito.
2. **Le fixture registrate del ciclo 1 si aggiornano sulle tabelle nuove.** Alternativa scartata: congelarle come JSON del ciclo 1. Perché: la Spec §5 le rigenera dal mondo, e i test verificano le regole sullo stato attuale del ranking.
3. **PA-13 è un caso nuovo invece di estendere PA-12.** Alternativa scartata: aggiungere le asserzioni di `notes` a PA-12. Perché: PA-12 riguarda i tag non validi; l'avviso è un comportamento distinto da trovare per id.
4. **Lo scenario `S-challenge` contesta Carla Copy come alternativa del Writer.** Alternativa scartata: contestare Dario. Perché: dopo questo ciclo Dario non è più tra le alternative del Writer; Carla lo resta ed è un Copywriter.
5. **Controllo visivo con `scripts/shoot.mjs` nel Task 7.** Alternativa scartata: rimandarlo al Gate 2. Perché: la riga d'avviso è l'unica UI nuova e si verifica meglio vicino al codice che la produce.

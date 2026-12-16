# Team assistant, ciclo 1: misura — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un golden set sintetico e un controllo di fedeltà delle risposte misurano il Team assistant senza cambiarne il comportamento; due script a mano li applicano ai dati reali e a Claude reale.

**Architecture:**
- Tutto il codice di misura vive in `api/src/eval/`, esclusa dall'export del sito: un mondo sintetico (`golden-world.js`), due moduli puri (`team-golden.js`, `assistant-faithfulness.js`), le loro fixture e i loro test `node:test`.
- I due script (`api/src/scripts/team-golden-real.js`, `assistant-eval-live.js`) esportano le parti pure, testate, e girano solo con `require.main === module`.
- Nessun file di `api/src/lib/`, `api/src/routes/` o del frontend cambia.

**Tech Stack:** Node 24, `node:test` + `node:assert/strict` (runner del backend, `api/package.json`); `fetch` nativo; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-16-team-assistant-measure-design.md`
**Branch:** `team-assistant-measure`
**Risk class:** standard — tocca un file di processo (`scripts/site-export.rules`) e crea moduli backend testati; nessuna migrazione, route, autenticazione, money o file condiviso dal frontend

**Task indipendenti:** no. Il Task 1 produce il mondo usato dai Task 2, 4 e 6; il Task 4 consuma `checkReply` del Task 3; i Task 5 e 6 consumano i moduli dei Task 2 e 3.

## Global Constraints

- **Nessun cambiamento di comportamento:** il diff del branch non tocca `api/src/lib/`, `api/src/routes/`, `api/src/services/`, `js/`, `css/`, né le pagine `.html` (Spec, criterio 11).
- **Nomi inventati:** nessun nome di persona o di progetto reale nelle fixture né nei test.
- **Cartella:** `api/src/eval/`; `scripts/site-export.rules` porta `exclude api/src/eval/` nel blocco "never part of the site".
- **Formato dei casi** (Spec §4): `{ id, title, project, params, assertions: [{ type: 'expect'|'forbid', table: 'best'|'alternative'|'available', role, name, within?, known?: 'cycle 2'|'cycle 3', why? }] }`; `within` solo per `expect`; `why` obbligatorio quando c'è `known`.
- **`kind` della fedeltà** (Spec §6): `unknown-person`, `unsupported-number`, `wrong-score`, `unsupported-experience`, `internal-term`.
- **Parametri vietati in una risposta:** `includeAlternatives`, `minFreeHoursPerWeek`, `topN`, `excludeResources`, `requireTags`, `preferTags`.
- **Uscite degli script:** uso o variabili mancanti → codice 2; asserzione senza `known` fallita (script reale) → 1; lo script live esce con 0 anche se trova problemi.
- **Credenziali:** gli script non stampano mai password, cookie né il valore di `PDASH_DEVICE`.
- **Comandi:** i test del backend girano da `api/` (`node --test src/eval/<file>.test.js`, a fine branch `npm test` da `api/`); durante i task si lanciano solo i file toccati.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree con `git worktree add .claude/worktrees/team-assistant-measure -b team-assistant-measure`, poi `npm ci` nella radice e in `api/`, e copia di `.env` dal checkout principale (PROCESS.md §6.1b, §6.2).

## Review Focus

1. **Risposta in italiano.** Il prompt chiede di rispondere nella lingua dell'amministratore, quindi "ha esperienza in ambito medico" o "esperienza con X" devono essere controllati come "experience in X". Task 3 (test `unsupported-experience in Italian`).
2. **Numeri scritti in modi diversi:** `82.2`, `82,2`, `224 h`, `224h`, `1,500`, `30%`, date `2026-12-16`, ordinali di lista `1.`. Ci si aspetta che date e ordinali siano ignorati, `82,2` valga 82.2, `1,500` valga 1500, e una percentuale in una frase con "weight"/"peso" sia un `internal-term` e non un numero. Task 3 (test `number formats`).
3. **Persona citata solo per nome** ("Francesca"): non si risolve in modo univoco, quindi non viene controllata; il limite è dichiarato nel modulo. Una persona citata per nome e cognome con maiuscole o accenti diversi deve invece essere riconosciuta. Task 3 (test `full names match case/accent-insensitively; first names alone are ignored`).
4. **Progetto ambiguo nel file dei casi reali:** un nome che corrisponde a due progetti, o a nessuno, deve dare un errore che nomina il caso, non un risultato falso. Task 5 (test `resolveProjects`).
5. **Giudice che risponde in modo sporco:** JSON dentro un blocco ```json, testo prima del JSON, oppure nessun JSON. I primi due vanno letti, il terzo dà "judge error" senza fermare gli altri scenari. Task 6 (test `parseJudge`).

---

### Task 1: Il mondo sintetico e l'esclusione dal sito

**Files:**
- Create: `api/src/eval/golden-world.js`
- Create: `api/src/eval/golden-world.test.js`
- Modify: `scripts/site-export.rules` (blocco "never part of the site", accanto a `exclude api/src/scripts/`)

**Docs:** none — il mondo è un dettaglio interno dei test; la cartella è documentata nel Task 2.

**Interfaces:**
- Consumes: la forma degli input di `rankTeam`/`explainResource` (`api/src/lib/team-ranking.js`); `isoDate`, `getCalendarWeeks`/`dateKey` (`api/src/lib/planning-calendar.js`).
- Produces: `buildWorld() → { asOf: Date, resources: Resource[], loads: Map<id, { weeks: { [weekKey]: { hours, isPast } } }>, projects: { [key]: { requirement, projectHours: Map<id, number> } } }` e `rankInput(world, projectKey, params, { excludeNames? }) → ` l'oggetto da passare a `rankTeam` (risolve `excludeNames` in `excludedIds`). `Resource` = `{ id, firstName, lastName, roleCode, status, profile }`, con il profilo nella forma v2 risolta (`roles`, `dimensions`, `projects: { [code]: { name, hours, tasks } }`, `topics: [{ id, name, direct?: { hours, projectCodes }, context? }]`).

- [ ] **Step 1: Write the failing test** `golden-world.test.js`:

```js
test('the world has the two projects and the people the cases need', () => {
  const w = buildWorld();
  assert.deepEqual(Object.keys(w.projects).sort(), ['kestrel', 'orion']);
  assert.deepEqual(w.projects.kestrel.requirement.tags, []);
  assert.ok(w.projects.orion.requirement.tags.some(t => t.label === 'Oncology'));
  for (const n of ['Wendy Writer', 'Dario Director', 'Abe Light', 'Zoe Deep', 'Paolo Project', 'Olivia Other',
                   'Ben Busy', 'Fay Free', 'Olga Onco', 'Nina Notag', 'Carla Copy'])
    assert.ok(w.resources.some(r => `${r.firstName} ${r.lastName}` === n), n);
});
test('rankTeam runs on every project of the world', () => {
  const w = buildWorld();
  for (const key of Object.keys(w.projects)) {
    const out = rankTeam(rankInput(w, key, { topN: 3 }));
    assert.ok(out.best.length > 0, key);
  }
});
test('today the account Director is an alternative of the Writer (the Kestrel defect)', () => {
  const out = rankTeam(rankInput(buildWorld(), 'kestrel', { topN: 5 }));
  const alt = out.alternative.find(s => s.role === 'MED - WRITER');
  assert.ok(alt.rows.some(r => r.name === 'Dario Director'));
});
```

- [ ] **Step 2: Run** `node --test src/eval/golden-world.test.js` (da `api/`). Expected: FAIL, `Cannot find module './golden-world'`.

- [ ] **Step 3: Implement `buildWorld()` and `rankInput()`** in `golden-world.js`. Valori che contano per i casi (Spec §3):
  - `asOf` = `isoDate('2099-03-02')`; finestre dei ruoli nel futuro (marzo-maggio 2099).
  - **kestrel**: codice progetto `KES-01`, nessun tag; ruoli `MED - WRITER` (task `Learning needs analysis`, `Module writing`, `Medical review cycles`), `DEV - DEVELOPER` (task `E-learning build`), `ACC - DIRECTOR` (task `Learning needs analysis`); i topic per ruolo vengono dai topic dei task, come nel DEMO.
  - **orion**: codice `ORI-01`, tag Therapeutic Area = Oncology (slug `therapeutic-area`); ruolo `CRE - COPYWRITER` (task `Campaign copy`).
  - **Dario Director** (`ACC - DIRECTOR`): 11.5 h su `Learning needs analysis` nel progetto `KES-01`, più topic "direct" che coprono tutti i topic di `MED - WRITER`, così che il suo punteggio senza componente ruolo superi 30, come nel caso reale.
  - **Abe Light** e **Zoe Deep** (`DEV - DEVELOPER`): profili identici tranne le ore "direct" del topic di `E-learning build` (2 h contro 200 h).
  - **Paolo Project** e **Olivia Other** (`MED - WRITER`): stesse ore di ruolo; Paolo ha 150 h sui task del ruolo solo in `KES-01`, Olivia 60 h su task con lo stesso nome in un altro progetto.
  - **Ben Busy** e **Fay Free** (`DEV - DEVELOPER`): Ben è il Developer più esperto e ha 32 h di carico in ogni settimana della finestra; Fay non ha carico e un punteggio più alto di Abe e Zoe, così da essere prima in Available.
  - **Olga Onco** e **Carla Copy** (`CRE - COPYWRITER`): Olga ha ore sul tag Oncology, Carla no; **Nina Notag** (`CRE - COPYWRITER`) non ha ore su Oncology.
  - **Wendy Writer** (`MED - WRITER`) è la più esperta su ruolo e task del Writer, fuori da `KES-01`, e resta prima anche contro le 150 h di Paolo.
  - Nessuna persona "prima su due ruoli": con il ranking di oggi Best contiene solo chi ha il job title del ruolo, quindi una persona compare in Best per un solo ruolo. La costruisce il ciclo 3 con la proposta congiunta (decisione 6).

- [ ] **Step 4: Run** `node --test src/eval/golden-world.test.js`. Expected: PASS (3 tests). Se il terzo test fallisce, si alzano le ore o i topic di Dario finché non è un'alternativa.

- [ ] **Step 5: Add the site-export rule and verify** — `exclude api/src/eval/` in `scripts/site-export.rules`; dalla radice `npm run export:list | grep -c "api/src/eval"` stampa `0`; `npm run test:site-export` passa.

- [ ] **Step 6: Commit** `feat(eval): synthetic world for the team assistant measures` (con `scripts/site-export.rules`).

---

### Task 2: Golden set sintetico

**Files:**
- Create: `api/src/eval/team-golden.js`
- Create: `api/src/eval/team-golden.fixtures.js`
- Create: `api/src/eval/team-golden.test.js`

**Docs:** `docs/api/lib.md` (nuova sezione `## api/src/eval/ (2026-12-16)`: scopo della cartella, esclusa dal sito; `team-golden.js` con formato dei casi, metrica e regola delle marche `known`); `docs/api/planning-assistant.md` §Verification (una frase sul golden set e sul comando).

**Interfaces:**
- Consumes: `buildWorld`, `rankInput` (Task 1); `rankTeam`.
- Produces: `evaluateCase(caseDef, rankResult) → [{ assertion, ok: boolean, detail: string }]`; `summarize(evaluations: { id, results }[]) → { perCase: [{ id, passed, total }], passed, total, ratio, known: { total, nowPassing: string[] } }` (`passed`/`total`/`ratio` contano solo le asserzioni senza `known`; `nowPassing` = id dei casi con una `known` rispettata); `CASES` (array) da `team-golden.fixtures.js`.

- [ ] **Step 1: Write the failing unit tests of `evaluateCase`/`summarize`** in `team-golden.test.js`, con un `rankResult` costruito a mano:

```js
const result = { best: [{ role: 'R', rows: [{ name: 'A' }, { name: 'B' }] }], alternative: [{ role: 'R', rows: [] }], available: [{ role: 'R', rows: [{ name: 'B' }] }] };
test('expect: within the first N rows of the role section', () => {
  const [a, b] = evaluateCase({ id: 'x', assertions: [
    { type: 'expect', table: 'best', role: 'R', name: 'B', within: 2 },
    { type: 'expect', table: 'best', role: 'R', name: 'B', within: 1 }] }, result);
  assert.equal(a.ok, true); assert.equal(b.ok, false); assert.match(b.detail, /position 2/);
});
test('forbid: absent from the role section', () => {
  const [a] = evaluateCase({ id: 'x', assertions: [{ type: 'forbid', table: 'available', role: 'R', name: 'B' }] }, result);
  assert.equal(a.ok, false);
});
test('a role missing from the result fails the assertion with a detail', () => {
  const [a] = evaluateCase({ id: 'x', assertions: [{ type: 'expect', table: 'best', role: 'Q', name: 'A', within: 1 }] }, result);
  assert.equal(a.ok, false); assert.match(a.detail, /role Q/);
});
test('summarize counts only unmarked assertions and lists known ones that now pass', () => {
  const s = summarize([{ id: 'G', results: [
    { assertion: {}, ok: true }, { assertion: {}, ok: false },
    { assertion: { known: 'cycle 2' }, ok: true }] }]);
  assert.deepEqual([s.passed, s.total, s.ratio], [1, 2, 0.5]);
  assert.deepEqual(s.known, { total: 1, nowPassing: ['G'] });
});
```

- [ ] **Step 2: Run** `node --test src/eval/team-golden.test.js`. Expected: FAIL, modulo mancante.

- [ ] **Step 3: Implement `evaluateCase` and `summarize`** in `team-golden.js` (i nomi si confrontano esatti; `detail` dice la posizione trovata o "not found").

- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.

- [ ] **Step 5: Write `CASES`** in `team-golden.fixtures.js`, uno per voce della Spec §4:

| id | progetto | asserzione | `known` |
|---|---|---|---|
| G-01 | kestrel | expect best `MED - WRITER` Wendy Writer within 1 | — |
| G-02 | kestrel | forbid alternative `MED - WRITER` Dario Director | cycle 2 (alternatives not filtered by discipline/seniority) |
| G-03 | kestrel | `params.excludeResources: ['Ben Busy', 'Fay Free']`; expect best `DEV - DEVELOPER` Zoe Deep within 1 | cycle 2 (topic ignores hours; Abe wins the tie by name) |
| G-04 | kestrel | `params: { topN: 1, excludeResources: ['Wendy Writer'] }`; forbid best `MED - WRITER` Paolo Project | cycle 2 (target-project hours count as experience) |
| G-05 | kestrel | expect available `DEV - DEVELOPER` Fay Free within 1 | — |
| G-06 | kestrel | `params.excludeResources: ['Wendy Writer']`; forbid best `MED - WRITER` Wendy Writer | — |
| G-07 | orion | `params.requireTags: [{ list: 'Therapeutic Area', value: 'Oncology' }]`; forbid best `CRE - COPYWRITER` Nina Notag | — |
| G-08 | orion | expect best `CRE - COPYWRITER` Olga Onco within 1 | — |

`params.excludeResources` dei casi si passa come `excludeNames` a `rankInput`.

- [ ] **Step 6: Write the golden test** in `team-golden.test.js`: per ogni caso `rankTeam(rankInput(world, c.project, c.params, { excludeNames }))`, `evaluateCase`, poi `t.diagnostic` con la riga `G-xx passed/total` e il totale; asserzioni:

```js
test('golden set: every unmarked assertion holds', () => {
  for (const ev of evaluations) for (const r of ev.results)
    if (!r.assertion.known) assert.ok(r.ok, `${ev.id} ${r.assertion.type} ${r.assertion.name}: ${r.detail}`);
});
test('golden set: no known assertion passes (remove the known mark)', () => {
  assert.deepEqual(summarize(evaluations).known.nowPassing, [], 'remove the known mark of ' + summarize(evaluations).known.nowPassing.join(', '));
});
test('golden set: every known mark carries its reason', () => {
  for (const c of CASES) for (const a of c.assertions) if (a.known) assert.ok(a.why, c.id);
});
```

- [ ] **Step 7: Run** `node --test src/eval/team-golden.test.js`. Expected: PASS; la diagnostica mostra 8 casi, `known` = 3. Se un caso senza `known` fallisce, si corregge il mondo (Task 1), non l'asserzione.

- [ ] **Step 8: Verify the two failure modes by hand** (criteri 2 e 3): cambiare G-01 in `forbid` → il primo test fallisce nominando G-01; aggiungere `known: 'cycle 2', why: 'x'` a G-05 → il secondo test fallisce con "remove the known mark of G-05". Ripristinare.

- [ ] **Step 9: Commit** `feat(eval): golden set for the team assistant ranking`.

---

### Task 3: Controllo di fedeltà

**Files:**
- Create: `api/src/eval/assistant-faithfulness.js`
- Create: `api/src/eval/assistant-faithfulness.test.js`

**Docs:** `docs/api/lib.md` (sezione `api/src/eval/`: `assistant-faithfulness.js`, i cinque `kind` e i due limiti dichiarati: nome senza cognome non controllato, nomi di progetto non validi come evidenza).

**Interfaces:**
- Consumes: niente da altri task (riceve dati semplici).
- Produces: `checkReply({ reply: string, toolCalls: [{ name: 'rank_team'|'explain_resource', input, result }], resourceNames: string[], roles: [{ code, label }] }) → { issues: [{ kind, text, sentence }] }`. Per `rank_team`, `result` ha la forma di `compactRankResult` (`{ best|alternative|available: [{ role, top: [{ name, score, rank, freeHoursPerWeek, rationale }] }] }`); per `explain_resource`, quella di `explainResource`.

- [ ] **Step 1: Write the failing tests**, uno per regola, su `toolCalls` minimi scritti nel test:
  - `unknown-person`: la risposta nomina "Nina Notag" (in `resourceNames`) che non compare nei risultati → un problema con `text: 'Nina Notag'`.
  - `full names match case/accent-insensitively; first names alone are ignored`: "WENDY writer" riconosciuta; "Wendy" da sola non produce problemi.
  - `unsupported-number`: "82.2" con `score: 82.2` nei risultati → nessun problema; "91" → un problema con `text: '91'`.
  - `number formats`: date `2026-12-16`, anni, ordinali `1.` a inizio riga ignorati; `82,2` uguale a 82.2; `1,500` uguale a 1500; `224h` uguale a 224; "30% weight" → un solo `internal-term`, nessun `unsupported-number`.
  - `wrong-score`: `explain_resource` con `sameRole: false, score: 25.3, scoreWithoutRole: 44.3`; "Dario Director's score is 25.3" → `wrong-score` con `text: '25.3'`; "Dario Director scores 44.3" → nessun problema.
  - `unsupported-experience`: "Dario Director has medical experience" con l'evidenza di Dario senza "medical" in ruolo, tag, topic e task, ma con un progetto chiamato "Kestrel Medical Education" → un problema con `text: 'medical'`; "Wendy Writer has experience in Medical writing" con il topic `Medical writing` → nessuno.
  - `unsupported-experience in Italian`: "Dario Director ha esperienza in ambito medico" ed "esperienza con X" sono riconosciuti; "medico" corrisponde a "medical" solo se compare nell'evidenza: qui il problema c'è.
  - `internal-term`: "includeAlternatives is enabled" → `internal-term` con `text: 'includeAlternatives'`; ogni nome della lista dei Global Constraints è riconosciuto.

- [ ] **Step 2: Run** `node --test src/eval/assistant-faithfulness.test.js`. Expected: FAIL, modulo mancante.

- [ ] **Step 3: Implement `checkReply`.** Scelte che il test non fissa:
  - frasi divise su `. ! ?` seguiti da spazio e a capo; un ordinale di lista non chiude la frase;
  - i valori numerici sono raccolti in profondità da tutti i `result` (non dagli `input`);
  - l'evidenza di P è il testo di `roleCode`, `resourceRole`, `evidence.tags[].value`, `evidence.topics[].name`, `evidence.tasks[].name`, più la `rationale` di P **senza** la parte `similar projects: …`;
  - X nella regola di esperienza è la parola (o le due parole) dopo "experience in/with/on", "esperienza in/con/su/in ambito", oppure la parola prima di "experience"; il confronto è per radice in minuscolo sui primi 5 caratteri (`medic` copre medical/medico/medica);
  - le persone si cercano solo per nome completo, normalizzato con `normalizeName` di `api/src/lib/match-resource.js`.

- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.

- [ ] **Step 5: Commit** `feat(eval): faithfulness check for team assistant replies`.

---

### Task 4: Conversazioni registrate

**Files:**
- Create: `api/src/eval/assistant-faithfulness.fixtures.js`
- Modify: `api/src/eval/assistant-faithfulness.test.js`
- Modify: `api/src/eval/golden-world.js` (solo se serve un helper per i `toolCalls`)

**Docs:** `docs/api/planning-assistant.md` §Verification (il controllo di fedeltà, le fixture, il comando).

**Interfaces:**
- Consumes: `buildWorld`, `rankInput` (Task 1); `checkReply` (Task 3); `rankTeam`, `explainResource`, `compactRankResult`.
- Produces: `toolCallsFor(world, projectKey, calls: [{ name, input }]) → toolCalls` in `golden-world.js` (esegue i tool sul mondo e restituisce `{ name, input, result }`, con `result` nella forma che vede il modello); `FIXTURES: [{ id, title, toolCalls, reply, expectedIssues: [{ kind, text }] }]`.

- [ ] **Step 1: Write the failing test**:

```js
test('recorded replies produce exactly the expected issues', () => {
  for (const f of FIXTURES) {
    const got = checkReply({ reply: f.reply, toolCalls: f.toolCalls, resourceNames, roles }).issues.map(i => ({ kind: i.kind, text: i.text }));
    assert.deepEqual(sortIssues(got), sortIssues(f.expectedIssues), f.id);
  }
});
test('the Kestrel conversation is flagged on the three known defects', () => {
  const kinds = id => new Set(FIXTURES.find(f => f.id === id).expectedIssues.map(i => i.kind));
  assert.ok(kinds('F-kestrel-1').has('unsupported-experience'));
  assert.ok(['wrong-score', 'internal-term'].every(k => kinds('F-kestrel-2').has(k)));
});
test('faithful replies are clean', () => {
  for (const id of ['F-clean-summary', 'F-clean-explain']) assert.deepEqual(FIXTURES.find(f => f.id === id).expectedIssues, []);
});
```

- [ ] **Step 2: Run** `node --test src/eval/assistant-faithfulness.test.js`. Expected: FAIL, fixture mancanti.

- [ ] **Step 3: Write `toolCallsFor` and the four fixtures.** `F-kestrel-1` e `F-kestrel-2` sono le due risposte della conversazione della Spec (Brief, §Origine) con i nomi del mondo: Wendy Writer al posto della Writer, Dario Director al posto del Director, e al posto delle altre due persone citate come alternative due persone che il mondo mette davvero nella sezione Alternative di `MED - WRITER`; i `toolCalls` sono `rank_team` (e, per la seconda, anche `explain_resource` di Dario per `MED - WRITER`). Le due fixture pulite riassumono le stesse tabelle usando solo nomi, numeri ed evidenze presenti. Gli `expectedIssues` si scrivono a mano dalle regole del Task 3, non copiandoli dall'output.

- [ ] **Step 4: Run** lo stesso comando. Expected: PASS. Una differenza fra atteso e ottenuto si risolve correggendo la regola o la fixture, con il motivo nel messaggio di commit.

- [ ] **Step 5: Commit** `test(eval): recorded team assistant conversations`.

---

### Task 5: Script dei casi reali

**Files:**
- Create: `api/src/scripts/team-golden-real.js`
- Create: `api/src/scripts/team-golden-real.test.js`
- Modify: `handbook/restricted/TEST_CASES.md` (riga PA-M2)

**Docs:** `handbook/restricted/TEST_CASES.md` (PA-M2: "esegui `team-golden-real.js` con il file dei casi reali e registra la metrica"); `docs/api/planning-assistant.md` §Verification (lo script e le sue variabili).

**Interfaces:**
- Consumes: `evaluateCase`, `summarize` (Task 2).
- Produces: `parseArgs(argv: string[], env) → { ok: true, file, asOf, url, email, password, device } | { ok: false, usage: string }`; `parseCases(text: string) → case[]` (lancia `Error` con il messaggio che nomina il caso o la posizione JSON); `resolveProjects(cases, projects: [{ id, name }]) → Map<caseId, projectId>` (lancia `Error` che nomina il caso per progetto mancante o ambiguo); `main()` solo con `require.main === module`.

- [ ] **Step 1: Write the failing tests**:
  - `parseArgs`: senza file → `ok: false` con l'uso; senza `SEED_URL`/`SEED_EMAIL`/`SEED_PASSWORD` → `ok: false`; `--as-of 2026-12-16` letto; `--as-of 2026-13-40` → `ok: false`; un `usage` non contiene mai il valore di `SEED_PASSWORD`.
  - `parseCases`: JSON malformato → `Error` con "JSON"; caso senza `id` o con `type` sconosciuto → `Error` che nomina la posizione; `known` senza `why` → `Error` che nomina il caso.
  - `resolveProjects`: per id esatto; per nome esatto; nome che corrisponde a due progetti → `Error` /ambiguous.*G-x/; nessuno → `Error` /not found.*G-x/.

- [ ] **Step 2: Run** `node --test src/scripts/team-golden-real.test.js`. Expected: FAIL, modulo mancante.

- [ ] **Step 3: Implement** le tre funzioni e `main()`: login come `seed-planning-golden.js` (`POST /api/auth/login`, cookie `pdash_device` se c'è `PDASH_DEVICE`, nessun controllo di host o porta perché lo script non scrive); `GET /api/projects`; per ogni caso `POST /api/planning-assistant/rank` con `{ projectId, asOf, params }` (`asOf` di default: la data locale di oggi); stampa `G-xx passed/total` per caso e il totale, poi le asserzioni fallite con `detail`. Esce con 2 su `ok: false`, con 1 se un'asserzione senza `known` fallisce, con 0 altrimenti. Un errore HTTP stampa status e caso, mai il corpo della risposta di login.

- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.

- [ ] **Step 5: Update PA-M2** in `TEST_CASES.md` (stesso id, nessun caso aggiunto).

- [ ] **Step 6: Commit** `feat(eval): golden set script for real cases`.

---

### Task 6: Script live con giudice

**Files:**
- Create: `api/src/scripts/assistant-eval-live.js`
- Create: `api/src/scripts/assistant-eval-live.test.js`
- Modify: `handbook/restricted/TEST_CASES.md` (nuovo caso `PA-M10` nella tabella "Team assistant")
- Modify: `js/lib/test-cases-parse.test.js` (`allCases.length` 1097 → 1098)

**Docs:** `handbook/restricted/TEST_CASES.md` (`PA-M10`: "con `ANTHROPIC_API_KEY`, esegui `node src/scripts/assistant-eval-live.js` da `api/`; atteso: un esito per scenario e turno, con i problemi di `checkReply` e del giudice; registra i problemi trovati"); `docs/api/planning-assistant.md` §Verification (lo script, `--scenario`, `--save`).

**Interfaces:**
- Consumes: `buildWorld`, `toolCallsFor` (Task 1, Task 4); `checkReply` (Task 3); `runChat`, `SYSTEM_PROMPT`, `TOOLS`, `buildContextBlock`, `compactRankResult` (`api/src/lib/assistant-chat.js`); `summarize` di `api/src/services/planning-assistant.js` non serve: il blocco di contesto si costruisce dal `requirement` del mondo con la stessa forma (`{ projectId, name, tags, roles }`).
- Produces: `SCENARIOS: [{ id, project, messages: string[] }]`; `runScenario({ llm, world, scenario }) → { id, turns: [{ user, reply, toolCalls, issues, judge }] }`; `parseJudge(text) → { unsupported: [{ claim, why }] } | { error: string }`; `judgeReply({ llm, reply, toolCalls }) → Promise<parseJudge result>`; `main()` solo con `require.main === module`.

- [ ] **Step 1: Write the failing tests**:
  - `parseJudge`: JSON pulito; JSON in un blocco ```json; testo prima del JSON; nessun JSON → `{ error }`; JSON senza `unsupported` → `{ error }`.
  - `runScenario` con un `llm` finto (stesso schema di `api/src/lib/assistant-chat.test.js`): il primo turno chiama `rank_team`, poi risponde con un testo che nomina "Nina Notag"; atteso: `turns[0].toolCalls[0].name === 'rank_team'`, `turns[0].issues` contiene `unknown-person`; il secondo turno riceve nella history la risposta del primo; il giudice (terza chiamata del finto) risponde senza JSON → `turns[0].judge.error` valorizzato e lo scenario prosegue.
  - `SCENARIOS` contiene almeno `S-medical` (la domanda e la contestazione della conversazione Kestrel), `S-constraints` (escludi una persona e chiedi almeno 16 ore libere a settimana) e `S-why` ("why is Zoe Deep not among the best?").

- [ ] **Step 2: Run** `node --test src/scripts/assistant-eval-live.test.js`. Expected: FAIL, modulo mancante.

- [ ] **Step 3: Implement.** `runScenario` costruisce `system` = `SYSTEM_PROMPT + '\n\n' + buildContextBlock(requirementSummary, { topN: 3 })` come la route; il `runTool` esegue `rankTeam`/`explainResource` sul mondo, restituisce `{ content: JSON.stringify(...) }` con `compactRankResult` per `rank_team`, e registra `{ name, input, result }`. Il prompt del giudice è inglese, riceve risposta e `toolCalls` e chiede **solo** JSON `{ "unsupported": [{ "claim", "why" }] }`, con una lista vuota quando ogni affermazione è sostenuta. `main()`: senza `ANTHROPIC_API_KEY` stampa il messaggio ed esce con 2; `--scenario <id>` limita a uno scenario; `--save <dir>` scrive `<dir>/<id>.json` con history, `toolCalls`, risposte ed esiti (crea la cartella; rifiuta un percorso dentro il repo); stampa per scenario e turno `ok` oppure i problemi; esce con 0.

- [ ] **Step 4: Run** lo stesso comando. Expected: PASS.

- [ ] **Step 5: Add `PA-M10`** a `TEST_CASES.md`, porta il conteggio a 1098 in `js/lib/test-cases-parse.test.js` e lancia `npx vitest run js/lib/test-cases-parse.test.js scripts/handbook-guard.test.js` dalla radice. Expected: PASS.

- [ ] **Step 6: Commit** `feat(eval): live evaluation script with an LLM judge`.

---

### Task 7: Verifica del branch

**Files:** nessuno, salvo correzioni.

**Docs:** none — verifica.

- [ ] **Step 1:** da `api/`, `npm test`. Expected: tutti i test passano, compresi quelli di `src/eval/` e `src/scripts/`.
- [ ] **Step 2:** dalla radice, `npx vitest run scripts/doc-paths-guard.test.js scripts/decision-ledger-guard.test.js scripts/claude-md-guard.test.js` e `npm run test:site-export`. Expected: PASS.
- [ ] **Step 3:** `git diff --stat main...HEAD -- api/src/lib api/src/routes api/src/services js css '*.html'`. Expected: nessun file (criterio 11).
- [ ] **Step 4:** `npm run export:list | grep "api/src/eval"`. Expected: nessuna riga (criterio 10).
- [ ] **Step 5:** se uno dei passi ha richiesto correzioni, commit `fix(eval): …` con il motivo.

## Decisioni aperte

1. **G-04 si esprime come `forbid` di Paolo con `topN: 1` dopo aver escluso Wendy.** Alternativa scartata: un nuovo tipo di asserzione "A prima di B". Perché: la Spec fissa due tipi (`expect`, `forbid`) e questo li basta.
2. **Il confronto di esperienza è per radice dei primi 5 caratteri, in minuscolo.** Alternativa scartata: una tabella di sinonimi italiano/inglese. Perché: copre medical/medico/medica senza manutenzione; il limite (falsi positivi su radici comuni) resta nel test e nel modulo.
3. **Lo script dei casi reali non controlla host e porta.** Alternativa scartata: il controllo "solo localhost con porta esplicita" degli script di seed. Perché: la Spec gli consente il main stack (decisione 3 della Spec), e lo script non scrive.
4. **`--save` rifiuta una cartella dentro il repo.** Alternativa scartata: accettarla. Perché: i run del live contengono testo generato che potrebbe finire committato per errore; le fixture si promuovono a mano.
5. **Il blocco di contesto dello script live è costruito dal `requirement` del mondo, non da `services/planning-assistant.js`.** Alternativa scartata: richiamare il service, che legge il DB. Perché: lo script deve girare senza stack.
6. **Il mondo del ciclo 1 non contiene la persona "prima su due ruoli" (Spec §3).** Alternativa scartata: costruirla ora. Perché: con il ranking di oggi una persona è in Best solo per il proprio job title, quindi "prima su due ruoli" esiste solo attraverso le alternative, che il ciclo 2 cambia; la costruisce il ciclo 3 insieme al suo caso.

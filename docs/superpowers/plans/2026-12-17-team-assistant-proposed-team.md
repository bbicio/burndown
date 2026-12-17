# Team assistant, ciclo 3: "Proposed team" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** sopra le tre tabelle del Team assistant, una proposta congiunta con una persona per ruolo richiesto, scelta in modo greedy senza superare le ore libere di nessuno; nel pannello, nell'Excel e nel risultato di `rank_team`.

**Architecture:**
- Un modulo puro nuovo, `api/src/lib/team-proposal.js` (`proposeTeam`), fa il greedy sul registro settimanale delle ore libere.
- `rankTeam` gli passa i candidati di Available senza taglio e mette il risultato in `tables.proposed`; route e `explainResource` non cambiano.
- La chat riceve `proposed` da `compactRankResult`; il frontend lo mostra con funzioni pure di `js/lib/team-assistant-ui.js` e lo esporta in un foglio.

**Tech Stack:** Node 24, Express, `node:test`, vitest + jsdom, Vue 3 da CDN, ExcelJS da CDN; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-17-team-assistant-proposed-team-design.md`
**Branch:** `team-assistant-proposed-team`
**Risk class:** standard — moduli `api/src/lib/` e `js/lib/` e forma della risposta di `/rank`; nessuna migrazione, auth, money o file condiviso da più pagine

**Task indipendenti:** no. Il Task 1 produce `proposeTeam`, usato dal Task 2; i Task 3, 4 e 5 consumano `tables.proposed` del Task 2.

## Global Constraints

- **Capacità:** ore libere di una settimana = `max(0, WEEKLY_TARGET_HOURS − carico)` (importare la costante da `team-load.js`, non riscrivere 32); contano solo le settimane non passate.
- **Tolleranza:** fattibile se libero nella finestra ≥ `neededHours − 0.01`; distribuzione finita quando restano ≤ 0.01 h; numeri dell'uscita arrotondati a 0.1.
- **Ordine:** punteggio più alto; poi più ore libere nella finestra; poi nome (`localeCompare`); poi ordine dei ruoli.
- **Testi fissi (inglese):** `The role has no future dates, so availability cannot be checked.` · `Nobody in the pool qualifies for this role.` · `The candidates with enough free hours were assigned to other roles: <name> → <label>[, <name> → <label>].` · `Nobody has <N> h free between <from> and <to>; the closest, <name>, has <M> h.` (date `YYYY-MM-DD`, ore arrotondate all'intero) · pannello: `Proposed team`, `Not covered`, `No hours left`, `alternative`.
- **Frontend:** logica in `js/lib/`, vitest, `?v=N` aggiornati in ogni riferimento del repo al file cambiato (`grep -rn "<file>?v=" --include=*.html .`), colori dai token, nessuno script inline, valori interpolati con `{{ }}`, mai `v-html`; celle Excel solo stringhe, numeri o null.
- **Infrastruttura:** nessun comando Docker sul main stack; solo `scripts/run-tests.sh` (Task 4) e lo stack di branch di `/finish-cycle`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree `git worktree add .claude/worktrees/team-assistant-proposed-team -b team-assistant-proposed-team`, `npm ci` nella radice e in `api/`, `.env` copiato (PROCESS.md §6.1b, §6.2).

## Review Focus

1. **Persona senza carico** (nessuna voce in `loads`): 32 h libere ogni settimana, come `availabilityForWindow`. Task 1 (`a resource without load has the full week`).
2. **Settimana già piena a metà finestra:** la persona resta fattibile se il resto della finestra basta, e la settimana piena riceve 0 ore. Task 1 (`a full week gets nothing and the others take its share`).
3. **Ruolo con `neededHours` 0 e finestra nulla:** `no-hours-left`, non `no-future-window`. Task 1 (`no hours left wins over a missing window`).
4. **Candidato assegnato oltre le prime `topN` righe delle tabelle:** la chat può nominarlo e citarne il punteggio senza che il controllo di fedeltà lo segnali. Task 3 (`a proposed person outside the top rows is supported`).
5. **Nome che inizia con `=` o contiene `<script>`:** testo nell'Excel e nel pannello. Task 5 (`proposalSheetRows keeps a formula-like name as text`) e caso manuale PA-M11.

---

### Task 1: `proposeTeam`

**Files:**
- Create: `api/src/lib/team-proposal.js`, `api/src/lib/team-proposal.test.js`

**Docs:** `docs/api/lib.md` (voce `team-proposal.js`).

**Interfaces:**
- Consumes: `WEEKLY_TARGET_HOURS` da `./team-load`.
- Produces: `proposeTeam({ roles, loads }) → entry[]`, con `roles: [{ code, label, neededHours, window: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' } | null, weeks: string[] /* chiavi delle settimane future */, candidates: [{ resourceId, name, roleCode, roleLabel, score, table: 'best'|'alternative', rationale }] }]`, `loads: Map<resourceId, { weeks: { [key]: { hours } } }>`; `entry = { role, roleLabel, neededHours, window, status: 'assigned'|'no-hours-left'|'not-covered', person?: { resourceId, name, roleCode, roleLabel, score, table, rationale, freeBefore, freeAfter, hoursPerWeek }, reason?: 'no-future-window'|'no-candidates'|'capacity-taken'|'no-capacity', reasonText? }`. Esporta anche `REASONS` (le quattro chiavi).

- [ ] **Step 1: Write the failing tests** in `team-proposal.test.js`, con settimane `['w1'…'w4']` e un helper per i candidati:
  - `one person first on two roles with hours for one goes where the score is higher; the other role takes the next candidate`: A (80 su R1, 70 su R2), B (60 su R2); R1 e R2 da 100 h su 4 settimane; A con carico 7 h/settimana (libero 100) → R1 = A, R2 = B; `freeAfter` di A = 0.
  - `the same person covers two roles when the hours are enough`: A senza carico (128 h), R1 60 h e R2 60 h → entrambi A; seconda voce con `freeBefore` 68.
  - `no week goes below zero`: per ogni persona e settimana, la somma delle ore assegnate ≤ libero di partenza (ricostruita da `freeBefore`/`freeAfter` e dal registro esposto in un test su tre ruoli).
  - `a full week gets nothing and the others take its share`: A con 32 h di carico in w2, R1 90 h → assegnato, `freeAfter` = 96 − 90 = 6.
  - `a resource without load has the full week`: `loads` vuota, R1 128 h → assegnato con `freeBefore` 128.
  - `ties: more free hours, then name, then role order`.
  - `not covered: no-future-window` (`weeks: []`, `neededHours` 50) con il testo fisso.
  - `not covered: no-candidates`.
  - `not covered: no-capacity names the closest`: A 70 h libere, B 40, R1 120 h → `reasonText` `Nobody has 120 h free between 2099-03-02 and 2099-03-29; the closest, A, has 70 h.`
  - `not covered: capacity-taken names who took the hours`: il caso del primo test senza B → R2 `capacity-taken`, `reasonText` `The candidates with enough free hours were assigned to other roles: A → Role 1.`
  - `no hours left wins over a missing window`: `neededHours` 0, `weeks: []` → `no-hours-left`, nessun `person`.
  - `entries keep the requirement order`.
- [ ] **Step 2: Run** `node --test src/lib/team-proposal.test.js` (da `api/`). Expected: FAIL, modulo mancante.
- [ ] **Step 3: Implement** `proposeTeam` come in Spec §2. Distribuzione:

  ```js
  // remaining > 0.01: share = remaining / weeks with free > 0; each week gives min(share, free)
  let remaining = need;
  while (remaining > 0.01) {
    const open = weeks.filter(k => free[k] > 0);
    if (!open.length) break;                       // cannot happen once feasibility held
    const share = remaining / open.length;
    for (const k of open) { const take = Math.min(share, free[k]); free[k] -= take; remaining -= take; }
  }
  ```

  `capacity-taken` vale quando un candidato del ruolo aveva, sul registro iniziale, libero ≥ `neededHours − 0.01`; i nomi elencati sono quei candidati con il ruolo che hanno preso, nell'ordine delle assegnazioni. Aggiorna `docs/api/lib.md`.
- [ ] **Step 4: Run** il test. Expected: PASS.
- [ ] **Step 5: Commit** `feat(team): proposeTeam — greedy joint proposal under capacity`.

---

### Task 2: `tables.proposed` in `rankTeam` e caso del golden set

**Files:**
- Modify: `api/src/lib/team-ranking.js` (`rankTeam`)
- Modify: `api/src/lib/team-ranking.test.js`
- Modify: `api/src/eval/team-golden.js` (`evaluateCase`), `api/src/eval/team-golden.test.js`, `api/src/eval/team-golden.fixtures.js`, `api/src/eval/golden-world.js`

**Docs:** `docs/api/planning-assistant.md` (§"Tables and rows" e §"The three tables": `proposed` e la sua voce); `handbook/restricted/ARCHITECTURE.md` solo se `scripts/architecture-guard.test.js` lo chiede.

**Interfaces:**
- Consumes: `proposeTeam` (Task 1).
- Produces: `rankTeam(...).proposed: entry[]` (forma del Task 1, una voce per ruolo dopo `params.roles`); `evaluateCase` accetta `table: 'proposed'`: la sezione del ruolo ha come `rows` `[person]` se `status === 'assigned'`, altrimenti `[]`.

- [ ] **Step 1: Write the failing tests** in `team-ranking.test.js`:
  - `proposed: one entry per role, in requirement order, after params.roles`.
  - `proposed takes a candidate outside topN`: con `topN: 1` e il primo occupato da un altro ruolo, il secondo della lista compare in `proposed`.
  - `proposed honours minFreeHoursPerWeek and includeAlternatives false` (con `false` nessuna voce ha `table: 'alternative'`).
  - `proposed: same-role candidates are best, others alternative`.

  In `team-golden.test.js`: `proposed: the assigned person is the only row; a not covered role has none`.
- [ ] **Step 2: Run** `node --test src/lib/team-ranking.test.js src/eval/team-golden.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** in `rankTeam`: per ogni ruolo, i candidati sono `sameScored` con profilo più `altScored` (solo i primi con `includeAlternatives === false`), filtrati da `minFreeHoursPerWeek` come Available, ognuno `{ resourceId, name, roleCode, roleLabel, score, table, rationale }` dalla riga di `makeRow`; `weeks` = chiavi di `weeks.filter(w => !w.isPast)`; `window` con `dateKey`. Dopo il ciclo `out.proposed = proposeTeam({ roles, loads })`. `evaluateCase` come nelle Interfaces.
- [ ] **Step 4: Golden case.** In `golden-world.js` un progetto `lyra` (`projectId: 'p-lyra'`, senza tag) con `MED - WRITER` e `MED - STRATEGIST` sulla stessa `WINDOW`, e una persona nuova `MED - WRITER` (non modificare chi c'è: ogni valore della world sostiene già un caso) con carico in `world.loads` tale che le sue ore libere bastino per un ruolo solo, e profilo tale che il suo punteggio da alternativa su Strategist superi quello di Stella su Strategist. In `team-golden.fixtures.js` il caso `G-11` (`project: 'lyra'`): `expect proposed MED - WRITER <nuova persona> within 1` e `forbid proposed MED - STRATEGIST <nuova persona>`, con `why`. Verifica con un `console.log` temporaneo che la seconda condizione del profilo valga, poi toglilo.
- [ ] **Step 5: Run** `node --test src/lib/team-ranking.test.js src/eval/` e `cd api && npm test`. Expected: PASS, golden set `11/11`, nessun caso esistente spostato.
- [ ] **Step 6: Commit** `feat(team): rankTeam returns the proposed team; golden case G-11`.

---

### Task 3: la proposta nella chat

**Files:**
- Modify: `api/src/lib/assistant-chat.js` (`compactRankResult`, `SYSTEM_PROMPT`), `api/src/lib/assistant-chat.test.js`
- Modify: `api/src/eval/assistant-faithfulness.js` (`rankRows`), `api/src/eval/assistant-faithfulness.fixtures.js`, `api/src/eval/assistant-faithfulness.test.js`

**Docs:** `docs/api/planning-assistant.md` (§"LLM layer": `proposed` in `compactRankResult` e la regola del prompt).

**Interfaces:**
- Consumes: `tables.proposed` (Task 2).
- Produces: `compactRankResult(result).proposed: [{ role, roleLabel, status, neededHours, reasonText, name?, personRoleLabel?, table?, score?, freeBefore?, freeAfter?, rationale? }]`, senza taglio a `MAX_ROWS`; `[]` quando `result.tables.proposed` manca.

- [ ] **Step 1: Write the failing tests:**
  - `assistant-chat.test.js`: `compactRankResult carries proposed with every role`; `the prompt asks to start from the proposed team and to report why a role is not covered` (cerca `proposed team` e `not covered` in `SYSTEM_PROMPT`; la frase "suggest the best combinations of people" non c'è più).
  - `assistant-faithfulness.test.js`, sulla world (`toolCallsFor(world, 'lyra', [{ name: 'rank_team', input: {} }])`): `a reply that tells the proposed team is faithful` (nessun issue); `a reply that invents an assignment is flagged` (una persona assegnata a un ruolo con un punteggio diverso → `wrong-score`); `a proposed person outside the top rows is supported` (con `input: { topN: 1 }`, la risposta cita nome e punteggio di una persona presente solo in `proposed` → nessun issue).
- [ ] **Step 2: Run** `node --test src/lib/assistant-chat.test.js src/eval/assistant-faithfulness.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement:** `compactRankResult` come nelle Interfaces; in `SYSTEM_PROMPT` la frase "suggest the best combinations of people for the roles" diventa "suggest the team starting from the proposed team in the rank_team result, and for a role that is not covered give its reason"; `rankRows` aggiunge, per ogni `rank_team`, le voci di `proposed` assegnate come righe `{ name, score, roleLabel: personRoleLabel, rationale }`. I fixture registrati vanno in `assistant-faithfulness.fixtures.js` nella forma di quelli esistenti.
- [ ] **Step 4: Run** il test e `cd api && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(assistant): the chat gets the proposed team`.

---

### Task 4: la route — PA-15

**Files:**
- Modify: `test-api.js` (dopo PA-14)

**Docs:** `handbook/restricted/TEST_CASES.md` (riga PA-15, ✓).

**Interfaces:**
- Consumes: `/api/planning-assistant/rank` con `tables.proposed` (Task 2).

- [ ] **Step 1: Write PA-15** sul progetto già preparato dai casi PA precedenti: `/rank` → 200, `Array.isArray(data.tables.proposed)`, una voce per ogni `data.requirement.roles`, ogni voce con `status` fra i tre valori, ogni `assigned` con `person.name` stringa e `person.freeAfter >= 0`, ogni `not-covered` con `reasonText` stringa.
- [ ] **Step 2: Pre-check e commit:** `node --check test-api.js && (cd api && npm test)`, poi aggiungi la riga PA-15 a `TEST_CASES.md` e committa `test(api): PA-15 — /rank returns the proposed team`.
- [ ] **Step 3: Run** `git status --porcelain api test-api.js && git rev-parse HEAD && bash scripts/run-tests.sh` (PROCESS.md §6.2, eccezione del task di `test-api.js`); leggi il log cercando anche `Unexpected error`. Expected: PA-15 verde, nessun fallimento. Riporta l'output di `git status`/`rev-parse` con l'esito.

---

### Task 5: pannello ed export

**Files:**
- Modify: `js/lib/team-assistant-ui.js` (nuove `proposalView`, `proposalSheetRows`; testo "How it works"), `js/lib/team-assistant-ui.test.js`
- Modify: `planning.html` (sezione sopra le note; `?v=`), `js/pages/planning.js` (metodi ponte, `taExport`), `css/planning.css`

**Docs:** `docs/pages/planning.md` (sezione Proposed team ed export); `handbook/public/manual.md` §Team assistant; `handbook/restricted/TEST_CASES.md` (PA-M11).

**Interfaces:**
- Consumes: `tables.proposed` (Task 2) via `this.taTables.proposed`.
- Produces: `proposalView(entry) → { role, person, jobTitle, isAlternative, score, needed, free, note }` (stringhe pronte: `person` = nome, `Not covered` o `No hours left`; `free` = `"<before> → <after> h"` o `—`; `note` = `reasonText` o `''`); `proposalSheetRows(entries) → [{ kind: 'header'|'row', values }]` con intestazione `['Role', 'Person', 'Job title', 'Source', 'Score', 'Needed h', 'Free h before', 'Free h after', 'Note']`. Bridge `window.proposalView`, `window.proposalSheetRows`.

- [ ] **Step 1: Write the failing tests** in `team-assistant-ui.test.js`: `proposalView: assigned best, assigned alternative, not covered, no hours left`; `proposalSheetRows keeps a formula-like name as text` (nome `=SUM(A1)` → cella stringa identica; ogni valore stringa, numero o null); `How it works mentions the proposed team`.
- [ ] **Step 2: Run** `npx vitest run js/lib/team-assistant-ui.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** le due funzioni e la frase di aiuto ("Proposed team picks one person per role, best score first, without going over anyone's free hours; a role nobody can take says why.").
- [ ] **Step 4: Markup e stile.** In `planning.html`, dentro `<template v-if="taTables">` e prima delle note, `<section v-if="(taTables.proposed || []).length" class="ta-section ta-proposed">` con titolo `Proposed team` e, per voce: su telefono una card (`ta-pcard`) con ruolo, persona, job title con badge `alternative`, score, needed, free, nota; altrimenti una tabella `ta-table` con colonne `Role`, `Person`, `Score`, `Needed`, `Free in window`, e la nota su una riga sotto (`colspan`). Ponte `proposalView(e) { return window.proposalView(e); }` in `js/pages/planning.js`. Stili nuovi in `css/planning.css` solo con token (badge come `pl-pill--muted`, `Not covered` con `--color-danger-text`).
- [ ] **Step 5: Export.** In `taExport`, subito dopo Summary, il foglio `Proposed team` dalle righe di `proposalSheetRows(this.taTables.proposed || [])`, intestazione in grassetto con lo stesso fill delle altre; aggiorna il commento del metodo.
- [ ] **Step 6: `?v=`** — `planning.css` 3→4, `team-assistant-ui.js` 6→7, `pages/planning.js` 3→4, in ogni riferimento del repo (`grep -rn` di ognuno).
- [ ] **Step 7: Run** `npx vitest run js/lib/team-assistant-ui.test.js js/lib/team-page-guard.test.js js/lib/team-assistant-panel.test.js scripts/security-headers-guard.test.js scripts/doc-paths-guard.test.js scripts/handbook-guard.test.js`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(planning): Proposed team section and sheet`.

## Decisioni aperte

1. **Il caso golden G-11 usa un progetto e una persona nuovi.** Alternativa scartata: dare un carico a Wendy Writer su Kestrel. Perché: ogni valore della world sostiene già un caso, e cambiarlo può spostarne altri.
2. **Esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i task non sono indipendenti (PROCESS.md §6.1: senza indipendenza dichiarata si va in nativa).

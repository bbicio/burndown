# Team assistant: finestra di seniority configurabile e ordinamento delle alternative — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** finestra di seniority delle alternative 2 sotto / 1 sopra, configurabile e globale da `master-roles.html` tramite il save contract; distanza di seniority come ultimo criterio prima del nome; `explain_resource` che cita i valori; uno script per il confronto prima/dopo sui dati reali.

**Architecture:**
- Una tabella a riga unica, `team_assistant_settings` (migrazione 040), registrata come entità del save contract.
- La regola pura (`alternativeAllowed` con la finestra passata, `normalizeSeniorityWindow`, `seniorityDistance`, `seniorityWindowOf`) sta in `api/src/lib/role-attributes.js`.
- `planning-assistant.js` legge la riga a ogni richiesta e la passa a `rankTeam` ed `explainResource`.
- `GET` e `PUT /api/app-settings/team-assistant` sono le due route. La pagina salva con `apiSave`.

**Tech Stack:** Node 24, Express, PostgreSQL 16, `node:test`, vitest + jsdom, Vue 3 da CDN; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-17-team-assistant-alternatives-window-design.md`
**Branch:** `team-assistant-alternatives-window`
**Risk class:** high-risk — migrazione DB (040) e permessi (route nuove riservate ad admin/sysadmin); tocca anche `js/api.js`, file condiviso caricato da più pagine

**Task indipendenti:** no.
- Il Task 1 produce migrazione, entità e regola pura, usate dai Task 2 e 3.
- Il Task 4 consuma la route del Task 3.
- Il Task 5 consuma il ranking del Task 2.

## Global Constraints

- **Finestra:** interi da 0 a 8 per entrambi i campi. Il default è `{ below: 2, above: 1 }` (`DEFAULT_SENIORITY_WINDOW`). Nel body HTTP i nomi sono `seniorityBelow`/`seniorityAbove`; in DB sono `seniority_below`/`seniority_above`. Un amount stringa (`"2"`) è un errore, non un numero.
- **Testi fissi (inglese):**
  - motivo: `` `seniority out of range: ${c} is not within ${from}–${to} (${below} below, ${above} above the required ${r})` ``, con il trattino lungo `–` (U+2013);
  - validazione: `seniorityBelow must be a whole number from 0 to 8` / `seniorityAbove must be a whole number from 0 to 8`;
  - stale: `These settings were changed by someone else since you opened them.`;
  - not found: `Team assistant settings not found`;
  - sezione: titolo `Team assistant alternatives`, descrizione `Alternatives come from roles of the same family with a seniority within this window of the required one.`, etichette `Seniority levels below` / `Seniority levels above`;
  - hint del pannello: `The Team assistant proposes as alternatives only roles of the same family with a seniority from {below} below to {above} above the required one.`
- **Codice di errore:** `400 { error, code: 'SETTING_RULE' }`.
- **Save contract:** nessuna nuova voce in `SERVER_EXEMPT`/`CLIENT_EXEMPT` di `scripts/save-contract-guard.test.js`. La scrittura client passa solo da `window.apiSave`.
- **Frontend:**
  - `?v=N` aggiornato in ogni riferimento del repo al file cambiato (`grep -rn "<file>?v=" --include=*.html --include=*.js .`), compresi i test che lo citano (`js/lib/master-data-guard.test.js:207` per `js/lib/master-roles.js`);
  - nessuno script inline;
  - valori interpolati con `{{ }}`, mai `v-html`.
- **Infrastruttura:**
  - Nessun comando Docker lifecycle sul main stack.
  - La migrazione 040 si applica allo stack di branch a mano (CLAUDE.md "DB migrations", nota su `test-branch.sh`) e al main solo al Gate 4 di `/finish-cycle`.
  - Lo script del Task 5 gira sul main in sola lettura.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** `git worktree add .claude/worktrees/team-assistant-alternatives-window -b team-assistant-alternatives-window`, poi `npm ci` nella radice e in `api/` e copia di `.env` (PROCESS.md §6.1b, §6.2). Le modifiche si fanno con l'Edit tool; nessun `node -e`/heredoc con barre rovesciate.

## Review Focus

1. **Ruolo richiesto con seniority 1 o 9:** l'intervallo del motivo non va sotto 1 né sopra 9. Con seniority richiesta 1, finestra 2/1 e candidato 3, il testo dice `3 is not within 1–2`, non `-1–2`. Task 1 (`the reason clamps the allowed range to 1..9`).
2. **Body con numeri come stringhe** (`{ seniorityBelow: "2" }`) o con un campo mancante: `400 SETTING_RULE`, nessuna scrittura. Task 1 (`normalizeSeniorityWindow refuses strings and missing fields`) e Task 3 (TW-03).
3. **Riga di `team_assistant_settings` assente** (stack in cui il seed è stato cancellato a mano): il ranking usa il default e `GET` risponde il default con `version: 0`. Task 1 (`seniorityWindowOf falls back to the default`) e Task 3 (`GET` testato sulla riga presente; il fallback è pinnato dal test puro).
4. **Due admin salvano insieme:** il secondo riceve `409 STALE` e la pagina mostra Reload, senza sovrascrivere. Task 3 (TW-05) e Task 4 (`a conflict offers Reload`).
5. **Cambio della finestra con Team assistant aperto:** la richiesta successiva usa i valori nuovi, senza restart. Task 3 (TW-06).

---

### Task 1: dato, entità e regola pura

**Files:**
- Create: `api/src/db/migrations/040_team_assistant_settings.sql`
- Modify: `api/src/services/saved-entities.js` (nuova entità + snapshot)
- Modify: `api/src/lib/role-attributes.js`
- Test: `api/src/lib/role-attributes.test.js`

**Docs:**
- `docs/api/lib.md` (voce `role-attributes.js`: finestra passata, default 2/1, `normalizeSeniorityWindow`, `seniorityDistance`, `seniorityWindowOf`, testo del motivo);
- `docs/db/migrations.md` (040);
- `handbook/restricted/ARCHITECTURE.md` (tabella `team_assistant_settings` nello schema; esegui `npx vitest run scripts/architecture-guard.test.js`).

**Interfaces:**
- Produces:
  - `DEFAULT_SENIORITY_WINDOW` (frozen `{ below: 2, above: 1 }`);
  - `alternativeAllowed(candidate, required, window = DEFAULT_SENIORITY_WINDOW) → string|null`;
  - `normalizeSeniorityWindow(input) → { value: { below, above } | null, error: string|null }`, che legge `input.seniorityBelow`/`input.seniorityAbove`;
  - `seniorityDistance(candidateInfo, requiredInfo, sameRole) → number` (0, `|c − r|` o `Infinity`);
  - `seniorityWindowOf(row) → { below, above }` (`row` è una riga DB `{ seniority_below, seniority_above }` o `undefined`);
  - entità `team_assistant_settings` in `entities`, con snapshot `{ id, seniorityBelow, seniorityAbove, version, updatedAt, updatedBy }`.
- `SENIORITY_BELOW`/`SENIORITY_ABOVE` non vengono più esportate. Verifica con `grep -rln 'SENIORITY_BELOW\|SENIORITY_ABOVE' api/src js scripts test-api.js`: l'unico consumer è il test di questo task.

- [ ] **Step 1: Scrivi i test che falliscono** in `role-attributes.test.js`. Sostituisci le due asserzioni su `SENIORITY_BELOW`/`ABOVE` e quelle con `'seniority out of range'` nudo del test `alternativeAllowed`.

```js
test('alternativeAllowed — default window 2 below, 1 above', () => {
  assert.deepEqual(DEFAULT_SENIORITY_WINDOW, { below: 2, above: 1 });
  const req = { family: 'Medical', seniority: 4 };
  for (const s of [2, 3, 4, 5]) assert.equal(alternativeAllowed({ family: 'medical ', seniority: s }, req), null, String(s));
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 1 }, req),
    'seniority out of range: 1 is not within 2–5 (2 below, 1 above the required 4)');
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 6 }, req),
    'seniority out of range: 6 is not within 2–5 (2 below, 1 above the required 4)');
});
test('alternativeAllowed — a passed window', () => {
  const req = { family: 'Medical', seniority: 4 };
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 4 }, req, { below: 0, above: 0 }), null);
  assert.match(alternativeAllowed({ family: 'Medical', seniority: 5 }, req, { below: 0, above: 0 }), /^seniority out of range: 5 is not within 4–4 \(0 below, 0 above the required 4\)$/);
  assert.equal(alternativeAllowed({ family: 'Medical', seniority: 1 }, req, { below: 3, above: 2 }), null);
});
test('the reason clamps the allowed range to 1..9', () => {
  assert.equal(alternativeAllowed({ family: 'M', seniority: 3 }, { family: 'M', seniority: 1 }),
    'seniority out of range: 3 is not within 1–2 (2 below, 1 above the required 1)');
  assert.equal(alternativeAllowed({ family: 'M', seniority: 6 }, { family: 'M', seniority: 9 }),
    'seniority out of range: 6 is not within 7–9 (2 below, 1 above the required 9)');
});
test('normalizeSeniorityWindow refuses strings and missing fields', () => {
  assert.deepEqual(normalizeSeniorityWindow({ seniorityBelow: 0, seniorityAbove: 8 }), { value: { below: 0, above: 8 }, error: null });
  const below = 'seniorityBelow must be a whole number from 0 to 8';
  const above = 'seniorityAbove must be a whole number from 0 to 8';
  for (const b of ['2', 2.5, -1, 9, null, undefined]) assert.equal(normalizeSeniorityWindow({ seniorityBelow: b, seniorityAbove: 1 }).error, below, String(b));
  assert.equal(normalizeSeniorityWindow({ seniorityBelow: 2 }).error, above);
  assert.equal(normalizeSeniorityWindow(null).error, below);
});
test('seniorityDistance', () => {
  assert.equal(seniorityDistance({ seniority: 2 }, { seniority: 4 }, false), 2);
  assert.equal(seniorityDistance({ seniority: 5 }, { seniority: 4 }, false), 1);
  assert.equal(seniorityDistance({}, { seniority: 4 }, true), 0);
  assert.equal(seniorityDistance({}, { seniority: 4 }, false), Infinity);
});
test('seniorityWindowOf falls back to the default', () => {
  assert.deepEqual(seniorityWindowOf(undefined), { below: 2, above: 1 });
  assert.deepEqual(seniorityWindowOf({ seniority_below: 0, seniority_above: 3 }), { below: 0, above: 3 });
});
```

- [ ] **Step 2: Verifica che falliscano.** `cd api && node --test src/lib/role-attributes.test.js` → FAIL (`DEFAULT_SENIORITY_WINDOW` undefined).
- [ ] **Step 3: Implementa in `role-attributes.js`.**
  - `alternativeAllowed` calcola il range da mostrare come `from = max(1, r − below)` e `to = min(9, r + above)`. Il controllo usa ancora `c < r − below || c > r + above`.
  - `normalizeSeniorityWindow` accetta solo `typeof number`, `Number.isInteger`, valori 0..8, e controlla prima `seniorityBelow`.
  - `seniorityWindowOf` restituisce il default quando `row` è assente.
- [ ] **Step 4: Scrivi la migrazione 040.** Testo esatto: §2 della spec, con un commento d'intestazione nello stile di `039_role_attributes.sql`.
- [ ] **Step 5: Registra l'entità.** In `saved-entities.js` aggiungi `team_assistant_settings` con table, i due messaggi dei Global Constraints e snapshot: `SELECT id, seniority_below AS "seniorityBelow", seniority_above AS "seniorityAbove", version, updated_at AS "updatedAt", updated_by AS "updatedBy" FROM team_assistant_settings WHERE id = $1`.
- [ ] **Step 6: Verifica.**
  - `cd api && node --test src/lib/role-attributes.test.js` → PASS;
  - `cd api && npm test` → PASS;
  - `npx vitest run scripts/save-contract-guard.test.js scripts/architecture-guard.test.js` → PASS.
- [ ] **Step 7: Commit** `feat(team): seniority window as a stored setting, default 2 below 1 above`.

### Task 2: ranking ed `explain_resource` con la finestra e la distanza

**Files:**
- Modify: `api/src/lib/team-ranking.js` (righe 112, 119-123, 149, 186, 205)
- Modify: `api/src/services/planning-assistant.js` (`prepare` righe 42-66, `rank` 183, `explain` 192)
- Test: `api/src/lib/team-ranking.test.js`

**Docs:**
- `docs/api/planning-assistant.md`, in tre punti:
  - riga 76: la finestra configurabile, il default 2/1 e dove si imposta;
  - ordinamento delle tre tabelle;
  - `explainResource`: `seniorityWindow` e il motivo con i numeri nella lista dei motivi.

**Interfaces:**
- Consumes dal Task 1: `alternativeAllowed(c, r, window)`, `seniorityDistance`, `seniorityWindowOf`, `DEFAULT_SENIORITY_WINDOW`.
- Produces:
  - `rankTeam({ …, seniorityWindow })` ed `explainResource({ …, seniorityWindow })`: parametro opzionale, default `DEFAULT_SENIORITY_WINDOW`;
  - l'output di `explainResource` ha `seniorityWindow: { below, above }`;
  - `ctx.seniorityWindow` in `prepare`.

- [ ] **Step 1: Scrivi i test che falliscono** in `team-ranking.test.js`, sezione nuova `// ── alternatives window ──`. Aggiorna il test esistente `seniority out of range is excluded and 1 is allowed` (riga 302): con il default 2/1 la seniority 1 contro 4 è fuori finestra.
  - Rinomina il test in `seniority out of range is excluded, inside the window allowed`.
  - Usa PM seniority 6 per "fuori" e 2 per "dentro".
  - L'asserzione sul motivo diventa `'seniority out of range: 6 is not within 2–5 (2 below, 1 above the required 4)'`.

  Test nuovi (costruisci le fixture estendendo `base`/`baseInfo` con risorse di punteggio uguale):

```js
test('alternatives with the same score: the nearer seniority first, then the name', () => {
  // two alternatives with identical profiles: 'Zed' on a job title with seniority 4 (distance 0),
  // 'Amy' on one with seniority 3 (distance 1) → Zed before Amy; equal distance → alphabetical
  // assert.deepEqual(names(t.alternative), ['Zed …', 'Amy …'])
});
test('available with the same rank and free hours: the nearer seniority first', () => { /* same two, no load */ });
test('a passed window is used: 0/0 keeps only the same seniority', () => {
  // rankTeam({ ...base, seniorityWindow: { below: 0, above: 0 } }) with PM seniority 5 → Dan T absent from alternative
});
test('explain carries the window in use', () => {
  const e = explainResource({ ...base, name: 'Dan T', roleCode: 'DEV', seniorityWindow: { below: 1, above: 0 } });
  assert.deepEqual(e.seniorityWindow, { below: 1, above: 0 });
  assert.deepEqual(explainResource({ ...base, name: 'Dan T', roleCode: 'DEV' }).seniorityWindow, { below: 2, above: 1 });
});
```

- [ ] **Step 2: Verifica che falliscano.** `cd api && node --test src/lib/team-ranking.test.js` → FAIL.
- [ ] **Step 3: Implementa in `team-ranking.js`.**
  - Destruttura `seniorityWindow = DEFAULT_SENIORITY_WINDOW` in `rankTeam` ed `explainResource`, e passala ad `alternativeAllowed` (riga 119 e riga 186). `requiredKnown` (riga 118) resta senza finestra.
  - `explainResource` la inoltra alla sua chiamata interna di `rankTeam` (riga 180).
  - Un comparatore `bySeniority(role)` dà `seniorityDistance(infoOf(a.roleCode), infoOf(role.code), lc(a.roleCode) === lc(role.code))`, crescente. Va inserito prima di `byName` nelle tre `sort`.
  - L'output di `explainResource` aggiunge `seniorityWindow` accanto a `minAlternativeScore`.
- [ ] **Step 4: Implementa in `planning-assistant.js`.**
  - `prepare` aggiunge alla `Promise.all` `query('SELECT seniority_below, seniority_above FROM team_assistant_settings WHERE id = 1')`.
  - Mette `seniorityWindow: seniorityWindowOf(res.rows[0])` nel ctx.
  - `rank` ed `explain` passano `seniorityWindow: ctx.seniorityWindow`.
- [ ] **Step 5: Verifica.** `cd api && npm test` → PASS, compresi `golden-world`/`team-golden` (le fixture hanno famiglie distinte; se un caso cambia esito, fermati e riportalo invece di adattare il caso).
- [ ] **Step 6: Commit** `feat(team): configurable seniority window and seniority tie-break in the three tables`.

### Task 3: route `GET`/`PUT /api/app-settings/team-assistant` e casi TW

**Files:**
- Modify: `api/src/routes/app-settings.js` (import di `requireAdmin`, `versionedWrite`, `respondSaveError` (da `../services/versioned-write`), `normalizeSeniorityWindow`, `seniorityWindowOf`)
- Test: `test-api.js` (nuova `testTeamAssistantSettings()`, chiamata subito dopo `testRoleAttributes()` alla riga ~6992)

**Docs:**
- `docs/api/app-settings.md` (le due route, i codici di risposta);
- `handbook/restricted/TEST_CASES.md` (righe TW-01..TW-06, ✓);
- `CLAUDE.md`: nessuna modifica, la riga di `app-settings.js` resta vera.

**Interfaces:**
- Consumes dal Task 1: `normalizeSeniorityWindow`, `seniorityWindowOf`, entità `team_assistant_settings`.
- Produces:
  - `GET /api/app-settings/team-assistant` → `200 { seniorityBelow, seniorityAbove, version }`;
  - `PUT` con body `{ seniorityBelow, seniorityAbove, version }` → stessa forma; oppure `400 SETTING_RULE`, `403`, `409 { code: 'STALE', version }`.

- [ ] **Step 1: Scrivi i casi in `test-api.js`.** Usa gli helper `api`, `adminCookie`, `getPlainUserCookie`, `sql`, `ok`, `section`. Leggi prima la riga (`GET`) e rimetti i valori iniziali a fine funzione, sempre, anche dopo un fallimento intermedio.
  - **TW-01:** `GET` da admin → 200, interi in 0..8 e `version` intero.
  - **TW-02:** `PUT` `{ seniorityBelow: 1, seniorityAbove: 0, version }` → 200 con i valori. Una riga in `change_log` con `entity_type = 'team_assistant_settings'` e `version` = vecchia + 1.
  - **TW-03:**
    - `PUT` con `"2"`, `2.5`, `-1`, `9` e con `seniorityAbove` mancante → ognuno `400` `code === 'SETTING_RULE'`;
    - versione e `change_log` invariati.
  - **TW-04:** `GET` e `PUT` da utente semplice → 403.
  - **TW-05:** `PUT` con una versione superata → `409`, `code === 'STALE'`, `version` attuale nella risposta.
  - **TW-06:** `/rank` senza restart.
    - Riusa il progetto e i ruoli di setup di `testPlanningAssistant` se accessibili da qui. Altrimenti crea due ruoli di test della stessa famiglia, seniority 4 e 5, nello stile di `testRoleAttributes`.
    - Con finestra `0/0`, `explain` / `rank` dicono che il ruolo con seniority 5 è fuori finestra.
    - Con `0/1` lo ammettono.
    - Se non c'è un modo economico di montare un progetto in Planning da qui, TW-06 verifica la stessa cosa sull'output di `POST /api/planning-assistant/rank` del progetto di setup di `testPlanningAssistant`, spostando il caso in quella funzione. Riporta la scelta nel commit.
- [ ] **Step 2: Verifica la sintassi.** `node --check test-api.js` → nessun output.
- [ ] **Step 3: Implementa le route.**
  - `GET` (`requireAuth, requireAdmin`) legge la riga e risponde `seniorityWindowOf(row)` mappato su `seniorityBelow`/`seniorityAbove`, con `version: row?.version ?? 0`.
  - `PUT` (`requireAuth, requireAdmin`): valida con `normalizeSeniorityWindow`. In caso di errore risponde `400 { error, code: 'SETTING_RULE' }` (costante `SETTING_RULE_CODE`).
  - Poi `versionedWrite(pool, { type: 'team_assistant_settings', id: 1, expectedVersion: req.body?.version, userId: req.user.id, action: 'update', write })`, dove `write` fa `UPDATE team_assistant_settings SET seniority_below = $1, seniority_above = $2, updated_at = NOW(), updated_by = $3 WHERE id = 1`.
  - Risponde `{ seniorityBelow, seniorityAbove, version }` presi dall'`entity` restituito.
  - Gli errori di `versionedWrite` passano da `respondSaveError`.
- [ ] **Step 4: Applica la migrazione allo stack di test.** `scripts/run-tests.sh` applica tutte le migrazioni in ordine, quindi qui non serve nulla. Prima del run: `cd api && npm test && cd .. && node --check test-api.js`.
- [ ] **Step 5: Committa il codice**, poi `git status --porcelain -- api test-api.js` e `git rev-parse HEAD` (riporta l'output).
- [ ] **Step 6: Esegui `scripts/run-tests.sh`** (PROCESS.md §6.2, l'unico run per task di questo piano). Atteso: TW-01..TW-06 verdi, nessun `Unexpected error` nel log.
- [ ] **Step 7: Commit dei docs**, oppure nello stesso commit dello Step 5 se già scritti: `feat(team): team assistant settings route (TW-01..06)`.

### Task 4: sezione "Team assistant alternatives" in `master-roles.html`

**Files:**
- Modify: `js/api.js` (in `appSettings`: `teamAssistant: () => apiFetch('/app-settings/team-assistant')`)
- Modify: ogni `*.html` con `js/api.js?v=22` → `?v=23` (`grep -rln "js/api.js?v=22" --include=*.html .`, 21 riferimenti oggi)
- Modify: `master-roles.html` (sezione nuova dopo la `</section>` della card Roles & rates; hint della riga 464; `js/pages/master-roles.js?v=3` → `?v=4`)
- Modify: `js/pages/master-roles.js` (`data`: `ta: { below, above, version, origBelow, origAbove, saving, error, reloadable }`; `loadAll` aggiunge `Api.appSettings.teamAssistant()`; metodi `saveTeamAssistant()`, `reloadTeamAssistant()`; computed `taDirty`, `taHint`)
- Test: `js/lib/master-roles-page-guard.test.js` (nuovo `describe('team assistant alternatives')`)

**Docs:**
- `docs/pages/config.md` (sezione Roles & rates: il riquadro);
- `docs/prd/master-data.md` riga 89;
- `docs/prd/notifications.md` riga 74;
- `handbook/public/manual.md` righe 282 e 596 (la finestra si imposta in Master Data → Roles and rates, default due sotto e uno sopra).

**Interfaces:**
- Consumes dal Task 3: le due route e la loro forma.
- Consumes da `js/lib/save.js`: `apiSave(method, path, body)` → `{ kind: 'ok', data } | { kind: 'conflict' } | { kind: 'rule', code, message } | { kind: 'unknown' | 'error', message }`.

- [ ] **Step 1: Scrivi i test guard che falliscono** (stile del file: `between(...)` + `toContain`).

```js
describe('team assistant alternatives', () => {
  it('has the section with the two selects 0..8 and Save', () => {
    expect(html).toContain('<h2 class="md-card-title">Team assistant alternatives</h2>');
    expect(html).toContain('Alternatives come from roles of the same family with a seniority within this window of the required one.');
    expect(html).toContain('Seniority levels below');
    expect(html).toContain('Seniority levels above');
    expect(html).toMatch(/v-for="n in 9"[^>]*:value="n - 1"/);
  });
  it('saves through apiSave with the version and adopts the answer', () => {
    const save = between('async saveTeamAssistant()', 'reloadTeamAssistant(');
    expect(save).toContain("window.apiSave('PUT', '/app-settings/team-assistant', { seniorityBelow: this.ta.below, seniorityAbove: this.ta.above, version: this.ta.version })");
    expect(save).toContain('res.data.seniorityBelow');
  });
  it('a conflict offers Reload', () => {
    const save = between('async saveTeamAssistant()', 'reloadTeamAssistant(');
    expect(save).toContain("res.kind === 'conflict'");
    expect(save).toContain('reloadable');
  });
  it('the panel hint reads the window in use', () => {
    expect(html).toContain('{{ taHint }}');
    expect(html).not.toContain('only roles of the same family with a near seniority');
  });
});
```

Aggiorna anche `js/lib/master-data-guard.test.js:207` se cambi `js/lib/master-roles.js`. Questo piano non lo cambia.

- [ ] **Step 2: Verifica che falliscano.** `npx vitest run js/lib/master-roles-page-guard.test.js` → FAIL.
- [ ] **Step 3: Implementa.**
  - Save è disabilitato finché `!taDirty || ta.saving`.
  - Esiti di `apiSave`:
    - `conflict` → `ta.error = 'These settings were changed by someone else since you opened them. Reload to see the current values — your edits will be discarded.'` e `ta.reloadable = true`;
    - `rule` → `res.message`;
    - `ok` → i valori e la `version` vengono da `res.data`.
  - Reload rilegge con `Api.appSettings.teamAssistant()`.
  - Markup con le classi esistenti (`md-card`, `md-card-head`, `md-card-body`, `mdr-input`, `mdr-field-label`, i bottoni della pagina). Nessun colore hardcoded.
  - Bump di `?v=` di `js/api.js` su tutte le pagine e di `js/pages/master-roles.js`.
- [ ] **Step 4: Verifica.**
  - `npx vitest run js/lib/master-roles-page-guard.test.js js/lib/master-data-guard.test.js js/lib/nav-shell-guard.test.js scripts/save-contract-guard.test.js scripts/security-headers-guard.test.js` → PASS;
  - `grep -rn "js/api.js?v=22" --include=*.html .` → nessun risultato.
- [ ] **Step 5: Verifica visiva.**
  - `scripts/test-branch.sh up`, poi applica la 040 allo stack di branch: `docker exec -i <container db del branch> psql -U pdash -d pdash < api/src/db/migrations/040_team_assistant_settings.sql` (nome del container da `scripts/test-branch.sh status` / `docs/scripts/test-branch.md`).
  - `node scripts/shoot.mjs --base http://localhost:8081 --url /master-roles.html --out <scratchpad>/shots/master-roles --widths 1440,768 --settle 3000 --full`.
  - Rileggi i PNG con Read: la sezione è sotto la card dei ruoli, ci sono i due select con i valori 2 e 1, e Save è disabilitato.
  - Riporta gli scostamenti uno per uno (PROCESS.md §6.6.5). Lo stack resta su per il Task 5 e per `/finish-cycle`.
- [ ] **Step 6: Commit** `feat(master-roles): team assistant alternatives window`.

### Task 5: script di confronto `team-alternatives-dump.js` ed esecuzione prima/dopo

**Files:**
- Create: `api/src/scripts/team-alternatives-dump.js`, `api/src/scripts/team-alternatives-dump.test.js`

**Docs:**
- `docs/api/planning-assistant.md` (accanto a `team-golden-real.js`: uso dello script);
- `handbook/restricted/TEST_CASES.md` (caso manuale PA-M12 "before/after alternatives on real data", istruzioni come le righe PA-M vicine).

**Interfaces:**
- Consumes: le route esistenti, login e `/rank`, come `team-golden-real.js`.
- Produces:
  - `parseArgs(argv, env) → { ok: true, projects: string[], asOf } | { ok: false, usage }`;
  - `formatTables(projectName, tables) → string[]`: righe di testo, per ruolo, delle tabelle `alternative` e `available`, ognuna `  <table> <roleLabel>: <name> (<roleLabel>, <family|—>, <score>)`, e `  <table> <roleLabel>: —` se vuota.

- [ ] **Step 1: Scrivi i test che falliscono.**
  - `parseArgs`:
    - senza progetti → `ok: false`;
    - `--as-of 2026-02-30` → `ok: false`;
    - due progetti → `projects` con due voci;
    - nessuna credenziale ripetuta nell'`usage`.
  - `formatTables`: una tabella vuota stampa `—`; la famiglia `null` stampa `—`; l'ordine delle righe è quello ricevuto.
- [ ] **Step 2: Verifica che falliscano.** `cd api && node --test src/scripts/team-alternatives-dump.test.js` → FAIL.
- [ ] **Step 3: Implementa.**
  - Login, risoluzione del progetto per id o nome esatto e uscita (2 usage, 1 errore HTTP, 0 ok) come `team-golden-real.js`.
  - Riusa per copia le sue funzioni di login se non sono esportate. Se lo sono, importale.
  - Il corpo di `/rank` va letto da come lo chiama `team-golden-real.js` (stessi `params`, `topN` alto, ad esempio 10).
  - Il `main()` gira solo con `require.main === module`.
- [ ] **Step 4: Verifica.** `cd api && npm test` → PASS.
- [ ] **Step 5: Commit** `feat(team): before/after dump of the alternative tables`.
- [ ] **Step 6: Esegui il confronto** (sola lettura; output nello scratchpad, mai nel repo).
  - **Prima:** dal checkout principale, codice di `main`, contro `http://localhost`:
    - `node api/src/scripts/team-alternatives-dump.js <progetti reali in Planning>`;
    - lo script è nuovo e non esiste su `main`: lancialo dal worktree puntando `SEED_URL=http://localhost`. Lo script legge solo l'API, quindi l'API del main risponde con il codice vecchio.
  - **Dopo:** lo stesso comando con `SEED_URL=http://localhost:8081`, lo stack di branch del Task 4, con finestra 2/1.
  - Se l'utente ha un file di casi golden, gira anche `team-golden-real.js` sui due stack.
  - Chiedi all'utente la lista dei progetti e il path del file di casi. Le credenziali vengono da `.env` (`SEED_*`/`SHOOT_*`), mai stampate.
  - Scrivi nello scratchpad un riepilogo delle differenze: per progetto e ruolo, alternative entrate e uscite, cambi d'ordine e metrica golden prima/dopo. `/finish-cycle` lo riporta nel report (criterio 10).

## Decisioni aperte

1. **TW-06 prova il "senza restart" su `/rank` o su `explain`, nella funzione dove il setup di un progetto in Planning costa meno.** Alternativa scartata: un nuovo progetto di setup dedicato in `testTeamAssistantSettings`. Perché: `testPlanningAssistant` monta già un progetto con requisito e ruoli.
2. **Lo script di confronto gira dal worktree anche per il "prima", puntando all'API del main.** Alternativa scartata: fare il "prima" sullo stack di branch con la finestra rimessa a 3/2. Perché: il codice nuovo ordina anche per distanza, quindi 3/2 sul branch non riproduce il comportamento attuale.
3. **L'intervallo mostrato nel motivo è limitato a 1..9.** Alternativa scartata: mostrare `r − below`/`r + above` grezzi (anche `-1`). Perché: la seniority va da 1 a 9 e un intervallo negativo confonde l'admin e l'LLM. Il controllo di ammissione non cambia.
4. **Esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i task non sono indipendenti (PROCESS.md §6.1, "se il Piano non lo afferma esplicitamente … si va in nativa").

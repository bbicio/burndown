# Cost grid: errori di validazione nel form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** l'editor della cost grid segna nel form ogni campo che il server rifiuterebbe; accanto a Save resta "N fields to fix" con **Go to first**.

**Architecture:**
- Una funzione pura `cgDraftIssues` in un modulo nuovo, `js/lib/cg-validation.js`, ricava dalla bozza e dai testi rifiutati l'elenco dei problemi.
- La pagina la legge come computed `issues`: ne derivano i segni sui campi e il blocco del Save, che passa da `cgSetSaveBlock`, invariato.
- Le ore non valide seguono lo schema delle celle di tariffa e PTC.

**Tech Stack:** Vue 3 da CDN, nessun build; vitest + jsdom (`extractBlock` di `scripts/lib/extract-source.mjs` per i metodi di pagina).

**Spec:** `docs/superpowers/specs/2026-11-23-costgrid-inline-validation-design.md`
**Branch:** `costgrid-inline-validation`
**Risk class:** high-risk — money e valute, date (importi di tariffa e PTC, periodo e date dei task)

**Task indipendenti:** no. Il Task 2 consuma il modulo del Task 1; i Task 2 e 3 toccano gli stessi file (`js/pages/costgrid.js`, `costgrid.html`).

## Global Constraints

- **Testi (inglese, esatti):**
  - riepilogo: `1 field to fix` / `<n> fields to fix` (lo stato mostra "Not saved: " + riepilogo, come oggi);
  - pulsante: `Go to first`;
  - nota delle ore: `Allowed: whole hours or .25, .5, .75`;
  - nota di tariffa e PTC: `Format: <moneyFormatExample(code, currencies)>`.
- **Regola degli importi:** ≥ 0, decimali della valuta, massimo `99999999.99`, con lo stesso testo di `amountError` (`api/src/lib/money-rules.js`): `` `${label} must be a number ≥ 0 with at most ${digits} decimal(s) for ${code}.` `` e `` `${label} must not exceed ${max} ${code}.` ``.
- **Chiavi dei problemi:** `rate:<roleCode>`, `ptc:<taskId>`, `hours:<taskId>:<roleCode>`, `taskStart:<taskId>`, `taskEnd:<taskId>`, `periodStart`, `periodEnd`.
- **Ordine dei problemi:** periodo; tariffe in ordine di colonna; poi fase per fase e task per task: date, ore per colonna, PTC.
- **Il periodo conta solo se diverso da quello della base salvata** (tolleranza del server).
- **Lettura del denaro:** solo `readMoneyInput`/`formatMoneyInput`/`formatMoney`/`currencyInfo` di `js/lib/money.js`; nessun `Intl.NumberFormat` (`js/lib/money-guard.test.js`).
- **Cache-busting** (`grep -rn '<file>?v=' --include=*.html --include=*.js .`):
  - `js/lib/cg-validation.js` nasce `?v=1`, caricato da `costgrid.html` come `<script type="module">` prima di `js/pages/costgrid.js`;
  - `js/pages/costgrid.js` 5 → 6, una volta sola nel Task 2 (la riga di `scripts/page-source.test.js` con `?v=3` è un input di test, non un riferimento);
  - `js/lib/cg-rates.js` 3 → 4 nel Task 2 (`costgrid.html`, `js/lib/costgrid-rate-input-guard.test.js`).
- **CSP:** nessuno script inline, nessun `on…=`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Worktree:** `.env` copiato dal checkout principale, `npm ci` nella root.

## Review Focus

1. **Cambio valuta con un PTC decimale:** un PTC `12.5` su una versione portata da EUR a JPY è segnato subito e blocca il Save; tornando a EUR il segno sparisce. Task 2 (test sul computed con la valuta cambiata).
2. **Testo rifiutato poi cella svuotata:** per le ore, il vuoto vale 0 e il segno sparisce; per la tariffa torna alla baseline; per il PTC vale 0. Task 2.
3. **Riga o colonna rimossa con un problema:** `pruneInvalid` toglie anche le chiavi di `hoursInvalid` di un task o ruolo non più nella bozza, e il conteggio scende. Task 2.
4. **Periodo invalido già salvato:** aprendo una versione con un periodo invertito salvato il Save non è bloccato; cambiando un mese, e lasciandolo invertito, lo è. Task 1 (`basePeriod`) e Task 2 (base letta da `_cgBase`).
5. **Go to first senza campo nel DOM:** se `[data-issue-key]` non si trova, per esempio in sola lettura, Go to first non lancia eccezioni e non fa nulla. Task 3.

---

### Task 1: il modulo puro `js/lib/cg-validation.js`

**Files:**
- Create: `js/lib/cg-validation.js`, `js/lib/cg-validation.test.js`

**Docs:** `docs/js/lib.md` (voce `cg-validation.js`)

**Interfaces:**
- Produces, in `js/lib/cg-validation.js`, con bridge `window.cgDraftIssues`, `window.cgIssuesSummary`, `window.amountRuleError`:
  - `amountRuleError(value: number, code: string, currencies: Array, label: string, max = 99999999.99) → string | null`;
  - `cgDraftIssues(draft, ctx) → Array<{ key, kind, roleCode?, taskId?, message }>`, dove `draft` = `{ currency, startDate, endDate, roles: [{ roleCode, rate }], phases: [{ tasks: [{ taskId, taskName, taskStartDate, taskEndDate, hours: { [roleCode]: number }, ptc }] }] }` e `ctx` = `{ currencies, basePeriod: { startDate, endDate }, rateText: { [roleCode]: string }, ptcText: { [taskId]: string }, hoursText: { ['<taskId>:<roleCode>']: string } }`;
  - `cgIssuesSummary(count: number) → string | null`.
- Consumes: `currencyInfo`, `moneyFormatExample` da `./money.js?v=6`; `periodError`, `taskPeriodError` da `./dates.js?v=8`; `isValidSoldHours` da `./cfg-parse.js?v=1`.

- [ ] **Step 1: test** in `js/lib/cg-validation.test.js`:
  - `amountRuleError`, **parità**: con `createRequire(import.meta.url)('../../api/src/lib/money-rules.js')`, per ogni coppia di questa tabella `amountRuleError(v, c, currencies, 'X')` è uguale a `server.amountError(v, c, 'X', { max: 99999999.99 })`. Valori: `0`, `12.5`, `12.555`, `-1`, `99999999.99`, `100000000`, `NaN`, `'12'`. Valute: `EUR`, `JPY`. La fixture `currencies` è quella di `js/lib/money.test.js`.
  - Testo rifiutato:
    - `rateText: { R1: 'abc' }` → un problema `{ key: 'rate:R1', kind: 'rate', message: 'Format: …' }`;
    - `hoursText: { 't1:R1': '2.3' }` → `{ key: 'hours:t1:R1', message: 'Allowed: whole hours or .25, .5, .75' }`;
    - `ptcText: { t1: 'x' }` → `ptc:t1`.
  - Valore della bozza:
    - PTC `12.5` in `JPY` → `ptc:t1` con il testo di `amountRuleError`; `12.5` in `EUR` → nessun problema; `ptc: null` → nessuno;
    - tariffa `-1` → `rate:R1`;
    - ore `2.3` → `hours:t1:R1`; ore `2.25` e `0` → nessuno.
  - Date dei task:
    - task `2026-03-01..2026-03-10` con periodo `2026-04..2026-12` → `taskStart:t1`;
    - task `2026-05-10..2026-05-01` → `taskEnd:t1`;
    - task senza date → nessuno.
  - Periodo:
    - `startDate '2026-12'`, `endDate '2026-01'` con `basePeriod` uguale → nessun problema;
    - con `basePeriod` diverso → `periodEnd`.
  - Ordine e chiavi: una bozza con un problema per tipo restituisce le chiavi nell'ordine dei Global Constraints; un testo rifiutato e un valore invalido sullo stesso campo danno una sola voce, quella del testo.
  - `cgIssuesSummary(0)` → `null`, `(1)` → `'1 field to fix'`, `(3)` → `'3 fields to fix'`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/cg-validation.test.js` → FAIL (modulo assente).
- [ ] **Step 3: implementazione** in `js/lib/cg-validation.js`, secondo le regole della Spec §2. `amountRuleError` legge i decimali con `currencyInfo(code, currencies).digits`. Un problema di data di task va su `taskStart` o `taskEnd` secondo il messaggio di `taskPeriodError` ("starts"/"ends"); uno di ordine va su `taskEnd`, e uno di ordine del periodo su `periodEnd`.
- [ ] **Step 4: verifica** — stesso comando → PASS.
- [ ] **Step 5: commit** — `feat(costgrid): cgDraftIssues lists the fields the server would refuse`.

### Task 2: segni nel form, ore come cella, blocco del Save dal riepilogo

**Files:**
- Modify:
  - `js/pages/costgrid.js`: data `hoursInvalid` e `basePeriod`, `onHoursInput`/`onHoursBlur` (l'`@focus` inline che apre `hoursEditing` resta), `onSaveState`, `pruneInvalid`, `openVersion`, computed `issues`/`issueByKey`, watcher su `issues` al posto di quelli su `rateInvalid`/`ptcInvalid`, `syncSaveBlock`;
  - `costgrid.html`: celle di tariffa, PTC e ore, date picker dei task e del periodo, tag del modulo, `?v=`;
  - `js/lib/cg-rates.js`: via `invalidCellsMessage` e il suo bridge.
- Test: `js/lib/costgrid-save-state.test.js`, `js/lib/cg-rates.test.js`, `js/lib/costgrid-rate-input-guard.test.js`, `js/lib/costgrid-ptc-input-guard.test.js`, un nuovo `js/lib/costgrid-hours-input.test.js`.
- `invalidCellsMessage` si toglie: `grep -rln 'invalidCellsMessage' js/lib scripts api/src test-api.js` → `js/lib/cg-rates.js`, `js/lib/cg-rates.test.js`, `js/lib/costgrid-save-state.test.js`, più `js/pages/costgrid.js`.

**Docs:**
- `docs/pages/costgrid.md`: segni nel form, ore come cella, riepilogo;
- `docs/js/lib.md`: `cg-rates.js` perde `invalidCellsMessage`;
- `handbook/restricted/TEST_CASES.md`: CG-105, CG-108 e CG-121 dicono "N fields to fix"; un caso nuovo CG-122 per le ore e il PTC JPY; più il conteggio pinnato in `js/lib/test-cases-parse.test.js`;
- `handbook/public/manual.md`: capitolo della cost grid;
- `docs/prd/pipeline.md` §4.

**Interfaces:**
- Consumes: `window.cgDraftIssues`, `window.cgIssuesSummary` (Task 1); `cgSetSaveBlock(message)` di `js/costgrid.js`, invariato.
- Produces: computed `issues` (l'array del Task 1) e `issueByKey` (`{ [key]: issue }`); attributo `data-issue-key="<key>"` sul contenitore di ogni campo segnabile. Il Task 3 li legge.

- [ ] **Step 1: test** (stile `extractBlock`):
  - `js/lib/costgrid-hours-input.test.js`:
    - `onHoursInput` aggiorna solo `hoursEditing.raw`: `task.hours` non cambia durante la digitazione;
    - `onHoursBlur` con `2.3` lascia `task.hours[R1]` invariato, scrive `hoursInvalid['t1:R1'] = '2.3'` e non chiama `showInfo`;
    - con `2.25` scrive 2.25 e cancella la chiave;
    - con vuoto scrive 0 e cancella la chiave;
    - la sorgente di `onHoursBlur` non contiene `showInfo`.
  - `js/lib/costgrid-save-state.test.js`:
    - `syncSaveBlock` chiama `cgSetSaveBlock('2 fields to fix')` con due problemi e `cgSetSaveBlock(null)` con zero;
    - `pruneInvalid` toglie `hoursInvalid['gone:R1']` e `hoursInvalid['t1:GONE']`;
    - `openVersion` azzera `this.hoursInvalid = {}`;
    - il computed `issues` passa a `cgDraftIssues` il `basePeriod` di data; `openVersion` e `onSaveState` con `status === 'saved'` lo copiano da `_cgBase.header` (`startDate`, `endDate`), perché `_cgBase` non è reattivo (Review Focus 4);
    - un PTC `12.5` dà un problema con `currency: 'JPY'` e nessuno con `'EUR'` (Review Focus 1).
  - `js/lib/costgrid-rate-input-guard.test.js` e `js/lib/costgrid-ptc-input-guard.test.js`: le celle leggono `issueByKey['rate:' + r.roleCode]` / `issueByKey['ptc:' + task.taskId]` per `is-invalid` e la nota/`title`, e portano `data-issue-key`; il pin `cg-rates.js?v=4`.
  - `js/lib/cg-rates.test.js`: via i casi di `invalidCellsMessage`; `window.invalidCellsMessage` è `undefined`.
  - Sorgente di `costgrid.html`: `js/lib/cg-validation.js?v=1` è caricato come modulo prima di `js/pages/costgrid.js?v=6`; i due date picker del task e i due del periodo hanno accanto un `.cg-ctl-error` legato a `issueByKey`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/costgrid-hours-input.test.js js/lib/costgrid-save-state.test.js js/lib/costgrid-rate-input-guard.test.js js/lib/costgrid-ptc-input-guard.test.js js/lib/cg-rates.test.js` → FAIL.
- [ ] **Step 3: implementazione** secondo la Spec §3.
  - `hoursInvalid` segue lo schema di `ptcInvalid`: la cella mostra il testo salvato quando non è a fuoco.
  - Il watcher su `issues` sostituisce i due watcher deep e chiama `syncSaveBlock`, che fa `pruneInvalid` e poi `cgSetSaveBlock(window.cgIssuesSummary(this.issues.length))`.
  - Il banner dei task fuori periodo resta.
- [ ] **Step 4: verifica** — stesso comando → PASS; poi `npm test` → PASS.
- [ ] **Step 5: commit** — `feat(costgrid): every invalid field is marked in the form; Save says how many to fix`.

### Task 3: Go to first

**Files:**
- Modify: `js/pages/costgrid.js` (metodo `goToFirstIssue`), `costgrid.html` (pulsante nello stato di Save)
- Test: `js/lib/costgrid-save-state.test.js`

**Docs:** `docs/pages/costgrid.md` (Go to first); `handbook/restricted/TEST_CASES.md` (CG-122 cita Go to first)

**Interfaces:**
- Consumes: `issues`, `data-issue-key` (Task 2); `offerDetailsCollapsed`, `persistSectionState` (esistenti).
- Produces: `goToFirstIssue() → Promise<void>`.

- [ ] **Step 1: test** in `js/lib/costgrid-save-state.test.js`:
  - con `issues[0].key === 'periodEnd'` e `offerDetailsCollapsed: true`, `goToFirstIssue()` mette `offerDetailsCollapsed` a `false`, attende `$nextTick`, chiama `scrollIntoView({ block: 'center' })` sull'elemento `[data-issue-key="periodEnd"]` di un `document` jsdom e dà il focus al suo primo `input`/`button`/`[tabindex]`;
  - con un problema `ptc:t1` non apre la card;
  - senza elemento nel DOM non lancia eccezioni (Review Focus 5);
  - sorgente di `costgrid.html`: il pulsante `Go to first` sta dentro `.cg-save-state`, visibile solo con `saveState.blocked`, `@click="goToFirstIssue"`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/costgrid-save-state.test.js` → FAIL.
- [ ] **Step 3: implementazione** di `goToFirstIssue` secondo la Spec §3. Il pulsante usa la classe del pulsante Reload accanto (`cg-save-reload`).
- [ ] **Step 4: verifica** — stesso comando → PASS; `npm test` → PASS.
- [ ] **Step 5: commit** — `feat(costgrid): Go to first opens the card and focuses the first field to fix`.

---

## Decisioni aperte

1. **Esecuzione nativa, non subagent-driven.** Alternativa scartata: subagent-driven. Perché: i task non sono indipendenti (il 2 consuma il 1, il 2 e il 3 toccano gli stessi due file), condizione di PROCESS.md §6.1 per la nativa.
2. **Tre task invece di uno.** Alternativa scartata: un solo task per la pagina. Perché: il modulo puro e Go to first si possono respingere o approvare separatamente dal cablaggio dei segni.
3. **Il periodo della base è copiato in data (`basePeriod`).** Alternativa scartata: leggere `_cgBase` dentro il computed. Perché: `_cgBase` non è reattivo, e dopo un Save che cambia il periodo il computed resterebbe sul periodo vecchio.
4. **Il testo di `amountRuleError` copia quello del server.** Alternativa scartata: un testo del browser più corto. Perché: il test di parità confronta le stringhe, e lo stesso testo compare se il server rifiuta lo stesso valore.

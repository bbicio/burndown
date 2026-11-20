# Backlog, ciclo 5: coerenza delle tariffe e difetti di project-config — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** la tariffa e il PTC della cost grid si leggono all'uscita dal campo e un testo invalido blocca il Save; l'export dice "custom" come l'editor; la conferma di refresh dice il vero; in project-config split, indice e bilancio dicono ciò che l'utente può correggere; le date degli actual sono giorni locali; nove righe di BACKLOG si chiudono senza codice.

**Architecture:** due funzioni pure nuove in `js/lib/cg-rates.js` (stato della cella, riga del foglio Rate Card) e un blocco del Save in `js/costgrid.js`; un predicato di split in `js/lib/config-form-calc.js`; `actualDay` in `js/lib/dates.js`, letto da `js/api-sync.js`. Nessuna route, nessuna migrazione.

**Tech Stack:** Vue 3 da CDN, nessun build; vitest + jsdom (`extractBlock` di `scripts/lib/extract-source.mjs` per i metodi di pagina).

**Spec:** `docs/superpowers/specs/2026-11-20-backlog-c05-rates-project-config-design.md`
**Branch:** `backlog-c05-rates-project-config`
**Risk class:** high-risk — money e valute (input di tariffe e PTC, export delle tariffe)

**Task indipendenti:** sì, salvo il Task 2 che usa il modulo creato dal Task 1. I Task 3, 4 e 5 toccano file diversi.

## Global Constraints

- **Testi (inglese, esatti):**
  - Save bloccato nella cost grid: `` `Fix the highlighted amounts before saving: enter amounts in ${code}, e.g. ${example}.` `` con `example = moneyFormatExample(code, currencies)`.
  - Conferma di refresh (`confirmRefreshRate`), ultima frase al posto di "In the editor, a change of ratecard or a rate reset uses the new rate.": `Role rates already saved in this version keep their value. The new rate applies to roles added afterwards, to a change of ratecard and to resetting a custom rate.`
  - Bilancio del phasing: `fmt(sum) + ' of ' + fmt(total) + ' billable · ' + tail`.
  - Pallino Phasing: `The budget phasing does not add up to the billable budget`, `The hour planning does not add up to the billable hours`.
- **Lettura del denaro:** solo `readMoneyInput`/`formatMoneyInput`/`formatMoney` di `js/lib/money.js`, mai `parseFloat` su un input.
- **Cache-busting** (ogni riferimento, `grep -rn '<file>?v=' --include=*.html --include=*.js .`):
  - `js/costgrid.js` 64 → 65 (`costgrid.html`, `pipeline.html`), una volta sola, nel primo task che lo tocca (Task 1);
  - `js/pages/costgrid.js` 4 → 5, Task 1; `js/pages/pipeline.js` 1 → 2, Task 2; `js/pages/project-config.js` 4 → 5, Task 3;
  - `js/lib/config-form-calc.js` 8 → 9, Task 3; `js/lib/dates.js` 7 → 8 in tutti i riferimenti, Task 4; `js/api-sync.js` 34 → 35 in tutti i riferimenti, Task 4;
  - `js/lib/cg-rates.js` nuovo, `?v=1`, caricato da `costgrid.html` come `<script type="module">` prima di `js/pages/costgrid.js`; il Task 2 lo porta a `?v=2`.
- **CSP:** nessuno script inline, nessun `on…=`.
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Worktree:** `.env` copiato dal checkout principale, `npm ci` nella root.

## Review Focus

1. **Clic su Save con la cella ancora a fuoco e testo valido:** l'uscita dal campo avviene prima del clic, quindi il valore digitato entra nella bozza e viene salvato. Pinnato nel Task 1 (`blur` poi `saveVersion` salva il valore).
2. **Più celle invalide insieme (due tariffe, un PTC):** restano tutte segnate e il Save resta bloccato finché l'ultima non è corretta. Task 1.
3. **Una cella invalida poi svuotata:** il segno sparisce (tariffa: reset alla baseline; PTC: 0) e il Save si sblocca. Task 1.
4. **Cambio di versione con una cella invalida:** il segno non passa alla versione aperta dopo. Task 1 (gli stati per cella si azzerano dove oggi si azzera `rateFocusedRole`).
5. **Data degli actual non `YYYY-MM-DD`:** resta letta come oggi (`new Date(v)`), nessuna riga persa. Task 4.

---

### Task 1: cost grid — tariffa e PTC confermati all'uscita, Save bloccato da un testo invalido (B-201, B-218)

**Files:**
- Create: `js/lib/cg-rates.js`, `js/lib/cg-rates.test.js`
- Modify: `js/pages/costgrid.js` (`onRateFocus`/`onRateInput`/`onRateBlur`, `onPtcFocus`/`onPtcInput`/`onPtcBlur`, data, watcher), `costgrid.html` (celle tariffa e PTC, tag del modulo, `?v=`), `js/costgrid.js` (`cgSetSaveBlock`, `cgSaveVersion`), `pipeline.html` (`?v=` di `js/costgrid.js`)
- Test: `js/lib/costgrid-rate-input-guard.test.js`, `js/lib/costgrid-ptc-input-guard.test.js`, `js/lib/costgrid-save-state.test.js`

**Docs:** `docs/pages/costgrid.md` (conferma all'uscita, Save bloccato); `docs/js/lib.md` (voce `cg-rates.js`); `handbook/restricted/TEST_CASES.md` se un caso descrive la cella della tariffa o del PTC (`grep -n "rate\|PTC" handbook/restricted/TEST_CASES.md`)

**Interfaces:**
- Produces: `commitMoneyCell(text: string, code: string, currencies: Array, opts?: { stored?: number }) → { kind: 'empty' } | { kind: 'invalid' } | { kind: 'value', value: number }` e `invalidCellsMessage(count: number, code: string, currencies: Array) → string | null`, in `js/lib/cg-rates.js`, con bridge `window.commitMoneyCell`, `window.invalidCellsMessage`.
- Produces: `cgSetSaveBlock(message: string | null)` in `js/costgrid.js`; `cgSaveVersion()` con un blocco attivo risponde `{ kind: 'rule', message }` senza richiesta.

- [ ] **Step 1: test di `cg-rates.js`** — `commitMoneyCell`: `''` e `'  '` → `empty`; `'1.'` e `'abc'` in EUR → `invalid`; `'1.234,5'` in EUR (locale della fixture usata dagli altri test di `money.js`) → `value` 1234.5. `invalidCellsMessage(0, …)` → `null`; `invalidCellsMessage(2, 'EUR', currencies)` → il testo dei Global Constraints.
- [ ] **Step 2: test della pagina** (aggiorna i due guard, stile `extractBlock`):
  - `onRateInput` e `onPtcInput` non chiamano `readMoneyInput` né scrivono `role.rate`/`task.ptc`;
  - `onRateBlur`: testo valido → `role.rate` e `rateIsCustom` contro la baseline del focus; invalido → `rateInvalid[roleCode]` = testo, `role.rate` invariato; vuoto dopo una modifica → `resetRoleRate`;
  - `onPtcBlur`: valido → `task.ptc`; invalido → `ptcInvalid[taskId]` = testo; vuoto → 0;
  - le celle mostrano il testo invalido salvato quando non sono a fuoco;
  - le asserzioni sul ripristino del valore al focus ("blur restores the snapshot") vanno tolte.
- [ ] **Step 3: test del Save** in `costgrid-save-state.test.js`: con `cgSetSaveBlock('m')` `cgSaveVersion()` risolve `{ kind: 'rule', message: 'm' }`, non chiama `_cgSaveVersion` e lo stato è `failed` con `m`; dopo `cgSetSaveBlock(null)` lo stato torna `dirty`/`saved` e `cgSaveVersion()` salva; `cgConfirmSaveFirst` con un blocco non chiama `proceed`.
- [ ] **Step 4: verifica che falliscano** — `npx vitest run js/lib/cg-rates.test.js js/lib/costgrid-rate-input-guard.test.js js/lib/costgrid-ptc-input-guard.test.js js/lib/costgrid-save-state.test.js` → FAIL.
- [ ] **Step 5: implementazione.**
  - `rateInvalid` e `ptcInvalid` diventano oggetti per chiave (`roleCode`, `taskId`), azzerati dove oggi si azzera `rateFocusedRole`/`ptcFocusedTask` all'apertura di una versione.
  - Un watcher (deep) su `rateInvalid`/`ptcInvalid` chiama `cgSetSaveBlock(invalidCellsMessage(n, draft.currency || 'EUR', currencies))`.
  - In `js/costgrid.js` lo stato `failed` creato dal blocco porta `blocked: true`; `cgSetSaveBlock(null)` lo sostituisce con `cgRefreshSaveState()`.
- [ ] **Step 6: verifica** — stesso comando → PASS; poi `npm test` → PASS.
- [ ] **Step 7: commit** — `feat(costgrid): rate and PTC cells commit on blur, invalid text blocks Save (B-201, B-218)`.

### Task 2: export Rate Card e testo della conferma di refresh (B-228, B-227)

**Files:**
- Modify: `js/lib/cg-rates.js` (`rateCardRow`), `js/costgrid.js` (foglio Rate Card di `cgExportXls`), `js/pages/pipeline.js` (`confirmRefreshRate`), `pipeline.html` (`?v=` di `js/pages/pipeline.js`), `costgrid.html` (`?v=` di `cg-rates.js`)
- Test: `js/lib/cg-rates.test.js`, `js/lib/costgrid-guard.test.js` o un nuovo `js/lib/costgrid-rate-card-export.test.js`

**Docs:** `docs/pages/costgrid.md` (colonne del foglio Rate Card); `docs/pages/pipeline.md` (testo della conferma); `docs/js/lib.md` (`rateCardRow`)

**Interfaces:**
- Consumes: `js/lib/cg-rates.js` del Task 1.
- Produces: `rateCardRow(role: { roleCode, roleLabel, rate, rateIsCustom }, baseline: number | null) → { cells: [code, label, defaultRate | '—', rate, '✎ custom' | ''], isCustom: boolean }`.

- [ ] **Step 1: test** — `rateCardRow` con `rateIsCustom: true` e `rate` uguale alla baseline → `'✎ custom'`; con `rateIsCustom: false` e `rate` diverso dalla baseline → `''`; `baseline: null` → `'—'` nella terza cella. Guard sul sorgente: `cgExportXls` chiama `rateCardRow` con la baseline di `resolveRoleRate` (gli stessi argomenti di `cgSyncRoleRatesToBaseline`) e non contiene più `r.rate !== globalRate`. Guard su `js/pages/pipeline.js`: contiene la frase dei Global Constraints e non contiene più `a rate reset uses the new rate`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/cg-rates.test.js <test del guard>` → FAIL.
- [ ] **Step 3: implementazione** — `rateCardRow` in `cg-rates.js`; `cgExportXls` calcola la baseline per ruolo con `resolveRoleRate` nella valuta e al cambio della versione, e scrive `rateCardRow(...).cells`, con lo stile delle celle custom letto da `isCustom`; sostituzione del testo in `confirmRefreshRate`.
- [ ] **Step 4: verifica** — stesso comando → PASS; `npm test` → PASS.
- [ ] **Step 5: commit** — `fix(costgrid): Rate Card export reads rateIsCustom and the version baseline; refresh-rate text (B-228, B-227)`.

### Task 3: project-config — split, indice, bilancio fatturabile (B-240, B-241, B-244)

**Files:**
- Modify: `js/lib/config-form-calc.js` (`splitNeedsFix`), `js/pages/project-config.js` (`splitWarning`, `sectionIssues`, `spreadAllTasks`, `phasingStatus`, `scrollToSection`, `observeSections`), `project-config.html` (`?v=`)
- Test: `js/lib/config-form-calc.test.js`, `js/lib/project-config-layout-guard.test.js`

**Docs:** `docs/pages/project-config.md` (avviso di split, indice, bilancio); `docs/js/lib.md` (`splitNeedsFix`)

**Interfaces:**
- Produces: `splitNeedsFix(task: { completed, monthlyDistribution }, months: string[]) → boolean` = `months.length > 1 && !task.completed && !splitState(task.monthlyDistribution, months).valid`, con bridge `window.splitNeedsFix`.

- [ ] **Step 1: test** — `splitNeedsFix`: un mese con split nullo → false; completato con split invalido → false; due mesi con split 50/40 → true; due mesi 50/50 → false. Guard: `splitWarning`, `sectionIssues` e `spreadAllTasks` chiamano `splitNeedsFix` e nessuno ripete `!window.splitState(` per decidere; `phasingStatus` contiene `' billable · '`; i due messaggi del pallino Phasing sono quelli dei Global Constraints; `observeSections` non scrive `activeSection` mentre il blocco del clic è attivo, e `scrollToSection` lo rilascia su `scrollend` o dopo un timeout.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/config-form-calc.test.js js/lib/project-config-layout-guard.test.js` → FAIL.
- [ ] **Step 3: implementazione** — `splitNeedsFix` in `config-form-calc.js`; i tre punti lo usano. B-241: `scrollToSection` imposta un blocco (`this._sectionClickLock`) rilasciato da un listener `scrollend` una tantum su `window` o da un timeout di 1000 ms, il primo dei due; l'observer non scrive `activeSection` finché il blocco è attivo. B-244: i testi.
- [ ] **Step 4: verifica** — stesso comando → PASS; `npm test` → PASS.
- [ ] **Step 5: commit** — `fix(project-config): split warning counts fixable tasks, section click lock, billable balance (B-240, B-241, B-244)`.

### Task 4: date degli actual come giorni locali (B-083)

**Files:**
- Modify: `js/lib/dates.js` (`actualDay`), `js/api-sync.js` (`refreshTimesheetDataFromApi`), `program.html` (aggiunge `js/lib/dates.js?v=8` prima di `js/api-sync.js`), ogni riferimento a `js/lib/dates.js` e `js/api-sync.js` (`?v=`), `js/lib/dates-guard.test.js` (la sua costante `js/lib/dates.js?v=7` e il nuovo controllo)
- Test: `js/lib/dates.test.js`, `js/lib/dates-guard.test.js`

**Docs:** `docs/js/lib.md` (`actualDay`); `docs/js/api-sync.md` (date degli actual lette come giorni locali)

**Interfaces:**
- Produces: `actualDay(v: string) → Date | null`: `YYYY-MM-DD` → `new Date(y, m - 1, d)`; un altro valore non vuoto → `new Date(v)`; vuoto → `null`. Bridge `window.actualDay`.

- [ ] **Step 1: test** — in `dates.test.js`: `actualDay('2026-07-15')` ha `getFullYear/getMonth/getDate` = 2026/6/15 e ora locale 0; `actualDay('')` → `null`. Il caso dei fusi: un test che gira con `process.env.TZ = 'Europe/Rome'` e uno con `'America/New_York'` (il setup del file o `vi.stubEnv`, impostato prima di creare le date) verifica che `actualDay('2026-07-15') <= new Date(2026, 6, 15, 0, 30)`. In `dates-guard.test.js`: ogni pagina che carica `js/api-sync.js` carica anche `js/lib/dates.js`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/dates.test.js js/lib/dates-guard.test.js` → FAIL.
- [ ] **Step 3: implementazione** — `actualDay` in `dates.js`; `refreshTimesheetDataFromApi` usa `window.actualDay(r.date)` (dentro la funzione, già dopo `DOMContentLoaded`); `program.html` carica `dates.js`; bump dei `?v=`.
- [ ] **Step 4: verifica** — stesso comando → PASS; `npm test` → PASS.
- [ ] **Step 5: commit** — `fix(reporting): actual dates are local calendar days (B-083)`.

### Task 5: righe chiuse senza codice

**Files:**
- Modify: `docs/BACKLOG.md`

**Docs:** `docs/BACKLOG.md`

- [ ] **Step 1:** per ognuna delle nove righe della Spec §5 (B-163, B-232, B-233, B-234, B-238, B-225, B-220, B-230, B-202) `State` = `closed 2026-11-20 (backlog-c05, no code)` e `Verified how` con il comando eseguito e il suo esito, rieseguito al momento:
  - B-163/B-232/B-233/B-234: `grep -n "_generateProject\|_addTasksToProject" js/costgrid.js js/api-sync.js`;
  - B-238: `ls js/lib/project-push-result.js` → assente;
  - B-225: `grep -n "onServerRate\|onPatched" js/costgrid.js js/api-sync.js` → nessuna riga;
  - B-220: `grep -n 'v-if="!isViewer"' project-config.html` → Save e Discard nascosti al viewer;
  - B-230: la query di Spec §1 su `task_roles` (0 righe), eseguita in sola lettura con `docker exec pdash-db psql -U pdash -d pdash -At -c "…"`;
  - B-202: `grep -n "dropRateInvalid(" js/pages/project-config.js` → solo le due cancellazioni.
- [ ] **Step 2: verifica** — `npx vitest run scripts/doc-paths-guard.test.js scripts/claude-md-guard.test.js` → PASS.
- [ ] **Step 3: commit** — `docs(backlog): close nine rows superseded or unreachable (backlog-c05)`.

---

## Decisioni aperte

1. **Classe di rischio `high-risk`, non `standard` come nella Spec.** Alternativa scartata: `standard`. Perché: PROCESS.md §6.1b mette in `high-risk` money e valute, e il ciclo cambia la lettura di tariffe e PTC.
2. **Le nuove funzioni pure in un modulo nuovo `js/lib/cg-rates.js`.** Alternativa scartata: aggiungerle a `costgrid-calc.js`. Perché: `costgrid-calc.js` è importato da `master-clients.js` e `master-roles.js` con `?v=`, e il bump si propagherebbe a due pagine fuori dal ciclo.
3. **`actualDay` in `js/lib/dates.js` e `dates.js` caricato anche da `program.html`.** Alternativa scartata: metterla in `portfolio-calc.js`. Perché: `planning.html` e `project-config.html` caricano `api-sync.js` ma non `portfolio-calc.js`.
4. **Il blocco del clic sull'indice si rilascia con `scrollend` o dopo 1000 ms.** Alternativa scartata: solo il timeout. Perché: `scrollend` chiude il blocco quando lo scroll finisce davvero; il timeout copre i browser che non lo emettono.

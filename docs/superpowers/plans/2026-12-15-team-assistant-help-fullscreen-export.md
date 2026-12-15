# Team assistant: aiuto, schermo intero ed export Excel — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il pannello Team assistant di `planning.html` ha un popover di aiuto, un toggle a schermo intero (conversazione a sinistra, tabelle a destra) e un pulsante che scarica le tre tabelle in un `.xlsx`.

**Architecture:**
- Il contenuto di conversazione del pannello si raccoglie in un wrapper `.ta-convo`; l'elemento esistente `.ta-tables`, che contiene già riga d'errore e tabelle, è la colonna destra. La classe `ta-full` sul pannello trasforma il flex a colonna in una griglia a due colonne.
- Testo dell'aiuto, vincoli leggibili, righe dei fogli e nome del file sono funzioni pure in `js/lib/team-assistant-ui.js`; la pagina le usa e scrive il file con ExcelJS, già caricato.

**Tech Stack:** Vue 3 da CDN, nessun build; ExcelJS 4.4.0 (CDN); vitest + jsdom (`extractBlock` di `scripts/lib/extract-source.mjs` per i metodi di pagina).

**Spec:** `docs/superpowers/specs/2026-12-15-team-assistant-help-fullscreen-export-design.md`
**Branch:** `team-assistant-help-fullscreen-export`
**Risk class:** standard — tocca un modulo `js/lib/` (`team-assistant-ui.js`, caricato solo da `planning.html`), nessuna categoria high-risk, nessuna route

**Task indipendenti:** no. I Task 3-5 toccano gli stessi file (`planning.html`, `js/pages/planning.js`, `css/planning.css`); il Task 5 consuma gli helper del Task 2; il Task 4 consuma il wrapper del Task 1.

## Global Constraints

- **Testi (inglese, esatti):**
  - aiuto: titolo `How the Team assistant works`; paragrafi `How it works`, `Best team`, `Alternative team`, `Available team` con il testo della Spec §4, parola per parola;
  - `aria-label` di ⓘ: `How the Team assistant works`;
  - toggle: `Expand to full screen` / `Exit full screen`;
  - download: testo `Download XLSX`, `aria-label` `Download the team tables as XLSX`;
  - colonna destra vuota: `The best, alternative and available teams appear here. Pick a project, then press Calculate team or ask in the chat.`
- **Fogli:** `Summary`, `Best`, `Alternative`, `Available`, in quest'ordine. Righe del Summary: `Project`, `Generated`, `Constraints` (una riga per voce di `describeParams`).
- **Colonne (12, in quest'ordine):** `Resource`, `Role`, `Score`, `h on role`, `Tags`, `Similar projects`, `Similar tasks`, `Topics`, `Free h/wk`, `Current load`, `h on project`, `Rationale`. Numeri: Score (una cifra decimale), h on role, Current load, h on project (interi). Il resto: le stringhe di `rowView`.
- **Nome del file:** `team_<project>_<YYYY-MM-DD>.xlsx` (regola nella Spec §6).
- **Celle:** solo stringhe, numeri o `null`; mai oggetti (`{ formula }`, `{ richText }`).
- **Stile Excel:** intestazione e righe titolo in grassetto; sfondo dell'intestazione ARGB `FFD8DFF7` (quello di intestazione di `buildStyledExcelExport`); Rationale con `wrapText`.
- **Breakpoint:** solo `isPhone` (sotto 768px); `ta-full` vale `taFull && !isPhone`. Nessuna chiave `localStorage`.
- **Versioni:** `css/planning.css` 2 → 3 (Task 1), `js/lib/team-assistant-ui.js` 3 → 4 (Task 2), `js/pages/planning.js` 1 → 2 (Task 3); ogni riferimento aggiornato, test che li fissano compresi (`js/lib/content-surface-guard.test.js` fissa `css/planning.css?v=2`).
- **Colori:** solo token in `css/planning.css` (`content-surface-guard` lo verifica).
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:** worktree con `git worktree add .claude/worktrees/team-assistant-help-fullscreen-export -b team-assistant-help-fullscreen-export`, poi `npm ci` e copia di `.env` (PROCESS.md §6.1b, §6.2). Durante i task si lanciano solo i file di test toccati.

## Review Focus

1. **Esc con popover aperto e schermo intero attivo:** il primo Esc chiude solo il popover, il secondo il pannello; lo schermo intero resta scelto. Task 3 (test di `onDocKeydown`).
2. **Etichetta di progetto con trattini lunghi, accenti, barre** (`DEMO Valmora – HCP Portal Phase 2`): nome del file solo con lettere, cifre, `-` e `_`. Task 2.
3. **Sezioni vuote e tabella senza sezioni** (alternative spente: `includeAlternatives: false`): il foglio porta la nota o una riga `Nobody.`, nessuna eccezione. Task 2.
4. **Nomi che iniziano con `=`, `+`, `-`, `@`:** restano stringhe nelle celle. Task 2 (helper) e Task 5 (celle scritte).
5. **Restringere sotto 768px con lo schermo intero attivo:** layout del telefono, nessun residuo di griglia; allargando torna la griglia. Task 4 (classe calcolata e regole CSS fuori dal media query del telefono).

---

### Task 1: characterization test e wrapper `.ta-convo`

**Files:**
- Create: `js/lib/team-assistant-panel.test.js`
- Modify: `planning.html` (pannello `#teamAssistantPanel`; `css/planning.css?v=2` → `?v=3`), `css/planning.css` (regole `.ta-convo`), `js/lib/content-surface-guard.test.js` (pin di `planning.css?v=3`)

**Docs:** none — riorganizzazione del markup senza cambiamento visibile; i documenti cambiano con i Task 3-5.

**Interfaces:**
- Produces: elemento `<div class="ta-convo">` che racchiude `.ta-setup`, `.ta-chat`, `.ta-composer`; `.ta-tables` resta fratello dopo di esso. Funzione di test `panelHtml()` (la porzione di `planning.html` da `<div id="teamAssistantPanel"` al `</div>` che chiude il pannello) riusata dai Task 3-5 nello stesso file.

- [ ] **Step 1: characterization test** in `js/lib/team-assistant-panel.test.js`, sul pannello di oggi:
  - gli indici di `class="ta-header"`, `class="ta-setup"`, `class="ta-chat"`, `class="ta-composer"`, `class="ta-tables"` dentro `panelHtml()` sono crescenti;
  - c'è il pulsante `aria-label="Close Team assistant"` e la select `ref="taSelect"`;
  - in `css/planning.css`, `.ta-chat` ha `max-height: 34vh` e `.ta-tables` ha `flex: 1` e `overflow: auto`.
- [ ] **Step 2: verifica che passi sul codice attuale** — `npx vitest run js/lib/team-assistant-panel.test.js` → PASS.
- [ ] **Step 3: test del wrapper** (nello stesso file): dentro `panelHtml()` `class="ta-convo"` viene prima di `class="ta-setup"`, e `class="ta-tables"` viene dopo la chiusura di `.ta-convo` (il `.ta-composer` è dentro). Esegui → FAIL.
- [ ] **Step 4: implementazione** — in `planning.html` avvolgi `.ta-setup`, `.ta-chat` e `.ta-composer` in `<div class="ta-convo">`; in `css/planning.css` `.ta-convo { display: flex; flex-direction: column; flex-shrink: 0; min-height: 0; }`, nessun'altra regola cambiata; bump `css/planning.css?v=3` in `planning.html` e nel pin di `content-surface-guard.test.js`.
- [ ] **Step 5: verifica** — `npx vitest run js/lib/team-assistant-panel.test.js js/lib/content-surface-guard.test.js js/lib/foundations-guard.test.js` → PASS.
- [ ] **Step 6: commit** — `refactor(planning): group the Team assistant conversation in .ta-convo`.

---

### Task 2: helper puri di aiuto ed export

**Files:**
- Modify: `js/lib/team-assistant-ui.js`, `planning.html` (`team-assistant-ui.js?v=3` → `?v=4`)
- Test: `js/lib/team-assistant-ui.test.js`

**Docs:** `docs/js/lib.md` (voce `team-assistant-ui.js`: i quattro nuovi export e il `?v=4`).

**Interfaces:**
- Produces (export e `window.` bridge):
  - `TEAM_ASSISTANT_HELP: { title: string, items: Array<{ term: string, text: string }> }` — quattro voci, termini `How it works`, `Best team`, `Alternative team`, `Available team`;
  - `TEAM_SHEET_COLUMNS: string[]` — le 12 intestazioni;
  - `describeParams(params: object | null | undefined) → string[]`;
  - `teamSheetRows(sections: Array<{ role: string, rows: object[], note?: string }> | null | undefined) → Array<{ kind: 'role' | 'header' | 'row' | 'note', values: Array<string | number | null> }>`;
  - `teamExportFilename(projectLabel: string, ymd: string) → string`.

- [ ] **Step 1: test** in `js/lib/team-assistant-ui.test.js`:
  - `TEAM_ASSISTANT_HELP`: titolo e i quattro termini nell'ordine; il testo di `Alternative team` contiene `at least 30`, quello di `How it works` `a 32 h week`; i numeri coincidono con `MIN_ALT_SCORE` letto (regex `MIN_ALT_SCORE = (\d+)`) da `api/src/lib/team-scoring.js` e con `WEEKLY_TARGET_HOURS` da `api/src/lib/team-load.js`;
  - `describeParams(undefined)` e `describeParams({})` → `['None']`;
  - `describeParams({ roles: ['DEV', 'QA'], excludeResources: ['Sara Conti'], requireTags: [{ list: 'Market', value: 'Italy' }], preferTags: [{ list: 'Brand', value: 'X' }], minFreeHoursPerWeek: 10, topN: 5, window: { from: '2027-01-01', to: '2027-03-31' }, includeAlternatives: false })` → `['Roles: DEV, QA', 'Excluded: Sara Conti', 'Required tags: Market: Italy', 'Preferred tags: Brand: X', 'Min free hours per week: 10', 'Rows per role: 5', 'Window: 2027-01-01 – 2027-03-31', 'Alternatives: off']`; `includeAlternatives: true` o assente non produce righe;
  - `teamSheetRows` con una sezione di una riga (la `row` di `rowView` già nel file, più `freeAvg: 12.4, freeMin: 8, currentLoad: 20.6, hoursOnProject: 3`): `[{ kind: 'role', values: ['DEV'] }, { kind: 'header', values: TEAM_SHEET_COLUMNS }, { kind: 'row', values: [...] }]`, dove Score è il numero `81.3`, h on role `142`, Current load `21`, h on project `3`, `Free h/wk` la stringa `'12 avg / 8 min'`, le altre colonne le stringhe di `rowView`;
  - sezione vuota con nota → `role` seguito da `{ kind: 'note', values: [<nota>] }`; senza nota → `['Nobody.']`; `teamSheetRows(null)` e `teamSheetRows([])` → `[]` (Review Focus 3);
  - un `name` `'=HYPERLINK("x")'` e un progetto `'+cmd'` escono come stringhe identiche; ogni valore di ogni riga è `string`, `number` o `null` (Review Focus 4);
  - `teamExportFilename('DEMO Valmora – HCP Portal Phase 2', '2026-12-15')` → `team_DEMO-Valmora-HCP-Portal-Phase-2_2026-12-15.xlsx`; un'etichetta di 100 lettere è troncata a 60; `teamExportFilename('///', '2026-12-15')` → `team_project_2026-12-15.xlsx` (Review Focus 2).
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/team-assistant-ui.test.js` → FAIL (export mancanti).
- [ ] **Step 3: implementazione** dei cinque export in `js/lib/team-assistant-ui.js`, con le righe `window.<nome> = <nome>`; `teamSheetRows` usa `rowView` per le colonne di testo e i campi grezzi della riga per i numeri (`Number(row.score.toFixed(1))`, `Math.round(...)`, `null` se il campo manca); bump `team-assistant-ui.js?v=4` in `planning.html`.
- [ ] **Step 4: verifica** — `npx vitest run js/lib/team-assistant-ui.test.js` → PASS.
- [ ] **Step 5: commit** — `feat(planning): Team assistant help text and xlsx row helpers` (con `docs/js/lib.md`).

---

### Task 3: header, popover di aiuto ed Esc

**Files:**
- Modify: `planning.html` (header del pannello; `js/pages/planning.js?v=1` → `?v=2`), `js/pages/planning.js` (dato `taHelpOpen`, metodo `teamHelp()` o computed equivalente, `onDocClick`, `onDocKeydown`), `css/planning.css` (`.ta-header-actions`, `.ta-help`)
- Test: `js/lib/team-assistant-panel.test.js`

**Docs:** `docs/pages/planning.md` (sezione Team assistant: header e aiuto); `handbook/public/manual.md` §Team assistant (l'icona di aiuto); `handbook/restricted/TEST_CASES.md` (nuovo caso **PL-59** aiuto ed Esc).

**Interfaces:**
- Consumes: `TEAM_ASSISTANT_HELP` (Task 2), `panelHtml()` (Task 1).
- Produces: dato `taHelpOpen: boolean`; ref `taHelpBtn` (pulsante ⓘ) e `taHelpBox` (contenitore di pulsante e popover); contenitore `.ta-header-actions` a destra dell'header, dove i Task 4 e 5 aggiungono i loro pulsanti prima del pulsante di chiusura.

- [ ] **Step 1: test** in `js/lib/team-assistant-panel.test.js`:
  - markup: nell'header, dopo il titolo, un `<button ... ref="taHelpBtn" ... aria-label="How the Team assistant works" :aria-expanded=...>` con `<ph-icon name="info"`; un popover `.pl-popover` con `role="dialog"` reso con `v-if="taHelpOpen"`, che mostra `TEAM_ASSISTANT_HELP` (titolo e `v-for` sulle voci); `.ta-header-actions` contiene il pulsante di chiusura;
  - `onDocKeydown` (estratto con `extractBlock` da `js/pages/planning.js`, eseguito con un `this` finto): con `taOpen: true, taHelpOpen: true` un Esc mette `taHelpOpen` a `false`, lascia `taOpen` a `true` e chiama `focus()` su `$refs.taHelpBtn`; un secondo Esc mette `taOpen` a `false`; con `taFull: true` il secondo Esc lascia `taFull` a `true` (Review Focus 1);
  - `onDocClick`: un click con `target` fuori da `$refs.taHelpBox` chiude l'aiuto; dentro no.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/team-assistant-panel.test.js` → FAIL.
- [ ] **Step 3: implementazione** — header come Spec §3 (il titolo resta `<h2 id="taTitle">`, ⓘ nel suo contenitore `ref="taHelpBox"` con `position: relative` accanto al titolo, il popover riusa `.pl-popover`); `taHelpOpen` nei dati, chiuso solo da click fuori, ⓘ ed Esc (`taNewChat` non lo tocca); in `onDocKeydown` il ramo Esc controlla `taHelpOpen` per primo e fa `return` dopo averlo chiuso; il testo arriva da `window.TEAM_ASSISTANT_HELP` letto in un computed (dopo `DOMContentLoaded`, come le altre bridge); bump `js/pages/planning.js?v=2`.
- [ ] **Step 4: verifica** — `npx vitest run js/lib/team-assistant-panel.test.js js/lib/content-surface-guard.test.js` → PASS.
- [ ] **Step 5: commit** — `feat(planning): Team assistant help popover` (con i tre documenti).

---

### Task 4: schermo intero

**Files:**
- Modify: `planning.html` (toggle in `.ta-header-actions`, classe sul pannello, testo vuoto in `.ta-tables`), `js/pages/planning.js` (dato `taFull`), `css/planning.css` (regole `#teamAssistantPanel.ta-full`)
- Test: `js/lib/team-assistant-panel.test.js`

**Docs:** `docs/pages/planning.md` (schermo intero); `handbook/public/manual.md` §Team assistant; `handbook/restricted/TEST_CASES.md` (nuovo caso **PL-60** schermo intero, comprese la chiusura/riapertura e il passaggio sotto 768px).

**Interfaces:**
- Consumes: `.ta-convo` (Task 1), `.ta-header-actions` (Task 3).
- Produces: dato `taFull: boolean` (iniziale `false`); classe `ta-full` su `#teamAssistantPanel` quando `taFull && !isPhone`.

- [ ] **Step 1: test** in `js/lib/team-assistant-panel.test.js`:
  - markup: il pannello ha `:class` con `'ta-full': taFull && !isPhone`; in `.ta-header-actions` un pulsante `v-if="!isPhone"` con `:aria-pressed`, `:aria-label` che alterna `Exit full screen` / `Expand to full screen`, icone `minimize` / `maximize`, `@click="taFull = !taFull"`, prima del pulsante di chiusura; in `.ta-tables` il testo vuoto con `v-if` che contiene `taFull` e `!taTables`;
  - CSS (fuori da ogni `@media`): `#teamAssistantPanel.ta-full` con `display: grid`, `grid-template-columns: minmax(320px, 34%) 1fr`, `grid-template-rows: auto 1fr`, `width: 100vw`; `#teamAssistantPanel.ta-full.open` con `right: 0`; `.ta-full .ta-header` con `grid-column: 1 / -1`; `.ta-full .ta-chat` con `max-height: none` e `flex: 1`; `.ta-full .ta-convo` e `.ta-full .ta-tables` con `min-height: 0` e `overflow` che permette lo scorrimento;
  - il characterization test del Task 1 resta verde (drawer invariato).
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/team-assistant-panel.test.js` → FAIL.
- [ ] **Step 3: implementazione** secondo la Spec §5; il pannello chiuso a schermo intero sta fuori schermo con `right: -100vw` (la regola `.ta-full` dichiara anche quella); la chat a sinistra scorre e il composer resta in fondo a `.ta-convo`.
- [ ] **Step 4: verifica** — `npx vitest run js/lib/team-assistant-panel.test.js js/lib/content-surface-guard.test.js` → PASS.
- [ ] **Step 5: commit** — `feat(planning): Team assistant full-screen layout` (con i tre documenti).

---

### Task 5: download XLSX

**Files:**
- Modify: `planning.html` (pulsante in `.ta-header-actions`), `js/pages/planning.js` (metodo `taExport()`)
- Test: `js/lib/team-assistant-panel.test.js`

**Docs:** `docs/pages/planning.md` (export); `handbook/public/manual.md` §Team assistant; `handbook/restricted/TEST_CASES.md` (nuovo caso **PL-61** download, compreso un nome che inizia con `=`).

**Interfaces:**
- Consumes: `describeParams`, `teamSheetRows`, `teamExportFilename`, `TEAM_SHEET_COLUMNS` via `window.` (Task 2); `taTables`, `taParams`, `taProjectId`, `taProjectOptions`, `localYmd` (esistenti).
- Produces: `taExport() → Promise<void>`.

- [ ] **Step 1: test** in `js/lib/team-assistant-panel.test.js`:
  - markup: pulsante con icona `download`, testo `Download XLSX`, `aria-label="Download the team tables as XLSX"`, `:disabled="!taTables"`, `@click="taExport"`, in `.ta-header-actions` prima del toggle;
  - `taExport` (estratto con `extractBlock`, `ExcelJS` finto che registra `addWorksheet(name)` e `addRow(values)`, `window.*` degli helper presi dal modulo reale, download finto): i fogli sono `['Summary', 'Best', 'Alternative', 'Available']`; il Summary ha `['Project', <etichetta>]`, `['Generated', <testo>]` e una riga per voce di `describeParams`; ogni riga dei fogli tabella è `values` di `teamSheetRows` della tabella corrispondente; ogni valore passato ad `addRow` è `string`, `number` o `null` (Review Focus 4); il nome scaricato è quello di `teamExportFilename`;
  - con `taTables: null` `taExport()` non chiama `addWorksheet`.
- [ ] **Step 2: verifica che falliscano** — `npx vitest run js/lib/team-assistant-panel.test.js` → FAIL.
- [ ] **Step 3: implementazione** di `taExport()`: workbook ExcelJS, fogli e righe come sopra, stile dei Global Constraints (grassetto su `role` e `header`, sfondo `FFD8DFF7` sull'intestazione, larghezze fisse, `wrapText` su Rationale), download come in `buildStyledExcelExport` (Blob, link temporaneo, `revokeObjectURL`).
- [ ] **Step 4: verifica** — `npx vitest run js/lib/team-assistant-panel.test.js js/lib/content-surface-guard.test.js` → PASS.
- [ ] **Step 5: commit** — `feat(planning): download the Team assistant tables as xlsx` (con i tre documenti).

---

### Task 6: verifica visiva

**Files:** nessun file del repo; PNG in una cartella fuori dal commit (`shots/`, ignorata).

**Docs:** none — verifica, nessun cambiamento.

- [ ] **Step 1:** dal worktree, `scripts/test-branch.sh up` (lo stack di branch ripristina il dump di main, con i dati DEMO).
- [ ] **Step 2:** `node scripts/shoot.mjs --base http://localhost:8081 --url /planning.html --out shots/ta --widths 1440,1024,768,390 --settle 3000` con `--eval` che apre il pannello, seleziona `DEMO Valmora HCP Portal – Phase 2 Enhancements`, preme Calculate team e attende `.ta-table` (o `.ta-pcard` a 390). Stati, uno scatto ciascuno: drawer con tabelle; popover di aiuto aperto; schermo intero senza tabelle (1440); schermo intero con tabelle e due messaggi inseriti nel dato `taMessages` (1440, 1024, 768); telefono con tabelle (390). Opzioni e credenziali: `docs/scripts/shoot.md`.
- [ ] **Step 3:** rileggi ogni PNG con `Read` e confronta con la Spec §3-§5; presenta gli scostamenti uno per uno con proposta fix-ora / accetta-e-registra (PROCESS.md §6.6.5). Un difetto piccolo si corregge qui con il suo test mirato e un commit.
- [ ] **Step 4:** lo stack di branch resta acceso per il Gate 2 di `/finish-cycle`.

---

## Decisioni aperte

1. **Esecuzione nativa, non subagent-driven.** Alternativa scartata: subagent-driven. Perché: quattro file di produzione, nessuna migrazione né API, task sequenziali sugli stessi file — ciclo piccolo per PROCESS.md §6.1.
2. **`.ta-tables` esistente come colonna destra, un solo wrapper nuovo `.ta-convo`.** Alternativa scartata: un secondo wrapper `.ta-results`, come dice la Spec §2. Perché: `.ta-tables` contiene già riga d'errore e tabelle; un altro elemento non aggiungerebbe nulla.
3. **Il testo di attesa della colonna destra solo a schermo intero.** Alternativa scartata: mostrarlo anche nel drawer. Perché: la Spec lo prevede per lo schermo intero, e il drawer resta com'è oggi.
4. **La verifica visiva automatica è un task del Piano.** Alternativa scartata: lasciarla al solo Gate 2. Perché: la Spec §7 la decide in `/brainstorming`, condizione di PROCESS.md §6.3.
5. **I test di pagina vivono in un file nuovo, `js/lib/team-assistant-panel.test.js`.** Alternativa scartata: aggiungerli a `content-surface-guard.test.js`. Perché: quel file copre il redesign della pagina; il pannello ha ora abbastanza casi per un file suo.

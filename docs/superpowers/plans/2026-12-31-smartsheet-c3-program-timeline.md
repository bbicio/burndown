# Smartsheet, ciclo 3: la Timeline di programma con le date di Smartsheet — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nella Timeline di `program.html` i progetti collegati a Smartsheet mostrano le date, le fasi e le milestone dell'ultima lettura salvata (C2), con il riempimento del consumo; gli altri restano sulle date PDash con un'etichetta che dice perché.

**Architecture:**
- Un modulo puro nuovo, `js/lib/program-timeline.js`: fonte di ogni riga, asse unito, barre con fasi e rombi, età della lettura. Riusa `programRange`/`timelineBars` di `js/lib/program-calc.js` e `scheduleRange`/`hasDatedRows`/`barTip` di `js/lib/schedule-view.js` con import ES, senza modificarli.
- `js/pages/program.js` chiede le letture con la rotta esistente `GET /api/projects/:id/smartsheet/schedule` alla prima apertura della vista Timeline; `program.html` e `css/portfolio.css` disegnano righe, fasi, rombi, etichette e il tooltip HTML.
- Nessun file sotto `api/`, nessuna migrazione.

**Tech Stack:** Vue 3 da CDN, ES module in `js/lib/`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-31-smartsheet-c3-program-timeline-design.md`
**Branch:** `smartsheet-c3-program-timeline`
**Risk class:** high-risk — `css/portfolio.css` è un file condiviso caricato da due pagine (`portfolio.html`, `program.html`)

**Task indipendenti:** no. Il Task 2 usa le funzioni del Task 1.

**Simboli rimossi o rinominati:** nessuno.

**Tavole:** nessuna. La Timeline resta quella di `program.html` (righe 224-252); il tooltip segue `.pr-sched-tip` della card Schedule (`portfolio.html` righe 620-626, `css/portfolio.css` righe 826-833).

## Global Constraints

- **Nessuna richiesta a Smartsheet e nessuna scrittura:** solo `window.apiFetch('/projects/<id>/smartsheet/schedule', { background: true })`, una per progetto del programma, alla prima volta che `layout` diventa `'timeline'`. Mai `apiSave`, mai `/refresh`.
- **Contratto letto** (risposta della rotta, invariato da C2): `{ configured, linked, sheetName, permalink, origin, serviceAccount, hasBaseline, reading }`; `reading` null o `{ readAt, readBy, broken, brokenAt, truncated, rows }`; riga `{ id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order, base }`, date `YYYY-MM-DD`.
- **Etichette esatte (inglese), sotto il nome del progetto:**
  - lettura utilizzabile: `Smartsheet · read <età>`, più ` · partial` se `truncated`;
  - `Smartsheet · not read yet` · `Smartsheet · link broken` · `Smartsheet · no dates in the sheet` · `Smartsheet · not available` · `not connected`;
  - nessuna etichetta: risposta non ancora arrivata, oppure non collegato con `configured: false`.
- **Età:** giorni interi trascorsi da `readAt` (`Math.floor((now - readAt) / 86400000)`): 0 → `today`, 1 → `yesterday`, 2-29 → `<N> days ago`, da 30 → `<floor(N/30)> month ago` / `months ago`.
- **Posizione al giorno sull'asse a mesi uguali:** un giorno `YYYY-MM-DD` sta a `(indiceMese + (giorno − 1) / giorniDelMese) / mesi × 100` (bordo sinistro); la fine di una riga usa `giorno / giorniDelMese` (bordo destro, giorno incluso). Aritmetica su `Date.UTC`, mai `new Date('YYYY-MM-DD')` locale.
- **Fasi:** righe `level === 0` con inizio e fine; separatori a ogni inizio di fase strettamente dentro la barra, fasi ordinate per inizio.
- **Milestone:** righe con `milestone: true` e una data (`start` o `finish`); un rombo alla data.
- **Tooltip:** dati da `barTip(row, fmtDay)` di `js/lib/schedule-view.js` per fasi e milestone; un solo elemento tooltip per la Timeline, classi `.pr-sched-tip*` già esistenti; testo sempre con `{{ }}`, mai `v-html`.
- **Legenda:** ai tre elementi attuali si aggiungono `Phase` e `Milestone`.
- **Il resto della pagina non cambia:** `rangeData`, burndown, List, KPI, `metaLine`.
- **Cache-busting:** `js/pages/program.js` `?v=2` → `?v=3`; `css/portfolio.css` `?v=10` → `?v=11` in `portfolio.html` e `program.html` e nelle guardie che lo fissano (`grep -rln 'portfolio.css?v=10' js/lib scripts`); `js/lib/program-timeline.js?v=1` e `js/lib/schedule-view.js?v=1` caricati da `program.html` prima di `js/pages/program.js`.

## Review Focus

1. **Fuso orario:** una data `2027-03-01` letta come mezzanotte locale scivola al 28 febbraio a Roma; posizioni ed età vanno calcolate in UTC dal testo ISO.
2. **Fasi disordinate, sovrapposte o senza date:** il foglio non garantisce ordine né contiguità; una fase senza date non produce separatori né errori.
3. **Programma tutto senza date PDash:** l'asse nasce solo dalle letture; la vista Timeline deve poter essere aperta per farle arrivare.
4. **Risposta che arriva dopo un cambio di filtro o di vista:** il risultato si lega all'id del progetto e vale anche quando la riga torna visibile.
5. **Smartsheet non configurato, nessun progetto collegato:** la Timeline è identica a oggi — stesse barre, nessuna etichetta, nessun rombo.

---

### Task 1: modulo puro della Timeline di programma

**Files:**
- Create: `js/lib/program-timeline.js`, `js/lib/program-timeline.test.js`

**Interfaces:**
- Consumes: `programRange(cfgs)`, `timelineBars(range, rows)` da `./program-calc.js?v=5`; `scheduleRange(rows)`, `hasDatedRows(rows)`, `barTip(row, fmtDay)` da `./schedule-view.js?v=1` (import ES).
- Produces (bridge `window.*` per ognuna):
  - `timelineSource(schedule, failed) → { kind: 'smartsheet'|'pdash', label, rows, readAt, truncated }` — `schedule` la risposta o `null` (non arrivata); `failed` boolean; `label` senza età (`'Smartsheet'` per la fonte utilizzabile, i testi delle Global Constraints per i ripieghi, `''` senza etichetta); `rows` vuote sul ripiego.
  - `timelineAxis(cfgs, sources) → { startYm, endYm, startDate, endDate, months } | null` — `sources` oggetto `{ [projectId]: source }`; è `programRange` applicato ai `cfgs` più un cfg sintetico `{ startDate: ym(start), endDate: ym(finish) }` per ogni fonte `smartsheet` (da `scheduleRange`).
  - `dayLeftPct(axis, iso)`, `dayRightPct(axis, iso) → number | null` — le formule delle Global Constraints; `null` fuori dall'asse o con `iso` nullo.
  - `readAge(readAtIso, now) → string`.
  - `scheduleTimelineBars(axis, rows, sources, now, fmtDay) → Bar[]` — `rows` le righe della pagina (`{ id, cfg, metrics }`); un `Bar` per riga mostrata, nell'ordine di `rows`: i campi di `timelineBars` (`id, name, code, status, leftPct, widthPct, fillPct, state, started, consumptionPct`) più `kind`, `label` (con età e ` · partial`), `phases: [{ leftPct, tip }]` (i separatori, posizione in % della traccia), `milestones: [{ leftPct, tip }]`. Fonte `pdash` → la voce di `timelineBars(axis, [row])` (assente se il progetto non ha date PDash); fonte `smartsheet` → barra da `dayLeftPct(start)` a `dayRightPct(finish)` di `scheduleRange`.

**Docs:** `docs/js/lib.md` (voce `program-timeline.js`).

- [ ] **Step 1: test** in `program-timeline.test.js`:
  - `timelineSource`: `failed` → `not available`; `null` → label `''`, `kind 'pdash'`; non collegato con `configured` true/false → `not connected` / `''`; `reading: null` → `not read yet`; `broken: true` con righe datate → `link broken`; righe senza date → `no dates in the sheet`; righe datate → `kind 'smartsheet'`, `label 'Smartsheet'`, `rows` uguali, `readAt`/`truncated` copiati.
  - `timelineAxis`: cfg `2027-01…2027-03` e una fonte con finish `2027-05-10` → `months` da `2027-01` a `2027-05`; nessun cfg datato ma una fonte `2027-02-03…2027-02-20` → `['2027-02']`; nulla di datato → `null`.
  - `dayLeftPct`/`dayRightPct` su un asse `2027-01…2027-02` (2 mesi): `2027-01-01` → 0; `dayRightPct('2027-02-28')` → 100; `dayLeftPct('2027-02-01')` → 50; `2026-12-31` → `null`.
  - **Fuso (Review Focus 1):** con `process.env.TZ` non toccato, `dayLeftPct(axis, '2027-03-01')` su un asse `2027-02…2027-03` vale 50 esatto.
  - `readAge`: 0 h → `today`; 30 h → `yesterday`; 5 giorni → `5 days ago`; 45 giorni → `1 month ago`; 75 giorni → `2 months ago`.
  - `scheduleTimelineBars`:
    - fonte `smartsheet` con righe `2027-01-10…2027-02-20`: `leftPct`/`widthPct` dalle formule; `fillPct`, `state`, `started` dalle `metrics` come `timelineBars`; label `Smartsheet · read 5 days ago`, e con `truncated` `… · partial`;
    - fasi di livello 0 disordinate (`B` 2027-02-01, `A` 2027-01-10) e una fase senza date (Review Focus 2) → un solo separatore, alla posizione di `2027-02-01`; `tip.name === 'B'`;
    - una milestone `2027-02-15` → un rombo con `leftPct` di quel giorno e `tip.sheet` la data;
    - un nome con markup `<img src=x onerror=1>` arriva identico in `tip.name` (dato, non HTML);
    - fonte `pdash` → stesso `leftPct`/`widthPct` di `timelineBars`, `phases`/`milestones` vuoti; progetto senza date PDash e fonte `pdash` → nessuna voce; progetto senza date PDash con fonte `smartsheet` → una voce;
    - **Non configurato (Review Focus 5):** tutte fonti `pdash` con label `''` → l'output, tolti `kind`/`label`/`phases`/`milestones`, è uguale a `timelineBars(programRange(cfgs), rows)`.
- [ ] **Step 2:** `npx.cmd vitest run js/lib/program-timeline.test.js` (da PowerShell) → FAIL, modulo assente.
- [ ] **Step 3:** implementare `js/lib/program-timeline.js` (ES module, nessun accesso al DOM, bridge `window.*`).
- [ ] **Step 4:** stesso comando → PASS; `npx.cmd vitest run js/lib/program-calc.test.js js/lib/schedule-view.test.js` → PASS.
- [ ] **Step 5: Commit** `feat(program): pure Smartsheet timeline layout` (con `docs/js/lib.md`).

### Task 2: la Timeline di `program.html` con le letture

**Files:**
- Create: `js/lib/program-timeline-page.test.js`
- Modify: `program.html`, `js/pages/program.js`, `css/portfolio.css`, `portfolio.html` (solo `portfolio.css?v=11`), `js/lib/dates-guard.test.js` e `js/lib/portfolio-schedule.test.js` (e ogni altro risultato di `grep -rln 'portfolio.css?v=10\|pages/program.js?v=2' js/lib scripts`), `js/lib/test-cases-parse.test.js` (conteggi)

**Interfaces:**
- Consumes: il Task 1; `window.apiFetch`; `window.formatDayText` (come `js/pages/portfolio.js` per `barTip`).
- Produces: stato di pagina `schedules` (`{ [projectId]: risposta }`), `schedulesFailed` (`{ [projectId]: true }`), `schedulesRequested` (boolean), `timelineTip` (`{ tip, x, y, ready } | null`); computed `timelineSources`, `timelineAxisData`, `timelineBarsData` (ora da `scheduleTimelineBars`), `timelineTodayLeft` (da `dayLeftPct` sull'asse unito).

**Docs:** `docs/pages/program.md` (Timeline), `docs/prd/reporting.md` (§6, Program Dashboard), `handbook/public/manual.md` (capitolo della Program Dashboard), `handbook/restricted/TEST_CASES.md` (righe manuali `SS-M10..SS-M13`: collegato e letto con fasi e rombi; mai letto, link rotto e non collegato; data oltre la fine PDash che allarga l'asse; Smartsheet non configurato identico a prima).

- [ ] **Step 1: test** `program-timeline-page.test.js` sul markup di `program.html` e su `js/pages/program.js`:
  - `program.html` carica `js/lib/schedule-view.js?v=1` e `js/lib/program-timeline.js?v=1` prima di `js/pages/program.js?v=3`, e `css/portfolio.css?v=11`;
  - le righe della Timeline iterano `timelineBarsData`, mostrano `bar.label` con `{{ }}`, i separatori da `bar.phases` e i rombi da `bar.milestones`; nessun `v-html` nella Timeline;
  - la legenda contiene `Phase` e `Milestone`;
  - il bottone Timeline è disabilitato solo senza progetti (`children.length`), non più su `rangeData`;
  - `js/pages/program.js` legge con `apiFetch(` su `/smartsheet/schedule` con `background: true`, non contiene `apiSave` né `/refresh`;
  - il tooltip usa la classe `pr-sched-tip`.
- [ ] **Step 2:** `npx.cmd vitest run js/lib/program-timeline-page.test.js` → FAIL.
- [ ] **Step 3:** implementare:
  - watcher su `layout`: alla prima volta `'timeline'` imposta `schedulesRequested` e lancia le richieste in parallelo; ogni risposta va in `schedules[id]`, ogni errore in `schedulesFailed[id]` (Review Focus 4: chiave per id, indipendente da filtro e vista);
  - `timelineSources` = `timelineSource(schedules[id] ?? null, !!schedulesFailed[id])` per ogni progetto di `children`;
  - `timelineAxisData` = `timelineAxis(children, timelineSources)`; la Timeline si mostra con `layout === 'timeline' && timelineAxisData`, altrimenti, in vista Timeline, il messaggio esistente `No dated projects in this program` (Review Focus 3);
  - asse dei mesi e linea Today da `timelineAxisData`; `timelineTodayLeft` con `dayLeftPct` sulla data di oggi, stesso `calc(220px + …)`;
  - riga: etichetta `bar.label` sotto la riga esistente `Started · N% consumed`; separatori fase come linee assolute dentro `.pg-timeline-row-track`; rombi come in `.pr-sched-diamond`; `mouseenter`/`focus` → `timelineTip`, `mouseleave`/`blur` → nascosto, posizionamento come `scheduleTipShow` di `js/pages/portfolio.js`;
  - CSS in `css/portfolio.css`, classi `.pg-timeline-phase`, `.pg-timeline-milestone`, `.pg-timeline-source`, soli token, dentro la media query `min-width: 1024px` esistente;
  - le righe `SS-M10..SS-M13` in `TEST_CASES.md` e i due conteggi esatti di `js/lib/test-cases-parse.test.js` alzati.
- [ ] **Step 4:** stesso comando → PASS; poi `npx.cmd vitest run js/lib/program-guard.test.js js/lib/program-timeline.test.js js/lib/portfolio-schedule.test.js js/lib/dates-guard.test.js js/lib/page-head-guard.test.js js/lib/nav-shell-guard.test.js js/lib/test-cases-parse.test.js scripts/security-headers-guard.test.js scripts/save-contract-guard.test.js scripts/handbook-guard.test.js` → PASS.
- [ ] **Step 5:** verifica visiva sullo stack del branch (`scripts/test-branch.sh up`, dati clonati dal main) con `scripts/shoot.mjs` su `program.html?programId=<id>` in vista Timeline, a 1440 e 1024, PNG riletti: un progetto collegato con lettura (fasi e rombi), uno non collegato. Per avere una lettura sullo stack: Link a uno sheet del workspace dev o una riga inserita a mano in `project_smartsheet_readings` del DB **del branch** (porta 5433), mai del main.
- [ ] **Step 6: Commit** `feat(program): Timeline with the Smartsheet readings` (con i documenti della riga Docs).

## Decisioni aperte

1. **Classe `high-risk`, non `standard` come proposto nella Spec.** Alternativa scartata: `standard`. Perché: §6.1b mette in `high-risk` i file condivisi caricati da più pagine, e `css/portfolio.css` lo caricano `portfolio.html` e `program.html`.
2. **Il bottone Timeline si abilita con almeno un progetto, non quando l'asse esiste.** Alternativa scartata: abilitarlo con l'asse, come la Spec §3. Perché: le letture arrivano solo aprendo la Timeline; in un programma senza date PDash l'asse non esisterebbe mai.
3. **Posizione al giorno dentro mesi di larghezza uguale.** Alternativa scartata: posizione proporzionale ai giorni dell'intero asse. Perché: le etichette dei mesi e le barre PDash usano mesi di larghezza uguale; una scala diversa sposterebbe i rombi rispetto alle etichette.
4. **Linea Today calcolata con la stessa formula dei collegati.** Alternativa scartata: `todayPosition` su `rangeData`. Perché: l'asse della Timeline ora è un altro, e la linea deve stare dove sta il giorno sulle barre.
5. **Il tooltip di una fase usa `barTip` (date dello sheet, baseline e scarto se ci sono).** Alternativa scartata: solo nome e date come la Spec §3. Perché: stesso tooltip della card Schedule, nessuna funzione nuova; aggiunge dati, non ne toglie.
6. **Esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: §6.1, due task sequenziali, quattro file di produzione, nessuna migrazione né API.

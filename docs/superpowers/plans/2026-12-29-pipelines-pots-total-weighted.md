# Pipelines & POTs: pipeline completa e pesata — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Master Data → Pipelines & POTs (elenco, riepilogo Pipeline YYYY, tabella POT, drawer) e il tab POT di `pipeline.html` mostrano la pipeline completa (C + A + E + SIP) e il pesato ai pesi correnti accanto a target e achievement, che restano su C + A reali.

**Architecture:**
- Backend: solo l'autorizzazione di `GET /api/app-settings/stage-weights` (`requireAuth`); `PUT` resta admin.
- Frontend: un modulo puro nuovo `js/lib/pipeline-weights.js` con `pipelineTotals`, che riusa `weighAmount` di `js/lib/pipeline-reporting-view.js`; `pbPotView` (`js/lib/pipeline-calc.js`) lo usa per il tab POT; la pagina Master Data lo legge dal bridge `window.pipelineTotals`.

**Tech Stack:** Express (`test-api.js`), Vue 3 da CDN, ES module in `js/lib/` con bridge `window.*`, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-29-pipelines-pots-total-weighted-design.md`
**Branch:** `pipelines-pots-total-weighted`
**Risk class:** high-risk — permesso cambiato su una rotta esistente (`GET /api/app-settings/stage-weights` aperto a ogni utente autenticato) e importi (pipeline e pesato, `formatMoney`)

**Task indipendenti:** 1 e 2. 3 dopo 2; 4 dopo 3; 5 dopo 2; 6 per ultimo.

**Simboli rimossi o rinominati:** nessuno. `pbPotView(summary)` acquista un secondo parametro opzionale; le chiamate a un argomento restano valide.

**Tavole:** nessuna tavola Claude Design per questo ciclo. Il layout del riepilogo è la bozza A approvata in brainstorming (riga di cinque cifre, barra con due tacche, tessere); il resto segue lo stile esistente di `master-pipelines.html` e del tab POT di `pipeline.html`.

## Global Constraints

- **Pipeline completa:** Committed + Anticipated + Expected + SIP. Per anno (elenco, riepilogo) su tutti i proposal dell'anno (`year-totals`, `pipeline-summary`); per POT (tabella, drawer, tab POT) sui proposal del POT. Draft e Canceled fuori.
- **Pesato:** somma su SIP, Expected, Anticipated, Committed di `weighAmount(totale, stage, pesi)`; pesi `{ sip, expected, anticipated, committed }` da `GET /api/app-settings/stage-weights` (pesi correnti); pesi assenti → `weighted` null.
- **Achievement e gap:** sempre su Committed + Anticipated reali; nessuna percentuale o gap cambia.
- **Pesi non disponibili:** il pesato mostra "—" con `title="Stage weights not available"`; nessun errore di pagina.
- **Copy (inglese, esatta):** colonne "Pipeline", "Weighted"; riquadri drawer "Pipeline", "Weighted"; tab POT "PIPELINE (ALL STAGES)", "WEIGHTED"; sottotitoli "all stages", "at today's weights"; riepilogo "Pipeline target", "POT total", "Pipeline", "Weighted", "Committed + Anticipated", link "Set target", nota "Progress and gaps count Committed + Anticipated only. Pipeline and Weighted include SIP and Expected."
- **Denaro:** solo `formatMoney(v, 'EUR', currencies)` di `js/lib/money.js`; mai `Intl.NumberFormat`.
- **Testo e dati:** binding di testo, mai `v-html`; nessuno script inline né `on…=`; nessun `alert()`/`confirm()`; token `var(--…)`, nessun esadecimale.
- **Cache-busting** (valori su `main` a `cd8ec127`): `js/lib/pipeline-weights.js` nuovo a `?v=1`; `js/lib/pipeline-calc.js` 7→8; `js/pages/pipeline.js` 2→3; `css/pipeline.css` 5→6 se toccato; `js/pages/master-pipelines.js` 5→6. Un solo bump per file nel branch, fatto dal primo task che lo tocca, su ogni riferimento, test inclusi. `js/lib/pipeline-reporting-view.js` non cambia (resta `?v=10`).
- **Esclusi:** schede per smartphone di Master Data (elenco e POT); `pipeline-reporting.html`; export; achievement o gap pesati; pesi storici; UI dei pesi; campi nuovi nelle risposte POT; ogni voce di `docs/BACKLOG.md` oltre a B-579/B-580.
- **Test:** vitest dal tool PowerShell, solo i file toccati più le guardie indicate; `scripts/run-tests.sh` al Task 1 (prima `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD`, entrambi nel rapporto).
- **Edit dei file:** con Edit/Write, mai PowerShell `Set-Content` sui `.html` (BOM).
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Infrastruttura:** nessun `docker compose` sullo stack `burndown`; verifica solo sullo stack del branch (`scripts/test-branch.sh`).
- **Esecuzione:** `git worktree add .claude/worktrees/pipelines-pots-total-weighted -b pipelines-pots-total-weighted` dal checkout principale su `main`; `.env` copiato da main; `npm ci` nella radice e in `api/`.

## Review Focus

1. **Pesi tutti a 100:** Weighted = Pipeline al centesimo in elenco, riepilogo, tabella, drawer e tab POT (Task 2 test).
2. **Anno o POT senza proposal:** Pipeline 0 e Weighted 0 formattati, nessun NaN (Task 2 test con totali assenti; Task 3 test con `yearTotals[year]` mancante).
3. **Anno senza Pipeline target e senza POT:** riepilogo visibile, Pipeline target con "Set target", POT total e i gap che ne dipendono a "—" (Task 4).
4. **Richiesta dei pesi fallita sul tab POT:** riquadro WEIGHTED a "—" con il `title`, PIPELINE presente; una nuova apertura del pannello riprova (Task 5).
5. **Utente non admin sul tab POT:** i pesi arrivano (200) e WEIGHTED è un importo (Task 1 SW-05; Task 5 verifica a mano con un utente user).

---

### Task 1: lettura dei pesi aperta a ogni utente autenticato

**Files:**
- Modify: `api/src/routes/app-settings.js` riga 201; `test-api.js` (`testStageWeights`, SW-05)

**Interfaces:**
- Produces: `GET /api/app-settings/stage-weights` con `requireAuth` (risposta invariata); `PUT` invariato (`requireAuth, requireAdmin`).

- [ ] **Step 1: Test:** in `test-api.js` SW-05 diventa: `GET` come plain user → 200 con le quattro chiavi intere; `PUT` come plain user → 403 (invariato). Messaggi `SW-05 GET as a plain user → 200 with the four weights`, `SW-05 PUT as a plain user → 403`.
- [ ] **Step 2:** `scripts/run-tests.sh` → FAIL su SW-05 GET.
- [ ] **Step 3:** togliere `requireAdmin` dal solo `router.get('/stage-weights', …)` e aggiornare il commento sopra la rotta.
- [ ] **Step 4:** `scripts/run-tests.sh` → verde (SW-01..SW-08).
- [ ] **Step 5:** commit `feat(pipelines-pots): stage weights readable by every signed-in user`.

**Docs:** `handbook/restricted/ARCHITECTURE.md` §5 (riga `GET /api/app-settings/stage-weights`, Auth `✅` come le altre rotte `requireAuth` della tabella), `docs/api/app-settings.md` (`requireAuth` sul GET, `403` solo sul PUT).

---

### Task 2: `pipelineTotals` e `pbPotView` con il pesato

**Files:**
- Create: `js/lib/pipeline-weights.js`, `js/lib/pipeline-weights.test.js`
- Modify: `js/lib/pipeline-calc.js` (`pbPotView`, riga 267; `import`), `js/lib/pipeline-calc.test.js`, `pipeline.html` riga 515 (`pipeline-calc.js?v=8`)

**Interfaces:**
- Produces: `pipelineTotals(stageTotals, weights)` → `{ total: number, weighted: number | null }`; `stageTotals` = `{ SIP?, Expected?, Anticipated?, Committed? }` (numeri o stringhe numeriche, assenti = 0); `weights` = `{ sip, expected, anticipated, committed }` o null/undefined → `weighted` null. Esportata e bridged come `window.pipelineTotals`; importa `weighAmount` da `./pipeline-reporting-view.js?v=10`.
- Produces: `pbPotView(summary, weights)` → l'oggetto di oggi più `pipeline: number` (C + A + E + SIP) e `weighted: number | null`.

- [ ] **Step 1: Test** in `pipeline-weights.test.js`: `{ SIP: 1000, Expected: 1000, Anticipated: 1000, Committed: 1000 }` con pesi 1/70/90/100 → `total` 4000, `weighted` 2610; pesi tutti 100 → `weighted` === `total`; pesi null → `weighted` null, `total` 4000; `{}` → `{ total: 0, weighted: 0 }` con pesi; stringhe `'250.5'` sommate come numeri; una chiave `Canceled: 999` ignorata. In `pipeline-calc.test.js`: `pbPotView` con un summary di quattro totali e pesi → `pipeline` = somma, `weighted` = valore atteso; senza pesi → `weighted` null; i campi esistenti (`pct`, `total`, `gap`) identici a quelli di oggi per lo stesso summary.
- [ ] **Step 2:** `npx vitest run js/lib/pipeline-weights.test.js js/lib/pipeline-calc.test.js` → FAIL.
- [ ] **Step 3:** implementare `pipelineTotals` in `js/lib/pipeline-weights.js` (con il commento d'intestazione e il bridge come gli altri moduli di `js/lib/`); `pbPotView(summary, weights)` chiama `pipelineTotals` con i quattro totali del summary; bump `pipeline-calc.js` 7→8 in `pipeline.html`.
- [ ] **Step 4:** stesso comando → PASS; poi `npx vitest run scripts/cdn-integrity-guard.test.js js/lib/money-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipelines-pots): pipelineTotals and the weighted figure of the POT view`.

**Docs:** `docs/js/lib.md` (voce di `pipeline-weights.js`; `pbPotView` con `pipeline` e `weighted`).

---

### Task 3: Master Data — colonne Pipeline e Weighted in elenco e tabella POT, riquadri nel drawer

**Files:**
- Modify: `master-pipelines.html` (stile in testa, elenco righe 391-444, tabella POT righe 764-811, drawer righe 1002-1015, script: `js/lib/pipeline-weights.js?v=1` prima della pagina, `js/pages/master-pipelines.js?v=6`), `js/pages/master-pipelines.js` (computed/metodi)
- Create: `js/lib/master-pipelines-total-weighted.test.js`
- Modify (bump): ogni test che cita `js/pages/master-pipelines.js?v=5` (`grep -rln 'master-pipelines.js?v=5' js/lib scripts`)

**Interfaces:**
- Consumes: `window.pipelineTotals` (Task 2); i pesi già in `this.sw.stored` (caricati da `loadWeights`).
- Produces (per il Task 4): metodo `figures(stageTotals)` → `{ total, weighted }` = `window.pipelineTotals(stageTotals, this.sw.stored)`; metodo `weightedText(v)` → `formatMoney(v, 'EUR', activeCurrencies)` o `'—'` se `v` è null; `yearStageTotals(year)` → `{ SIP, Expected, Anticipated, Committed }` da `yearTotals[year]` (assente = zeri); `potStageTotals(pot)` → la stessa forma dai `*_total` di una riga o della risposta `details`.

- [ ] **Step 1: Test** in `master-pipelines-total-weighted.test.js` (sorgente con `page`, comportamento montando i metodi come nei test `master-pipelines-*` esistenti): elenco con `<th class="is-num">Pipeline</th>` e `<th class="is-num mdp-col-wt">Weighted</th>` dopo POT target, cella Weighted con `mdp-col-wt` e una copia inline `mdp-wt-inline` sotto Pipeline; CSS `@media (max-width: 1279.98px)` nasconde `.mdp-col-wt` e mostra `.mdp-wt-inline`; tabella POT con le stesse due colonne prima di Achievement; drawer con due `mdp-dr-tile` "Pipeline" e "Weighted"; `figures` con `sw.stored` null → `weighted` null e `weightedText(null)` === '—'; il `title="Stage weights not available"` sul valore "—"; `yearStageTotals` con anno assente → zeri; le espressioni di achievement e gap (`achievement(`, `drawerGap`, `gapInfo`) invariate; schede `mdp-cards`/`mdp-pot-cards` senza "Weighted".
- [ ] **Step 2:** `npx vitest run js/lib/master-pipelines-total-weighted.test.js` → FAIL.
- [ ] **Step 3:** markup, stile e metodi come da Interfaces e Global Constraints; script `js/lib/pipeline-weights.js?v=1` come `type="module"` prima di `js/pages/master-pipelines.js?v=6`; bump di ogni riferimento a `master-pipelines.js?v=5`.
- [ ] **Step 4:** stesso comando più `npx vitest run js/lib/master-data-guard.test.js js/lib/master-pipelines-pot-details.test.js js/lib/master-pipelines-target-ui.test.js js/lib/money-guard.test.js scripts/security-headers-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipelines-pots): Pipeline and Weighted in the pipeline list, POT table and drawer`.

**Docs:** `docs/pages/config.md` (Pipelines & POTs: colonne e riquadri nuovi), `docs/prd/master-data.md` (§ Pipelines & POTs), `handbook/restricted/TEST_CASES.md` (casi nuovi per elenco, tabella, drawer; contatore di `js/lib/test-cases-parse.test.js` allineato).

---

### Task 4: Master Data — riepilogo Pipeline YYYY (layout A)

**Files:**
- Modify: `master-pipelines.html` (card `mdp-summary`, righe 708-755, e stile), `js/pages/master-pipelines.js` (computed del riepilogo), `js/lib/master-pipelines-total-weighted.test.js`, i test che citano il markup sostituito (`grep -rln 'mdp-sum-grid\|mdp-sum-target\|mdp-sum-gap\|Total POT target' js/lib scripts`)

**Interfaces:**
- Consumes: `figures`, `weightedText`, `stageTotal(stage)` (esistente), `gapToTarget`, `achievement` (esistenti), `activePipeline.target`.
- Produces: computed `summaryKpis` → `{ pipelineTarget: { amount|null, gap, over, pct }, potTotal: { amount|null, count, gap, over, pct }, pipeline, weighted, ca }`; `scaleMax` = massimo fra Pipeline target, POT total e pipeline completa (minimo 1); tacche `mdp-tick` per POT total e per Pipeline target.

- [ ] **Step 1: Test:** riga `mdp-kpis` con cinque `mdp-kpi` nell'ordine Pipeline target, POT total, Pipeline, Weighted, Committed + Anticipated; Pipeline target senza target → link "Set target" che chiama `openTargetForm(activePipeline)`; senza POT → POT total e i suoi gap "—", card visibile (nessun `is-empty` sul riepilogo); `summaryKpis.pipeline` = somma di `stageTotal` dei quattro stage, uguale alla somma delle tessere senza Canceled; due tacche con etichette "POT total" e "Pipeline target"; la nota esatta di Global Constraints; i gap uguali a `gapToTarget(target, caTotal)`.
- [ ] **Step 2:** `npx vitest run js/lib/master-pipelines-total-weighted.test.js` → FAIL.
- [ ] **Step 3:** sostituire `mdp-sum-grid` con la riga di cinque cifre, la barra con due tacche e la legenda; tessere per stage invariate; aggiornare i test che citavano il markup sostituito.
- [ ] **Step 4:** stesso comando più i test del Task 3 Step 4 → PASS.
- [ ] **Step 5:** commit `feat(pipelines-pots): Pipeline YYYY summary with both targets, pipeline and weighted`.

**Docs:** `docs/pages/config.md` (riepilogo), `docs/prd/master-data.md`, `handbook/public/manual.md` (Master Data → Pipelines & POTs), `handbook/restricted/TEST_CASES.md` (caso del riepilogo; contatore allineato).

---

### Task 5: tab POT di `pipeline.html`

**Files:**
- Modify: `js/pages/pipeline.js` (`loadPotSection`, righe 402-431; `data`), `pipeline.html` (griglia `pb-pot-grid` righe 392-412; `js/pages/pipeline.js?v=3`; `css/pipeline.css?v=6` se lo stile cambia), `css/pipeline.css` (solo se servono regole), il test che copre il tab POT (`grep -rln 'pb-pot-box\|loadPotSection' js/lib`) o `js/lib/pipeline-calc.test.js`

**Interfaces:**
- Consumes: `pbPotView(summary, weights)` (Task 2); `Api.stageWeights.get()` (esistente).
- Produces: `data.stageWeights` (null finché non letti); `loadPotSection` legge i pesi alla prima chiamata insieme a `Api.pots.summary` (`Promise.all`), li tiene se arrivano, lascia null se falliscono (una chiamata successiva riprova); un errore dei pesi non porta a `kind: 'error'`.

- [ ] **Step 1: Test:** due `pb-pot-box` nuovi con le etichette "PIPELINE (ALL STAGES)" e "WEIGHTED"; WEIGHTED mostra `formatMoney(potState.view.weighted, …)` o "—" con `title="Stage weights not available"` quando `weighted` è null; `loadPotSection` con i pesi rifiutati e il summary riuscito → `kind: 'ok'` e `view.weighted` null; con entrambi riusciti → `view.weighted` numerico; i pesi letti una volta sola su due aperture riuscite.
- [ ] **Step 2:** vitest sul file di test scelto → FAIL.
- [ ] **Step 3:** implementare; bump `pipeline.js` 2→3 (e `pipeline.css` 5→6 se toccato) su ogni riferimento.
- [ ] **Step 4:** stesso comando più `npx vitest run js/lib/nav-shell-guard.test.js js/lib/money-guard.test.js scripts/security-headers-guard.test.js` → PASS.
- [ ] **Step 5:** commit `feat(pipelines-pots): Pipeline and Weighted in the POT tab of the pipeline board`.

**Docs:** `docs/pages/pipeline.md` (tab POT), `docs/prd/pipeline.md` (tab POT), `handbook/public/manual.md` (tab POT), `handbook/restricted/TEST_CASES.md` (caso del tab POT con un utente user; contatore allineato).

---

### Task 6: verifica visiva sullo stack di branch

**Files:**
- Modify: solo i file dei Task 3-5 che la verifica corregge; PNG in `shots/pipelines-pots-total-weighted/` (non tracciata)

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree.
- [ ] **Step 2: Foto** con `scripts/shoot.mjs` a 1440, 1100, 390: elenco Pipelines & POTs; pagina Pipeline YYYY (con e senza POT, con e senza Pipeline target se i dati lo permettono); drawer POT details; tab POT di `pipeline.html` come admin e come utente user.
- [ ] **Step 3: Parità:** per un anno, il Weighted dell'elenco coincide con il Weighted di `pipeline-reporting.html?year=<anno>` letto oggi; numeri nel rapporto.
- [ ] **Step 4:** rileggere ogni PNG con `Read`; correggere nei file dei Task 3-5 con i loro test e rifotografare; differenze accettate in `docs/pages/config.md` o `docs/pages/pipeline.md` con il motivo. Commit `fix(pipelines-pots): visual verification` se ci sono correzioni. Lo stack resta acceso.

**Docs:** `docs/pages/config.md`, `docs/pages/pipeline.md` solo per le differenze accettate.

## Decisioni aperte

1. **Classe di rischio `high-risk`.** Alternativa scartata: `standard`. Perché: un permesso cambiato su una rotta esistente e importi; §6.1b.
2. **Esecuzione subagent-driven, implementatori su Sonnet, coordinatore e revisione finale su Opus.** Alternativa scartata: nativa. Perché: sei task fra backend e due pagine, con interfacce fra il modulo puro e le pagine; §6.1.
3. **`pipelineTotals` in un modulo nuovo `js/lib/pipeline-weights.js` invece che accanto a `weighAmount` come dice la spec (§2).** Alternativa scartata: aggiungerla a `js/lib/pipeline-reporting-view.js`. Perché: il bump di quel file a `?v=11` obbligherebbe a ribumpare gli `import` di `pipeline-clients.js`, `pipeline-phasing.js`, `pipeline-year-grid.js` e a catena le pagine di Pipeline reporting, escluse dallo scope; il modulo nuovo importa `weighAmount` e la regola resta una sola.
4. **Master Data legge `pipelineTotals` dal bridge `window.pipelineTotals`, non con un `import` ES dal modulo della pagina.** Alternativa scartata: farla importare da `js/lib/master-pipelines.js`. Perché: la pagina chiama già i suoi helper dal bridge (`window.gapToTarget`, `window.achievement`); nessun bump di `js/lib/master-pipelines.js` e di `pipeline-clients.js` che lo importa.
5. **Elenco, tabella e drawer in un task; riepilogo in un altro.** Alternativa scartata: un solo task per la pagina Master Data. Perché: un revisore può respingere il nuovo layout del riepilogo approvando le colonne.
6. **I pesi del tab POT si leggono una volta per pagina, alla prima apertura del pannello, e si riprova solo dopo un fallimento.** Alternativa scartata: leggerli a ogni apertura. Perché: i pesi cambiano di rado; la spec dice "alla prima apertura del tab".
7. **Un solo bump per file nel branch, fatto dal primo task che lo tocca.** Alternativa scartata: un bump per task. Perché: regola di cache-busting del progetto.
8. **PRD e manuale aggiornati nei Task 3-5 invece che a Gate 5.** Alternativa scartata: lasciarli a `/sync-docs`. Perché: "docs in the tasks".

# Pipelines & POTs: pipeline completa e pesata accanto a target e achievement — design spec

**Date:** 2026-12-29
**Brief started:** 2026-12-29 22:59
**Brief:** `docs/superpowers/briefs/2026-12-29-pipelines-pots-total-weighted-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — permissions (`GET /api/app-settings/stage-weights` passa da `requireAdmin` a `requireAuth`: i pesi diventano leggibili da ogni utente autenticato; `PUT` resta admin); nessuna rotta nuova, nessun input nuovo, nessun dato utente reso in modo nuovo
**Backlog:** B-579, B-580

## 1. Fatti verificati (2026-12-29, su `main` a `3cbe87e7`)

- `GET /api/pots/year-totals` (`api/src/routes/pots.js` riga 56) restituisce per anno `pot_total` e i totali di Committed, Anticipated, Expected, SIP su tutti i proposal dell'anno (`pot_v`); `achieved_total` = C + A.
- La pagina Pipeline YYYY (`master-pipelines.html` righe 708-755) confronta C + A di tutti i clienti con la somma dei POT (`potTotal`, `caTotal`, `gapInfo` in `js/pages/master-pipelines.js` righe 87-89); il Pipeline target non compare; le tessere per stage (`stageTiles`, riga 94, da `GET /api/pots/pipeline-summary`) non hanno totale; il riepilogo è nascosto senza POT (`is-empty`).
- Tabella POT (righe 764-799) e drawer POT details (righe 989-1013) hanno già i totali dei quattro stage per POT.
- Il tab POT di `pipeline.html` (righe 367-431) è visibile a ogni utente; la vista viene da `pbPotView` (`js/lib/pipeline-calc.js` riga 267) sulla risposta di `GET /api/pots/summary` (`requireAuth`), che porta i quattro totali.
- `GET /api/app-settings/stage-weights` è `requireAuth, requireAdmin` (`api/src/routes/app-settings.js` riga 201); `master-pipelines.js` li carica già (riga 347), `pipeline.html` no.
- `weighAmount(amount, stage, weights)` (`js/lib/pipeline-reporting-view.js` riga 132) è la regola di Pipeline reporting: importo × peso/100, importo reale se i pesi mancano.

## 2. Regola e dati

- **Pipeline completa** = Committed + Anticipated + Expected + SIP.
  - A livello di anno (elenco e riepilogo): tutti i proposal dell'anno, come le tessere e `year-totals`.
  - A livello di POT (tabella, drawer, tab POT): i proposal del POT.
- **Pesato** = somma su SIP, Expected, Anticipated, Committed di `weighAmount(totale dello stage, stage, pesi correnti)`. Draft e Canceled fuori.
- Un helper puro `pipelineTotals(stageTotals, weights)` restituisce `{ total, weighted }` (`weighted` null se i pesi mancano), accanto a `weighAmount` in `js/lib/pipeline-reporting-view.js`; i moduli delle due pagine lo importano con un `import` ES.
- **Achievement e gap restano su C + A reali** ovunque; Pipeline e Weighted sono cifre in più.
- Pesi non caricati: il pesato mostra "—" con `title="Stage weights not available"`; il resto della pagina funziona.

## 3. Permesso (backend)

- `GET /api/app-settings/stage-weights`: `requireAuth` al posto di `requireAuth, requireAdmin`. `PUT` invariato.
- Nessuna rotta nuova, nessuna migrazione, nessun campo nuovo nelle risposte POT.

## 4. Master Data → Pipelines & POTs

- **Elenco pipeline:** due colonne nuove, Pipeline e Weighted, dopo POT target; sotto 1280px Weighted si piega sotto Pipeline, come POT target si piega sotto il target.
- **Riepilogo Pipeline YYYY (layout A):**
  - Riga di cinque cifre:
    - Pipeline target: gap target − (C + A) e % raggiunta; senza target, il link "Set target" che apre il form del target.
    - POT total: numero di POT e gap.
    - Pipeline: tutti gli stage, uguale alla somma delle tessere senza Canceled.
    - Weighted: ai pesi di oggi.
    - C + A: % del target e % dei POT.
  - Sotto: la barra per stage con due tacche (POT total, Pipeline target), scala = massimo fra Pipeline target, POT total e pipeline completa; poi le tessere per stage come oggi.
  - Il riepilogo è mostrato anche senza POT; le cifre che dipendono dai POT mostrano "—".
  - Nota: "Progress and gaps count Committed + Anticipated only. Pipeline and Weighted include SIP and Expected."
- **Tabella POT:** colonne Pipeline e Weighted prima di Achievement; sotto 1280px Weighted si piega sotto Pipeline.
- **Drawer POT details:** due riquadri in più, Pipeline e Weighted, accanto a Committed, Anticipated e Gap.
- **Schede per smartphone** (elenco e POT) invariate.

## 5. Tab POT di `pipeline.html`

- Due riquadri in più nella griglia: PIPELINE (ALL STAGES) e WEIGHTED, per ogni utente.
- I pesi si leggono alla prima apertura del tab, insieme al riepilogo del POT; "TOTAL (C+A)" resta.

## 6. Test, verifica visiva, documenti

- vitest: `pipelineTotals` (pesi null, stage mancanti, pesi tutti 100); test sorgente e di comportamento delle due pagine.
- `test-api.js`: un utente non admin legge i pesi e non può salvarli.
- Parità: per lo stesso anno il Weighted dell'elenco coincide con il Weighted di Pipeline reporting letto oggi.
- Verifica visiva di desktop, tablet e telefono con `scripts/shoot.mjs`, PNG letti.
- Documenti: `docs/prd/master-data.md`, `docs/prd/pipeline.md`, `docs/pages/config.md`, `docs/pages/pipeline.md`, `docs/api/app-settings.md`, `handbook/restricted/ARCHITECTURE.md` §5 (colonna Auth), `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`.

## Criteri di accettazione

1. **Permesso pesi** — un utente non admin riceve 200 su `GET /api/app-settings/stage-weights` e 403 su `PUT` (`test-api.js`).
2. **Regola** — `pipelineTotals` somma i quattro stage e pesa con `weighAmount`; con pesi null `weighted` è null (vitest).
3. **Elenco** — ogni riga mostra Pipeline (C + A + E + SIP di `year-totals`) e Weighted; sotto 1280px Weighted sta sotto Pipeline (vitest + verifica visiva).
4. **Riepilogo** — cinque cifre con due gap (Pipeline target e POT total, entrambi su C + A), barra con due tacche, tessere invariate; il totale Pipeline coincide con la somma delle tessere senza Canceled; visibile anche senza POT (vitest).
5. **Tabella POT e drawer** — Pipeline e Weighted del POT accanto a target e achievement (vitest).
6. **Tab POT** — PIPELINE (ALL STAGES) e WEIGHTED per un utente non admin (vitest + verifica a mano sullo stack del branch con un utente user).
7. **Achievement invariato** — percentuali e gap identici a prima (vitest).
8. **Pesi non disponibili** — "—" con il `title`, nessun errore di pagina (vitest).
9. **Parità** — il Weighted di un anno nell'elenco coincide con il Weighted di Pipeline reporting letto oggi (verifica a mano).
10. **Viste** — desktop, tablet e telefono con `scripts/shoot.mjs`, PNG letti; schede per smartphone invariate.
11. **Test** — `npm test` e `scripts/run-tests.sh` verdi, guard inclusi; `?v=` allineati.
12. **Documenti** — i file di §6 descrivono il comportamento.

## Scope escluso

Schede per smartphone di Master Data (elenco e POT); `pipeline-reporting.html`; export XLS/CSV; achievement o gap pesati; pesi storici in queste viste (si usano i pesi correnti); modifica dei pesi o della loro UI; campi nuovi nelle risposte POT o rotte nuove.

## Decisioni aperte

1. **Il pesato è visibile a ogni utente nel tab POT di `pipeline.html`.** Alternativa scartata: solo agli admin. Perché: decisione dell'utente (2026-12-29); di conseguenza i pesi diventano ricavabili da ogni utente.
2. **Calcolo nel browser con `weighAmount`, lettura dei pesi aperta a `requireAuth`.** Alternativa scartata: `weighted_total` calcolato dal server in cinque rotte POT. Perché: proposta raccomandata e approvata dall'utente; una sola copia della regola, parità con Pipeline reporting per costruzione, con la decisione 1 la restrizione non proteggeva nulla.
3. **Riepilogo con Pipeline target e POT total, ciascuno con il suo gap.** Alternativa scartata: solo Pipeline target, oppure solo POT total come oggi. Perché: decisione dell'utente.
4. **Achievement e gap restano su C + A reali.** Alternativa scartata: un secondo gap sul pesato ("to be identified"). Perché: decisione dell'utente.
5. **Layout A del riepilogo: riga di cinque cifre, barra con due tacche, tessere.** Alternativa scartata: tre colonne con i target a sinistra. Perché: scelta dell'utente fra due bozze.
6. **Elenco con due colonne, Pipeline e Weighted.** Alternativa scartata: una colonna su due righe. Perché: scelta dell'utente; il ripiegamento sotto 1280px segue lo schema già usato per POT target, presentato nel design e approvato.
7. **Pipeline completa per anno su tutti i proposal dell'anno, per POT sui proposal del POT.** Alternativa scartata: per anno solo i clienti con un POT. Perché: presentato nel design e approvato; coincide con le tessere e con `year-totals`.
8. **Tab POT di `pipeline.html` nello scope.** Alternativa scartata: solo Master Data. Perché: decisione dell'utente.
9. **Schede per smartphone invariate.** Alternativa scartata: aggiungere le cifre anche lì. Perché: scope escluso confermato dall'utente.

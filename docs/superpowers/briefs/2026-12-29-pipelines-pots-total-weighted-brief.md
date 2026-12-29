# Brief — Pipelines & POTs: pipeline completa e pesata accanto a target e achievement

**Brief started:** 2026-12-29 22:59
**Scenario:** 2 (evoluzione)
**Origine:** richieste dell'utente al Gate 2/3 del ciclo `pipeline-reporting-weighted-svp` (2026-12-29), registrate come B-579 e B-580 in `docs/BACKLOG.md`; unite in un solo ciclo su decisione dell'utente. B-581 (spazio in Target history) è stato chiuso a parte (`fd31b140`).

## Comportamento attuale (main a `3cbe87e7`)

**Elenco pipeline** (`master-pipelines.html`, livello `list`)
- Colonne: Pipeline, Visibility, Pipeline target, POT target, Achievement · C + A (percentuale, importo C+A, barra C/A, riga "C … · A …"), POTs (righe 394-443).
- I totali per anno arrivano da `GET /api/pots/year-totals` (`api/src/routes/pots.js` riga 56): `pot_total`, `committed_total`, `anticipated_total`, `expected_total`, `sip_total`, `achieved_total` = C + A, su tutti i proposal dell'anno letti da `pot_v`. Expected e SIP arrivano ma non sono mostrati.

**Pagina Pipeline YYYY** (livello `pots`)
- Card di riepilogo (righe 708-755): Total POT target; Committed + Anticipated con barra C/A/E/S e tacca Target; Gap to target = POT target − (C + A) (`gapInfo`, `js/pages/master-pipelines.js` riga 89); nota "Progress and gap to target count Committed + Anticipated only".
- Il **Pipeline target non compare**: il confronto è con la somma dei POT (`potTotal`, riga 87).
- Sotto, le tessere "Whole pipeline by stage · all clients" (righe 745-754, `stageTiles` riga 94, da `GET /api/pots/pipeline-summary`): importo e numero per stage, **nessun totale**.
- Tabella POT targets (righe 764-799): Target, Committed, Anticipated, Achievement · C + A con barra C/A/E/S e riga "+ X in SIP / Expected".
- Schede POT per smartphone (righe 817-829): Target e barra C/A.

**Drawer POT details** (righe 989-1013, dati da `GET /api/pots/:id/details`)
- Percentuale del target raggiunta da C + A, barra C/A/E/S, "+ X in SIP / Expected", riquadri Committed, Anticipated, Gap / Over target.

**Tab POT di `pipeline.html`** (righe 367-431, vista da `pbPotView` in `js/lib/pipeline-calc.js`, dati da `GET /api/pots/summary`, `requireAuth`)
- Visibile a **ogni utente autenticato**: percentuale C + A sul target, barra per stage con tacca, legenda per stage, riquadri Committed, Anticipated, TOTAL (C+A), Gap; elenco "Contributing proposals" e "Other proposals · not in total".

**Pesi**
- `master-pipelines.js` li carica già (`Api.stageWeights.get()`, riga 347) per la card Stage weights; `pipeline.html` non li carica.
- `GET /api/app-settings/stage-weights` è `requireAuth, requireAdmin` (`api/src/routes/app-settings.js` riga 201).
- Pipeline reporting calcola il pesato come importo × peso/100 per stage (`weighAmount`, `js/lib/pipeline-reporting-view.js`).

## Comportamento atteso

1. **Elenco pipeline:** su ogni riga, accanto a Pipeline target e Achievement · C + A, il valore della **pipeline completa** (Committed + Anticipated + Expected + SIP) e il suo **valore pesato** con i pesi correnti.
2. **Pagina Pipeline YYYY, riepilogo:** mostra sia il **Pipeline target** sia il **POT total**, ciascuno con il suo gap (target − C + A). Aggiunge il **totale della pipeline corrente** (tutti gli stage) e il **pesato**. La disposizione della parte superiore viene ripensata (B-579).
3. **Tabella POT targets:** per ogni POT, la pipeline completa e il pesato accanto a target e achievement.
4. **Drawer POT details:** la pipeline completa e il pesato accanto a target, Committed, Anticipated e gap.
5. **Tab POT di `pipeline.html`:** la pipeline completa e il pesato accanto ai valori di oggi.
6. **Achievement e gap restano su Committed + Anticipated reali** ovunque: Total e Weighted sono cifre in più, non cambiano percentuali né gap.

## Vincoli

- Il pesato usa i pesi correnti (lettura "oggi"), con la stessa regola di Pipeline reporting (importo × peso/100 per stage; Draft e Canceled fuori).
- Se possibile i totali per stage già restituiti dalle API bastano; se `/brainstorming` scopre che serve il backend, il ciclo cambia classe e va detto.
- Il tab POT di `pipeline.html` è visibile a ogni utente, mentre i pesi sono leggibili solo da admin/sysadmin: come mostrare il pesato ai non admin è una decisione da prendere (vedi domande aperte).
- Denaro solo con `formatMoney` di `js/lib/money.js`, in EUR come oggi; nessun `v-html`, nessuno script inline (CSP); `?v=N` aggiornato su ogni file toccato; testo per l'utente in inglese.
- **Security surface:** yes — permissions (il pesato nel tab POT di `pipeline.html` richiede i pesi, oggi leggibili solo da admin/sysadmin: o si apre la lettura a ogni utente, o il pesato si mostra solo agli admin, o il server lo calcola nella risposta).

## Criteri di accettazione

- **Elenco pipeline:** ogni riga mostra la pipeline completa (C + A + E + SIP) e il pesato dell'anno; la somma coincide con i totali per stage di `year-totals`.
- **Riepilogo Pipeline YYYY:** mostra Pipeline target, POT total, un gap per ciascuno (target − C + A), il totale della pipeline e il pesato; il totale coincide con la somma delle tessere per stage.
- **Tabella POT:** ogni riga mostra pipeline completa e pesato del POT.
- **Drawer:** mostra pipeline completa e pesato del POT aperto.
- **Tab POT di `pipeline.html`:** mostra pipeline completa e pesato secondo la regola decisa per i non admin.
- **Achievement invariato:** percentuali e gap identici a prima, su C + A reali.
- **Parità del pesato:** per lo stesso anno, il pesato dell'elenco coincide con il Weighted di Pipeline reporting letto oggi sugli stessi proposal.
- **Documenti:** PRD (`docs/prd/master-data.md`, `docs/prd/pipeline.md`), manuale, `docs/pages/config.md`, `docs/pages/pipeline.md`, `TEST_CASES.md` aggiornati.

## Scope escluso esplicitamente (confermato dall'utente il 2026-12-29)

- Schede POT per smartphone di Master Data (restano Target + barra C/A).
- `pipeline-reporting.html` (nessuna modifica).
- Export XLS/CSV.
- Achievement o gap pesati (restano su C + A reali).

## Domande aperte per `/brainstorming`

1. Pesato nel tab POT di `pipeline.html` per i non admin: aprire `GET /api/app-settings/stage-weights` a ogni utente, mostrarlo solo agli admin, o farlo calcolare dal server nella risposta di `/api/pots/summary`?
2. Disposizione della parte superiore della pagina Pipeline YYYY con due target, due gap, totale e pesato (la richiesta di B-579 di rivedere il layout): quali blocchi, in che ordine, e se le tessere per stage restano.
3. Elenco pipeline: due colonne nuove (Pipeline, Weighted) o una colonna con il pesato in seconda riga; cosa succede con l'elenco su tablet, dove alcune colonne già si nascondono.
4. La pipeline completa nell'elenco e nel riepilogo conta tutti i proposal dell'anno (come `year-totals` e le tessere) o solo quelli dei clienti con un POT? Oggi le due letture convivono nella stessa pagina.
5. Barra di avanzamento: la tacca resta sul POT total o compare anche il Pipeline target?

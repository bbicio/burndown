# Smartsheet, ciclo 3: la Timeline di programma con le date di Smartsheet — design spec

**Date:** 2026-12-31
**Brief started:** 2026-12-21 12:46
**Brief:** `docs/superpowers/briefs/2026-12-21-smartsheet-integration-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering of user data (nomi delle fasi e delle milestone scritti in Smartsheet fuori da PDash, mostrati nei tooltip della Timeline); nessuna rotta, permesso o credenziale nuovi

## 1. Dove siamo

Ultimo dei tre cicli della Spec di C1 (`docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md` §1). C1 (`d0276868`) e C2 (`b5223d96`) sono su `main`: collegamento, fotografia delle date al Create, lettura del foglio salvata nel DB, card Schedule nella vista progetto di `portfolio.html`. Questo ciclo porta le letture salvate nella Timeline della Program Dashboard (`program.html`).

Rispetto al Brief, l'utente ha tolto il 2026-12-31 l'indicatore "milestones late" del portfolio e la sua definizione: lo scarto per riga è già nella card Schedule.

## 2. Fatti verificati

Sul codice, il 2026-12-31, a `main` `e557eead`:

- La Timeline di `program.html` (righe 224-250) disegna una barra per progetto da `timelineBars(range, rows)` (`js/lib/program-calc.js:243`): posizione a mesi interi dalle date PDash del progetto (`cfg.startDate`/`cfg.endDate`) sull'asse di `programRange(cfgs)` (`js/lib/program-calc.js:39`), riempimento dal consumo del budget (`metrics.consumptionPct`), colore da `spentBarState`, tratteggio per i progetti non partiti. I progetti senza date sono esclusi.
- `rangeData` di `js/pages/program.js` alimenta anche il burndown, `timeElapsed` e la linea Today della Timeline (`timelineTodayLeft`); il bottone Timeline è disabilitato senza `rangeData`.
- Il clic su una riga apre `/portfolio.html?projectId=<id>` (`goProjectReporting`, `js/pages/program.js:154`), la vista progetto con la card Schedule.
- La Timeline è visibile solo da 1024px (`.pg-timeline-*` in `css/portfolio.css`).
- `GET /api/projects/:id/smartsheet/schedule` (`api/src/routes/smartsheet.js:220`) risponde, per chi ha accesso al progetto, `{ configured, linked, sheetName, permalink, origin, serviceAccount, hasBaseline, reading }`; `reading` è null o `{ readAt, readBy, broken, brokenAt, truncated, rows }`; ogni riga ha `{ id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order, base }`. Senza accesso risponde 404. Non chiama Smartsheet.
- Un collegamento rotto tiene le righe dell'ultima lettura (`broken: true`); dopo un Create non c'è lettura finché nessuno fa Refresh.
- `portfolio.js` legge quella rotta con `window.apiFetch(…, { background: true })` (`js/pages/portfolio.js:1246`); `js/lib/schedule-view.js` ha `scheduleRange`, `hasDatedRows` e `barTip`, e la vista progetto mostra il tooltip HTML del Gantt con `scheduleTip`.
- `program.html` non carica `js/lib/schedule-view.js`.

## 3. Cosa mostra la Timeline

**Progetto collegato con una lettura utilizzabile** (lettura presente, non rotta, almeno una riga con date):

- **Barra:** dalla data di inizio più vecchia alla data di fine più recente fra le righe con date (la regola di `scheduleRange`), posizionata al giorno sull'asse.
- **Riempimento:** il consumo del budget, con colori, soglie e tratteggio di oggi.
- **Fasi:** le righe di livello 0 con date. Una linea verticale sottile sulla barra all'inizio di ogni fase dopo la prima; al passaggio del mouse su un tratto, nome e date della fase.
- **Milestone:** le righe con `milestone: true` e una data. Un rombo alla sua data, sulla barra; il tooltip è quello del Gantt di C2 (`barTip`: nome, data, baseline e scarto se c'è).
- **Etichetta** sotto il nome: `Smartsheet · read <età>` (es. `read 3 days ago`), con `· partial` se la lettura è troncata.

**Ripiego sulle date PDash** — barra a mesi interi come oggi, etichetta:

| Caso | Etichetta |
|---|---|
| collegato, nessuna lettura | `Smartsheet · not read yet` |
| collegato, lettura rotta | `Smartsheet · link broken` |
| collegato, nessuna riga con date | `Smartsheet · no dates in the sheet` |
| richiesta della lettura fallita | `Smartsheet · not available` |
| non collegato, Smartsheet configurato | `not connected` |
| non collegato, Smartsheet non configurato | nessuna |

**Progetto senza date PDash:** con una lettura utilizzabile compare con le date di Smartsheet; altrimenti resta escluso, come oggi.

**Asse:** un intervallo proprio della Timeline, a mesi interi, che unisce le date PDash dei progetti e le date delle letture utilizzabili. Le etichette restano mensili; la linea Today usa questo asse. Il burndown, la List, `timeElapsed` e `rangeData` non cambiano. Il bottone Timeline è attivo quando questo asse esiste.

**Clic sulla riga e legenda:** il clic apre il reporting del progetto come oggi; la legenda aggiunge il rombo (milestone) e la linea (fase).

## 4. Caricamento

- Le letture si chiedono la prima volta che si apre la vista Timeline, con una `GET …/smartsheet/schedule` per progetto del programma, in parallelo, con `background: true`.
- La Timeline compare subito con le date PDash; ogni riga si aggiorna quando arriva la sua lettura.
- Una richiesta fallita (rete, 404, 500) mette solo quella riga in `not available`; nessun banner, nessun messaggio d'errore di pagina.
- Nessuna chiamata a Smartsheet, nessun Refresh nella pagina; nessuna rotta nuova; nessuna scrittura.

## 5. Moduli

- **`js/lib/program-timeline.js`** (nuovo, puro, ES module con bridge `window.`):
  - `timelineSource(schedule, failed) → { kind, label, rows }` — `kind` `'smartsheet'` o `'pdash'`; `label` il testo della tabella di §3 senza l'età; `rows` le righe usate (vuote sul ripiego);
  - `timelineAxis(cfgs, sources) → { startYm, months, startDate, endDate } | null` — l'asse unito di §3;
  - `scheduleTimelineBars(axis, rows, sources, today) → [...]` — una voce per progetto mostrato: `leftPct`, `widthPct`, `fillPct`, `state`, `started`, `phases` (`[{ leftPct, widthPct, name, start, finish }]`), `milestones` (`[{ leftPct, row }]`), `label`, `kind`; i progetti `pdash` posizionati a mesi interi come `timelineBars`;
  - `readAge(readAt, now) → string` — `today`, `yesterday`, `N days ago`, `N months ago`.
- **`js/pages/program.js`, `program.html`, `css/portfolio.css`:** caricamento lazy di §4, righe, fasi, rombi, etichette, tooltip HTML come nella vista progetto, legenda; `program.html` carica `js/lib/schedule-view.js` e `js/lib/program-timeline.js`.
- **`js/lib/program-calc.js`:** `timelineBars` resta invariato; `timelineAxis` restituisce lo stesso formato di `programRange` (`startYm`, `months`, `startDate`, `endDate`) e `scheduleTimelineBars` usa `timelineBars` per i progetti `pdash`.

## 6. Test, verifica, rilascio, documenti

- **vitest:** `program-timeline.js` — scelta della fonte per ogni caso di §3; asse unito (date Smartsheet oltre il periodo PDash, progetto senza date PDash, nessuna data → null); posizione al giorno di barra, fasi e rombi; ripiego a mesi interi; `readAge`; nomi con markup restituiti come dati, non HTML.
- **Guardia della pagina** (`js/lib/program-guard.test.js` o un test nuovo in `js/lib/`): script caricati, nessun `v-html`, `?v=` concordi.
- **Nessun test API, nessun `scripts/run-tests.sh`:** nessun file sotto `api/` o `test-api.js` cambia.
- **Verifica visiva:** `scripts/shoot.mjs` sullo stack del branch a 1440 e 1024, PNG riletti; sotto 1024 la Timeline resta nascosta.
- **A mano, sullo stack del branch:** un programma con un progetto collegato e letto, uno collegato mai letto, uno con link rotto, uno non collegato; una data spostata oltre la fine PDash allarga l'asse.
- **Rilascio:** solo frontend; nessuna migrazione, nessun restart di `pdash-api`.
- **Documenti:** `docs/pages/program.md`, `docs/js/lib.md`, `docs/prd/reporting.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`.
- **Classe di rischio proposta per il Piano:** `standard` (solo frontend, pagina esistente, nessuna scrittura).

## File Structure

| File | Cambio |
|---|---|
| `js/lib/program-timeline.js` + `.test.js` | fonte, asse, barre, età della lettura, puri |
| `js/pages/program.js`, `program.html`, `css/portfolio.css` | caricamento, righe, tooltip, legenda |
| guardie di pagina in `js/lib/` | script, `?v=` |
| pagine che citano i file sopra con `?v=N` | bump |
| documenti di §6 | documentazione |

## Criteri di accettazione

1. **Date Smartsheet** — un progetto collegato con una lettura utilizzabile mostra la barra dalle date della lettura, posizionata al giorno, con il riempimento del consumo.
2. **Fasi e milestone** — le fasi sono separate da linee con nome e date al passaggio del mouse; le milestone sono rombi con il tooltip del Gantt.
3. **Età della lettura** — l'etichetta `Smartsheet · read …` dice quanto è vecchia la lettura; `· partial` per una lettura troncata.
4. **Ripieghi** — mai letto, link rotto, nessuna data e richiesta fallita mostrano le date PDash con l'etichetta di §3.
5. **Non collegato** — un progetto non collegato mostra le date PDash con `not connected` quando Smartsheet è configurato, senza etichetta altrimenti.
6. **Asse** — una data Smartsheet oltre il periodo PDash allarga l'asse; un progetto senza date PDash ma con una lettura compare.
7. **Nessuna chiamata a Smartsheet** — la Timeline legge solo le letture salvate, la List non fa richieste nuove.
8. **Resto della pagina invariato** — burndown, List e KPI identici a prima.
9. **Testo da Smartsheet** — nomi di fasi e milestone, anche con markup, mostrati come testo.
10. **Test** — `npm test` verde, guardie incluse.
11. **Documenti** — i file di §6 descrivono il comportamento.

## Scope escluso

Dal Brief e dalla Spec di C2: scritture verso Smartsheet, Relink, rilettura periodica. Di questo ciclo: l'indicatore "milestones late" del portfolio e la sua definizione (tolti dall'utente); Refresh a livello di programma; rotta di programma che restituisce tutte le letture; Timeline sotto 1024px; i task delle righe di livello > 0 come barre nella Timeline.

## Decisioni aperte

1. **Niente indicatore "milestones late".** Alternativa scartata: l'indicatore del Brief nella panoramica del portfolio. Perché: scelta dell'utente; lo scarto per riga è già nella card Schedule.
2. **La Timeline usa le letture salvate, senza Refresh di programma.** Alternativa scartata: rilettura di più fogli dalla pagina di programma. Perché: scelta dell'utente.
3. **Barra Smartsheet con il riempimento del consumo.** Alternativa scartata: solo pianificazione per i collegati, o due livelli per riga. Perché: scelta dell'utente (opzione A).
4. **Asse unito e collegati posizionati al giorno; non collegati a mesi interi.** Alternativa scartata: asse delle sole date PDash con taglio al bordo, o tutto al giorno. Perché: scelta dell'utente (opzione A).
5. **Una richiesta per progetto sulla rotta esistente.** Alternativa scartata: rotta di programma nuova. Perché: scelta dell'utente; nessun codice lato server.
6. **`not connected` quando Smartsheet è configurato, anche se nessun progetto del programma è collegato.** Alternativa scartata: etichetta solo se almeno un progetto è collegato. Perché: scelta dell'utente.
7. **Link rotto: ripiego sulle date PDash, non l'ultima lettura attenuata come nella card Schedule.** Alternativa scartata: barra dall'ultima lettura con lo stato rotto. Perché: presentato nel design e approvato.
8. **Letture chieste solo alla prima apertura della vista Timeline.** Alternativa scartata: al caricamento della pagina. Perché: presentato nel design e approvato; chi usa solo la List non fa richieste.
9. **Progetto senza date PDash ma con una lettura: compare.** Alternativa scartata: escluso come oggi. Perché: presentato nel design e approvato.

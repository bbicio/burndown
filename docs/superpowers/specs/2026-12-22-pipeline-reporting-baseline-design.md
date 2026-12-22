# Pipeline reporting, ciclo Baseline: colonna Baseline di un anno Upcoming nel grafico Evolution ed elenco dei deal in Movements · Between dates — design spec

**Date:** 2026-12-22
**Brief started:** 2026-12-22 12:31
**Brief:** `docs/superpowers/briefs/2026-12-22-pipeline-reporting-baseline-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering di dati utente (nomi di deal e clienti nell'elenco di Between dates, solo binding di testo); nessuna rotta nuova

Per un anno **Upcoming** (anno del pipeline maggiore dell'anno di oggi in Europe/Rome) la pagina `pipeline-reporting.html` mostra la situazione di partenza:
- nel grafico Evolution, come colonna 0 "Baseline" prima di gennaio;
- in Movements · Between dates, come elenco dei deal dell'anno al posto del confronto.

La griglia Over the year ha già la sua colonna Baseline (ciclo E2) e non cambia. Nessuna rotta nuova, nessuna migrazione, nessuna scrittura: tutto nasce da letture che la pagina carica già.

## 1. Fatti verificati (2026-12-22, su `main` a `08fc47f2`)

- **Serie Evolution:** `buildEvolutionSeries({ year, currentYear, todayIso, snapshots, today, targets, reading, includeOnRequest, showLost })` (`js/lib/pipeline-evolution-series.js:50`) restituisce dodici mesi. Il mese di Today esiste solo quando `year === currentYear` e `todayIso` cade nell'anno (`:52-54`, `:65`). Per un anno futuro tutti i mesi hanno `source: null` e `today` non viene letto.
- **Viste:** `buildEvolutionChart` (`js/lib/pipeline-evolution-chart.js:91`), `buildEvolutionLines` (`js/lib/pipeline-evolution-lines.js:43`) e `buildEvolutionRows` (`js/lib/pipeline-reporting-view.js`, righe per mese con `source !== null`, `:340-361`) consumano la serie. Una colonna senza `id` non è interattiva (`js/lib/pipeline-evolution-chart.js:175`; `pipeline-reporting.html:268`, `:339`).
- **Lettura live:** `todayReading` è la lettura `asOf=today` (`js/pages/pipeline-reporting.js:484-497`). Porta i totali per fase delle proposte live dell'anno (`api/src/services/pipeline-snapshots.js:250-268`), e `todayIso` = `todayReading.asOf`, giorno Europe/Rome (`:258`; `js/pages/pipeline-reporting.js:497`).
- **Between dates:**
  - Compare with di default è l'ultimo `month_end` della lista globale, di qualunque anno (`js/lib/pipeline-reporting-view.js:31-48`).
  - `load()` carica la lettura di Compare insieme a quella di As of (`js/pages/pipeline-reporting.js:484-494`).
  - `classifyMovements(thenDeals, nowDeals)` produce le righe lost…removed (`js/lib/pipeline-movements.js:5-73`).
  - Le tile mostrano "vs <data>" quando `then` esiste (`js/lib/pipeline-reporting-view.js:122-140`).
- **Righe di deal:** ogni deal ha `costGridId`, `proposalName`, `stage`, `clientId`, `clientName`, `currency`, `currencyRate`, `feeOriginal`, `feeEur` (`api/src/services/pipeline-snapshots.js:194-200`). `feeEur` = `feeOriginal / currency_rate` della versione di riferimento, con un tasso assente o pari a 0 che vale 1 (`api/src/lib/pot-fee-sql.js:37-42`).
- **Drawer:** `openDeal(costGridId, $event)` apre la storia del deal.
- **Upcoming nella griglia E2:** il server confronta l'anno di `todayInRome()` con `year` (`api/src/lib/pipeline-year-grid.js:23`, `:53`).
- **Versioni:** `js/lib/pipeline-evolution-series.js?v=2`, `pipeline-evolution-chart.js?v=11`, `pipeline-evolution-lines.js?v=8`, `pipeline-reporting-view.js?v=6`, `pipeline-movements.js?v=1`, `js/pages/pipeline-reporting.js?v=14`, `css/pipeline-reporting.css?v=11`, ognuno caricato solo da `pipeline-reporting.html`.

## 2. Architettura e file

**Nuovo**

| File | Contenuto |
|---|---|
| `js/lib/pipeline-upcoming.js` + `.test.js` | `isUpcomingYear(year, todayIso)` e `upcomingDealList(deals, { reading, weights, currencies })` (§4), puri, bridge `window.*`. |

**Toccati**
- `js/lib/pipeline-evolution-series.js`: il parametro `upcoming` e l'elemento `baseline` della serie (§3).
- `js/lib/pipeline-evolution-chart.js`, `js/lib/pipeline-evolution-lines.js`: la colonna Baseline prima di gennaio (§3).
- `js/lib/pipeline-reporting-view.js` (`buildEvolutionRows`): la riga "Baseline" (§3).
- `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`: il calcolo di `upcoming`, la colonna nelle viste, l'elenco di Between dates, Compare with nascosto, il confronto ignorato.
- Test dei moduli toccati e `js/lib/pipeline-reporting-page.test.js`.
- Documenti di §6.

Nessun file sotto `api/`.

## 3. Colonna Baseline nel grafico Evolution

- **Quando:** `upcoming = isUpcomingYear(state.year, todayIso)`, vero solo quando l'anno del pipeline è maggiore dell'anno di `todayIso` (la data della lettura live, Europe/Rome). Senza `todayIso`, falso.
- **Serie:** `buildEvolutionSeries` riceve `upcoming`. Quando è vero, restituisce in più `baseline`: un elemento con la stessa forma di un mese con dati (fasi, quote, totale, pesati, `lost`, pesi), costruito dalla lettura `today`, con `id: 'today'`, `asOf: todayIso`, `source: 'today'` e `kind: 'baseline'`. Altrimenti `baseline: null`. I dodici mesi restano come oggi e `hasData` resta falso finché non esiste un fine mese dell'anno.
- **Stacked:**
  - una barra larga come un mese, prima di gennaio;
  - un separatore verticale sottile (token di bordo) fra Baseline e gennaio;
  - etichetta sull'asse "Baseline" con la data sotto, come "Today · Dec 22".
  - Total / Weighted e Mix valgono come per le altre colonne.
- **Lines:** un punto per fase (e Lost, se attivo) nella colonna Baseline, con il suo marker; nessun segmento verso gennaio finché gennaio non ha dati.
- **Table:** la prima riga è "Baseline" con la sua data; `selected` quando As of è Today.
- **Interazione:** clic, hover, focus, popover e dettaglio fissato seguono lo stesso percorso della colonna Today (`id: 'today'`). Il clic imposta As of a Today.
- **Target:** la linea del target e le milestone restano come oggi, cioè partono da gennaio; la Baseline non ha un gradino di target.
- **Asse:** la scala Y comprende i valori della Baseline.
- **Frase:** "<year> has not started yet." resta, con la stessa regola di oggi.
- **Anni iniziati:** con `upcoming` falso la serie e le tre viste sono identiche a oggi (test di non regressione).

## 4. Movements · Between dates di un anno Upcoming

- **Quando:** `upcoming` vero e vista Between dates. Over the year non cambia.
- **Elenco:** `upcomingDealList(nowDeals.deals, …)` restituisce `{ rows, total, weighted }`:
  - **righe:** i deal con fase SIP, Expected, Anticipated o Committed (Canceled escluso; Draft non arriva mai), ordinati per fase (Committed, Anticipated, Expected, SIP), poi `feeEur` decrescente, poi nome;
  - **forma della riga:** `{ costGridId, name, clientName, stage, short, feeText, title }`;
  - `feeText` = `formatMoney(feeEur, 'EUR', currencies, { rounded: true })`;
  - `title` = "<fee originale con formatMoney nella valuta del deal> · <currency>" quando la valuta non è EUR, altrimenti vuoto;
  - `clientName` null → "—";
  - **totali:** `total` = somma `feeEur` delle righe; `weighted` = il `weighted` della lettura ad As of.
- **Con As of su uno snapshot:** l'elenco usa i deal ad As of (quelli di quello snapshot con l'anno del pipeline richiesto), sempre senza confronto.
- **Tabella:**
  - `<table>` con `<th scope="col">` Deal, Client, Stage, Fee;
  - Deal è `<th scope="row">` con un `<button>` che chiama `openDeal(costGridId, $event)`;
  - Stage è la pill di fase sui token `--pipeline-<stage>-bg/-color`;
  - Fee è allineata a destra;
  - in fondo una riga "Total amount <total>", più "Weighted <weighted>" quando la pagina è in Weighted.
  - Il testo dei dati è solo `{{ }}`.
- **Confronto:**
  - Compare with non compare nell'intestazione;
  - `then` e `thenDeals` non vengono usati: la lettura di Compare, se `load()` l'ha chiesta, è scartata, così le tile non mostrano "vs <data>" e la riconciliazione non compare;
  - lo stato `compare` e l'URL restano come oggi, quindi il passaggio dell'anno a "in corso" ritrova il confronto senza altri interventi.
- **Stati:**
  - nessun deal → "No deals in <year> yet.";
  - il banner "No snapshots yet…" resta com'è, indipendente dall'elenco, che compare anche senza alcuno snapshot.
- **Sotto 768px:** la colonna Client esce dalla tabella e va nel `title` del nome ("<name> · <client>"); la pill resta intera; nessuno scroll orizzontale della pagina.

## 5. Regola di Upcoming e casi limite

- L'anno di riferimento è quello di `todayIso` (Europe/Rome), lo stesso criterio del server per la griglia E2. La pill Upcoming del menu dell'anno e la frase "has not started yet." mantengono l'anno del browser (scope escluso).
- Il 1° gennaio, a Roma, l'anno diventa "in corso": niente Baseline, mese di gennaio come Today, confronto di nuovo attivo.
- Una lettura live che fallisce mostra il banner di errore generale della pagina, come oggi; senza `todayIso`, `upcoming` è falso.

## 6. Test, verifica visiva, documenti

**vitest**
- `js/lib/pipeline-upcoming.test.js`: `isUpcomingYear` (anno futuro, anno in corso, anno passato, `todayIso` assente, 31 dicembre e 1° gennaio); `upcomingDealList` (Canceled escluso, ordinamento con pari fase e pari fee, cliente assente, `title` per una valuta non EUR, totali, nome con markup restituito come testo).
- `js/lib/pipeline-evolution-series.test.js`: `baseline` presente solo con `upcoming`, forma uguale a un mese con dati, Weighted e Mix, anno in corso invariato.
- `js/lib/pipeline-evolution-chart.test.js` e `js/lib/pipeline-evolution-lines.test.js`: colonna Baseline prima di gennaio, separatore, etichetta, scala che la comprende, nessun gradino di target, anno in corso invariato.
- `js/lib/pipeline-reporting-view.test.js`: riga "Baseline" in `buildEvolutionRows`.
- `js/lib/pipeline-reporting-page.test.js`: `upcoming` dal `todayIso`; clic sulla Baseline che imposta As of a Today; elenco al posto delle righe di movimento; Compare with assente; tile senza "vs"; drawer dal nome; stato vuoto; nessun `v-html`; anno in corso invariato.
- Guardie: `money-guard`, `tokens`, `foundations-guard`, `nav-shell-guard`, `security-headers-guard`, `cdn-integrity-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`, `test-cases-parse`.

**Verifica visiva** (`scripts/shoot.mjs`, stack di branch, 1440/1024/390):
- l'anno Upcoming in Stacked, Lines, Table e Mix, con la Baseline selezionata e poi un popover;
- Between dates con l'elenco, e con As of su uno snapshot;
- l'anno in corso come non regressione.
- Dati preparati solo sul DB del branch.

**Documenti:**
- `docs/pages/pipeline-reporting.md` (Evolution, Movements);
- `docs/js/lib.md` (`pipeline-upcoming.js` e i moduli toccati);
- `docs/prd/pipeline.md` §4.10;
- `handbook/public/manual.md` (Pipeline reporting);
- `handbook/restricted/TEST_CASES.md` (casi PRO nuovi) e il conteggio in `js/lib/test-cases-parse.test.js`;
- la voce di `pipeline-reporting.html` in `handbook/restricted/ARCHITECTURE.md` (modulo nuovo).

## Criteri di accettazione

1. **Baseline nel grafico** — per un anno Upcoming, Evolution mostra una colonna "Baseline" prima di gennaio con i totali live per fase, in Stacked, Lines, Table e Mix; Total / Weighted la cambia come le altre colonne.
2. **Clic e dettaglio** — un clic sulla colonna Baseline imposta As of a Today; popover e dettaglio fissato mostrano i valori per fase.
3. **Anni iniziati invariati** — l'anno in corso e gli anni passati non hanno colonna Baseline in Evolution e mantengono il confronto in Between dates.
4. **Elenco in Between dates** — per un anno Upcoming, Movements · Between dates elenca i deal dell'anno (Canceled esclusi) con nome, cliente, fase e fee in EUR, ordinati per fase e poi fee decrescente, con il totale, senza colonna di variazione.
5. **Niente confronto** — per un anno Upcoming, Compare with non compare e le tile non mostrano "vs <data>".
6. **Drawer** — un clic su un deal dell'elenco apre il drawer della sua storia.
7. **As of su uno snapshot** — l'elenco mostra i deal dell'anno a quella data, senza confronto.
8. **Regola Upcoming** — decide l'anno di oggi in Europe/Rome; il 1° gennaio l'anno non è più Upcoming.
9. **Testo** — nomi di deal e clienti con markup appaiono come testo.
10. **Schermi** — a 1440, 1024 e 390 la colonna Baseline e l'elenco si leggono senza scroll orizzontale della pagina; sotto 768px il cliente è nel `title` del nome.
11. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §6, con il confronto riportato.

## Scope escluso

- Baseline per l'anno in corso o per anni passati.
- Baseline memorizzata (resta live).
- Griglia Over the year.
- Linea del target e milestone.
- Filtro degli snapshot di altri anni nel menu As of.
- Tab Clients e Phasing.
- Esportazioni.
- Menu dell'anno e pill Upcoming.

## Decisioni aperte

1. **Con As of su uno snapshot, un anno Upcoming mostra l'elenco dei deal a quella data.** Alternativa scartata: tornare al confronto quando As of non è Today. Perché: decisione dell'utente.
2. **Colonna Baseline larga come un mese, con etichetta "Baseline" e data, separatore prima di gennaio; la linea del target parte da gennaio.** Alternativa scartata: colonna stretta come un on-request. Perché: decisione dell'utente.
3. **"Upcoming" deciso sull'anno di `todayIso` (Europe/Rome), come il server della griglia E2.** Alternativa scartata: l'anno del browser. Perché: decisione dell'utente.
4. **Elenco con Deal, Client, Stage, Fee in EUR arrotondato e la valuta originale nel `title`; totale Total amount, più Weighted quando attivo.** Alternativa scartata: fee nella valuta del deal. Perché: decisione dell'utente.
5. **Canceled esclusi dall'elenco.** Alternativa scartata: in fondo come Lost. Perché: decisione dell'utente.
6. **Elenco indipendente dagli snapshot; "No deals in <year> yet." senza deal; sotto 768px cliente nel `title`.** Alternativa scartata: nessun elenco senza snapshot. Perché: decisione dell'utente.
7. **La Baseline è un elemento della serie (`baseline`), disegnato da chart, lines e righe della tabella.** Alternativa scartata: ogni vista aggiunge la colonna per conto suo, oppure una rotta dedicata. Perché: approccio scelto dall'utente; un solo punto di verità per le tre viste.
8. **La lettura di Compare chiesta da `load()` per un anno Upcoming è scartata, non evitata.** Alternativa scartata: non chiederla. Perché: `upcoming` dipende da `todayIso`, che arriva con la stessa tornata di letture; evitarla richiederebbe una richiesta in serie o un anno preso da un'altra fonte. Nato scrivendo la Spec.
9. **Modulo nuovo `js/lib/pipeline-upcoming.js` per `isUpcomingYear` e `upcomingDealList`.** Alternativa scartata: aggiungerli a `pipeline-movements.js` o a `pipeline-reporting-view.js`. Perché: Movements classifica un confronto e la view ha già molte responsabilità; l'elenco senza confronto è un'altra cosa. Nato scrivendo la Spec.

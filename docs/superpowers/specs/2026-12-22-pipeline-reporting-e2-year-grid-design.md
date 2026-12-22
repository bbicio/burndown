# Pipeline reporting, ciclo E2: Movements over the year (griglia deal × mesi) — design spec

**Date:** 2026-12-22
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-21-pipeline-reporting-evolution-and-year-grid-brief.md` (ciclo E2, punti 5-9; domande aperte 6-8)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — una rotta di lettura nuova (`GET /api/pipeline-reporting/year-grid`, admin/sysadmin) e il rendering di dati utente (nomi di deal e clienti nella griglia, solo binding di testo)

Il ciclo aggiunge alla card Movements di `pipeline-reporting.html` una seconda vista, "Over the year": una griglia con una riga per deal dell'anno del pipeline e una colonna per mese, gennaio–dicembre, ogni cella la fase del deal a quel fine mese ripetuta in ogni mese (variante 1 del mock-up). La alimenta una rotta di lettura nuova; ordinamento e filtri girano nel browser. Nessuna migrazione, nessuna scrittura.

Mock-up di riferimento: https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR, sezione "Movements over the year", variante 1. Nessuna tavola di Claude Design per questa vista: la verifica visiva confronta con il mock-up e con lo stile della card Movements attuale (tavole PR-09, PR-21, PR-24).

## 1. Fatti verificati (2026-12-22, su `main` a `35e67e6f`)

- **Righe di deal:** `pipeline_snapshot_deals` (migrazione 042) tiene per snapshot `cost_grid_id`, `proposal_name`, `pipeline_year`, `stage`, `client_id`, `client_name`, `currency`, `fee_original`, `fee_eur`; nessuna FK verso deal o clienti, quindi una proposta cancellata resta negli snapshot vecchi.
- **Righe live:** `dealRowsSql()` (`api/src/services/pipeline-snapshots.js:25-36`) produce le stesse colonne per ogni proposta la cui versione di riferimento non è Draft e ha un anno di pipeline, Canceled compreso; `readDeals({ year, snapshotId: null })` le filtra per anno.
- **Draft:** non è mai una riga di deal, quindi non compare in nessuno snapshot né lettura live.
- **Today lato server:** `todayInRome()` (`api/src/lib/dates.js:223`) dà il giorno Europe/Rome.
- **Rotte esistenti:** `api/src/routes/pipeline-snapshots.js`, tutte `requireAuth, requireAdmin`, con `yearError` per il parametro `year`.
- **Drawer:** `openDeal(costGridId, $event)` apre la storia del deal (`pipeline-reporting.html:458`).
- **Card Movements:** `pipeline-reporting.html:436-…`, intestazione `.pr-movements-head`, righe da `js/lib/pipeline-movements.js`.
- **Regola di Today di E1:** solo nell'anno in corso, nella colonna del suo mese finché quel mese non ha uno snapshot `month_end` proprio (`js/lib/pipeline-evolution-series.js`).

## 2. Architettura e file

**Nuovi**

| File | Contenuto |
|---|---|
| `api/src/lib/pipeline-year-grid.js` + `.test.js` | `buildYearGrid({ year, todayIso, monthEnds, live })`, pura, `node:test` (§3). |
| `js/lib/pipeline-year-grid.js` + `.test.js` | `yearGridRows(grid, { sort, stages, client, currencies })`, `monthsInStage(cells)`, puri, vitest (§5). |

**Toccati**

- `api/src/services/pipeline-snapshots.js`: `readYearGrid(year)` legge gli snapshot `month_end` dell'anno e le loro righe di deal, e le righe live, e chiama `buildYearGrid`.
- `api/src/routes/pipeline-snapshots.js`: `GET /api/pipeline-reporting/year-grid?year=Y`.
- `js/api.js`: `Api.pipelineReporting.yearGrid(year)`.
- `test-api.js`: casi della rotta.
- `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-view.js` (parametro `mov` nell'URL) e i loro test.
- `handbook/restricted/ARCHITECTURE.md` §5 (rotta nuova, pretesa da `scripts/architecture-guard.test.js`).

## 3. Rotta e modello server

`GET /api/pipeline-reporting/year-grid?year=Y`, `requireAuth, requireAdmin`. `year` non a quattro cifre → `400 { error }`.

Risposta:

```json
{
  "year": 2026,
  "months": [ { "month": 1, "asOf": "2026-01-31", "snapshotId": "…", "source": "snapshot" }, … ],
  "deals": [ {
    "costGridId": "…", "name": "…", "clientId": "…", "clientName": "…", "currency": "EUR",
    "current": { "stage": "Committed", "feeOriginal": 1000, "feeEur": 1000, "month": 12 },
    "cells": [ null, { "stage": "SIP", "feeOriginal": 1000, "feeEur": 1000, "feeChanged": false }, … ]
  } ]
}
```

- **`months`:** sempre 12 elementi, gennaio–dicembre. `source`:
  - `'snapshot'`: c'è uno snapshot `month_end` con `asOf` in quel mese dell'anno (`snapshotId`, `asOf`);
  - `'today'`: solo se l'anno è quello di `todayInRome()`, il mese è il suo e non ha uno snapshot proprio (`snapshotId` `null`, `asOf` = oggi); dati dalle righe live;
  - `null`: mese non registrato (futuro, o prima del primo fine mese).
- **Righe (`deals`):** ogni `cost_grid_id` che compare in una colonna con dati con `pipeline_year = Y` (uno snapshot del mese o, per Today, le righe live). Un deal uscito dall'anno resta. Ordine della risposta: `name`, poi `costGridId`.
- **`cells`:** 12 elementi; per un mese con dati, la riga del deal in quella colonna con `pipeline_year = Y` dà `{ stage, feeOriginal, feeEur, feeChanged }`; un deal assente in quella colonna (non ancora creato, in Draft, in un altro anno) dà `null`. Per un mese con `source: null` la cella è `null` e la distingue `months[i].source`.
- **`stage`:** uno fra `SIP`, `Expected`, `Anticipated`, `Committed`, `Canceled`.
- **`feeChanged`:** `true` quando la cella precedente con dati del deal (il mese con dati più vicino prima, saltando i mesi non registrati e le celle `null`) ha `feeOriginal` o `currency` diversi; `false` alla prima cella del deal.
- **`current`:** la cella dell'ultima colonna con dati in cui il deal compare, con il suo `month` (1-12); il deal uscito dall'anno ha quindi il suo ultimo valore noto.
- **`name`, `clientName`, `currency`:** quelli di `current`.
- Nome, cliente, etichette: dati, mai markup.

## 4. Vista nella card Movements

- **Selettore** nell'intestazione della card: `[ Between dates | Over the year ]`, gruppo `md-seg` con `aria-pressed`. "Between dates" è la vista di oggi, invariata.
- **URL:** `mov=year` solo con "Over the year" (default omesso); un valore sconosciuto ripiega su "Between dates" e l'URL viene corretto (`parseReportingUrl`, `resolveReportingState`, `reportingSearch`); il cambio usa `history.replaceState`.
- **Caricamento:** la griglia si chiede solo all'apertura di "Over the year" o all'avvio con `mov=year`, una volta per anno (cache in memoria per anno); il cambio d'anno la richiede di nuovo; errore → banner nella card con Retry; scheletro durante il caricamento.
- **Indipendente da As of, Compare e Total/Weighted:** la griglia mostra sempre l'anno intero e valori reali.
- **Tabella:** `<table>` dentro un contenitore che scorre in orizzontale (`overflow-x: auto`) nella card.
  - Intestazione `<th scope="col">`: Deal, Client, Fee, poi i 12 mesi (`Jan` … `Dec`); la colonna del mese di Today ha l'etichetta "Today" e lo sfondo evidenziato del mock-up.
  - Colonna Deal `position: sticky; left: 0`, `<th scope="row">` con un `<button>` che apre il drawer (`openDeal`); un clic sul resto della riga fa lo stesso.
  - Fee: `current.feeEur` con `formatMoney(…, 'EUR', currencies, { rounded: true })`.
  - **Cella:**
    - pill della fase con le classi e i colori di fase (`--pipeline-<stage>-bg/-color`), testo `SIP`, `Exp`, `Ant`, `Com`, `Lost` (Canceled);
    - punto pieno dopo l'etichetta quando `feeChanged`;
    - "—" in grigio quando la cella è `null` in un mese con dati;
    - cella vuota tratteggiata (token di bordo) quando il mese ha `source: null`;
    - `title` della cella: "<Mese>: <fase>, <fee nella valuta del deal>[, fee changed]" o "<Mese>: not in the pipeline" o "<Mese>: no month-end snapshot".
- **Ordinamento** (menu "Sort by", default "Current stage"):
  - **Current stage:** Committed, Anticipated, Expected, SIP, Lost, poi i deal usciti dall'anno (`current.month` < ultima colonna con dati); a parità, fee decrescente, poi nome;
  - **Fee:** `current.feeEur` decrescente;
  - **Months in stage:** `monthsInStage` decrescente (le colonne con dati consecutive, dalla più recente indietro, con la stessa fase di `current`);
  - **Name:** alfabetico.
- **Filtri:** "Stage" (checkbox multiple: le cinque fasi e "Left the year", tutte spuntate di default) e "Client" (menu con "All clients" e i clienti presenti nelle righe, alfabetici). Il conteggio "N of M deals" accanto ai filtri.
- **Stati:**
  - anno senza fine mese propri: le frasi di E1 sopra la griglia ("No month-end snapshot of <year> yet. Months fill in as each month ends." nell'anno in corso, "<year> has not started yet." per un anno futuro, "No month-end snapshot of <year>." per un anno passato), con le righe di Today se esistono;
  - nessuna riga: "No deals in <year>.";
  - nessuna riga dopo i filtri: "No deals match the filters." con "Clear filters".
- **Sotto 768px:** colonna Deal più stretta con ellissi, pill compatte (solo l'iniziale della fase), Client e Fee nascoste nella tabella e lette nel `title` del nome; la pagina non scorre in orizzontale; i controlli di ordinamento e filtro vanno a capo.
- **Testo dal server** solo con `{{ }}`, mai `v-html`.

## 5. Modello del browser

`yearGridRows(grid, { sort, stages, client, currencies })` → `{ months, rows, clients, total, shown }`:
- `months`: 12 `{ month, label, source, isToday }`;
- `rows`: righe filtrate e ordinate, ognuna `{ costGridId, name, clientName, feeText, currentStage, left, monthsInStage, cells: [{ kind: 'stage'|'absent'|'unrecorded', stage, short, compact, feeChanged, title }] }`;
- `left`: il deal non compare nell'ultima colonna con dati;
- `clients`: i clienti distinti delle righe non filtrate, alfabetici;
- `total`, `shown`: righe prima e dopo i filtri.

`monthsInStage(cells, months)` conta le colonne con dati consecutive dalla più recente in cui compare il deal.

## 6. Test, verifica visiva, documenti

**node:test** (`api/src/lib/pipeline-year-grid.test.js`): 12 mesi; mese con snapshot, Today nell'anno in corso nel suo mese, nessun Today in un mese con snapshot proprio né in un altro anno; riga di un deal comparso a metà anno (`null` prima); Canceled → `stage: 'Canceled'`; deal passato a un altro anno o in Draft → `null` dopo; `feeChanged` sul fee originale e sulla valuta, non sull'EUR, saltando mesi non registrati; `current` dell'ultima colonna con dati; snapshot `month_end` di un altro anno ignorato.

**test-api.js:** 401 senza sessione, 403 per un `user`, 400 su `year=abc`, 200 con 12 `months` e la forma delle celle.

**vitest:** `js/lib/pipeline-year-grid.test.js` (ordinamenti, filtri, "Left the year", `monthsInStage`, celle e `title`); `js/lib/pipeline-reporting-view.test.js` (`mov`); `js/lib/pipeline-reporting-page.test.js` (selettore, caricamento pigro e cache per anno, Retry, riga che apre il drawer, nome sticky, nessun `v-html`); guardie `nav-shell-guard`, `page-head-guard`, `money-guard`, `dates-guard`, `foundations-guard`, `security-headers-guard`, `save-contract-guard`, `architecture-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`, `tokens`.

**Verifica visiva** (`scripts/shoot.mjs`, stack di branch, 1440/1024/390): anno in corso con fine mese gennaio–novembre e Today in dicembre, un deal Canceled, un deal spostato a un altro anno, un cambio di fee, un deal comparso a metà anno; anno futuro vuoto; filtri attivi; drawer aperto da una riga. Dati preparati solo sul DB del branch. Confronto con il mock-up, variante 1.

**Documenti:** `docs/pages/pipeline-reporting.md`; `docs/js/lib.md` (`pipeline-year-grid.js`); `docs/api/lib.md` (`pipeline-year-grid.js`); la rotta in `handbook/restricted/ARCHITECTURE.md` §5 e nel file che documenta le rotte di `pipeline-snapshots.js` (`docs/api/pipeline-snapshots.md`); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md`; `handbook/restricted/TEST_CASES.md`.

## Criteri di accettazione

1. **Griglia** — "Over the year" mostra una riga per deal dell'anno e le colonne gennaio–dicembre; ogni cella con dati mostra la fase a quel fine mese, ripetuta quando non cambia.
2. **Assenza e mesi non registrati** — Un mese in cui il deal non era nel pipeline (non creato, Draft, altro anno) mostra "—"; un mese senza snapshot è vuoto e tratteggiato; Draft non compare mai.
3. **Today** — Solo nell'anno in corso, nella colonna del suo mese finché quel mese non ha uno snapshot di fine mese, con l'etichetta "Today".
4. **Fee changed** — Un cambio del fee nella valuta del deal rispetto al fine mese precedente con dati mette il punto nella cella; un solo movimento di cambio no.
5. **Deal usciti** — Un deal Canceled mostra "Lost" dal mese in cui lo è; uno passato a un altro anno o in Draft mostra "—" dopo; la riga resta e il filtro "Left the year" la nasconde.
6. **Drawer** — Un clic sulla riga o sul nome apre il drawer della storia di quel deal.
7. **Ordinamento e filtri** — Current stage, Fee, Months in stage e Name ordinano come indicato; i filtri Stage e Client cambiano le righe e il conteggio "N of M deals".
8. **URL** — `mov=year` riapre la griglia da un link; un valore sconosciuto ripiega su "Between dates" e l'URL viene corretto.
9. **Rotta** — `GET /api/pipeline-reporting/year-grid` risponde 401 senza sessione, 403 per un `user`, 400 per un anno non valido.
10. **Testo** — Nomi di deal e clienti con markup appaiono come testo.
11. **Schermi piccoli** — A 1024 e 390 la griglia scorre nella card con la colonna Deal visibile; la pagina non scorre in orizzontale.
12. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §6 confrontati con il mock-up, con il confronto riportato.

## Scope escluso

Ricostruzione dei mesi prima del primo snapshot di fine mese dal `change_log`; esportazioni; filtri per owner e POT e tab Clients (ciclo 6); paginazione e virtual scroll; ordinamento e filtri nell'URL; on-request snapshots nella griglia (solo fine mese e Today).

## Decisioni aperte

1. **Una rotta che restituisce la griglia già ruotata, con il pivot puro lato server.** Alternativa scartata: 12 chiamate a `/deals` dal browser; righe grezze snapshot × deal ruotate nel browser. Perché: una richiesta sola, come chiede il Brief, e Today deciso sul giorno Europe/Rome dal server.
2. **Fee attuale = l'ultima colonna con dati in cui compare il deal, in EUR.** Alternativa scartata: "—" o € 0 per i deal usciti. Perché: resta leggibile quanto valeva il deal perso o spostato.
3. **Ordinamento di default per fase attuale, poi fee decrescente; ordinamento e filtri fuori dall'URL, solo `mov=year` dentro.** Alternativa scartata: tutto nell'URL. Perché: in E1 l'URL porta solo la vista; i filtri sono un'esplorazione locale.
4. **Nessuna paginazione né virtual scroll fino a 500 righe.** Alternativa scartata: righe limitate o paginate. Perché: è la stima dell'utente (150–500 deal per anno) e una tabella di quella dimensione si regge senza.
5. **Mesi non registrati tratteggiati, distinti da "—".** Alternativa scartata: "—" per entrambi. Perché: "deal non nel pipeline" e "mese senza snapshot" sono fatti diversi, e il mock-up li distingue.
6. **Deal uscito dall'anno: riga mostrata di default, "Lost" da Canceled, "—" dopo un cambio d'anno o il ritorno a Draft, filtro "Left the year".** Alternativa scartata: righe nascoste di default. Perché: decisione dell'utente.
7. **Punto "fee changed" sul fee nella valuta del deal (o sulla valuta) rispetto alla cella precedente con dati.** Alternativa scartata: valore EUR; ogni modifica dentro il mese dal `change_log`. Perché: decisione dell'utente; un movimento di cambio non è un cambio del deal.
8. **Sotto 768px Client e Fee escono dalla tabella e vanno nel `title` del nome; pill con la sola iniziale.** Alternativa scartata: tutte le colonne anche sul telefono. Perché: a 390px tre colonne fisse lascerebbero ai mesi pochi pixel.

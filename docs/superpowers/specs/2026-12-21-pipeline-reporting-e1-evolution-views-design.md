# Pipeline reporting, ciclo E1: viste di Evolution (asse annuale, dettaglio per fase, Lines, Table, Mix, on-request, Lost) e pill degli anni — design spec

**Date:** 2026-12-21
**Brief started:** 2026-12-21 22:05
**Brief:** `docs/superpowers/briefs/2026-12-21-pipeline-reporting-evolution-and-year-grid-brief.md` (ciclo E1; il ciclo E2 "Movements over the year" ha un suo Spec)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering of user data (etichette degli snapshot on-request e nomi in popover, dettaglio e tabella, solo binding di testo); nessuna rotta, nessuna scrittura

Il ciclo porta la card Evolution di `pipeline-reporting.html` su un asse fisso gennaio–dicembre dell'anno del pipeline, aggiunge il dettaglio per fase di un mese (popover, dettaglio fissato, bottom sheet sul telefono), due viste nuove (Lines, Table), il selettore Amount | Mix e due opzioni (on-request, Lost), e corregge le pill degli anni. Solo frontend; nessuna migrazione, nessun riavvio.

Mock-up di riferimento: https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR (opzione E = Lines). Non ci sono tavole di Claude Design per queste viste: la verifica visiva confronta con il mock-up e con lo stile delle tavole attuali (PR-09, PR-21, PR-24).

## 1. Fatti verificati (2026-12-21, su `main` a `3230db59`)

- **Colonne oggi:** gli ultimi 12 `month_end` per `asOf`, poi Today; gli `on_request` sono scartati (`js/lib/pipeline-evolution-chart.js:85-90`, `MAX_COLUMNS = 12`).
- **Valori oggi:** solo il totale compatto sopra la colonna e un'`aria-label` con data, totale e target; nessun valore per fase visibile.
- **Clic su una colonna:** `selectAsOf(id)` (`pipeline-reporting.html:245`).
- **Dati disponibili senza richieste nuove:** ogni elemento di `GET /api/pipeline-snapshots?year` ha `stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } }` dell'anno richiesto e `weights`; la lettura live `today` è già caricata; la storia del target è in `targets`.
- **Draft:** non è mai una riga di deal (`api/src/services/pipeline-snapshots.js:23-34`), quindi non compare in nessuno snapshot né lettura.
- **Pill degli anni:** `yearPill` (`js/lib/pipeline-reporting-view.js:68-71`) restituisce `'Closed'` per un anno passato e `'Current'` per ogni altro anno attivo, quindi oggi 2026 e 2027 sono entrambi "Current".

## 2. Architettura e file

**Nuovi**

| File | Contenuto |
|---|---|
| `js/lib/pipeline-evolution-series.js` + `.test.js` | `buildEvolutionSeries(input)` e `columnDetail(item, opts)`, puri (§3). |
| `js/lib/pipeline-evolution-lines.js` + `.test.js` | `buildEvolutionLines(series, opts)`: geometria della vista Lines (§4.2). |

**Toccati**

- `js/lib/pipeline-evolution-chart.js` (+ test): la vista Stacked legge la serie (12 fasce fisse) invece della lista degli snapshot (§4.1).
- `js/lib/pipeline-reporting-view.js` (+ test): `yearPill` con `'Upcoming'` (§6); `evo`, `mix`, `ondemand`, `lost` nell'URL (§5); `buildEvolutionRows` per la vista Table (§4.3).
- `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`, `js/lib/pipeline-reporting-page.test.js`: controlli, tre viste, popover, dettaglio fissato, bottom sheet.
- Bump di ogni `?v=N` dei file versionati toccati.

## 3. Modello della serie

`buildEvolutionSeries({ year, currentYear, todayIso, snapshots, today, targets, reading, includeOnRequest, showLost })` → `{ months, isCurrentYear, hasData }`.

- `months`: sempre 12 elementi, da gennaio a dicembre di `year`, ognuno `{ month, label, source, asOf, snapshotId, stages, total, lost, weights, target, onRequest }`.
- `source`:
  - `'snapshot'`: lo snapshot `month_end` il cui `asOf` è l'ultimo giorno di quel mese di `year`; snapshot di altri anni ignorati;
  - `'today'`: solo se `year === currentYear` e il mese è quello di `todayIso` e non ha uno snapshot proprio; dati dalla lettura live;
  - `null`: mese vuoto (futuro o senza snapshot).
- `stages`: le quattro fasi aperte nell'ordine Committed, Anticipated, Expected, SIP, ognuna `{ stage, amount, share }`; `amount` = totale di fase, in Weighted totale × peso dello snapshot / 100 arrotondato al centesimo (regola di `buildStageBar`); `share` = `amount / total` (le quattro sommano a 1; `null` con `total` 0). Canceled non è una fase aperta.
- `lost` (solo con `showLost`): `{ amount, share }`, `amount` = totale Canceled del mese (reale, mai pesato), `share` = `amount / (total + amount)`.
- `target`: la revisione in vigore all'ultimo giorno del mese (al giorno di oggi per il mese di Today), regola `targetInForce`.
- `onRequest` (solo con `includeOnRequest`): gli snapshot `on_request` con `asOf` nel mese, per `asOf` e `takenAt`, ognuno con `id`, `asOf`, `label`, `stages`, `total`, `lost`, `weights`.
- `hasData`: almeno un mese con `source` non nullo.
- **Mix** non cambia la serie: le viste leggono `share` invece di `amount`.

`columnDetail(item, { reading, mix, currencies })` → `{ title, rows: [{ stage, amountText, shareText, weightText }], totalText, targetText, gapText }`: importi con `formatMoney(…, 'EUR', currencies, { rounded: true })`, quote in percentuale intera, peso solo in Weighted, gap = target − totale (o "Over target"); senza target `targetText` "No target" e nessun gap. Vale per un mese e per un on-request.

## 4. Le tre viste

### 4.1 Stacked (`pipeline-evolution-chart.js`)

- 12 fasce fisse; un mese vuoto ha solo l'etichetta del mese in grigio.
- Colonna di un mese: pila Committed → SIP (SIP a strisce), valore compatto sopra; in Mix altezza 100% e quote al posto del valore.
- Today: la colonna del mese corrente, etichetta "Today · <giorno breve>", bordo distinto; la linea tratteggiata di Today dopo quella colonna.
- On-request: colonne sottili nella fascia del mese, alla posizione della loro data nel mese, colori di fase più chiari e bordo tratteggiato; titolo con data ed etichetta.
- Target a gradini, rombi delle revisioni, revisione programmata, marcatore "W": come oggi, sulle fasce; in Mix target, rombi e programmata non si disegnano.

### 4.2 Lines (`pipeline-evolution-lines.js`)

- Una linea per fase aperta, stessa scala; punti ai mesi con dati (fine mese e Today); SIP tratteggiato.
- Etichetta di fase all'estremità destra, sul punto dell'ultimo mese con dati, distanziate verticalmente se si sovrappongono.
- On-request: punti vuoti alla loro data, fuori dal tracciato della linea.
- Show Lost: una linea grigia in più (`lost.amount`, in Mix `lost.share`).
- Target a gradini sottile, solo in Amount.
- Area cliccabile: la fascia del mese, come Stacked.

### 4.3 Table (`buildEvolutionRows`)

- Righe dalla più recente: i mesi con dati e, con l'opzione, gli on-request intercalati per data ("On request · <etichetta>"); nessuna riga per i mesi vuoti.
- Colonne: mese (o data dell'on-request), Committed, Anticipated, Expected, SIP, Total o Weighted, Target; con Show Lost anche Lost. In Mix celle in percentuale e nessuna colonna Target.
- La riga di As of è evidenziata; un clic imposta As of.

### 4.4 Comune

- **Popover**: su hover e focus di una fascia (Stacked, Lines), di una colonna sottile o di un punto on-request; HTML posizionato nella card, legato con `aria-describedby`, contenuto da `columnDetail`; sparisce su `mouseleave`, `blur`, Esc; non prende il focus.
- **Clic** (o Invio, Spazio) su un mese o un on-request: `selectAsOf(id)` come oggi (`'today'` per Today) e apertura del **dettaglio fissato**: regione `role="region"` con titolo "<mese> detail" fra la card Evolution e i Movimenti, contenuto da `columnDetail`, pulsante ✕; si chiude anche scegliendo un altro As of da menu o ripristinando Today.
- **Sotto 768px**: niente popover; il tap imposta As of e apre il dettaglio in un **bottom sheet** (`role="dialog"`, `aria-modal="true"`, focus sul pulsante di chiusura, Esc e velo chiudono, focus restituito alla fascia); la pagina dietro non scorre; niente etichette di valore sulle pile; la tabella scorre dentro la card.
- **`aria-label`** di ogni mese: "<Mese>: Committed <importo>, Anticipated …, Expected …, SIP …, <Total|Weighted> <importo>, target <importo o none>. View this snapshot" (Today: "View today"); in Mix le quote al posto degli importi.
- Etichette e nomi dal server solo come testo, mai `v-html`.

## 5. Controlli, stato, URL

- Testata della card: `[ Stacked | Lines | Table ]` e `[ Amount | Mix ]` come gruppi di pulsanti con `aria-pressed`; checkbox native "Include on-request snapshots" e "Show Lost" (solo in Lines e Table). Tablet: a capo; telefono: i due gruppi su una riga, le due checkbox sotto.
- Stato `evo: { view: 'stacked'|'lines'|'table', mix: boolean, onRequest: boolean, lost: boolean }`.
- URL: `evo=lines|table` (Stacked omesso), `mix=1`, `ondemand=1`, `lost=1`, ognuno solo quando diverso dal default; un valore sconosciuto ripiega sul default e l'URL viene corretto (`parseReportingUrl`, `resolveReportingState`, `reportingSearch`); i cambi usano `history.replaceState` e non ricaricano dati.
- Nessuna richiesta nuova. Per un anno non "Current" la lettura live non entra nel grafico (tessere e Movimenti restano come oggi).

## 6. Pill degli anni

`yearPill(py, currentYear)`: `'Hidden'` se `active === false`; `'Closed'` se `py.year < currentYear`; `'Current'` se `py.year === currentYear`; `'Upcoming'` se `py.year > currentYear`. "Upcoming" con un token neutro. La scelta dell'anno all'apertura non cambia. Solo l'anno "Current" ha la colonna Today.

## 7. Stati

- Anno senza snapshot di fine mese suoi: 12 fasce vuote; anno "Current" con la colonna Today e la riga "No month-end snapshot of <anno> yet. Months fill in as each month ends."; anno "Upcoming": "<anno> has not started yet."; in Table la stessa frase al posto delle righe.
- Caricamento e errore: come oggi (scheletro della card, banner della pagina).
- Mix con totale zero: quote "—".
- Show Lost senza deal persi: linea a zero, colonna "€ 0".

## 8. Test, verifica visiva, documenti

**Vitest:**
- `pipeline-evolution-series.test.js`: 12 mesi; snapshot di fine mese di un altro anno ignorato; Today solo nell'anno corrente e nel suo mese; mese con il proprio snapshot senza Today; Weighted con i pesi di ogni snapshot; quote che sommano a 1; Lost; on-request nel mese giusto; target al fine mese; `columnDetail`. Fixture con la forma reale (pesi minuscoli, chiavi di `stages` maiuscole).
- `pipeline-evolution-lines.test.js`: punti, scala, etichette sull'ultimo mese con dati, punti vuoti on-request, linea Lost.
- `pipeline-evolution-chart.test.js`: aggiornato all'asse fisso, colonne sottili on-request, Mix.
- `pipeline-reporting-view.test.js`: `yearPill` (Upcoming), parametri `evo`/`mix`/`ondemand`/`lost` e ripiego, `buildEvolutionRows`.
- `pipeline-reporting-page.test.js`: popover su focus ed Esc, dettaglio fissato e ✕, bottom sheet, controlli che scrivono l'URL, nessun `v-html`.
- Guardie verdi: `nav-shell-guard`, `page-head-guard`, `money-guard`, `dates-guard`, `foundations-guard`, `security-headers-guard`, `save-contract-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`, `tokens`.

**Verifica visiva** (`scripts/shoot.mjs`, stack di branch, 1440/1024/390): le tre viste × Amount/Mix; anno "Current" con Today; anno "Upcoming" vuoto; on-request inclusi; Lost; popover; dettaglio fissato; bottom sheet. Dati preparati solo sul DB del branch (snapshot presi via API e resi `month_end` con date di fine mese dell'anno corrente), come nel ciclo 5. Confronto con il mock-up e lo stile delle tavole PR-09/PR-21/PR-24.

**Documenti:** `docs/pages/pipeline-reporting.md`; `docs/js/lib.md` (moduli nuovi, `yearPill`, `buildEvolutionRows`); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md`; `handbook/restricted/TEST_CASES.md`.

## Criteri di accettazione

1. **Asse annuale** — Stacked, Lines e Table mostrano sempre gennaio–dicembre dell'anno scelto; i mesi senza snapshot restano vuoti; snapshot di fine mese di altri anni non compaiono.
2. **Today** — Solo l'anno "Current" ha Today, nella colonna del suo mese finché quel mese non ha uno snapshot di fine mese.
3. **Dettaglio** — Hover o focus su un mese mostrano importi e quote per fase, totale, target e gap; Esc o uscire lo nascondono.
4. **Dettaglio fissato** — Clic (o Invio/Spazio) su un mese imposta As of e mostra il dettaglio fra la card e i Movimenti, con ✕; a 390px lo mostra in un bottom sheet.
5. **Lines** — Una linea per fase aperta sulla stessa scala, etichette alle estremità, SIP tratteggiato.
6. **Table** — Righe dei mesi con dati, dalla più recente, con fasi, totale e target; un clic su una riga imposta As of.
7. **Mix** — Con Mix le tre viste mostrano quote che sommano a 100% per mese e nessun target.
8. **On-request** — Con il check attivo compaiono come colonne sottili, punti vuoti e righe marcate; spento, non compaiono.
9. **Lost** — Con Show Lost, Lines ha una linea grigia e Table una colonna Lost; nelle pile non c'è.
10. **URL** — `evo`, `mix`, `ondemand`, `lost` riaprono la stessa vista da un link; un valore sconosciuto ripiega e l'URL viene corretto.
11. **Pill** — L'anno in corso è "Current", un anno futuro "Upcoming", uno passato "Closed".
12. **Draft** — Nessuna vista mostra Draft.
13. **Schermi piccoli** — A 1024 e 390 nessuno scroll orizzontale della pagina; la tabella scorre nella card.
14. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §8 confrontati con il mock-up, con il confronto riportato.

## Scope escluso

La griglia "Movements over the year" (ciclo E2); vista flussi (D), vista 100% separata (A), small multiples con scale proprie (C); ricostruzione dei mesi prima del primo snapshot di fine mese; esportazioni; tab Clients e filtri owner/POT; Lost nelle pile.

## Decisioni aperte

1. **Asse fisso gennaio–dicembre dell'anno del pipeline per tutte le viste, Stacked compreso; i mesi si riempiono man mano.** Alternativa scartata: ultimi 12 fine mese (oggi); anno più i mesi precedenti con deal. Perché: decisione dell'utente, il pipeline è sempre di 12 mesi e le pile non devono contare mesi fuori dall'anno.
2. **Today solo nell'anno "Current", nella colonna del suo mese.** Alternativa scartata: Today come tredicesima colonna; un segno di Today prima di gennaio per un anno futuro. Perché: decisione dell'utente, un pipeline non in corso non ha un oggi.
3. **Pill: "Current" solo per l'anno in corso, "Upcoming" per gli anni futuri.** Alternativa scartata: lasciare "Current" a ogni anno non passato. Perché: decisione dell'utente; con la regola di oggi più anni sono "Current" e Today non avrebbe un anno unico.
4. **On-request (con il check) come colonne sottili nella fascia del mese, punti vuoti sulle linee, righe in tabella.** Alternativa scartata: check solo in tabella. Perché: decisione dell'utente.
5. **Amount | Mix in tutte e tre le viste; in Mix niente target.** Alternativa scartata: Mix solo in Lines. Perché: decisione dell'utente; Mix nelle pile sostituisce la vista A al 100%.
6. **Lost come opzione solo in Lines e Table, spenta di default, dal totale Canceled di ogni snapshot.** Alternativa scartata: Lost anche nelle pile. Perché: impilato sopra le fasi aperte falserebbe il totale del pipeline.
7. **Controlli nella testata della card e quattro parametri nell'URL, scritti solo se diversi dal default.** Alternativa scartata: check solo locali. Perché: decisione dell'utente; un link copiato riapre la stessa vista.
8. **Dettaglio: popover su hover/focus, dettaglio fissato al clic; sul telefono bottom sheet.** Alternativa scartata: dettaglio fissato sotto il grafico anche sul telefono. Perché: decisione dell'utente.
9. **Un modello di serie unico da cui derivano le tre viste; nessuna rotta nuova.** Alternativa scartata: tre modelli separati; una rotta server della serie. Perché: una sola regola per mesi, Today, on-request e Mix, e i dati sono già negli elementi della lista e nella lettura live.
10. **Verifica visiva contro il mock-up, senza tavole di Claude Design.** Alternativa scartata: chiedere tavole nuove prima del ciclo. Perché: le viste nuove riusano componenti e stile delle tavole esistenti; il mock-up le ha già fatte vedere all'utente.

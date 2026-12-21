# Pipeline reporting, ciclo 5: grafico di evoluzione, drawer della storia del deal, Take snapshot, tab Snapshots — design spec

**Date:** 2026-12-21
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-21-pipeline-reporting-c5-handoff.md` (riga 5 della serie); input di design: `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` §3 (P3), §7 testata, §7.1 punti 4, 6, 7, §7.4, §8, §9 e `2026-12-17-brief-claude-design-pipeline-reporting.md` §2 (normativo)
**Scenario:** 1 (nuova feature)
**Security surface:** yes — permissions (rotta nuova di lettura `requireAuth, requireAdmin`; la scrittura Take snapshot e il Retry restano sulle rotte admin esistenti), input (etichetta dello snapshot, `costGridId` nella query, testo dell'errore registrato mostrato nel banner, tutti solo con binding di testo), abuso (limite di frequenza su `POST /api/pipeline-snapshots`)

Il ciclo completa l'Overview di `pipeline-reporting.html` con il grafico di evoluzione e il drawer della storia di un deal, aggiunge Take snapshot (testata, modale, "Take first snapshot") e rende Snapshots un tab vero, con la Target history e il banner dello snapshot di fine mese fallito. Il backend riceve una rotta di lettura (storia del deal), le somme per fase in ogni elemento della lista degli snapshot e un limite di frequenza sullo snapshot su richiesta. Nessuna migrazione.

Tavole del ciclo, in `docs/superpowers/design/Pipeline-Reporting/boards/`; valori esatti in `source/PipelineReporting.dc.html` e `source/PipelineReportingResponsive.dc.html`.

| Tavola | Sezione |
|---|---|
| PR-09 (Overview con il grafico) | §4 |
| PR-13 (drawer della storia del deal) | §5 |
| PR-14 (modale Take snapshot) | §6 |
| PR-19 (tab Snapshots, Target history) | §7 |
| PR-21 (Overview su tablet e telefono, icona Take snapshot) | §4, §6, §8 |
| PR-24 (Snapshots a schede e drawer a tutto schermo sul telefono) | §5, §7, §8 |
| PR-25b ("Take first snapshot", grafico con solo Today) | §4, §6 |
| PR-25f (snapshot di fine mese fallito, Retry) | §7 |
| PR-25g (marcatore "W" fra due colonne) | §4 |
| PR-25h (cambio di target programmato oltre Today) | §4 |
| PR-20 | variante scartata (P3), nessuna sezione |

## 1. Fatti verificati (2026-12-21, su `main` a `7b0f5fe7`)

- **Lista degli snapshot:** `GET /api/pipeline-snapshots?year` risponde per ogni snapshot `id, asOf, kind, label, takenAt, takenBy, late, phasingRecorded, weights, deals, total, weighted` e `failedMonthEnd = { asOf, attemptedAt, error }`. **Non porta le somme per fase**: `itemOf` (`api/src/services/pipeline-snapshots.js`) le calcola già con `aggregateDeals` e le scarta. Gli snapshot sono globali: ogni snapshot vale per ogni anno.
- **Take snapshot e Retry:** `POST /api/pipeline-snapshots` `{ label? }` → `201` con l'elemento; etichetta non testo o oltre 80 caratteri → `400 SNAPSHOT_RULE`; più snapshot nello stesso giorno ammessi; nessun limite di frequenza. `POST /api/pipeline-snapshots/retry` → `201`, `409 SNAPSHOT_EXISTS`, `409 SNAPSHOT_BUSY`.
- **Errore del fine mese:** `takeMonthEnd` registra `String(err.message).slice(0, 1000)` in `pipeline_snapshot_runs.error`; `docs/api/pipeline-snapshots.md` dice che quel testo nomina la causa (es. il fee di una proposta oltre `NUMERIC(14,2)`), e che Retry riesce solo dopo averla corretta.
- **Target:** `GET /api/pipeline-years/:id/targets` (admin) risponde la storia dalla più recente: `{ id, amount, change, effectiveDate, reason, enteredAt, enteredBy: { id, name } | null, status: 'inForce' | 'scheduled' | 'past' }`; `Api.pipelineYears.targets(id)` esiste.
- **Registro:** `change_log` (migrazione 037) ha per ogni salvataggio di una versione una riga `entity_type = 'cost_grid_version'`, `entity_id` = id della versione, `action` `create` / `update` / `delete`, `user_id`, `at`, e `snapshot` = intestazione della versione (`cost_grid_id`, `label`, `pipeline`, `pipeline_year`, `currency`, `currency_rate`, …) più `structure.phases[].tasks[].roles[]` con `days`, `rate_override`, `hourly_rate`. Indice `(entity_type, entity_id, version)`. Publish (`UPDATE … SET pipeline = 'SIP'`) passa da `versionedWrite`, quindi è registrato.
- **Il fee di un deal** è `Σ days × COALESCE(rate_override, voce del ratecard, roles.hourly_rate, 0)` (`api/src/lib/pot-fee-sql.js`), diviso per `currency_rate` (0 vale 1). La voce del ratecard non è nella `structure` del registro; il Save con struttura scrive sempre `rate_override` (CLAUDE.md, "Rate consistency").
- **Main stack, letto oggi:** nessuno snapshot; `change_log` ha 70 righe `cost_grid_version` (19 `create`, 51 `update`, dal 2026-12-15), con 33 cambi di `pipeline` fra righe consecutive della stessa versione. Il drawer ha quindi una storia reale anche senza snapshot.
- **POT:** `pots` ha `client_id` **o** `client_group_id`, `year`; un cliente può avere un POT suo e uno del suo gruppo nello stesso anno.
- **Grafici:** Chart.js 4.4.0 è ammesso dalla CSP (`nginx.conf`) e caricato da `portfolio.html` e `program.html`; Chart.js non legge `var()`. `style-src` ammette `'unsafe-inline'`, quindi un SVG con attributi di stile e `var(--token)` è servibile.
- **Scritture dal browser:** `apiSave(method, path, body)` (`js/lib/save.js`) per path, senza metodi `Api.*` di scrittura (es. `js/pages/master-pipelines.js`).
- **Limite di frequenza:** `createLimiter({ windowMs, max })` (`api/src/lib/rate-limit.js`, in memoria, un processo) è già usato da `api/src/routes/auth.js`.
- **Master Data:** `master-pipelines.html` mostra "Open in Pipeline reporting" disabilitato con "Not available yet." in due menu "⋯" e nella testata dei POT targets; `docs/prd/master-data.md` dice "shown disabled until that page exists".
- **Pagina oggi:** vedi `docs/pages/pipeline-reporting.md`; `resolveReportingState` restituisce sempre `tab: 'overview'`; i tre tab futuri hanno `aria-disabled="true"`, `tabindex="0"`, nessun `aria-controls`.
- **Ultima migrazione:** 043.

## 2. Architettura e file

**Nuovi**

| File | Contenuto |
|---|---|
| `js/lib/pipeline-evolution-chart.js` + `.test.js` | `buildEvolutionChart(input)`, pura: colonne, segmenti, scala, gradini del target, pietre miliari, marcatori "W", tacche dell'asse (§4). |
| `js/lib/pipeline-deal-history.js` + `.test.js` | `buildDealHistory(answer, currencies)`, pura: tessere, punti della linea del fee, voci della timeline (§5). |
| `api/src/lib/deal-history.js` + `.test.js` | `structureFee(snapshot)`, `stageEvents(rows)`, `inStageSince(events, versionId, firstRowAt)`, pure (`node:test`) (§5). |

**Toccati**

- `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`: grafico, drawer, modale, Take snapshot, tab Snapshots, banner del fallimento, tab accessibili.
- `js/lib/pipeline-reporting-view.js`: `tab` nell'URL (§3), `buildSnapshotRows` per la tabella del tab Snapshots (§7).
- `js/api.js`: `Api.pipelineReporting.dealHistory(costGridId)` (solo `GET`). Le due scritture usano `apiSave` per path.
- `api/src/routes/pipeline-snapshots.js`: rotta `GET /api/pipeline-reporting/deal-history`; limite di frequenza su `POST /api/pipeline-snapshots`.
- `api/src/services/pipeline-snapshots.js`: `stages` in ogni elemento della lista; `readDealHistory(costGridId)`.
- `master-pipelines.html`, `js/pages/master-pipelines.js`: "Open in Pipeline reporting" abilitato (§9).
- `test-api.js`: casi nuovi dopo `SNP-19` (§10).
- Bump di ogni `?v=N` dei file versionati toccati su tutte le pagine che li caricano, `api.js` compreso (CLAUDE.md "Cache-busting").

**Backend:** una rotta nuova, nessuna migrazione; al merge Gate 4 riavvia `pdash-api` (unica deroga di CLAUDE.md).

## 3. URL, tab, caricamento

**Parametro `tab`:** `overview` (predefinito, omesso) o `snapshots`. `clients`, `phasing` e ogni altro valore ripiegano su `overview` e l'URL viene corretto, come gli altri parametri del ciclo 4. Cambiare tab aggiorna l'URL con `history.replaceState` e non ricarica i dati.

**Tab accessibili** (pattern WAI-ARIA tabs, attivazione manuale):
- ogni tab ha `id` e `aria-controls`; il pannello Overview e il pannello Snapshots hanno `role="tabpanel"` e `aria-labelledby`;
- tabindex mobile: il solo tab selezionato ha `tabindex="0"`, gli altri `-1`; ←/→ spostano il focus fra i quattro tab (a capo agli estremi), Home/End al primo e all'ultimo; Invio, Spazio o clic attivano;
- Clients e Phasing restano `aria-disabled="true"` con "Coming soon": ricevono il focus con le frecce, non si attivano.

**Caricamento.** A quanto carica oggi `load()` si aggiungono, nella stessa promessa tutto-o-niente:
- la storia del target dell'anno (`Api.pipelineYears.targets(id)`, cache per anno);
- la lettura `today` quando As of è uno snapshot (serve alla colonna Today del grafico); quando As of è Today è già quella caricata.

Il tab attivo non cambia cosa si carica.

**Cache dopo una scrittura.** Dopo un Take snapshot o un Retry riusciti si svuotano la cache delle liste di snapshot (tutti gli anni, perché gli snapshot sono globali), le letture `today` e la cache del drawer; si ricarica l'URL corrente **tenendo il Compare scelto** (passato esplicito a `load`), così il confronto non salta sullo snapshot appena preso. Le letture di snapshot restano in cache: non cambiano mai.

## 4. Grafico di evoluzione (PR-09, PR-21, PR-25b, PR-25g, PR-25h)

**Posto:** card "Evolution" fra la barra e i Movimenti, sottotitolo "<Total|Weighted> amount at each month-end snapshot · click a month to view the pipeline as of that date" (tablet e telefono: "tap a month to view it"), legenda delle quattro fasi, "Target in force", "Target change".

**Resa:** SVG costruito dal template Vue sul modello di `buildEvolutionChart`; colori e strisce di SIP dai token `--pipeline-*` (`fill="var(--…)"`); nessuna libreria.

**Colonne.** Gli ultimi 12 snapshot `month_end` della lista (più vecchi a sinistra) più Today. Gli `on_request` non si disegnano. Ogni colonna impila Committed, Anticipated, Expected, SIP (a strisce) dal basso: in Total il totale di fase dell'elemento (`stages`, §10 backend), in Weighted totale × peso dello snapshot / 100 arrotondato al centesimo, come `buildStageBar`. Sopra la colonna l'importo compatto (`formatMoneyCompact`); sotto la data breve ("Oct 31"), "Today · Dec 21" per l'ultima.

**Scala.** Massimo fra colonne e importi del target disegnati, × 1,1, arrotondato a un passo "tondo"; quattro linee orizzontali (0, ⅓, ⅔, massimo) con etichette compatte.

**Linea del target**, sempre sullo stesso valore in Total e in Weighted:
- per ogni colonna, il target in vigore alla sua data (revisione con data di efficacia ≤ data, come `targetInForce`); segmenti orizzontali uniti a gradino a metà fra due colonne;
- a ogni revisione con data di efficacia fra due colonne (o fra la colonna più vecchia e la prima, se ce n'è una prima), un rombo magenta pieno sul gradino con l'etichetta "<data breve> · <vecchio compatto> → <nuovo compatto>"; il motivo nel `title` del rombo e nel suo `aria-label`; la prima revisione ("Initial target") non ha rombo;
- la prossima revisione `scheduled` (la più vicina) aggiunge oltre Today uno spazio con la sua data sull'asse, un tratto tratteggiato fino a lì, un rombo vuoto e l'etichetta "Scheduled · <data breve> · <vecchio> → <nuovo>"; le altre programmate si leggono nella Target history (§7);
- all'estremità destra "Target <importo pieno>" del target in vigore oggi;
- anno senza revisioni: nessuna linea, nessuna etichetta.

**Marcatore "W":** solo in Weighted, un cerchio con "W" sopra il punto fra due colonne adiacenti (anche l'ultima month-end e Today) con pesi diversi; `title` e `aria-label` "Weights changed: 5 · 70 · 90 · 100 → 1 · 70 · 90 · 100".

**Today:** linea verticale tratteggiata magenta dopo la colonna Today (PR-09).

**Selezione e clic.** La colonna dell'As of corrente ha il bordo navy e, quando As of è uno snapshot, una fascia di sfondo (PR-25g); un As of `on_request` o fuori dalle 12 colonne non evidenzia nulla. Ogni colonna è un `<g role="button" tabindex="0">` con `aria-label` "<data>: <Total|Weighted> amount <importo pieno>, target <importo pieno o 'none'>. View this snapshot" (Today: "View today"); clic, Invio o Spazio chiamano `selectAsOf(id)` o `selectAsOf('today')`. Il grafico è cliccabile anche in sola lettura.

**Stati.** Nessuno snapshot: solo la colonna Today (PR-25b). Nessun deal: colonne a zero e linea del target. Caricamento: uno scheletro della card. L'SVG ha `role="group"` con `aria-label` "Evolution of the pipeline"; i valori sono nelle `aria-label` delle colonne.

**Schermi piccoli.** Tablet: stesso grafico, etichette delle pietre miliari e dei valori ridotte (PR-21). Sotto 768px: niente etichette dei valori né delle pietre miliari (restano rombi, "W", `title`), le colonne si restringono, nessuno scroll orizzontale; target tattile della colonna alto quanto il grafico.

## 5. Drawer della storia del deal (PR-13, PR-24)

### 5.1 Rotta — `GET /api/pipeline-reporting/deal-history?costGridId=<uuid>`

`requireAuth, requireAdmin`, nello stesso router. `costGridId` non UUID → `400`; nessuna riga di registro, nessuna riga di snapshot e nessuna proposta → `404`.

```
{ costGridId, proposalName, clientName, ownerName, pot: { name, kind: 'client'|'group' } | null,
  current: { versionId, versionLabel, stage, pipelineYear, currency, feeOriginal, feeEur } | null,
  inStageSince: { date, recorded: true } | { date: null, recorded: false },
  historyStartsAt,             // `at` della prima riga di registro della proposta, o null
  events: [                    // dalla più recente
    { type: 'snapshot', date, snapshotId, kind, label, stage, feeEur, weight },
    { type: 'stage', at, versionId, versionLabel, from, to, by, feeBefore, feeAfter },
    { type: 'published', at, versionId, versionLabel, stage, by, fee },
    { type: 'versionCreated', at, versionId, versionLabel, stage, by, fee } ] }
```

- **Versioni lette:** gli id delle versioni della proposta in `cost_grid_versions` più quelli presenti in `pipeline_snapshot_deals` per quel `cost_grid_id` (così una versione cancellata resta), poi le righe `change_log` di quelle versioni per indice, in ordine `(entity_id, version, id)`. Le righe `delete` si ignorano.
- **Eventi di fase** (`stageEvents`, pura): per righe consecutive della stessa versione con `pipeline` diverso, un `stage` con `from`/`to`; Draft → SIP è `published`; una riga `create` con fase diversa da Draft è `versionCreated`; le altre transizioni da o verso Draft non sono eventi. `by` = nome dell'utente di `user_id`, `null` se non c'è più. Ogni versione è etichettata con la sua `label`, mostrata quando la proposta ha più di una versione nel registro.
- **Fee prima → dopo** (`structureFee`, pura): `Σ days × COALESCE(rate_override, hourly_rate, 0)` sulla `structure` della riga, diviso per il suo `currency_rate` (0 vale 1), arrotondato al centesimo; prima = riga precedente della stessa versione, dopo = riga dell'evento. È la regola di `/budgets`; senza la voce del ratecard, che il registro non conserva.
- **Snapshot:** una voce per ogni riga di `pipeline_snapshot_deals` della proposta, con `as_of`, tipo, etichetta, fase, `fee_eur` e il peso della sua fase nell'intestazione.
- **`current`:** la riga live di `dealRowsSql()` per quel `cost_grid_id` (qualsiasi anno), `null` se la proposta è cancellata o la sua versione di riferimento è Draft. Nome, cliente e owner vengono dalla proposta, o dall'ultima riga di snapshot o di registro quando la proposta non esiste più.
- **POT:** il POT del cliente per `current.pipelineYear` se esiste, altrimenti quello del suo gruppo, altrimenti `null`.
- **In stage since** (`inStageSince`, pura) per la versione di `current`: la data dell'ultimo evento che l'ha portata nella fase attuale; senza eventi, la data della sua riga `create` se era già in quella fase; altrimenti `recorded: false`.

### 5.2 Drawer

- **Apertura:** il nome di un deal nei Movimenti diventa un pulsante (anche nella riga Removed) che apre il drawer; il link alla proposta si sposta nel drawer.
- **Forma:** drawer destro di 560px con sfondo velato; a tutto schermo sotto 768px, con la freccia indietro e "Movements" in testa (PR-24). `role="dialog"`, `aria-modal="true"`, `aria-labelledby` sul nome; il focus va al pulsante di chiusura, resta nel drawer, Esc o il velo chiudono, il focus torna al nome del deal.
- **Intestazione:** "Deal history · Pipeline <anno>", nome della proposta, "<cliente> · <POT> POT · owner <owner>" ("No POT" senza POT; l'owner omesso se `null`).
- **Tessere:** Current stage (pill di fase; "Not in the pipeline" con `current` nullo), Fee (`feeEur` in EUR; con valuta diversa da EUR il valore originale sotto), In stage since (la data, oppure "Not recorded" con "History starts <data>" o "No history recorded"). Sul telefono due tessere: Stage e Fee (PR-24).
- **Fee over time:** SVG a linea su scala temporale, punti = voci con un fee (snapshot, `published`, `versionCreated`, il "dopo" di ogni `stage`) più oggi da `current`; pallino del colore di fase di ogni punto; etichette delle date sotto. Con meno di due punti, al posto della linea "Not enough history for a line yet.".
- **Timeline** "Snapshots and stage changes", dalla più recente: oggi (punto navy, "today", fase e fee di `current`); snapshot (quadrato grigio, "<data> · month-end snapshot" o "on-request snapshot · <etichetta>", "Weight in force N%"); cambio di fase (punto magenta, "stage change", "Moved by <nome> · fee <prima> → <dopo>"); pubblicazione ("created", "Published by <nome>"); versione creata ("version <label> created by <nome>"). Ogni voce: pill di fase e fee a destra. Nessun valore pesato. Con `historyStartsAt` più recente della prima voce, una riga in fondo "Stage changes are recorded from <data>.".
- **Open cost grid ↗:** in fondo, link a `/costgrid.html?cgId=&verId=` di `current` in una nuova scheda (`rel="noopener"`); assente se `current` è nullo.
- **Dati:** una richiesta all'apertura, cache per `costGridId` fino alla prossima scrittura (§3); caricamento con scheletro; errore con un banner nel drawer e Retry.

## 6. Take snapshot (PR-14, PR-21, PR-24, PR-25b)

- **Pulsante in testata** "Take snapshot" con icona fotocamera, primario navy, dopo Total / Weighted. Disabilitato finché la testata è disabilitata e quando As of è uno snapshot, con il `title` "Go back to today to take a snapshot". Sotto 1280px di viewport (tablet) e sul telefono: solo icona con `aria-label` e `title` "Take snapshot".
- **"Take first snapshot"** nella riga di PR-25b, che diventa: "**No snapshots yet.** The first month-end snapshot, as of <ultimo giorno del mese corrente>, is taken automatically. Until then there is nothing to compare with and the chart shows only today." Apre la stessa modale.
- **Sul telefono**, nel tab Snapshots, un pulsante a tutta larghezza in fondo alla lista (PR-24).
- **Modale** (pattern della modale del confirm dialog, `role="dialog"`): titolo "Take snapshot"; testo "Records every deal of Pipeline <anno> (stage, fee, currency, EUR value, weight in force) and the monthly phasing, as of today, <data>. A snapshot cannot be edited or deleted."; campo "Label", nota "optional · shown in the As of menu", segnaposto "e.g. Board review prep", `maxlength="80"`; pulsanti Cancel e Take snapshot. Esc chiude; il focus va al campo e torna al pulsante d'origine.
- **Invio:** `apiSave('POST', '/pipeline-snapshots', { label })` con l'etichetta come scritta (il server la pulisce); pulsante disabilitato durante l'invio.
  - `ok` → modale chiusa, cache svuotate e ricarica (§3), una riga di stato "Snapshot of <data> taken." (`role="status"`) sopra il corpo, che sparisce al cambio di selezione.
  - `rule` (`SNAPSHOT_RULE`) → messaggio del server sotto il campo, modale aperta.
  - `429` (§10) → "You have taken several snapshots in a short time. Try again in a few minutes." nella modale.
  - `unknown` → `UNKNOWN_MESSAGE` nella modale, con Reload.
  - altro `error` → il messaggio del server nella modale.
- L'etichetta compare ovunque solo con binding di testo, mai `v-html`.

## 7. Tab Snapshots (PR-19, PR-24, PR-25f)

- **Riga** con icona lucchetto: "Snapshots are taken at every month-end and on request. They are never edited or deleted." (telefono: "Snapshots are never edited or deleted.").
- **Tabella** (`buildSnapshotRows(snapshots, failedMonthEnd)`, pura), dalla più recente, colonne: As of · Kind (pill Month-end / On request; pill Late quando `late`) · Label · Taken (data e ora in Europe/Rome; sotto il nome di `takenBy`, "Automatic" senza; il "· retry" della tavola non si mostra, perché l'intestazione dello snapshot non registra come è stato preso) · Deals · Total · Weighted · Weights ("1 · 70 · 90 · 100"). Nota sotto: "Weights are shown as SIP · Expected · Anticipated · Committed, in %. Each snapshot is read with the weights it was taken with."
- **Riga del fallimento:** con `failedMonthEnd`, una riga al suo posto in ordine di data: As of, pill Month-end e Failed, Taken "Attempted <data, ora>", "—" nelle colonne di numeri. Diverge dalla tavola, che mostra numeri su una riga fallita.
- **Card Target history** a destra (sotto, sotto 1024px), "Edited in Master Data": per ogni revisione, dalla più recente: pallino (magenta se in vigore, vuoto se programmata, grigio se passata), "Effective <data>" con pill Scheduled o In force, "<vecchio> → **<nuovo>**" e la variazione in verde/rosso, il motivo tra virgolette o "Initial target · set when the pipeline was created" per la prima, "Entered <data> by <nome>". Senza revisioni: "No target set for Pipeline <anno>." con il link "Set it in Master Data".
- **Telefono (PR-24):** schede invece della tabella: data, pill, "<etichetta> · <chi> · N deals" o "Automatic · <data, ora>", Total e Weighted; la Target history sotto la lista; Take snapshot in fondo (§6).
- **Stati:** nessuno snapshot: la tabella lascia posto a "No snapshots yet." con Take first snapshot; caricamento e richiesta fallita come l'Overview.

**Banner del fine mese fallito (PR-25f)**, sopra il corpo in **entrambi** i tab, solo con As of = Today:
- "The <data> month-end snapshot failed (<giorno breve, ora del tentativo> · <error>). Until it is taken again, <data breve> is missing from the chart and from Compare with." con il testo di `error` solo come binding di testo, accorciato a 160 caratteri con il testo intero nel `title`;
- **Retry snapshot** → `apiSave('POST', '/pipeline-snapshots/retry')`, pulsante disabilitato durante l'invio:
  - `ok` → cache svuotate e ricarica, stato "Month-end snapshot of <data> taken.";
  - `409 SNAPSHOT_EXISTS` → cache svuotate e ricarica (il banner sparisce, lo snapshot c'è già), stato "The <data> month-end snapshot already exists.";
  - `409 SNAPSHOT_BUSY` → messaggio del server sotto il banner, banner invariato;
  - `unknown` o altro → messaggio sotto il banner e ricarica della lista, che porta l'errore nuovo se il tentativo è fallito di nuovo.

## 8. Schermi piccoli e accessibilità

- **Tablet 1024×768 (PR-21):** rail; Take snapshot solo icona; grafico a tutta larghezza; tabella degli snapshot con scroll orizzontale dentro la card.
- **Telefono 390×844 (PR-21, PR-24):** icona Take snapshot accanto al titolo; grafico semplificato (§4); drawer a tutto schermo (§5.2); tab Snapshots a schede (§7). Target tattili 44px, nessuno scroll orizzontale della pagina.
- Colore mai unico portatore: fase sempre con il nome nella pill, pietre miliari con etichetta o `aria-label`, Late/Failed con testo.

## 9. Master Data — "Open in Pipeline reporting"

Le tre voci oggi disabilitate di `master-pipelines.html` diventano link: nei due menu "⋯" a `/pipeline-reporting.html?year=<anno della riga>`, nella testata dei POT targets a `/pipeline-reporting.html?year=<anno della pagina>`. Per un `user` la pagina non è raggiungibile comunque (Master Data è admin). `docs/prd/master-data.md` perde "shown disabled until that page exists".

## 10. Backend di dettaglio

- **`stages` negli elementi della lista** (`GET /api/pipeline-snapshots` e la risposta `201` delle due `POST`): `{ SIP, Expected, Anticipated, Committed, Canceled: { count, total } }`, quelle di `aggregateDeals` dell'anno; aggiunta compatibile.
- **Limite di frequenza su `POST /api/pipeline-snapshots`:** `createLimiter({ windowMs: 10 min, max: 5 })` per utente; oltre → `429 { error, code: 'SNAPSHOT_RATE' }` prima di qualunque scrittura. Il Retry non è limitato (già serializzato da lock e unicità).
- **`readDealHistory(costGridId)`** nel servizio degli snapshot; le funzioni pure in `api/src/lib/deal-history.js`.

## 11. Test, verifica visiva, documenti

**Backend (`node:test`)** — `api/src/lib/deal-history.test.js`: `structureFee` (override, rate di ruolo, rate 0, struttura vuota); `stageEvents` (cambio, Draft → SIP = published, `create` non Draft, transizioni verso Draft ignorate, `delete` ignorata, più versioni); `inStageSince` (dopo un cambio, solo `create`, non registrata).

**`test-api.js`** (dopo `SNP-19`): `stages` nella lista e somma = `total`; `deal-history` 401 senza sessione e 403 per un `user`, 400 su id non UUID, 404 su id sconosciuto, eventi e fee prima → dopo dopo un cambio di fase fatto dal test, voce di snapshot dopo un `POST`; `POST /api/pipeline-snapshots` oltre il limite → `429 SNAPSHOT_RATE`.

**Vitest** — `pipeline-evolution-chart.test.js`: colonne (solo month-end, ultime 12, Today, Weighted con i pesi di ogni snapshot), scala, gradini e rombi (revisione fra due colonne, prima dell'inizio, iniziale senza rombo), programmata oltre Today, "W" solo in Weighted e solo dove i pesi cambiano, anno senza target, nessuno snapshot. `pipeline-deal-history.test.js`: tessere (`current` nullo, non registrata, valuta non EUR), punti della linea, ordine e testi della timeline, riga "recorded from". `pipeline-reporting-view.test.js`: `tab` e ripiego; `buildSnapshotRows` (Late, riga del fallimento, Automatic). Test di sorgente della pagina: tab con `aria-controls`/`tabpanel`, nessun `v-html`, etichetta e testo d'errore solo come testo, drawer e modale con `role="dialog"`. Guardie verdi: `nav-shell-guard`, `page-head-guard`, `money-guard`, `dates-guard`, `foundations-guard`, `security-headers-guard`, `save-contract-guard`, `cdn-integrity-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`.

**Verifica visiva** (PROCESS.md §6.6, `scripts/shoot.mjs`), sullo stack di branch, a 1440, 1024 e 390, confrontata con le tavole. **Dati:** solo sullo stack di branch, con SQL eseguito a mano nel suo DB, mai sul main: snapshot presi con `POST` in stati diversi delle proposte DEMO e poi resi `month_end` con date di fine mese passate; un cambio dei pesi fra due di essi; un target 2027 con una revisione passata e una programmata; una riga in `pipeline_snapshot_runs` per l'ultimo fine mese. Stati:
1. PR-25b prima di qualunque snapshot (grafico con solo Today, Take first snapshot).
2. PR-14 modale aperta; dopo l'invio, la riga di stato e la voce nel menu As of.
3. PR-09 (Total) e PR-25g (Weighted, As of su uno snapshot, "W", fascia); PR-25h (programmata).
4. PR-13 drawer da una riga dei Movimenti; PR-24 drawer a 390.
5. PR-19 tab Snapshots; PR-25f con il banner e la riga Failed; PR-24 schede a 390.
6. PR-21 a 1024 e 390.

**Documenti:** `docs/pages/pipeline-reporting.md`; `docs/api/pipeline-snapshots.md` (rotta, `stages`, limite); `docs/api/lib.md` (`deal-history.js`); `docs/js/lib.md` (i due moduli nuovi, `buildSnapshotRows`); `docs/js/shared-libs.md` (`Api.pipelineReporting.dealHistory`); `docs/pages/config.md` e `docs/prd/master-data.md` (§9); riga della tabella Pages di `CLAUDE.md` se lo scopo cambia; `handbook/public/manual.md`; `handbook/restricted/TEST_CASES.md`; `handbook/restricted/ARCHITECTURE.md` se le sue sezioni guardate elencano le rotte.

## Criteri di accettazione

1. **Grafico** — Nell'Overview, fra barra e Movimenti, una colonna impilata per ognuno degli ultimi 12 snapshot di fine mese più Today; gli snapshot su richiesta non compaiono; in Weighted ogni colonna usa i pesi del suo snapshot.
2. **Linea del target** — A gradini col target in vigore a ogni colonna, rombo magenta con etichetta a ogni cambio (motivo al passaggio del mouse), un cambio programmato tratteggiato oltre Today con un rombo vuoto, "Target <importo>" all'estremità.
3. **Marcatore W** — In Weighted, un "W" fra due colonne con pesi diversi, con il cambio nel tooltip.
4. **Clic sul grafico** — Clic, Invio o Spazio su una colonna impostano As of a quella data (Today torna a oggi); la colonna selezionata è evidenziata.
5. **Drawer** — Il nome di un deal nei Movimenti apre un drawer di 560px (a tutto schermo a 390px) con nome, cliente, POT, owner, tessere, linea del fee, timeline di snapshot e cambi di fase con chi e fee prima → dopo, "Open cost grid ↗" in una nuova scheda; nessun valore pesato.
6. **Storia senza snapshot** — Sul main di oggi (nessuno snapshot) il drawer di una proposta DEMO mostra i cambi di fase del registro; "In stage since" mostra "Not recorded" quando il registro non contiene il passaggio.
7. **Take snapshot** — Il pulsante della testata apre la modale; con un'etichetta lo snapshot compare nel menu As of e nella tabella senza ricaricare la pagina; il pulsante è disabilitato su uno snapshot passato; un'etichetta rifiutata mostra il messaggio sotto il campo.
8. **Limite** — Il sesto `POST /api/pipeline-snapshots` dello stesso utente in 10 minuti risponde `429 SNAPSHOT_RATE` e la modale lo spiega.
9. **Tab Snapshots** — `?tab=snapshots` apre il tab con la riga sull'immutabilità, la tabella (tipo, Late, etichetta, preso il e da chi, deal, Total, Weighted, pesi) e la Target history in sola lettura; `?tab=clients` ripiega su Overview e l'URL viene corretto.
10. **Fallimento** — Con un fine mese fallito, banner con data, ora, causa e Retry snapshot in entrambi i tab e riga Failed nella tabella; Retry riuscito o `SNAPSHOT_EXISTS` tolgono il banner; `SNAPSHOT_BUSY` lo lascia con il messaggio.
11. **Tab accessibili** — Frecce, Home ed End spostano il focus fra i tab; Invio o Spazio attivano; `aria-controls` e `tabpanel` presenti; Clients e Phasing non si attivano.
12. **Permessi** — Un `user` riceve `403` da `GET /api/pipeline-reporting/deal-history` e da `POST /api/pipeline-snapshots`; l'etichetta e il testo dell'errore sono resi solo come testo.
13. **Master Data** — "Open in Pipeline reporting" nei menu "⋯" e nella testata dei POT targets apre la pagina sull'anno di quella riga o pagina.
14. **Schermi piccoli** — Tablet e telefono come PR-21 e PR-24, senza scroll orizzontale della pagina, Take snapshot come icona e in fondo al tab Snapshots sul telefono.
15. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §11 confrontati con le tavole, con il confronto riportato.

## Scope escluso

Tab Clients e Phasing (cicli 6 e 7); giorni nella fase per deal (ciclo 6); lettura live unica al posto di `reading` + `deals`; clic su una riga della tabella degli snapshot; esportazioni; le differenze estetiche aperte del ciclo 4 (a capo dell'etichetta dell'achievement e del banner "Back to today" a 390px, a capo della testata a 1024px, bordo del banner d'errore, sottotesto "Set when the pipeline was created" della tessera del target); B-200 (bump transitivo dei `?v=`); testo fisso per i fallimenti in `pipeline_snapshot_runs`; i residui di testo di Master Data del ciclo 1; il progetto senza phasing nella lettura `kind=project` (ciclo 7).

## Decisioni aperte

1. **Storia del deal da una rotta nuova `GET /api/pipeline-reporting/deal-history?costGridId=`, admin, che legge `change_log` per le versioni della proposta e le righe di snapshot; il fee prima → dopo ricalcolato dalla `structure` della riga (`rate_override`, poi `hourly_rate`), la linea del fee dai punti della timeline più oggi.** Alternativa scartata: fee solo dalle righe di snapshot (linea vuota sul main finché non ci sono snapshot, nessun fee sugli eventi); una tabella di eventi. Perché: il registro esiste già con cambi reali, il ciclo 2 ha escluso una tabella di eventi, e la regola è quella di `/budgets`.
2. **Eventi di tutte le versioni della proposta, ciascuno con l'etichetta della versione quando ce n'è più d'una; "In stage since" sulla versione di riferimento attuale, "Not recorded" quando il registro non contiene il passaggio, con "Stage changes are recorded from <data>" in fondo alla timeline.** Alternativa scartata: solo la versione di riferimento attuale; una data stimata (creazione della versione). Perché: la versione di riferimento può cambiare nel tempo e nascondere le altre perderebbe passaggi; una data inventata sarebbe falsa.
3. **POT del drawer: quello del cliente per l'anno, altrimenti quello del gruppo, altrimenti "No POT"; il ciclo 6 riusa la stessa regola o la sostituisce in entrambi i posti.** Alternativa scartata: omettere il POT fino al ciclo 6. Perché: la tavola lo mostra nell'intestazione e i POT di cliente e di gruppo possono coesistere, quindi serve una regola esplicita.
4. **Grafico in SVG dal template Vue su un modello puro (`js/lib/pipeline-evolution-chart.js`), non Chart.js.** Alternativa scartata: Chart.js con plugin come Portfolio e Program. Perché: SVG legge i token `var(--…)`, ogni colonna è un elemento con tastiera e `aria-label`, e la geometria si testa in vitest; le pietre miliari, i "W" e il gradino programmato sarebbero comunque plugin scritti a mano.
5. **Colonne: gli ultimi 12 snapshot di fine mese più Today; Weighted con i pesi di ogni snapshot, dalle `stages` aggiunte agli elementi della lista.** Alternativa scartata: tutti i fine mese (scroll orizzontale); una lettura per colonna. Perché: dodici mesi stanno a ogni larghezza senza scroll, e una sola risposta dà tutte le colonne.
6. **Linea del target uguale in Total e in Weighted; solo la prossima revisione programmata disegnata oltre Today.** Alternativa scartata: tutte le programmate. Perché: il brief definisce un solo target per data, e più spazi futuri allargherebbero l'asse oltre il necessario; la Target history le elenca tutte.
7. **"W" solo in lettura Weighted.** Alternativa scartata: anche in Total. Perché: il Total non dipende dai pesi, come la nota del ciclo 4 sotto le tessere.
8. **Dopo un Take snapshot o un Retry: svuotate liste di snapshot, letture `today` e cache del drawer, ricarica con il Compare scelto tenuto esplicito.** Alternativa scartata: ricalcolare il Compare predefinito. Perché: senza fine mese, il predefinito diventerebbe lo snapshot appena preso, e i Movimenti si azzererebbero.
9. **Take snapshot disabilitato con tooltip su una data passata; `SNAPSHOT_RULE` sotto il campo; nessun conto dei caratteri oltre `maxlength="80"`.** Alternativa scartata: pulsante nascosto su una data passata; validazione client duplicata. Perché: la testata resta quella delle tavole (PR-25g lo mostra disabilitato) e la regola sta sul server.
10. **Limite di frequenza: 5 `POST /api/pipeline-snapshots` per utente in 10 minuti, `429 SNAPSHOT_RATE`; Retry non limitato.** Alternativa scartata: nessun limite; limite globale. Perché: gli snapshot non si cancellano mai e copiano ogni deal e il phasing, e il pulsante li rende raggiungibili da un clic; il Retry è già serializzato.
11. **Tab `snapshots` nell'URL; `clients`/`phasing` ripiegano su Overview con URL corretto; cambio di tab con `replaceState` senza ricaricare i dati.** Alternativa scartata: `pushState` per il tab; caricare per tab. Perché: coerente con il ciclo 4, e i dati del tab Snapshots sono già quelli caricati.
12. **Tab con attivazione manuale e tabindex mobile; Clients e Phasing raggiungibili con le frecce e non attivabili.** Alternativa scartata: attivazione automatica sul focus. Perché: con due tab disabilitati in mezzo, l'attivazione automatica fermerebbe la selezione su tab che non si aprono.
13. **Banner del fine mese fallito in entrambi i tab, solo con As of = Today, con il testo dell'errore registrato (binding di testo, 160 caratteri, intero nel `title`); riga Failed senza numeri nella tabella.** Alternativa scartata: banner solo nel tab Snapshots; testo fisso al posto dell'errore; numeri sulla riga come la tavola. Perché: dall'Overview l'admin vedrebbe un mese mancante senza saperlo; la pagina è solo admin e l'errore dice quale proposta correggere; uno snapshot fallito non ha numeri.
14. **`SNAPSHOT_EXISTS` al Retry = successo silenzioso (ricarica, banner via); `SNAPSHOT_BUSY` = messaggio, banner invariato.** Alternativa scartata: entrambi come errore. Perché: con `EXISTS` lo snapshot c'è, ed è quello che l'admin voleva.
15. **"Open in Pipeline reporting" di Master Data abilitato in questo ciclo, con l'anno nell'URL.** Alternativa scartata: un ciclo a parte. Perché: la pagina esiste dal ciclo 4, sono tre link e una riga di PRD.
16. **Nessuna lettura live unica: la lettura a due richieste del ciclo 4 resta.** Alternativa scartata: unire `reading` e `deals` nella rotta live. Perché: non serve a nessuna parte di questo ciclo, e cambierebbe una rotta già coperta dai test.
17. **Drawer aperto anche dalla riga Removed; "Open cost grid ↗" in una nuova scheda, assente quando la proposta non è più nel pipeline o non esiste.** Alternativa scartata: nessun drawer su Removed; link nella stessa scheda. Perché: la storia esiste anche per un deal uscito, e il simbolo ↗ promette una nuova scheda che non fa perdere il report.
18. **Dati della verifica visiva preparati con SQL a mano sul DB dello stack di branch, nessuno script di seed committato.** Alternativa scartata: uno script di seed nel repo. Perché: serve una volta, e uno script che riscrive `kind` e `as_of` contraddirebbe la regola "mai modificati" se finisse sul main.
19. **Riga di stato "Snapshot of <data> taken." dopo l'invio, invece di un toast.** Alternativa scartata: un toast; nessun riscontro. Perché: la pagina non ha toast e una riga `role="status"` è annunciata ai lettori di schermo.

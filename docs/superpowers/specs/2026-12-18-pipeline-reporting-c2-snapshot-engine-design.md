# Pipeline reporting, ciclo 2: motore degli snapshot (backend) — design spec

**Date:** 2026-12-18
**Brief started:** 2026-12-18 21:40
**Brief:** `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` (riga 2 della serie, decisioni aperte 1-2) e `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` (§4, §5, §7.4, §9, §11)
**Scenario:** 1 (nuova feature)
**Security surface:** yes — route (lettura e presa degli snapshot), permissions (tutto riservato ad admin/sysadmin), input (`label`, `year`, `asOf`)

La storia della pipeline non si può ricostruire: questo ciclo la fa partire. Porta snapshot a livello di deal, presi a ogni fine mese da un job e su richiesta, mai modificati, e le rotte che leggono i totali di una pipeline "as of" uno snapshot o oggi. Nessuna UI: la pagina arriva con il ciclo 4.

## 1. Fatti verificati

- **Versione di riferimento:** `referenceVersionsCte()` / `potVersionsCte()` (`api/src/lib/pot-fee-sql.js`) danno una versione per proposal: la non-Draft con progetti, altrimenti la non-Draft più recente; `pot_v` aggiunge `fee_original` e `fee_eur` (tasso mancante o zero = 1). `GET /api/pots/pipeline-summary` somma `fee_eur` per fase su `pot_v`.
- **Storia della fase:** ogni cambio di fase passa da `versionedWrite` sull'entità `cost_grid_version` (Save in `api/src/services/cost-grid-save.js`, Publish in `api/src/routes/cost-grids.js`), il cui snapshot in `change_log` porta `pipeline`, con `user_id` e `at` (`api/src/services/saved-entities.js`, `costGridVersionSnapshot`). Il registro esiste dalla migrazione 037.
- **Phasing live:** `GET /api/reporting/phasing` legge **tutte** le versioni non-Draft di un anno, non la sola versione di riferimento; `/project-phasing` legge `projects.phasing` dei progetti collegati con `cg_version_id`. Entrambi calcolano dentro la rotta.
- **Worker esistente:** `api/src/services/profile-worker.js` (tick 60 s, stato in memoria, `pg_try_advisory_lock` in `profile-engine.js`), avviato in `api/src/index.js` dopo `app.listen`.
- **Ciclo 1:** `pipeline_year_targets`, `pipeline_stage_weights`, `api/src/lib/pipeline-reporting.js` (`targetInForce`, `weightedAmount`, `toBeIdentified`, `coverage`, `validateWeights`), `todayInRome` in `api/src/lib/dates.js`. Ultima migrazione: 041.
- `cost_grids.owner_id`, `cost_grid_versions.client_id`, `clients.group_id`, `pots(client_id | client_group_id, year)`.

## 2. Dato — migrazione `042_pipeline_snapshots.sql`

Applicata a mano, rieseguibile (`IF NOT EXISTS`), in una transazione.

- **`pipeline_snapshots`**: `id UUID PK`, `as_of DATE NOT NULL`, `kind TEXT NOT NULL CHECK (kind IN ('month_end','on_request'))`, `label TEXT`, `taken_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `taken_by UUID REFERENCES users(id) ON DELETE SET NULL` (null = automatico), `w_sip`, `w_expected`, `w_anticipated`, `w_committed` (`SMALLINT NOT NULL`, i pesi in vigore alla presa), `phasing_recorded BOOLEAN NOT NULL DEFAULT false`. Indice unico parziale `(as_of) WHERE kind = 'month_end'`; indice su `(as_of DESC, taken_at DESC)`.
- **`pipeline_snapshot_deals`**: `snapshot_id UUID NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE`, `cost_grid_id UUID NOT NULL`, `version_id UUID NOT NULL`, `proposal_name TEXT NOT NULL`, `version_label TEXT`, `pipeline_year INTEGER NOT NULL`, `stage TEXT NOT NULL`, `client_id UUID`, `client_name TEXT`, `client_group_id UUID`, `owner_id UUID`, `currency TEXT NOT NULL`, `currency_rate NUMERIC`, `fee_original NUMERIC(14,2) NOT NULL`, `fee_eur NUMERIC(14,2) NOT NULL`; PK `(snapshot_id, cost_grid_id)`; indice `(snapshot_id, pipeline_year)`. `cost_grid_id`, `version_id`, `client_id`, `client_group_id`, `owner_id` **senza FK**: un deal, un cliente o un utente cancellati dopo restano negli snapshot vecchi.
- **`pipeline_snapshot_runs`**: i soli tentativi falliti. `id UUID PK`, `as_of DATE NOT NULL` (la fine mese tentata), `attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `trigger TEXT NOT NULL CHECK (trigger IN ('automatic','retry'))`, `error TEXT NOT NULL`, `user_id UUID REFERENCES users(id) ON DELETE SET NULL`. Un successo è lo snapshot stesso.
- **Il peso di un deal** non è una colonna: è il peso della sua fase nell'header (Canceled 0).
- **Nessuna rotta fa `UPDATE` o `DELETE`** su queste tre tabelle; il `CASCADE` esiste solo per l'integrità. Gli snapshot non entrano negli scope di `_db-reset`.

## 3. Cattura — `api/src/services/pipeline-snapshots.js`

- **Una sola query dei deal** (`dealRowsSql()`), costruita su `potVersionsCte()`: le proposal la cui versione di riferimento non è Draft e ha `pipeline_year`, **Canceled compreso**, con nome della proposal (`cost_grids.name`), etichetta della versione, cliente (`clients.name`, `clients.group_id`), owner (`cost_grids.owner_id`), valuta, tasso, `fee_original` e `fee_eur` arrotondati a 2 decimali. La usano sia la cattura sia la lettura "Today": live e snapshot non possono divergere, e i totali per fase coincidono con quelli di `GET /api/pots/pipeline-summary`.
- **`takeSnapshot(client, { asOf, kind, label, userId })`**, dentro una `withTransaction`: legge i pesi da `pipeline_stage_weights` (default 1 · 70 · 90 · 100 se la riga manca), inserisce l'header, poi un solo `INSERT … SELECT` delle righe dei deal (una singola istruzione, quindi righe coerenti fra loro). Restituisce l'header.
- **`takeMonthEnd({ asOf, trigger, userId })`**: prende `pg_try_advisory_xact_lock(hashtext('pipeline_snapshot'))` nella transazione; se il lock non c'è o esiste già un `month_end` per `asOf`, non fa nulla (`{ skipped: true }`). Un errore fa il rollback, poi scrive una riga in `pipeline_snapshot_runs` fuori dalla transazione fallita e rilancia.
- **`readDeals({ year, snapshotId | null })`**: le righe di uno snapshot, o quelle live se `snapshotId` è null, filtrate per anno; con il nome dell'owner letto ora da `users` (LEFT JOIN, `null` se l'utente non esiste più).

## 4. Job di fine mese — `api/src/services/pipeline-snapshot-worker.js`

Stesso schema del worker dei profili, avviato in `api/src/index.js` accanto a esso.

- Ogni 60 s, se non è già occupato, chiede a `monthEndDue` (§6) se una fine mese è dovuta, leggendo dal database lo snapshot `month_end` e l'ultimo fallimento per quella data. Lo stato sta nel database, non in memoria.
- **Fine mese bersaglio:** l'ultimo giorno del mese precedente al giorno di oggi in `Europe/Rome` (`todayInRome`). Il primo tick dopo la mezzanotte del primo del mese la prende, con `trigger = 'automatic'` e `taken_by` null.
- **Recupero dopo un fermo:** solo per l'ultima fine mese e solo entro **7 giorni** da essa; oltre, la fine mese resta senza snapshot. Le fini mese più vecchie non si recuperano mai.
- **Fallimento:** registrato in `pipeline_snapshot_runs`; il worker **non riprova** una fine mese che ha un fallimento registrato. Si riprova su richiesta (§5).
- Un errore del tick si scrive con `console.warn('[pipeline-snapshot-worker] …')` e non ferma il processo.

## 5. API — `api/src/routes/pipeline-snapshots.js`

Montata su `/api/pipeline-snapshots` e `/api/pipeline-reporting`; ogni rotta `requireAuth, requireAdmin`. `year` è un intero di quattro cifre (altrimenti `400`).

- **`GET /api/pipeline-snapshots?year=Y`** → `{ snapshots: [...], failedMonthEnd }`. Ogni snapshot, dal più recente per `as_of` poi `taken_at`: `{ id, asOf, kind, label, takenAt, takenBy: { id, name } | null, late, phasingRecorded, weights: { sip, expected, anticipated, committed }, deals, total, weighted }`, dove `deals`, `total` e `weighted` sono quelli dell'anno `Y` (quattro fasi; `weighted` con i pesi dello snapshot). `failedMonthEnd` = `{ asOf, attemptedAt, error }` dell'ultima fine mese bersaglio se ha un fallimento e nessuno snapshot, altrimenti `null`.
- **`POST /api/pipeline-snapshots`** `{ label? }` → snapshot `on_request` con `as_of` = oggi in `Europe/Rome`, `taken_by` = utente; `201` con l'elemento come nella lista (per l'anno corrente in `Europe/Rome`). `label` passa da `snapshotLabelError`: `400 { error, code: 'SNAPSHOT_RULE' }`. Più snapshot su richiesta nello stesso giorno sono ammessi.
- **`POST /api/pipeline-snapshots/retry`** → `takeMonthEnd` per l'ultima fine mese bersaglio, `trigger = 'retry'`, `taken_by` = utente, anche fuori dalla finestra di 7 giorni; `201` con l'elemento. `409 { error, code: 'SNAPSHOT_EXISTS' }` se lo snapshot di quella fine mese c'è già; `409 { error, code: 'SNAPSHOT_BUSY' }` se il lock è preso.
- **`GET /api/pipeline-reporting/reading?year=Y&asOf=today|<snapshotId>`** → `{ asOf, snapshotId, kind, weights, stages: { SIP, Expected, Anticipated, Committed, Canceled: { count, total } }, total, weighted, target: { amount, effectiveDate } | null, coverage, toBeIdentified: { total, weighted } }`. `today` usa le righe live e i pesi correnti; uno snapshot usa le sue righe e i suoi pesi. `target` = `targetInForce` alla data `asOf`; `coverage` e `toBeIdentified` dalla libreria del ciclo 1 (`null` senza target). `404` per uno snapshot inesistente o un id non UUID.
- **`GET /api/pipeline-reporting/deals?year=Y&asOf=today|<snapshotId>`** → `{ asOf, snapshotId, deals: [{ costGridId, versionId, proposalName, versionLabel, stage, clientId, clientName, clientGroupId, ownerId, ownerName, currency, currencyRate, feeOriginal, feeEur }] }`, Canceled compreso. Valori reali, nessun peso.
- Nessuna rotta `PUT`, `PATCH` o `DELETE`.
- `api/src/index.js`: le scritture di snapshot non cambiano i dati di planning (nessuna aggiunta a `PLANNING_WRITE_PREFIXES`). Le scritture non passano da `versionedWrite`: le tabelle sono append-only come `pipeline_year_targets`; `scripts/save-contract-guard.test.js` le accetta o le elenca fra le esenti con il motivo.

## 6. Regole pure — `api/src/lib/pipeline-reporting.js` (+ test `node:test`)

Aggiunte alla libreria del ciclo 1, senza DB:
- `lastMonthEnd(todayIso)`: l'ultimo giorno del mese precedente (`2027-01-01` → `2026-12-31`, `2027-03-15` → `2027-02-28`, anni bisestili).
- `monthEndDue({ today, hasSnapshot, hasFailure })`: `{ due, asOf }`; `due` solo se non c'è snapshot, non c'è fallimento e `today ≤ asOf + 7 giorni`.
- `isLate(asOf, takenAtIso)`: vero se il giorno di calendario di `takenAt` in `Europe/Rome` è oltre `asOf + 1 giorno`.
- `aggregateDeals(rows, weights)`: `{ stages, total, weighted }`; `total` sulle quattro fasi, Canceled contato ma fuori dai totali.
- `snapshotLabelError(label)`: `null` per assente o vuoto dopo `trim`; errore oltre 80 caratteri o se non è una stringa.

Le date passano dai helper di `api/src/lib/dates.js`; nessuna nuova regola di data fuori dal modulo (`js/lib/dates-guard.test.js`).

## 7. Decisioni fissate per i cicli successivi

- **Storia della fase (decisione aperta 1 dell'handoff):** nessuna tabella di eventi. Chi ha spostato un deal, quando e i giorni nella fase si derivano da `change_log` (`entity_type = 'cost_grid_version'`, `snapshot->>'pipeline'`, `user_id`, `at`) sulle versioni della proposal, più le righe degli snapshot. Il lettore nasce con il ciclo che lo usa (5 per il drawer, 6 per i giorni nella fase); prima del 037 non c'è storia.
- **Phasing negli snapshot (decisione aperta 2), costruito dal ciclo 3:** tabella `pipeline_snapshot_phasing` con chiave `(snapshot_id, kind 'proposal' | 'project', entity_id, month 'YYYY-MM')`. Proposal: ore, importo in valuta originale e in EUR della **sola versione di riferimento**, su tutto il suo arco di mesi, non tagliato all'anno. Progetti: l'importo di `projects.phasing` dei progetti collegati alla versione di riferimento. Conservazione per sempre. Il ciclo 3 porta il calcolo condiviso e mette `phasing_recorded = true`; gli snapshot presi prima restano "phasing not recorded".

## 8. Test e documenti

- `api/src/lib/pipeline-reporting.test.js`: `lastMonthEnd` (gennaio, febbraio bisestile e non), `monthEndDue` (dentro e fuori la finestra, fallimento, snapshot presente), `isLate` (confine di un giorno, mezzanotte in `Europe/Rome`), `aggregateDeals` (Canceled fuori dai totali, pesi), `snapshotLabelError`.
- `test-api.js`, nuovi casi `SNP-xx`: un non admin riceve `403` su ogni rotta; uno snapshot su richiesta ha per fase gli stessi totali di `GET /api/pots/pipeline-summary` e della lettura `today`; una proposal Draft non c'è, una Canceled c'è ma fuori dai totali; una proposal cancellata dopo resta nello snapshot e sparisce da `today`; un cambio di fase dopo lo snapshot cambia `today` e non lo snapshot; un cambio dei pesi non cambia il `weighted` di uno snapshot vecchio; `label` troppo lunga → `400 SNAPSHOT_RULE`; `retry` con la fine mese già presente → `409 SNAPSHOT_EXISTS`; `reading` con il target in vigore a `asOf`; `404` su uno snapshot inesistente; nessuna rotta `PUT`/`DELETE` (`404`). Il worker si prova attraverso le sue parti: `monthEndDue` in `node:test`, `takeMonthEnd` attraverso `retry`.
- Guardie da tenere verdi: `scripts/architecture-guard.test.js` (tre tabelle, cinque rotte), `scripts/save-contract-guard.test.js`, `js/lib/dates-guard.test.js`, `js/lib/money-guard.test.js`, `scripts/claude-md-guard.test.js`.
- **Docs:** `docs/api/pipeline-snapshots.md` (nuovo: rotte, job, regole, le due decisioni di §7), `docs/api/lib.md`, `docs/api/services.md`, `docs/db/migrations.md`, `handbook/restricted/ARCHITECTURE.md` §5/§6, `handbook/restricted/TEST_CASES.md`, `handbook/restricted/production-checklist.md` (migrazione 042, il job), `CLAUDE.md` (una riga per `api/src/routes/pipeline-snapshots.js`).

## Criteri di accettazione

1. **Migrazione** — `042_pipeline_snapshots.sql` crea le tre tabelle e gli indici, rieseguita due volte senza errori.
2. **Parità** — uno snapshot su richiesta e la lettura `today` danno per fase gli stessi conteggi e totali di `GET /api/pots/pipeline-summary` per lo stesso anno.
3. **Contenuto** — le righe hanno una proposal per versione di riferimento; Draft assente, Canceled presente e fuori da `total` e `weighted`.
4. **Immutabilità** — dopo uno snapshot, un cambio di fase, un cambio dei pesi e la cancellazione di una proposal cambiano `today` e lasciano identici righe, totali e `weighted` dello snapshot; nessuna rotta `PUT`/`PATCH`/`DELETE` esiste.
5. **Fine mese** — `monthEndDue` e `lastMonthEnd` coperti da `node:test` (finestra di 7 giorni, fallimento, bisestile); il worker è avviato con l'API e non riprova una fine mese fallita.
6. **Retry** — `POST …/retry` prende l'ultima fine mese mancante (`201`, `kind = 'month_end'`, `taken_by` = utente) e risponde `409 SNAPSHOT_EXISTS` se c'è già.
7. **Late** — `isLate` coperto ai confini; la lista riporta `late` per uno snapshot preso più di un giorno dopo `as_of`.
8. **Lettura** — `reading` restituisce target in vigore a `asOf`, `coverage` e `toBeIdentified` per le due letture, con i pesi dello snapshot.
9. **Permessi** — ogni rotta risponde `403` a un utente non admin.
10. **Input** — `label` oltre 80 caratteri o non stringa → `400 SNAPSHOT_RULE`; `year` non valido → `400`; snapshot inesistente → `404`.
11. **Suite verde** — `npm test`, i test backend, `scripts/run-tests.sh` e le guardie di §8.

## Scope escluso

Ogni UI (pagina, navigazione, modale, tab, banner di Retry: cicli 4-5); il phasing negli snapshot (ciclo 3, design fissato in §7); il lettore della storia della fase (cicli 5-6, design fissato in §7); la classificazione dei movimenti e la riconciliazione (ciclo 4); i tab Clients e Phasing (cicli 6-7); la modifica o cancellazione di uno snapshot; uno scope di `_db-reset` per gli snapshot; il recupero di fini mese più vecchie dell'ultima; il retry automatico; esportazioni e avvisi.

## Decisioni aperte

1. **Le righe dei deal le scrive la stessa query della lettura live (`INSERT … SELECT` su `potVersionsCte()`).** Alternativa scartata: JSON calcolato in Node. Perché: parità live/snapshot per costruzione e totali uguali a `pipeline-summary`.
2. **Uno snapshot copre tutti gli anni.** Alternativa scartata: uno snapshot per anno. Perché: un solo job di fine mese e un deal che cambia anno resta tracciabile.
3. **Canceled è nelle righe, Draft no.** Alternativa scartata: solo le quattro fasi. Perché: il movimento "Lost" ha bisogno di Canceled; una proposal ancora Draft non ha versione di riferimento.
4. **Recupero automatico solo dell'ultima fine mese ed entro 7 giorni.** Alternativa scartata: recuperare sempre. Perché: uno snapshot "as of Nov 30" preso settimane dopo mostrerebbe un altro mese come se fosse novembre.
5. **Dopo un fallimento nessun retry automatico, solo Retry su richiesta.** Alternativa scartata: N tentativi automatici. Perché: così dice il brief, e il fallimento resta visibile (PR-25f).
6. **Immutabilità garantita dall'assenza di rotte, senza trigger; `taken_by` con FK `ON DELETE SET NULL`.** Alternativa scartata: trigger che blocca `UPDATE`/`DELETE`. Perché: stesso precedente delle revisioni del target.
7. **Owner salvato solo come id, nome letto al momento; nome del cliente salvato.** Alternativa scartata: salvare anche il nome dell'owner. Perché: un utente anonimizzato non deve sopravvivere in uno snapshot immutabile.
8. **Gli snapshot non entrano negli scope di `_db-reset`.** Alternativa scartata: uno scope dedicato. Perché: "mai cancellati"; i deal DEMO fotografati restano per sempre.
9. **Storia della fase da `change_log`, nessuna tabella di eventi.** Alternativa scartata: tabella `deal_stage_events` scritta da Save e Publish. Perché: il dato c'è già dal 037 e non servono nuovi percorsi di scrittura.
10. **Le rotte `reading` e `deals` nascono ora, senza consumatore fino al ciclo 4.** Alternativa scartata: solo lista e presa. Perché: sono le "rotte di lettura as of" dell'handoff e provano la parità nei test.
11. **Il phasing degli snapshot è progettato qui e costruito dal ciclo 3, con il flag `phasing_recorded`.** Alternativa scartata: unire i cicli 2 e 3, o salvare subito il phasing calcolato come oggi. Perché: il ciclo 2 resta piccolo e arriva prima del 31 dicembre. Già confermato dall'utente.

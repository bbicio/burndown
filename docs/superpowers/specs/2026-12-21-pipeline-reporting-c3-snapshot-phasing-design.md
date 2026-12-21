# Pipeline reporting, ciclo 3: phasing negli snapshot — design spec

**Date:** 2026-12-21
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` (riga 3 della serie) e `docs/superpowers/specs/2026-12-18-pipeline-reporting-c2-snapshot-engine-design.md` §7 (design del phasing degli snapshot, già fissato)
**Scenario:** 1 (nuova feature), con i test di caratterizzazione dello Scenario 2 sulle rotte live da cui si estrae il calcolo
**Security surface:** yes — route (nuova rotta di lettura `GET /api/pipeline-reporting/phasing`), permissions (riservata ad admin/sysadmin), input (`year`, `asOf`, `kind`)

Gli snapshot del ciclo 2 fotografano i deal ma non il loro phasing mensile. Questo ciclo estrae il calcolo del phasing dalle rotte in un servizio condiviso, lo usa alla presa di ogni snapshot per salvare il phasing di proposal e progetti, e aggiunge la rotta che legge il phasing di un anno "as of" uno snapshot o oggi. Nessuna UI: la scheda Phasing arriva con il ciclo 7.

## 1. Fatti verificati

- **Calcolo duplicato.** `distribute()` e l'aggregazione per versione vivono dentro `GET /api/reporting/phasing` (`api/src/routes/reporting.js`) e, in copia, in `api/src/lib/phasing-export.js` (`phasingByVersion`), usato da `GET /api/exports/phasing` (`api/src/routes/exports.js`). Il report converte in EUR sul totale del mese; l'export converte riga per riga. `task_roles.days` contiene ore.
- **Versioni lette:** `/reporting/phasing` legge tutte le versioni non-Draft di `pipeline_year`; `/exports/phasing` le sole versioni di riferimento (`referenceVersionsCte()`) in Committed o Anticipated; `/project-phasing` i progetti con `projects.cg_version_id` su versioni dell'anno non Draft e non Canceled, con chiavi `YYYYMM` in `projects.phasing` e importi nella valuta del progetto convertiti con `cost_grid_versions.currency_rate`.
- **Taglio all'anno:** tutte e tre le rotte tagliano i mesi all'anno richiesto dentro `distribute()`.
- **Date:** un task senza `start_date`/`end_date` ricade sulle date della versione; senza neppure quelle, la riga task-role non produce phasing.
- **Ciclo 2:** `takeSnapshot(client, …)` (`api/src/services/pipeline-snapshots.js`) inserisce l'header e le righe dei deal con un solo `INSERT … SELECT` su `dealRowsSql()`; la chiamano `takeMonthEnd` (lock consultivo, poi il controllo di esistenza) e `POST /api/pipeline-snapshots`, entrambi dentro `withTransaction`. `pipeline_snapshots.phasing_recorded` esiste, default `false`. Ultima migrazione: 042.
- **Copertura attuale:** `test-api.js` controlla di `/api/reporting/phasing` la sola lista dei `versionId`; nessun caso ne fissa i numeri, né quelli di `/project-phasing` e `/exports/phasing`.

## 2. Dato — migrazione `043_pipeline_snapshot_phasing.sql`

Applicata a mano, rieseguibile (`IF NOT EXISTS`), in una transazione.

- **`pipeline_snapshot_phasing`**: `snapshot_id UUID NOT NULL REFERENCES pipeline_snapshots(id) ON DELETE CASCADE`, `kind TEXT NOT NULL CHECK (kind IN ('proposal','project'))`, `entity_id UUID NOT NULL` (la versione di riferimento o il progetto), `cost_grid_id UUID NOT NULL` (il deal cui la riga appartiene), `entity_name TEXT` (nome del progetto; `NULL` per una proposal, il cui nome è nella riga del deal), `currency TEXT` (valuta del progetto; `NULL` per una proposal, la cui valuta è nella riga del deal), `month CHAR(7) NOT NULL` (`YYYY-MM`), `hours NUMERIC(12,1)` (`NULL` per un progetto), `amount_original NUMERIC(14,2) NOT NULL`, `amount_eur NUMERIC(14,2) NOT NULL`. PK `(snapshot_id, kind, entity_id, month)`; indice `(snapshot_id, cost_grid_id)`.
- `entity_id` e `cost_grid_id` **senza FK**: una versione, un progetto o un deal cancellati dopo restano negli snapshot vecchi.
- Nessuna rotta fa `UPDATE` o `DELETE` sulla tabella; il `CASCADE` esiste solo per l'integrità. Nessuno scope di `_db-reset`.
- **Nessun backfill:** gli snapshot presi prima di questo ciclo restano con `phasing_recorded = false`.

## 3. Calcolo condiviso

### 3.1 Libreria pura — `api/src/lib/phasing.js` (+ test `node:test`)

- `monthsBetween(start, end)`: i mesi `YYYY-MM` da `start` a `end` (`YYYYMM…`), estremi compresi; `[]` se uno manca o è più corto di 6 caratteri.
- `distribute(hours, taskStart, taskEnd, verStart, verEnd)`: le ore divise in parti uguali sui mesi del task, o della versione se il task non ha date; `{}` senza date. **Nessun taglio all'anno.**
- `phasingByVersion(rows)`: da righe task-role (`version_id`, metadati, `days`, `hourly_rate`, date) a `Map versionId → { meta, months: { 'YYYY-MM': { hours, amount } } }`, importi in valuta originale, non arrotondati, sull'intero arco.
- `clipToYear(months, year)`: i soli mesi dell'anno.
- `projectMonths(phasing)`: da `projects.phasing` (`{ YYYYMM: importo }`) a `{ 'YYYY-MM': importo }`, sull'intero arco.
- `roundMonth({ hours, amount }, rate)`: `{ hours: 1 decimale, amountOriginal: 2 decimali, amountEur: amount / rate a 2 decimali }`, con un tasso mancante o zero che vale 1.
- `phasingReading({ year, phasingRecorded, deals, rows })`: dalla lista dei deal e dalle righe arrotondate (entrambe nella forma delle tabelle degli snapshot) a `{ phasingRecorded, months, entities, totals }` di §5. La usano sia la lettura `today` sia quella di uno snapshot.

`api/src/lib/phasing-export.js` e il suo test si eliminano; i casi del test passano a `api/src/lib/phasing.test.js`.

### 3.2 Servizio — `api/src/services/phasing.js`

- `versionPhasingRows(db, filter)`: la query task-role di oggi (tasso: `rate_override`, poi la ratecard della versione, poi `roles.hourly_rate`, poi 0), con il filtro delle versioni come unico parametro: `{ year, stages? }` su tutte le versioni dell'anno, `{ year, referenceOnly: true, stages }` sulle versioni di riferimento, `{ versionIds }` su una lista.
- `projectPhasingRows(db, filter)`: i progetti con `cg_version_id` nelle versioni del filtro (`{ year, excludeStages }` o `{ versionIds }`), con `phasing`, valuta del progetto, tasso e fase della versione.

### 3.3 Chiamanti

- `GET /api/reporting/phasing`, `GET /api/reporting/project-phasing`, `GET /api/exports/phasing`: usano libreria e servizio, con `clipToYear`. **Output invariato al centesimo**, totali compresi (ciascuna rotta conserva il proprio ordine di arrotondamento e di conversione).
- La cattura dello snapshot (§4) e la nuova rotta di lettura (§5).

## 4. Cattura

`takeSnapshot(client, …)` diventa:
1. legge i pesi e inserisce l'header con `phasing_recorded = true`;
2. inserisce le righe dei deal (invariato);
3. legge i `version_id` e i `cost_grid_id` delle righe appena scritte;
4. calcola con libreria e servizio il phasing di quelle versioni e dei progetti con `cg_version_id` su di esse, sull'intero arco, arrotondato per entità e mese con `roundMonth` (tasso della versione, per i progetti quello della loro versione);
5. scrive tutte le righe con un solo `INSERT INTO pipeline_snapshot_phasing … SELECT * FROM unnest(…)`.

- **Coerenza:** `takeMonthEnd` e `POST /api/pipeline-snapshots` aprono la transazione con `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` come prima istruzione, così deal e phasing leggono lo stesso stato. Il doppio fine mese concorrente resta intercettato dall'indice unico (`23505` → `{ skipped, reason: 'exists' }`, già gestito).
- **Copertura:** il phasing si registra per **ogni** deal dello snapshot, Canceled compreso; un deal senza date non ha righe.
- Un errore del calcolo fa fallire la presa intera: per un fine mese finisce in `pipeline_snapshot_runs` come ogni altro fallimento.

## 5. API — `GET /api/pipeline-reporting/phasing?year=Y&asOf=today|<snapshotId>&kind=proposal|project`

In `api/src/routes/pipeline-snapshots.js`, `requireAuth, requireAdmin`. `year` intero di quattro cifre, `kind` uno dei due valori (altrimenti `400`); snapshot inesistente o id non UUID → `404`.

Risposta: `{ asOf, snapshotId, kind, phasingRecorded, months, entities, totals }`.
- `months`: i dodici `YYYY-MM` dell'anno.
- `entities`: una per proposal (`kind=proposal`) o per progetto (`kind=project`) dei deal con `pipeline_year = Y`, Canceled compreso: `{ costGridId, entityId, name, stage, currency, currencyRate, phased, months: { 'YYYY-MM': { hours, amountOriginal, amountEur } } }`, con i soli mesi dell'anno; `hours` è `null` per i progetti. `phased` è `false` quando l'entità non ha phasing in nessun mese dell'intero arco ("senza date").
- `totals`: `{ 'YYYY-MM': { hours, amountEur } }`, somma delle righe arrotondate delle entità non Canceled (`hours` `null` per i progetti).
- **`today`** calcola dai deal live (`dealRowsSql()`) con libreria e servizio e arrotonda con `roundMonth`; **uno snapshot** legge le sue righe. Stesso codice di costruzione della risposta da righe arrotondate: le due letture coincidono per costruzione.
- Uno snapshot con `phasing_recorded = false` → `200` con `phasingRecorded: false`, `entities: []` e totali a zero.
- Nessuna rotta `PUT`, `PATCH` o `DELETE`.

## 6. Test e documenti

- **Caratterizzazione, prima del refactoring** — nuovi casi `PHS-xx` in `test-api.js`, verdi sul codice di oggi: una fixture con un task datato su due mesi, un task senza date in una versione datata, una versione senza date, un arco che attraversa l'anno, una versione non EUR e un progetto collegato con `projects.phasing`; fissano i numeri esatti (mesi e totali) di `/api/reporting/phasing`, `/api/reporting/project-phasing` e dell'XLS di `/api/exports/phasing` per l'anno della fixture.
- **`api/src/lib/phasing.test.js`:** `monthsBetween` (confine d'anno, stesso mese, date mancanti), `distribute` (ricaduta sulla versione, nessun taglio all'anno, nessuna data), `phasingByVersion`, `clipToYear`, `projectMonths`, `roundMonth` (tasso zero o mancante = 1), `phasingReading` (Canceled fuori dai totali, `phased: false` senza righe, mesi fuori anno esclusi, `phasingRecorded: false` → `entities` vuoto), più i casi di `phasing-export.test.js`.
- **`test-api.js`, parità e immutabilità** (`SNP-xx` nuovi): uno snapshot su richiesta ha `phasingRecorded: true` e, per entrambi i `kind`, `entities` e `totals` identici alla lettura `today`; per ogni versione i mesi di `today` coincidono con quelli di `/api/reporting/phasing` e per ogni progetto con `/api/reporting/project-phasing`; per una proposal interamente datata la somma di `amountOriginal` sull'intero arco differisce da `feeOriginal` del deal di non più di 0,01 per mese; un deal Canceled ha righe ma è fuori da `totals`; una versione senza date ha `phased: false`; una modifica a un task dopo lo snapshot cambia `today` e non lo snapshot; non admin → `403`; `kind` non valido → `400`; snapshot inesistente → `404`.
- Guardie da tenere verdi: `scripts/architecture-guard.test.js` (una tabella, una rotta), `scripts/save-contract-guard.test.js`, `scripts/doc-paths-guard.test.js` (path di `phasing-export.js` rimosso), `js/lib/dates-guard.test.js`, `js/lib/money-guard.test.js`.
- **Docs:** `docs/api/pipeline-snapshots.md` (cattura del phasing, rotta, isolamento), `docs/api/lib.md` (`phasing.js`, rimozione di `phasing-export.js`), `docs/api/services.md` (`phasing.js`), `docs/api/exports.md`, `docs/db/migrations.md`, `handbook/restricted/ARCHITECTURE.md` §5/§6, `handbook/restricted/TEST_CASES.md`, `handbook/restricted/production-checklist.md` (migrazione 043).

## Criteri di accettazione

1. **Migrazione** — `043_pipeline_snapshot_phasing.sql` crea tabella e indice, rieseguita due volte senza errori.
2. **Rotte live invariate** — i casi di caratterizzazione `PHS-xx`, verdi prima del refactoring, restano verdi dopo per `/api/reporting/phasing`, `/api/reporting/project-phasing` e `/api/exports/phasing`.
3. **Un solo calcolo** — `api/src/lib/phasing-export.js` non esiste più; le tre rotte, la cattura e la nuova rotta usano `api/src/lib/phasing.js` e `api/src/services/phasing.js`.
4. **Cattura** — ogni snapshot preso dopo il ciclo ha `phasingRecorded: true` e righe di phasing per proposal e progetti dei suoi deal, Canceled compreso, sull'intero arco di mesi.
5. **Parità** — per entrambi i `kind`, la lettura di uno snapshot appena preso coincide con la lettura `today`; per versione e per progetto coincide con le rotte live.
6. **Immutabilità** — una modifica a un task dopo lo snapshot cambia `today` e lascia identico lo snapshot; nessuna rotta `PUT`/`PATCH`/`DELETE`.
7. **Snapshot vecchi** — uno snapshot con `phasing_recorded = false` risponde `phasingRecorded: false` con `entities` vuoto (coperto da `node:test` su `phasingReading`).
8. **Permessi** — la nuova rotta risponde `403` a un utente non admin.
9. **Input** — `year` o `kind` non validi → `400`; snapshot inesistente o id non UUID → `404`.
10. **Suite verde** — `npm test`, i test backend, `scripts/run-tests.sh` e le guardie di §6.

## Scope escluso

Ogni UI (scheda Phasing, Forecast evolution, contatore dei deal senza date: ciclo 7); allineare `/api/reporting/phasing` alla regola della versione di riferimento; usare `cg_version_projects` per i progetti di un deal; ricostruire il phasing degli snapshot già presi; pesi applicati al phasing; esportazione del phasing degli snapshot; modifica o cancellazione di uno snapshot.

## Decisioni aperte

1. **Calcolo in JS estratto in libreria pura più servizio, righe scritte da Node con un solo `INSERT … unnest`.** Alternativa scartata: riscrivere il calcolo in SQL (`generate_series`) per un `INSERT … SELECT` come i deal, o un JSON per deal. Perché: il calcolo resta uno, le rotte live non cambiano algoritmo e la riscrittura in SQL rischia differenze di arrotondamento.
2. **Transazione di cattura in `REPEATABLE READ`.** Alternativa scartata: la sola lettura dei `version_id` dalle righe appena scritte. Perché: un Save fra le due istruzioni cambierebbe i task ma non i deal.
3. **Righe arrotondate per entità e mese; i totali della nuova rotta sono la somma delle righe.** Alternativa scartata: salvare valori non arrotondati. Perché: snapshot e `today` restano uguali al centesimo, mentre le rotte vecchie conservano i propri totali.
4. **Progetti di un deal solo da `projects.cg_version_id`.** Alternativa scartata: anche `cg_version_projects`. Perché: è la regola di `/project-phasing`; allargarla romperebbe la parità con la rotta live.
5. **Phasing registrato anche per i deal Canceled.** Alternativa scartata: solo le quattro fasi. Perché: lo snapshot è immutabile, chi legge può filtrare ma non recuperare un dato non salvato.
6. **La rotta di lettura nasce ora, senza consumatore fino al ciclo 7.** Alternativa scartata: provare la parità leggendo il database. Perché: `test-api.js` lavora via HTTP; stesso precedente di `reading`/`deals` del ciclo 2.
7. **`phasing-export.js` assorbito nella libreria condivisa; l'export diventa un chiamante.** Alternativa scartata: lasciare il duplicato. Perché: "calcolo condiviso" vuol dire una sola copia; la caratterizzazione protegge l'output dell'export.
8. **"Senza date" = nessuna riga di phasing sull'intero arco (`phased: false`).** Alternativa scartata: una colonna delle ore non distribuite per deal. Perché: basta al contatore di PR-18, e un task senza date in una versione datata ricade già sulle date della versione.

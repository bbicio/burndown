# Pipeline reporting, ciclo 1: target della pipeline e pesi di fase — design spec

**Date:** 2026-12-18
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` (serie di sette cicli; questo è il ciclo 1) e `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` (§3, §4, §6)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — input (importo, data di efficacia, motivo, pesi), route (revisioni del target, pesi di fase), permissions (scritture e target riservati ad admin/sysadmin)

Oggi un anno di pipeline non ha target e i totali per fase non hanno pesi. Questo ciclo:
- dà a ogni anno una storia di target (revisioni append-only, in EUR);
- rende obbligatorio il target alla creazione di un anno;
- porta i pesi di fase come configurazione globale;
- porta in Master Data (`master-pipelines.html`) la colonna, le azioni, lo storico e la card dei pesi;
- aggiunge la libreria pura di calcolo usata dai cicli successivi.

Tavole: PR-2…PR-8 (`docs/superpowers/design/Pipeline-Reporting/boards/`, valori esatti in `source/MDPipelinesTarget*.dc.html`). Vince il codice dove le tavole divergono (token, `money.js`, `dates.js`, `<cg-date-picker>`, contratto di salvataggio).

## 1. Fatti verificati

- `pipeline_years` ha `id, year, active, created_at` (`006_pipeline_years.sql`); `POST /api/pipeline-years` valida solo l'intervallo dell'anno e non scrive un target (`api/src/routes/pipeline-years.js`). L'ultima migrazione è la 040.
- Il modello "riga unica registrata come entità del contratto di salvataggio" è `team_assistant_settings` (040): `saved-entities.js` (snapshot), `versionedWrite`, rotta `GET`/`PUT /api/app-settings/team-assistant`, codice `SETTING_RULE`, `409 STALE`.
- Le scritture dei POT scrivono `pot_history` (append-only, nessuna `version`) senza `versionedWrite`: precedente per le revisioni del target.
- `dates.js` (server e `js/lib/`) non ha una regola "data non nel passato".
- `master-pipelines.html` ha il menu "⋯" (righe della tabella e card smartphone), la testata POT con le due uscite phasing e il pattern di modifica inline dei POT (`Edit target`). La colonna Achievement è (Committed + Anticipated) / POT target e **non cambia**.
- `Api.pipelineYears` ha solo `list` (`js/api.js`).

## 2. Dato — migrazione `041_pipeline_target_weights.sql`

Applicata a mano, rieseguibile (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), in una transazione, come la 040.

- **`pipeline_year_targets`**: `id UUID PK`, `pipeline_year_id UUID NOT NULL REFERENCES pipeline_years(id) ON DELETE CASCADE`, `amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)`, `effective_date DATE NOT NULL`, `reason TEXT` (null solo per la prima revisione), `entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `entered_by UUID REFERENCES users(id) ON DELETE SET NULL`; indice su `(pipeline_year_id, effective_date DESC, entered_at DESC)`. Nessuna rotta fa `UPDATE` o `DELETE` su questa tabella; il `CASCADE` vale solo per la cancellazione dell'anno, già ammessa solo se l'anno non ha proposal né POT.
- **`pipeline_stage_weights`**: riga unica (`id SMALLINT PK CHECK (id = 1)`), `sip`, `expected`, `anticipated`, `committed` (`SMALLINT NOT NULL`, 0–100, `CHECK (sip <= expected AND expected <= anticipated AND anticipated <= committed)`), `version INTEGER NOT NULL DEFAULT 0`, `updated_at`, `updated_by`. Riga iniziale 1 · 70 · 90 · 100. Draft e Canceled non hanno colonna: sono 0 per definizione.
- `saved-entities.js` registra `pipeline_stage_weights` (tabella, `staleMessage`, `notFoundMessage`, snapshot `{id, sip, expected, anticipated, committed, version, updatedAt, updatedBy}`).

## 3. Regole pure — `api/src/lib/pipeline-reporting.js` (+ test `node:test`)

Nessuna dipendenza da DB o Express. Funzioni:
- `targetInForce(revisions, date)`: la revisione con l'ultima `effectiveDate <= date`; a parità, la inserita per ultima (`enteredAt`). `null` se nessuna.
- `weightedAmount(stageTotals, weights)`: Σ (totale di fase × peso / 100) sulle quattro fasi.
- `toBeIdentified(target, shown)`: `{ gap: max(0, target − shown), over: shown > target, surplus }`.
- `coverage(total, target)`: `Math.round((total / target) * 100) / 100` (1,325 → 1,33); `null` senza target.
- `validateWeights(w)`: ogni valore intero 0–100 e non decrescente; restituisce `{ error, field }` con il messaggio dell'errore inline ("Must be at least 95%, the Expected weight.").
- `effectiveDateError(date, today)` sta in `dates.js` (§4), non qui.

Il gemello client in `js/lib/` non nasce in questo ciclo (nessun consumatore); arriva con il ciclo 4, con il suo test di parità.

## 4. Date e importi

- **`dates.js` (server) e `js/lib/dates.js` (client)** guadagnano `effectiveDateError(date, today)`: `null` se `date >= today`, altrimenti `'Effective date must be today or later.'`. La data deve essere un giorno valido (`toIso`). Parità tenuta da `js/lib/dates-guard.test.js`.
- **"Oggi" sul server** è il giorno di calendario in `Europe/Rome` (`Intl.DateTimeFormat` con `timeZone`, solo per la data, non per un importo). Il client passa a `<cg-date-picker>` `min` = il suo giorno locale.
- **Importi:** `amountError(value, 'EUR', 'Pipeline target')` prima di ogni scrittura; il client invia un numero, mai una stringa. Errori: `400 { error, code: 'MONEY_RULE' }` e `400 { error, code: 'DATE_RULE' }`.

## 5. API

Scritture `requireAuth, requireAdmin`; ogni scrittura di più istruzioni in una `withTransaction`; le risposte di errore del contratto (`respondSaveError`) dove c'è `versionedWrite`.

- **`POST /api/pipeline-years`**: corpo `{ year, active?, target }`; `target` obbligatorio (assente → `400 MONEY_RULE`). Crea l'anno e la prima revisione (data = oggi in `Europe/Rome`, `reason` null, `entered_by` = utente) nella stessa transazione. `409` se l'anno esiste (invariato).
- **`GET /api/pipeline-years`**: per gli admin aggiunge `target` (`{ amount, effectiveDate }` in vigore oggi, o `null` per un anno legacy) e `scheduledTarget` (la prossima revisione con data futura, o `null`). Per i non admin la risposta non cambia.
- **`GET /api/pipeline-years/:id/targets`** (admin): revisioni dal più recente, ciascuna `{ id, amount, change (differenza dalla precedente in ordine di data, null per la prima), effectiveDate, reason, enteredAt, enteredBy {id, name}, status: 'inForce' | 'scheduled' | 'past' }`. `404` se l'anno non esiste.
- **`POST /api/pipeline-years/:id/targets`** (admin): `{ amount, reason, effectiveDate }`, tutti obbligatori (anche per "Set target" di un anno legacy; `reason` non vuoto dopo `trim`). Prende `FOR UPDATE` sulla riga dell'anno, scrive la revisione, risponde `201` con l'elenco aggiornato. `404` se l'anno non esiste.
- **`GET /api/app-settings/stage-weights`** (admin): `{ sip, expected, anticipated, committed, version, updatedAt, updatedBy {name} }`. Una riga mancante risponde i default con `version: 0`.
- **`PUT /api/app-settings/stage-weights`** (admin): `{ sip, expected, anticipated, committed, version }`; `validateWeights` → `400 { error, field, code: 'SETTING_RULE' }`; `versionedWrite` su `pipeline_stage_weights`, `409 STALE` se la versione non è quella salvata.
- `api/src/index.js`: i percorsi esistenti sono già montati; i target e i pesi non cambiano i dati di planning (nessuna aggiunta a `PLANNING_WRITE_PREFIXES`).

## 6. Master Data — `master-pipelines.html` + `js/pages/master-pipelines.js`

Tutti i controlli secondo PR-2…PR-8; ogni scrittura con `apiSave`.

- **Lista:** colonna "Pipeline target" tra Visibility e POT target (importo con `formatMoney(…, 'EUR')` e "since <data>" da `js/lib/dates.js`; "Scheduled <data>" se c'è una revisione futura). Un anno senza target mostra "Set a target to see the gap" e l'azione Set target. La riga "nuovo anno" aggiunge il campo **Target (EUR)** obbligatorio, con la lettura/scrittura di `readMoneyInput`/`formatMoneyInput`; Create resta disabilitato finché è vuoto, con l'hint "Enter the 2028 target to create the pipeline."; l'anno nasce Hidden.
- **Azioni di riga:** "POT targets →", matita (Edit pipeline target), orologio (Target history), "⋯". Il menu "⋯" ha **"Open in Pipeline reporting"** (senza destinazione: disabilitato, senza `href`), poi **mantiene** Proposal phasing e Project phasing, poi il divisore e Delete pipeline.
- **Edit pipeline target** (inline sotto la riga, come l'Edit target dei POT): target corrente di riferimento; nuovo importo; Reason (obbligatorio, "saved in the target history"); Effective date con `<cg-date-picker>` e `min` = oggi (giorni passati visibili e disabilitati), hint "Today or later. Earlier dates can't be chosen, so the target in force on a past date never changes."; "Update target" abilitato solo se tutto è valido; una data futura mostra la nota "scheduled". Si adotta la risposta del server dopo il salvataggio.
- **Target history** (inline): data efficacia con pill Scheduled / In force, importo, variazione, motivo (la prima: "Initial target · set when the pipeline was created"), chi e quando, dal più recente.
- **Card Stage weights** sotto la lista: sei tessere nei colori di fase (Draft e Canceled fissi, "outside every total"); "Edit weights" → input con suffisso %, errore inline sul campo che rompe l'ordine, Save disabilitato finché non valido; Save → dialog di conferma `showConfirm` "Save new stage weights?" con vecchio → nuovo; testo "Applies to every pipeline…" e "Last changed by … on …". Un `409 STALE` si mostra con l'azione Reload.
- **Testata POT:** i due pulsanti e il menu "Phasing" **restano**; si aggiunge un solo link secondario "Open in Pipeline reporting" (senza destinazione, disabilitato).
- **Tablet e smartphone (PR-8):** una colonna con i due target impilati e azioni in "⋯"; card a schermo piccolo; Edit target come bottom sheet.
- **`js/api.js`:** `Api.pipelineYears.targets(id)` e `Api.stageWeights.get()`. Le scritture passano da `apiSave`; nessun metodo di scrittura in `Api.*`. Ogni metodo senza chiamante va cancellato.
- **Cache-busting:** ogni `?v=N` dei file modificati (`js/api.js`, `js/lib/dates.js`, `css/…` se toccati) bumpato ovunque.

## 7. Test e documenti

- `api/src/lib/pipeline-reporting.test.js` (nuovo): `targetInForce` con revisioni future e parità di data, `weightedAmount`, `toBeIdentified` (anche "Over target"), `coverage` (1,325 → 1,33), `validateWeights` (ordine, limiti, non interi).
- `api/src/lib/dates.test.js` e `js/lib/dates.test.js`: `effectiveDateError`.
- `test-api.js`: i casi che creano anni passano il target (cercare con `grep -rln 'pipeline-years' js/lib scripts api/src test-api.js`); nuovi casi: creazione senza target (400), data nel passato (400 `DATE_RULE`), revisione futura e target in vigore, storico, pesi non ordinati (400 `SETTING_RULE`), `409 STALE`, permessi (un non admin non riceve `target` e non scrive).
- Test di Master Data (da cercare con grep sui pulsanti e sulle colonne di `master-pipelines`): colonna, form, storico, card dei pesi, link senza `href`, voci di phasing ancora presenti.
- Guardie da tenere verdi: `money-guard`, `dates-guard`, `save-contract-guard`, `nav-shell-guard`, `page-head-guard`, `security-headers-guard`, `foundations-guard` e `?v=N`.
- **Docs:** `docs/pages/config.md`, `docs/api/` (nuove rotte; indice in `docs/api/lib.md` e `docs/api/services.md` dove serve), `docs/js/lib.md`, `docs/db/migrations.md`, `handbook/restricted/ARCHITECTURE.md`, `handbook/restricted/TEST_CASES.md`, `handbook/public/manual.md`, CLAUDE.md (riga `app-settings.js`/`pipeline-years.js` se la sua descrizione cambia).

## Criteri di accettazione

1. **Target obbligatorio** — `POST /api/pipeline-years` senza `target`, con importo non valido o negativo risponde 400 `MONEY_RULE` e non crea nulla; con target crea anno e prima revisione (data di oggi, senza motivo) in una sola transazione.
2. **Data di efficacia** — `POST …/targets` con una data nel passato risponde 400 `DATE_RULE`; con oggi o futura risponde 201. Un test mostra che `targetInForce` a una data passata non cambia dopo una nuova revisione.
3. **Append-only** — nessuna rotta modifica o cancella una revisione; a parità di data vince la inserita per ultima.
4. **Storico** — `GET …/targets` restituisce le revisioni dalla più recente con `status` In force / Scheduled / past e variazione.
5. **Pesi** — `PUT …/stage-weights` salva valori 0–100 non decrescenti; un ordine violato risponde 400 `SETTING_RULE` con il campo; una versione vecchia risponde 409 `STALE`; Draft e Canceled non sono modificabili.
6. **Libreria pura** — i test `node:test` coprono pesato, gap/Over target, copertura (1,325 → 1,33), target in vigore e validazione dei pesi.
7. **Master Data, lista** — colonna Pipeline target, azioni di riga, riga nuovo anno con target, "Set a target to see the gap" per un anno legacy, come PR-2/PR-3, con il confronto tavola-contro-markup riportato.
8. **Master Data, modifica e storico** — Edit target con motivo e `<cg-date-picker>` con `min` oggi, e storico inline, come PR-4/PR-5.
9. **Card dei pesi** — modifica inline con errore sul campo, dialog di conferma con vecchio → nuovo, "Last changed by", come PR-6/PR-6b.
10. **Link e phasing** — "Open in Pipeline reporting" compare nel menu "⋯" e nella testata POT senza `href`; le voci di phasing restano e funzionano.
11. **Permessi** — un utente non admin non vede `target` in `GET /api/pipeline-years` e non può scrivere target né pesi.
12. **Tablet e smartphone** — layout come PR-8 (due target impilati, card, bottom sheet).
13. **Suite verde** — `npm test`, i test backend, `run-tests.sh` e le guardie elencate.

## Scope escluso

Snapshot, job mensile e phasing negli snapshot (cicli 2–3); la pagina Pipeline reporting, il grafico, il drawer e i tab (cicli 4–7), compresa la destinazione del link; l'interruttore di rilascio e il nascondere le uscite phasing di Master Data (ciclo 7); pesi applicati a totali, deal, POT, clienti o phasing; modifiche a `pipeline.html`, scheda POT, pagina e drawer POT oltre al link in testata; rinomina del POT generale; gemello client della libreria di calcolo; backfill dei target legacy; target in valuta diversa dall'EUR; esportazioni e avvisi.

## Decisioni aperte

1. **Il phasing di Master Data non si nasconde in questo ciclo.** Alternativa scartata: interruttore costante subito, come nella riga del ciclo 1 dell'handoff. Perché: gli admin perderebbero le uniche viste phasing fino al ciclo 7. Già confermato dall'utente.
2. **I pesi sono una riga unica registrata nel contratto di salvataggio, le revisioni del target una tabella append-only senza `version`.** Alternativa scartata: registrare anche le revisioni come entità versionate, o tenere i pesi in `app_settings`. Perché: le revisioni non si modificano mai; i pesi si sovrascrivono e servono `409 STALE` e `change_log`.
3. **A parità di data di efficacia vince la revisione inserita per ultima.** Alternativa scartata: rifiutare la seconda revisione sulla stessa data. Perché: una revisione programmata si corregge con una nuova, senza cancellare nulla.
4. **"Oggi" per la data di efficacia è il giorno di calendario in `Europe/Rome`, calcolato dal server.** Alternativa scartata: data UTC. Perché: gli utenti sono in Italia e il selettore usa il giorno locale; con UTC un utente dopo mezzanotte verrebbe rifiutato.
5. **La libreria di calcolo è solo server, senza gemello client.** Alternativa scartata: gemello in `js/lib/` con test di parità subito. Perché: nessun consumatore client in questo ciclo; arriva con il ciclo 4.
6. **I target sono visibili solo agli admin.** Alternativa scartata: includerli per tutti in `GET /api/pipeline-years`. Perché: la board dei non admin non li mostra.
7. **Gli anni legacy non hanno backfill.** Alternativa scartata: una revisione iniziale a 0 o dalla somma dei POT. Perché: lo strumento non è in uso e un target inventato falserebbe il gap.
8. **Un merge per ciclo, senza interruttore di rilascio della serie.** Alternativa scartata: un ramo di integrazione unico fino al ciclo 7, o un interruttore che nasconda ciò che è a metà. Perché: la serie può restare incompleta in produzione senza danno, e gli snapshot (ciclo 2) devono partire presto. Già confermato dall'utente.

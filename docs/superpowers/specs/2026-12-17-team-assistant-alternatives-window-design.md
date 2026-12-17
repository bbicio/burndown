# Team assistant: finestra di seniority configurabile e ordinamento delle alternative — design spec

**Date:** 2026-12-17
**Brief started:** 2026-12-17 16:48
**Brief:** `docs/superpowers/briefs/2026-12-17-team-assistant-alternatives-window-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — input (i due numeri della finestra), route (`GET`/`PUT /api/app-settings/team-assistant`), permissions (lettura e scrittura riservate ad admin/sysadmin)

Il ciclo 2b (merge `0402f125`) prende le alternative solo dalla stessa famiglia, con una seniority che va da 3 livelli sotto a 2 sopra quella richiesta. I due valori sono costanti nel codice. Questo ciclo:
- porta la finestra a 2 sotto e 1 sopra;
- la rende configurabile e globale;
- aggiunge la distanza di seniority come ultimo criterio di ordinamento prima del nome, in tutte le viste;
- fa citare a `explain_resource` i valori in vigore.

## 1. Fatti verificati

- `SENIORITY_BELOW = 3` e `SENIORITY_ABOVE = 2` sono definiti in `api/src/lib/role-attributes.js` (righe 10-11). `alternativeAllowed(candidate, required)` (righe 53-63) restituisce `'seniority out of range'` fuori finestra.
- Ordinamenti attuali in `api/src/lib/team-ranking.js`:
  - Best: punteggio → nome (riga 112).
  - Alternative: punteggio → nome (riga 123).
  - Available: `rank` → `freeAvg` → nome (riga 149).
- Il motivo di `explainResource` viene da `alternativeAllowed` (righe 186-190). L'output contiene già `minAlternativeScore` e `lowScoreThreshold`.
- `api/src/services/planning-assistant.js` legge i ruoli da `roles` a ogni richiesta, senza cache (righe 60-65).
- `versionedWrite` (`api/src/services/versioned-write.js`) blocca e incrementa con `WHERE id = $1` sulla tabella dell'entità. Le entità registrate sono elencate in `api/src/services/saved-entities.js`.
- `app_settings` ha `key` come chiave primaria e non ha `version`. `scripts/save-contract-guard.test.js` segnala ogni `INSERT/UPDATE/DELETE` su una tabella registrata fuori da `versionedWrite`. Oggi `app-settings.js` (Terms) e `profile-jobs.js` (impostazioni del worker) scrivono `app_settings` con upsert diretti.
- `master-roles.html` usa `<select class="mdr-input">` nativi per la Seniority e non carica `cg-controls.js`. Salva con `window.apiSave`.

## 2. Dato — migrazione `040_team_assistant_settings.sql`

```sql
CREATE TABLE IF NOT EXISTS team_assistant_settings (
  id              SMALLINT PRIMARY KEY CHECK (id = 1),
  seniority_below SMALLINT NOT NULL CHECK (seniority_below BETWEEN 0 AND 8),
  seniority_above SMALLINT NOT NULL CHECK (seniority_above BETWEEN 0 AND 8),
  version         INTEGER  NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by      UUID REFERENCES users(id) ON DELETE SET NULL
);
INSERT INTO team_assistant_settings (id, seniority_below, seniority_above) VALUES (1, 2, 1)
ON CONFLICT (id) DO NOTHING;
```

È idempotente. Se la riga manca, il codice usa il default `{ below: 2, above: 1 }`.

In `saved-entities.js` si aggiunge l'entità `team_assistant_settings`:
- `table: 'team_assistant_settings'`;
- `staleMessage: 'These settings were changed by someone else since you opened them.'`;
- `notFoundMessage: 'Team assistant settings not found'`;
- uno snapshot di `seniority_below`, `seniority_above`, `version`, `updated_at`, `updated_by`.

## 3. Regola pura — `api/src/lib/role-attributes.js`

- `DEFAULT_SENIORITY_WINDOW = Object.freeze({ below: 2, above: 1 })` sostituisce `SENIORITY_BELOW`/`SENIORITY_ABOVE`, che non vengono più esportate.
- `alternativeAllowed(candidate, required, window = DEFAULT_SENIORITY_WINDOW)`:
  - con una seniority fuori finestra restituisce `` `seniority out of range: ${c} is not within ${from}–${to} (${below} below, ${above} above the required ${r})` ``, dove `from = max(1, r − below)` e `to = min(9, r + above)`: il range mostrato resta dentro 1..9, il controllo di ammissione no (decisione 3 del Piano);
  - gli altri motivi (`'no family or seniority in Master Data'`, `'other family'`) restano invariati.
- `normalizeSeniorityWindow(input)` → `{ value: { below, above }, error }`. Entrambi i campi, `seniorityBelow` e `seniorityAbove`, sono obbligatori e devono essere interi da 0 a 8. In caso contrario l'errore è `'seniorityBelow must be a whole number from 0 to 8'`, e analogo per `seniorityAbove`.
- `seniorityDistance(candidateInfo, requiredInfo, sameRole)` → 0 se `sameRole`. Altrimenti `|c − r|` quando entrambe le seniority sono intere, `Infinity` negli altri casi.

## 4. API — `api/src/routes/app-settings.js` (montato su `/api/app-settings`)

- `GET /team-assistant`, `requireAuth, requireAdmin` → `200 { seniorityBelow, seniorityAbove, version }`. Se la riga manca restituisce il default con `version: 0`.
- `PUT /team-assistant`, `requireAuth, requireAdmin`, body `{ seniorityBelow, seniorityAbove, version }`:
  1. `normalizeSeniorityWindow`; se l'errore non è nullo risponde `400 { error, code: 'SETTING_RULE' }` e non scrive nulla;
  2. `versionedWrite(pool, { type: 'team_assistant_settings', id: 1, expectedVersion: version, userId, action: 'update', write })`, dove `write` è `UPDATE … SET seniority_below, seniority_above, updated_at = NOW(), updated_by`;
  3. risponde `200 { seniorityBelow, seniorityAbove, version }`;
  4. una versione superata risponde `409 { error, code: 'STALE', version }`, con la gestione esistente di `StaleError`.
- Un utente non admin riceve `403`, come gli altri `requireAdmin`.
- Il client ha `Api.appSettings.teamAssistant()` per la lettura. La scrittura passa solo da `apiSave` e non ha un metodo `Api.*`.

## 5. Ranking — `team-ranking.js` e `planning-assistant.js`

- `planning-assistant.js` legge `team_assistant_settings` nella stessa `Promise.all` dei ruoli: un cambio ha effetto alla richiesta successiva. Passa `seniorityWindow: { below, above }` a `rankTeam` ed `explainResource`, che usano il default quando il parametro manca.
- `rankTeam` usa la finestra in `alternativeAllowed`. Il criterio di ordinamento finale prima del nome è `seniorityDistance(infoOf(row.roleCode), infoOf(role.code), sameRole)`, crescente:
  - Best: punteggio → distanza → nome (la distanza è sempre 0);
  - Alternative: punteggio → distanza → nome;
  - Available: `rank` → `freeAvg` → distanza → nome.
- `proposeTeam` non cambia.
- `explainResource` passa la finestra ad `alternativeAllowed`, così il motivo contiene i numeri. Nell'output aggiunge sempre `seniorityWindow: { below, above }`, accanto a `minAlternativeScore`.

## 6. Pagina — `master-roles.html` + `js/pages/master-roles.js`

- Una nuova `<section class="md-card">` sotto la card Roles & rates:
  - titolo "Team assistant alternatives";
  - descrizione "Alternatives come from roles of the same family with a seniority within this window of the required one.";
  - due `<select class="mdr-input">` con le opzioni 0..8 ("Seniority levels below", "Seniority levels above");
  - un pulsante Save, attivo solo quando i valori sono cambiati.
- Al caricamento la pagina chiama `Api.appSettings.teamAssistant()` insieme a ruoli e valute.
- Save chiama `apiSave('PUT', '/app-settings/team-assistant', { seniorityBelow, seniorityAbove, version })`. Il `409 STALE` si mostra con l'azione Reload, come i ruoli. Dopo un salvataggio riuscito la pagina adotta la risposta del server.
- L'hint del pannello del ruolo (oggi `master-roles.html` riga 464) diventa "The Team assistant proposes as alternatives only roles of the same family with a seniority from {below} below to {above} above the required one." e legge i valori in vigore.
- Si aggiornano i `?v=N` di tutti i file `js/`/`css/` toccati, in ogni loro riferimento.

## 7. Confronto prima/dopo — `api/src/scripts/team-alternatives-dump.js`

- Lo script fa solo letture: login, `GET /api/projects`, `POST /api/planning-assistant/rank`. Usa le stesse variabili di `team-golden-real.js` (`SEED_URL`, `SEED_EMAIL`, `SEED_PASSWORD`, `PDASH_DEVICE`) e `--as-of`.
- Argomenti: uno o più progetti, per id o nome esatto.
- Per ogni progetto e ruolo stampa le righe di Alternative e Available, con nome, job title, famiglia e punteggio. Formattazione e parsing degli argomenti sono funzioni pure, testate in `team-alternatives-dump.test.js`.
- Procedura del ciclo:
  - **Prima:** sullo stack main (codice attuale), lo script sui progetti reali in Planning e `team-golden-real.js` sul file di casi dell'utente, se esiste.
  - **Dopo:** gli stessi comandi sullo stack di branch (`scripts/test-branch.sh up`, che clona i dati del main) con la finestra 2/1.
  - Le differenze vanno nel report del ciclo. Gli output restano fuori dal repo.

## 8. Test e documenti

- `api/src/lib/role-attributes.test.js`: finestra di default (accetta `r−2..r+1`, rifiuta `r−3` e `r+2`), finestra passata (0/0), testo del motivo, `normalizeSeniorityWindow` e `seniorityDistance`.
- `api/src/lib/team-ranking.test.js`:
  - spareggio per distanza in Alternative e in Available;
  - spareggio per nome a parità di distanza;
  - `seniorityWindow` nell'output di `explainResource`;
  - motivo con i numeri.
- `test-api.js`:
  - `GET`;
  - `PUT` valido con `change_log`;
  - `400 SETTING_RULE` (non intero, −1, 9, campo mancante);
  - `403` per un utente non admin;
  - `409 STALE`;
  - `/rank` con finestra 0/0 senza restart;
  - finestra riportata a 2/1 a fine caso.
- Test vitest della sezione di `master-roles` (rendering dei valori, Save abilitato solo con modifiche, payload di `apiSave`).
- Verifica visiva: uno scatto `scripts/shoot.mjs` di `master-roles.html` sullo stack di branch, riletto.
- Documenti da aggiornare:
  - `docs/api/lib.md`, `docs/api/planning-assistant.md`, `docs/api/app-settings.md`;
  - `docs/prd/master-data.md`, `docs/prd/notifications.md`;
  - `handbook/public/manual.md`, `handbook/restricted/ARCHITECTURE.md` (tabella nuova), `handbook/restricted/TEST_CASES.md`;
  - `docs/db/migrations.md`, `docs/pages/config.md`.

## Criteri di accettazione

1. **Finestra di default** — senza una finestra passata, `alternativeAllowed` accetta una seniority da `r−2` a `r+1` e rifiuta `r−3` e `r+2`. Lo prova `api/src/lib/role-attributes.test.js`.
2. **Finestra configurata, senza restart** — dopo un `PUT` 0/0, `/rank` propone come alternative solo job title con la stessa seniority, senza riavviare l'API. Lo prova `test-api.js`.
3. **Validazione** — un `PUT` con un valore non intero, negativo, maggiore di 8 o mancante risponde `400 SETTING_RULE` e non scrive nulla. Lo prova `test-api.js`.
4. **Permessi** — `GET` e `PUT` di un utente non admin rispondono `403`. Lo prova `test-api.js`.
5. **Save contract** — un `PUT` con versione superata risponde `409 STALE`. Ogni `PUT` riuscito lascia una riga in `change_log` con `entity_type = 'team_assistant_settings'`. `scripts/save-contract-guard.test.js` passa senza nuove voci nelle liste di esenzione.
6. **Ordinamento** — a parità di punteggio, in Alternative viene prima la seniority più vicina a quella richiesta. In Available lo stesso vale a parità di `rank` e `freeAvg`. A parità di distanza decide il nome. Lo prova `api/src/lib/team-ranking.test.js`.
7. **`explain_resource`** — per una persona fuori finestra il motivo contiene la seniority della persona, l'intervallo ammesso, i due valori della finestra e la seniority richiesta. L'output porta sempre `seniorityWindow`. Lo prova `api/src/lib/team-ranking.test.js`.
8. **Pagina** — in `master-roles.html` un admin vede la sezione "Team assistant alternatives" con i valori in vigore, la modifica e la salva. L'hint del pannello cita i valori salvati. Un `409` mostra Reload. Lo provano i test vitest e lo scatto `shoot.mjs` riletto.
9. **Documenti** — nessun documento vivo dichiara più la finestra "3 below / 2 above". Verifica: `grep -rn "3 below\|three levels below\|from 3 below" docs handbook` senza risultati fuori da `docs/superpowers/`.
10. **Confronto sui dati reali** — il report del ciclo riporta l'output di `team-alternatives-dump.js`, e di `team-golden-real.js` se esiste il file di casi, prima sullo stack main e dopo sullo stack di branch, con le alternative entrate e uscite. L'utente lo esamina al Gate 2.

## Scope escluso

- Layout di Roles & rates (Group by, colonna Discipline, popover informativi): è un ciclo separato, successivo.
- `proposeTeam`: l'ordine resta invariato e la seniority non entra.
- Dati dei ruoli: nessuna correzione di `HWGDEV` né di `QUALITY ASSURANCE`.
- Storico della finestra in UI, oltre allo snapshot nel `change_log`.
- Finestra per famiglia.
- Regola della stessa famiglia, `MIN_ALT_SCORE` e pesi dello scoring.
- Migrazione delle altre scritture di `app_settings` al save contract.

## Decisioni aperte

1. **Tabella dedicata `team_assistant_settings` a riga unica invece di `app_settings`.** Alternativa scartata: aggiungere `version` ad `app_settings` e registrarla nel save contract. Perché: il guard segnalerebbe le scritture esistenti dei Terms e del worker, con nuove esenzioni o una migrazione fuori scope.
2. **Codice di errore nuovo `SETTING_RULE`.** Alternativa scartata: riusare `ROLE_RULE`. Perché: non si sta validando un ruolo.
3. **Route in `app-settings.js` (`/api/app-settings/team-assistant`), lettura solo per admin/sysadmin.** Alternativa scartata: un router nuovo, o la lettura aperta a tutti gli autenticati. Perché: il Team assistant e `master-roles.html` sono già riservati agli admin.
4. **Il motivo di `explain_resource` è una stringa con i numeri, più `seniorityWindow` sempre nell'output.** Alternativa scartata: stringa invariata con i soli campi strutturati. Perché: l'LLM riporta il motivo così com'è, e i numeri dentro la stringa non si perdono.
5. **La distanza di seniority è l'ultimo criterio prima del nome anche in Best (dove vale sempre 0).** Alternativa scartata: applicarla solo ad Alternative e Available. Perché: una sola regola di confronto per tutte le viste.
6. **Due `<select>` nativi da 0 a 8.** Alternativa scartata: `cg-select`. Perché: la pagina usa già `<select class="mdr-input">` per la Seniority e non carica `cg-controls.js`.
7. **Script nuovo `team-alternatives-dump.js` per il confronto.** Alternativa scartata: la sola metrica di `team-golden-real.js`. Perché: la metrica non mostra quali alternative entrano o escono.

# Brief — Team assistant: finestra di seniority configurabile e ordinamento delle alternative

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-12-17.
**Brief started:** 2026-12-17 16:48
**Security surface:** yes — input (due numeri della finestra), route (nuova lettura/scrittura di un'impostazione in `app_settings`, admin/sysadmin), permissions (chi può cambiarla)

**Origine:** decisioni prese dall'utente il 2026-12-17 dopo la serie di tuning del Team assistant (ciclo 2b, attributi di ruolo). Il layout di Roles & rates è un ciclo separato, dopo questo.

## Comportamento attuale

- **Finestra fissa nel codice.** `SENIORITY_BELOW = 3` e `SENIORITY_ABOVE = 2` sono costanti (`api/src/lib/role-attributes.js` righe 10-11). `alternativeAllowed(candidate, required)` (righe 53-63) rifiuta `'seniority out of range'` quando `c.seniority < r.seniority - 3` o `c.seniority > r.seniority + 2`. Il test fissa i valori (`api/src/lib/role-attributes.test.js` righe 63-64).
- **Famiglia e soglia.** Un'alternativa deve avere la stessa famiglia, una seniority nella finestra, un profilo e punteggio senza ruolo ≥ `MIN_ALT_SCORE` (`api/src/lib/team-ranking.js` righe 117-121). Un ruolo richiesto senza famiglia o seniority non riceve alternative (`NO_FAMILY_NOTE`, riga 65 e 126).
- **Ordinamento.**
  - Best: punteggio decrescente → nome (`team-ranking.js` riga 112).
  - Alternative: punteggio decrescente → nome (riga 123).
  - Available: `rank` (punteggio × fattore di disponibilità) decrescente → `freeAvg` decrescente → nome (riga 149).
  - La seniority non entra in nessun ordinamento.
- **Proposed team.** `proposeTeam` sceglie per ore libere → punteggio → nome (`api/src/lib/team-proposal.js` riga 108).
- **`explain_resource`.** Quando la persona non è in nessuna tabella per un motivo di seniority, `reason` è la stringa fissa `'seniority out of range'` (`team-ranking.js` righe 186-190). Non riporta né la finestra né l'intervallo ammesso. Riporta invece `minAlternativeScore` e `lowScoreThreshold` (riga 205).
- **Lettura dei ruoli.** `planning-assistant.js` legge `code, label, department, discipline, family, seniority` da `roles` a ogni richiesta, senza cache (righe 60-65). È lì che nasce `roleInfo`.
- **`app_settings`.** È una tabella chiave/valore (`key`, `value TEXT`, `updated_at`, `updated_by`; `api/src/db/migrations/015_app_settings.sql`). Non ha una colonna `version` e non è un'entità registrata del save contract (`api/src/services/saved-entities.js`: cost_grid, cost_grid_version, project, program, role, ratecard). Le impostazioni scritte oggi da `profile-jobs.js` (`PUT /settings`, `/topic-settings`) usano un upsert diretto.
- **`master-roles.html`.** Mostra Family e Seniority di ogni ruolo e, nel pannello, l'hint fisso "The Team assistant proposes as alternatives only roles of the same family with a near seniority." (riga 464). Non contiene nessuna impostazione del Team assistant.
- **Documenti che citano "3 sotto / 2 sopra".**
  - `docs/api/lib.md` riga 130
  - `docs/api/planning-assistant.md` riga 76
  - `docs/prd/master-data.md` riga 89
  - `docs/prd/notifications.md` riga 74
  - `handbook/public/manual.md` riga 282
- **Strumenti di confronto.** `api/src/scripts/team-golden-real.js` fa girare un file di casi golden (tenuto fuori dal repo) contro `/rank` di uno stack in esecuzione, solo in lettura, e stampa la metrica. È stato prodotto dal ciclo 1 della serie di tuning.

## Comportamento atteso

1. **Finestra configurabile e globale.** Due numeri interi da 0 a 8, "sotto" e "sopra", salvati in `app_settings`. I valori iniziali sono **2 sotto, 1 sopra**. La finestra vale per tutte le famiglie, non per una sola. `alternativeAllowed` usa i valori in vigore al momento della richiesta, e un cambio ha effetto alla richiesta successiva, senza riavviare l'API.
2. **Scrittura tramite il save contract.** Lato server: `versionedWrite`, versione di partenza, snapshot nel `change_log`, `409 STALE` se la versione non è più quella. Lato client: `apiSave`. Una coppia di valori fuori regola viene rifiutata con un `400` con codice e messaggio in inglese. Possono scrivere solo admin e sysadmin.
3. **Riquadro "Team assistant alternatives" in `master-roles.html`.** Mostra i due numeri, li rende modificabili ad admin e sysadmin e li salva con Save. Un `409 STALE` si mostra con l'azione Reload. Dopo il salvataggio la pagina adotta la risposta del server. L'hint fisso del pannello cita i valori in vigore.
4. **Ordinamento: prima il punteggio, la seniority per ultima.** Nelle tabelle, a parità dei criteri esistenti, decide la distanza di seniority dal ruolo richiesto (`|s − s_req|` crescente), poi il nome.
   - Alternative: punteggio → distanza di seniority → nome.
   - Available: `rank` → `freeAvg` → distanza di seniority → nome.
   - Best: invariato nei fatti. Stesso job title vuol dire distanza 0.
   - Il criterio vale anche per chi non ha seniority? Vedi le domande aperte.
5. **`explain_resource` cita i valori.** Il motivo "seniority out of range" riporta i valori in vigore: la finestra (sotto/sopra), la seniority richiesta, l'intervallo ammesso e la seniority della persona.
6. **Invariati:**
   - regola della stessa famiglia;
   - `MIN_ALT_SCORE`;
   - esclusione dei ruoli senza famiglia o seniority;
   - `NO_FAMILY_NOTE`.
7. **Documenti allineati.** I cinque documenti elencati sopra non dichiarano più "3 sotto / 2 sopra": dicono che la finestra è configurabile e dove si imposta.

## Vincoli

- Save contract (CLAUDE.md "Save contract", `scripts/save-contract-guard.test.js`): nessuna scrittura fuori da `versionedWrite`/`apiSave` e nessuna nuova esenzione.
- `app_settings` non ha versione: come versionare l'impostazione si decide in `/brainstorming` (vedi domande aperte). Un'eventuale migrazione è numerata e applicata a mano (CLAUDE.md "DB migrations").
- Testo visibile all'utente solo in inglese.
- Cache-busting: ogni file `js/`/`css/` toccato ha il `?v=N` aggiornato in tutti i riferimenti.
- `master-roles.html` usa la shell della pagina e i controlli personalizzati del progetto. Nessun input nativo nuovo che contraddica le convenzioni esistenti della pagina.
- Infrastructure safety: il confronto prima/dopo sui dati reali legge lo stack main con `team-golden-real.js`, che fa solo letture. Qualunque restart o migrazione sullo stack main segue le regole di CLAUDE.md.
- **Security surface:** yes — input (due numeri della finestra), route (lettura/scrittura dell'impostazione), permissions (scrittura riservata ad admin/sysadmin).

## Criteri di accettazione

1. Con l'impostazione assente o ai valori iniziali, `alternativeAllowed` accetta una seniority da `s_req − 2` a `s_req + 1` e rifiuta `s_req − 3` e `s_req + 2`. Lo dimostrano test unitari in `api/src/lib/`.
2. Con una finestra diversa salvata (es. 0/0), `/rank` restituisce come alternative solo job title con la stessa seniority, senza restart dell'API. Lo dimostra un caso di `test-api.js`.
3. Un salvataggio dei valori con un valore non intero, negativo o maggiore di 8 viene rifiutato con `400` e non scrive nulla. Lo stesso vale per un utente non admin, rifiutato con `403`. Una versione superata riceve `409 STALE`. Ogni caso ha il suo test in `test-api.js`.
4. Ogni salvataggio riuscito lascia uno snapshot nel `change_log`.
5. `scripts/save-contract-guard.test.js` passa senza nuove voci nelle liste di esenzione.
6. A parità di punteggio, in Alternative compare prima la persona con la seniority più vicina a quella richiesta. A parità di `rank` e `freeAvg` vale lo stesso in Available. A parità anche di distanza decide il nome. Lo dimostrano test unitari di `rankTeam`.
7. `explain_resource` per una persona fuori finestra restituisce un motivo che contiene i valori della finestra, l'intervallo ammesso e le due seniority. Lo dimostra un test unitario.
8. In `master-roles.html` admin e sysadmin vedono e salvano il riquadro "Team assistant alternatives". Un `409` mostra Reload. L'hint del pannello cita i valori in vigore. Verifica: test vitest e screenshot `scripts/shoot.mjs` riletto.
9. Nessuno dei cinque documenti elencati in "Comportamento attuale" contiene più "3 below / 2 above" o le sue forme in prosa (verifica con `grep`). `handbook/restricted/TEST_CASES.md` ha i casi nuovi.
10. **Confronto prima/dopo sui dati reali.** Sullo stack main, con il file di casi golden dell'utente, `team-golden-real.js` viene eseguito sul codice attuale e sul codice del ciclo. Viene prodotto anche, per i ruoli reali, l'elenco delle alternative prima e dopo. Il report del ciclo riporta le due metriche e le differenze, e l'utente le esamina.

## Ambito escluso esplicitamente

- Il **layout di Roles & rates** (Group by, colonna Discipline, popover informativi, testo Seniority nei popover): ciclo separato, successivo.
- **Proposed team**: `proposeTeam` mantiene il suo ordine (ore libere → punteggio → nome) e la seniority non vi entra.
- **Dati dei ruoli**: nessuna correzione di `HWGDEV` (label "Senior Developer" con seniority 1) né dello scambio code/label di `QUALITY ASSURANCE`.
- **Storico in UI**: nessuna vista dello storico delle modifiche della finestra, oltre allo snapshot nel `change_log` richiesto dal save contract.
- **Finestra per famiglia**: la finestra è globale.
- **Regola di famiglia, `MIN_ALT_SCORE`, pesi dello scoring**: invariati.

## Domande aperte per /brainstorming

1. **Versionare un'impostazione di `app_settings` nel save contract.** Le strade possibili:
   - una colonna `version` su `app_settings`;
   - una chiave di versione;
   - una tabella dedicata per le impostazioni del Team assistant.

   Va scelto anche il nome dell'entità registrata in `saved-entities.js`.
2. **Forma dell'API.** Una route dedicata o un `app-settings` generico. Va deciso anche chi può leggerla: per l'hint di `master-roles.html` basta admin/sysadmin?
3. **Codice di errore del `400`.** Un codice nuovo, oppure il riuso di `ROLE_RULE`?
4. **Distanza di seniority quando un candidato non ha seniority.** Accade solo in Available e Best, perché le alternative ne hanno sempre una. Questi candidati vanno in fondo al criterio o lo ignorano?
5. **Forma del motivo in `explain_resource`.** Il testo deve contenere i numeri? Oppure si aggiungono campi strutturati, come `seniorityWindow` e `allowedSeniority`, accanto a una stringa stabile?
6. **Forma del confronto prima/dopo.** Script dedicato o estensione di `team-golden-real.js`, quale elenco di alternative per ruolo produrre, e dove tenere l'output, che resta fuori dal repo.

Brief ready. Next step: /brainstorming.

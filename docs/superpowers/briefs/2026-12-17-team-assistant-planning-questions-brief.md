# Brief — Team assistant: domande sulla pianificazione delle risorse

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-12-17.
**Brief started:** 2026-12-17 23:19
**Security surface:** yes — route (`POST /api/planning-assistant/chat` accetta una richiesta senza progetto), rendering of user data (le risposte citano nomi di persone, progetti e task), dati personali verso l'API Anthropic (vedi Domande aperte)

**Origine:** richiesta dell'utente del 2026-09-30 (Gate 2 del ciclo Team assistant B), ripresa il 2026-12-16: l'assistente non risponde a domande di resource planning. Direzione concordata il 2026-12-16: strumenti in sola lettura e deterministici attorno al modello di pianificazione, niente text-to-SQL. L'ordine scelto dall'utente (prima la serie di tuning, poi questo Brief) è rispettato: la serie è chiusa (`33e5ffaa`), come i cicli alternatives window (`6a1c375b`) e Roles & rates layout (`3ffe5903`).

## Comportamento attuale

- **Accesso.** Il pulsante "Team assistant" di `planning.html` è visibile solo agli admin (`planning.html` riga 46, `v-if="isAdminUser"`). La route monta `requireAuth, requireAdmin` (`api/src/routes/planning-assistant.js` riga 14).
- **Il progetto è obbligatorio:**
  - lato server, `parseBase` rifiuta con 400 una richiesta senza `projectId` (`planning-assistant.js` righe 17-23), sia per `/rank` sia per `/chat`;
  - lato pagina, la select di progetto (`planning.html` riga 422) offre solo i progetti che passano i filtri della pagina (`taProjectOptions`, `js/pages/planning.js` riga 63). Senza progetto la casella di testo non c'è (`planning.html` riga 439, `v-if="taProjectId"`), e `taSend`/`taRank` escono subito (`js/pages/planning.js` righe 434 e 445). L'invito dice "Pick a project already in Planning, then ask for a team" (`planning.html` riga 432).
- **Strumenti dell'LLM.** Sono solo due (`api/src/lib/assistant-chat.js` righe 29-61):
  - `rank_team` (le tre tabelle del team per UN progetto);
  - `explain_resource` (perché una persona è o non è tra i migliori per un ruolo).
- **Prompt.** Il system prompt dice che l'admin chiede "who should be allocated to ONE project" (`assistant-chat.js` riga 12). Il blocco `<project_data>` contiene il riepilogo del progetto, i parametri in vigore e i valori di department/family in uso (`buildContextBlock`, righe 68-77).
- **Ciclo di tool.** Al massimo `MAX_TOOL_TURNS = 3` giri di strumenti (riga 6), 20 messaggi di storia (riga 7), una scadenza di 80 s per l'intera richiesta (`planning-assistant.js` riga 9) e 30 s per ogni chiamata LLM (`api/src/services/llm.js` riga 6).
- **Risposta della chat.** `{ reply, params, tables, requirement, notes }` (`planning-assistant.js` righe 96-99). Le tabelle arrivano solo da `rank_team`.
- **Il modello di pianificazione esiste già lato server:**
  - `computePlanningModel(data, visible, { view, projectIds, teams, from, to, asOf, pulse })` (`api/src/lib/planning-compute.js` righe 10-21) restituisce una delle tre proiezioni (`role`, `project`, `owner`) a livello di settimana;
  - le tre proiezioni hanno regole diverse **di proposito**: distribuzione mensile, date mancanti, task fuori finestra, residuo per task o per (task, ruolo) (`docs/api/planning-model.md`, "Three projections, three rule sets");
  - `getPlanningData()` carica progetti, task, actuals, risorse e alias con una cache di 30 s (`api/src/services/planning-data.js`);
  - `visibleProjectIds(user)` dà la visibilità: null (tutto) per gli admin (righe 56-68).
- **Privacy oggi.** Nomi, ore e carico delle persone, nomi di progetti e task arrivano all'API Anthropic (`docs/api/planning-assistant.md` riga 90; spec `docs/superpowers/specs/2026-09-29-planning-model-backend-design.md` riga 128). L'accesso è ristretto agli admin.
- **Test.** `api/src/lib/assistant-chat.test.js` (unit), i casi `PA-*` di `test-api.js` con l'LLM stub via `ANTHROPIC_BASE_URL`, i casi manuali `PA-M*` in `handbook/restricted/TEST_CASES.md`.

## Decisioni già prese

1. **Quattro famiglie di domande**, tutte in scope:
   - carico di una persona: ore pianificate per periodo, su quali progetti e task;
   - panoramica dei carichi: chi è sovraccarico o libero in un periodo;
   - piano di un progetto: venduto, consumato e da pianificare per task e ruolo, chi ci lavora;
   - capacità per ruolo e lavoro non pianificato: ore richieste per ruolo in un periodo, ore vendute senza una persona.
2. **Accesso: solo admin/sysadmin**, come oggi.
3. **Il progetto nel pannello diventa facoltativo.** Senza progetto la chat risponde alle domande generali; con un progetto restano anche il calcolo del team e le sue tabelle.
4. **Strumenti in sola lettura e deterministici** attorno al modello di pianificazione: il calcolo è nel codice, l'LLM sceglie lo strumento e spiega il risultato. Le risposte usano solo numeri presenti nei risultati degli strumenti.

## Comportamento atteso

- Con il pannello aperto e **nessun progetto scelto**, l'admin può scrivere nella chat. Domande come "quanto è carica Giulia a marzo?", "chi è libero nelle prossime 4 settimane?", "come è pianificato il progetto X?" e "quante ore di Copywriter servono a maggio e quante non hanno ancora una persona?" ricevono una risposta in testo, costruita dai risultati di strumenti nuovi.
- Con **un progetto scelto**, la chat risponde sia alle nuove domande sia a quelle sul team. "Calculate team", le tabelle e l'export XLSX funzionano come oggi.
- Ogni risposta sul carico dice **su quale base è calcolata**: quale proiezione, quale periodo e, quando conta, quale data di riferimento. Così un numero della chat si ritrova nella vista corrispondente di `planning.html`.
- Una persona o un progetto non trovati, oppure ambigui, producono una domanda di chiarimento, mai un'ipotesi. È la stessa regola di oggi per `rank_team`.
- Le risposte sono nella lingua dell'admin, senza nomi di strumenti o parametri, e citano i ruoli per label (le regole attuali del prompt restano).
- Senza progetto, il pannello mostra un invito e qualche esempio di domanda adatti al caso, al posto di "Pick a project … then ask for a team".

## Vincoli

- **Nessuna nuova dipendenza**; il backend LLM resta `api/src/services/llm.js` (Anthropic, `fetch`).
- **Nessun ricalcolo divergente:** gli strumenti leggono `getPlanningData()` e le regole del modello di pianificazione esistente (`docs/api/planning-model.md`), non una loro copia; le tre proiezioni restano con le loro regole.
- **Limiti di oggi da rispettare o da ridiscutere esplicitamente in `/brainstorming`:** tre giri di strumenti, 80 s per richiesta, 30 s per chiamata, 20 messaggi di storia. Una risposta di strumento deve restare compatta (oggi `compactRankResult` taglia a 5 righe per tabella e ruolo).
- **Il blocco dati resta delimitato** e i testi di progetti e task restano DATA, mai istruzioni (regola attuale del prompt e `buildContextBlock`, che fa l'escape di `<`).
- **Save contract:** nessuna scrittura; nessuna voce in `PLANNING_WRITE_PREFIXES`.
- **Contratto della route:** una `/chat` senza progetto è nuova; `/rank` richiede ancora il progetto.
- **Test:** unit (`node:test`) per gli strumenti puri, casi `test-api.js` con l'LLM stub, casi manuali `PA-M*` con la chat vera; la suite non chiama mai l'API vera.
- **Testi utente in inglese**; documenti da aggiornare nei task (`docs/api/planning-assistant.md`, `docs/pages/planning.md`, `docs/prd/notifications.md` §11, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`, `handbook/restricted/ARCHITECTURE.md` se cambia una route).
- **Security surface:** yes — route (nuova forma di `/chat` senza progetto, sempre `requireAdmin`), rendering of user data (nomi di persone, progetti e task nelle risposte, interpolati come testo), dati personali verso l'API Anthropic.

## Criteri di accettazione

1. Senza progetto scelto, la chat è utilizzabile. Una domanda per ciascuna delle quattro famiglie ottiene una risposta i cui numeri coincidono con quelli degli strumenti (test con l'LLM stub) e con la vista corrispondente di `planning.html` (verifica manuale su dati DEMO).
2. Con un progetto scelto, `rank_team`, `explain_resource`, "Calculate team", le tabelle e l'export XLSX si comportano come prima: i test `PA-*` esistenti passano senza modifiche al comportamento.
3. Ogni risposta sul carico nomina la proiezione, il periodo e la data di riferimento usati.
4. Un nome di persona o di progetto inesistente o ambiguo produce una domanda di chiarimento (test con LLM stub e caso manuale).
5. Un utente non admin riceve 403 da `/api/planning-assistant/chat`, con o senza progetto, e non vede il pulsante.
6. La chat non scrive nulla: nessuna richiesta di scrittura parte dal pannello e nessuna tabella del DB cambia (test).
7. Gli strumenti nuovi hanno test unitari sui casi limite: persona senza ore, periodo senza settimane, progetto senza task, ruolo assente.
8. I documenti elencati nei Vincoli descrivono le nuove domande, e `TEST_CASES.md` ha casi `PA-*` e `PA-M*` per ciascuna famiglia.

## Scope escluso

- Domande economiche e di criticità: budget, €, varianze, "criticità nella dashboard". Restano per un Brief successivo; qui solo ore e persone.
- Azioni di scrittura dalla chat: allocare persone, modificare piani o progetti.
- Tabelle o grafici per le risposte alle nuove domande: sono testo. Le tabelle restano solo per il calcolo del team.
- Il pannello su altre pagine (portfolio, dashboard): resta in `planning.html`.
- Text-to-SQL o dataset nel prompt: nessuna query generata dal modello, nessun dump di dati.
- Unificare le tre proiezioni del modello di pianificazione.
- La conversazione salvata sul server: la storia resta nel browser come oggi.
- Il modello locale (LM Studio): cancellato il 2026-11-20.

## Domande aperte per `/brainstorming`

1. **Privacy:** cosa può arrivare all'API Anthropic? Due possibilità:
   - come oggi: nomi, ore e carico, con l'admin consapevole;
   - pseudonimizzazione: il modello vede codici, il server rimette i nomi.

   Il volume di dati personali cresce: la panoramica dei carichi elenca tutte le persone.
2. **Quale proiezione per quale domanda.** Le tre proiezioni differiscono di proposito: il carico per persona viene dalla vista By Owner e la capacità per ruolo da By Role? Una domanda può usarne due? La risposta deve dirlo (criterio 3).
3. **Insieme degli strumenti:** uno per famiglia o meno strumenti più generali? Quali parametri (periodo, persone, ruoli, team, progetti)? Quale forma compatta del risultato?
4. **Periodo predefinito e data di riferimento** quando la domanda non li dice (per esempio le prossime 4 settimane da oggi).
5. **"Sovraccarico" e "libero":** soglia deterministica e documentata, per esempio ore settimanali di capacità. Da dove viene la capacità di una persona?
6. **Riconoscere persone e progetti dal testo:** nomi, alias delle persone, codici o nomi dei progetti, ambiguità.
7. **Pannello senza progetto:** invito ed esempi; cosa succede alla conversazione quando poi si sceglie un progetto (oggi cambiare progetto avvia una nuova chat, `taNewChat`).
8. **Limiti del ciclo di tool:** tre giri bastano per una domanda che richiede due strumenti più un chiarimento? Cambiano i tempi?

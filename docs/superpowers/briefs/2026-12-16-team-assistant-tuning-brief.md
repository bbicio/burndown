# Brief — Team assistant: misura, correzioni dello scoring e team congiunto

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-12-15.
**Brief started:** 2026-12-15 14:23
**Security surface:** yes — input (famiglia di ruolo in Master Data), route (scrittura dei ruoli; risultati di `/rank`, `/chat` e `explain_resource` che cambiano forma), rendering of user data (sezione "Proposed team" nel pannello e nell'export Excel)

**Origine:** una conversazione di test sul progetto `DEMO Kestrel Medical Education 2026`. L'assistente ha proposto Fabrizio Fortini (Director) come alternativa per il ruolo Medical Writer con punteggio 44.3. Nella risposta successiva lo ha dato a 25.3, ha attribuito la sua presenza a `includeAlternatives` e nel primo messaggio aveva parlato di "medical experience", un'affermazione che nessun risultato dei tool sostiene.

**Organizzazione:** un Brief, tre cicli in quest'ordine, ognuno con la propria Spec:
1. **Misura:** golden set ed eval di fedeltà delle risposte (punti 1 e 2).
2. **Correzioni:** scoring, `explain_resource`, alternative per famiglia di ruolo, prompt, avviso senza tag; valutate sul golden set del ciclo 1.
3. **Team congiunto:** una proposta con una persona per ruolo che rispetta la capacità (punto 5).

## Comportamento attuale

- **Pesi e soglie.** `WEIGHTS = { role: 30, tag: 30, task: 25, topic: 15 }` e `MIN_ALT_SCORE = 30` (`api/src/lib/team-scoring.js` righe 8 e 14) sono ancora i valori iniziali: il caso manuale PA-M2 (`handbook/restricted/TEST_CASES.md`) chiede di confrontarli con il giudizio di un planner, e non c'è un dataset di riferimento né una metrica.
- **Componente topic indipendente dalle ore.** `topicComponent` (`team-scoring.js` righe 97-110) somma 1.0 per ogni topic del ruolo che la persona ha come "direct" e 0.4 se lo ha come "context", qualunque sia il numero di ore; il risultato è limitato a 1. Ruolo, tag e task usano invece la saturazione `1 - e^(-ore/k)`.
- **Il progetto target alimenta il proprio punteggio.** `taskComponent` (`team-scoring.js` righe 76-95) scorre tutti i progetti del profilo, quello target compreso. La provenienza "direct" dei topic (`api/src/lib/resource-profile.js` righe 106-118) nasce dalle ore sui task di qualunque progetto, quindi anche da quello target. Le ore sul target esistono già come segnale separato, `hoursOnProject` (`api/src/services/planning-assistant.js`, `compute`).
- **Verifica sul caso Kestrel** (progetto senza tag, quindi senza componente tag): Fabrizio ha 11.5 h su "Learning needs analysis" di Kestrel, quindi task ≈ 0.109, e topic = 1.0. Senza componente ruolo (25·0.109 + 15·1.0)/40 = **44.3**, il punteggio della tabella Alternative; con la componente ruolo a 0 il risultato è 17.72/70 = **25.3**.
- **Due punteggi in `explain_resource`.** Restituisce `score` (con la componente ruolo) e `scoreWithoutRole` (`api/src/lib/team-ranking.js` riga 143) senza dire quale dei due usa la tabella in cui la persona compare. Per un'alternativa conta `scoreWithoutRole`.
- **Alternative di qualunque ruolo.** `rankTeam` prende come alternativa chiunque abbia un altro job title e un profilo, se il punteggio senza ruolo è ≥ 30 (`team-ranking.js` righe 84 e 93-95). Non esiste un concetto di compatibilità fra ruoli. La tabella `roles` ha una colonna `team`, valorizzata per 2 ruoli su 58; `master-roles.html` compone il codice come `joinCode(team, roleCode)` (`js/pages/master-roles.js` righe 18-21), e i prefissi dei codici (`HWGMEDICAL`, `HWGACCSVS`, `HWGCREAT`…) sono di fatto dei reparti.
- **Prompt.** `SYSTEM_PROMPT` (`api/src/lib/assistant-chat.js` riga 11) vieta di inventare persone, ore e punteggi, ma non le affermazioni qualitative. Non vieta di nominare parametri o pesi, non chiede nomi di ruolo leggibili e non dice come reagire quando l'amministratore contesta una proposta. Il modello riceve i codici grezzi (`HWGACCSVS - DIRECTOR`).
- **Nessun avviso senza tag.** Senza tag di progetto la componente tag non si applica (`scoreResource`, `team-scoring.js`), quindi il dominio (area terapeutica, brand) non entra nel punteggio, e né le tabelle né la chat lo dicono.
- **Classifiche per ruolo indipendenti.** `rankTeam` calcola Best, Alternative e Available ruolo per ruolo (`team-ranking.js` righe 53-120). La stessa persona può essere prima su più ruoli e nessun calcolo verifica che la sua capacità basti per tutti; il prompt chiede comunque all'LLM di "suggest the best combinations of people".
- **Capacità.** Ore libere per settimana = `max(0, 32 - load)` (`WEEKLY_TARGET_HOURS = 32`, `api/src/lib/team-load.js` riga 7); il carico viene da una sola proiezione By Owner, esclusa quella del progetto target.
- **Test LLM esistenti.** `PA-09..PA-11` in `test-api.js` girano con lo stub (`LLM_STUB_ENABLED=1`, `scripts/run-tests.sh`) e verificano il protocollo, non la fedeltà del testo; PA-M1 è il controllo manuale con Claude reale.

## Comportamento atteso

### Ciclo 1 — Misura

1. **Golden set sintetico nel repo.** Una fixture con progetti, risorse, profili e carichi sintetici, più i giudizi attesi di un planner ("per il ruolo X del progetto P le persone giuste sono …"), scritti nella Spec. Un test la passa a `rankTeam` e calcola una metrica di accordo per caso e complessiva, e fallisce sotto una soglia fissata nella Spec.
2. **Procedura su dati reali.** Uno script lanciato a mano legge un file di casi fuori dal repo (giudizi dati dall'utente su progetti reali), interroga lo stack e stampa la stessa metrica. Sostituisce il confronto a occhio di PA-M2.
3. **Eval di fedeltà offline.** Un controllo deterministico confronta una risposta della chat con i risultati dei tool della stessa richiesta: ogni persona nominata, ogni numero e ogni ruolo deve comparire in quei risultati; le affermazioni non sostenute vengono elencate. Gira in `npm test` (o `node --test` in `api/`) su conversazioni registrate, compresa la conversazione Kestrel, che deve risultare **non** fedele.
4. **Eval di fedeltà live.** Uno script lanciato a mano fa girare scenari fissi con Claude reale e applica lo stesso controllo; stampa un esito per scenario.

### Ciclo 2 — Correzioni

5. **Topic proporzionale alle ore**, con una saturazione come le altre componenti (l'eventuale peso del "context" resta da decidere).
6. **Il progetto target non conta come esperienza**: le sue ore escono dalla componente task e dalla provenienza dei topic usata nel punteggio, e restano solo in `hoursOnProject`.
7. **Un solo punteggio in `explain_resource`**: quello della tabella in cui la persona compare, con un campo esplicito (per esempio `usedInTable`) e il breakdown delle componenti di quel punteggio.
8. **Attributi del ruolo in Master Data.** Ogni ruolo ha quattro campi accessori, modificabili dall'admin nella pagina Ruoli: **reparto**, **disciplina** (lista corta e curata), **seniority** (livello 1-9) e **descrizione**. Un'alternativa è ammessa solo se il suo job title ha la stessa disciplina del ruolo richiesto e una seniority vicina. `explain_resource` dice quando una persona è esclusa per disciplina o per seniority. I valori iniziali dei 58 ruoli vengono dal foglio aziendale "1. Rate Card" (`HWG_Cost Grid Template_v4.0_29072026.xlsx`: reparto, esperienza minima, descrizione), con la corrispondenza fra titoli e codici confermata dall'utente il 2026-12-16. La disciplina è una proposta derivata dalle descrizioni. Il file dei valori (`role-attributes.csv`) è fuori dal repo; le tariffe del foglio non vengono lette.
9. **Prompt più stretto.** Nessuna affermazione qualitativa non presente nelle rationale o nei risultati dei tool; nessun nome di parametro, peso o percentuale verso l'utente; ruoli col nome leggibile (label) e non col codice; quando l'amministratore contesta una proposta, l'assistente richiama `explain_resource` e risponde con quei dati invece di rovesciare il giudizio.
10. **Avviso senza tag.** Quando il progetto non ha tag, tabelle e chat dicono che il dominio non è considerato nel punteggio.
11. **Tuning misurato.** Pesi e soglie si cambiano solo se il golden set del ciclo 1 migliora; la Spec riporta la metrica prima e dopo.

### Ciclo 3 — Team congiunto

12. **Proposta congiunta.** Il backend calcola una proposta di team con un'assegnazione per ruolo richiesto, scegliendo tra i candidati (stessa famiglia compresa) in modo greedy e scalando la capacità di una persona quando le viene assegnato un ruolo, così che nessuno risulti allocato oltre le ore libere nella finestra.
13. **Sezione "Proposed team"** in cima al pannello, sopra Best, Alternative e Available, che restano come sono; compare anche nell'export Excel ed è nel risultato di `rank_team` a disposizione della chat. Un ruolo che non si può coprire lo dice, con il motivo.

## Vincoli

- **Il calcolo resta nel backend.** L'LLM non calcola e non scrive tabelle (`docs/api/planning-assistant.md`); la proposta congiunta è codice puro in `api/src/lib/` con test `node:test`.
- **Nessuna dipendenza nuova.** Nessun nuovo provider o modello LLM.
- **Migrazione** per gli attributi del ruolo (reparto, disciplina, seniority, descrizione), numerata e applicata a mano (`docs/db/migrations.md`). La scrittura del ruolo passa da `versionedWrite`/`apiSave` (save contract, `scripts/save-contract-guard.test.js`).
- **Dati reali fuori dal repo.** I casi del golden set reale (nomi di persone e progetti) non entrano nel repo né nell'export verso Bitbucket.
- **Costo.** L'eval live non gira in `npm test` né in `run-tests.sh`: solo a mano, con `ANTHROPIC_API_KEY`.
- **Privacy.** Invariata: nomi e ore vanno già all'API Anthropic (`docs/api/planning-assistant.md` §Privacy); la pseudonimizzazione è esclusa.
- **Frontend.** Regole di sempre: logica pura in `js/lib/` con test vitest, `?v=N` aggiornati, nessuno script inline, colori dai token, testi in inglese.
- **Documentazione.** `docs/api/planning-assistant.md` (score, tabelle, prompt), `docs/pages/planning.md`, `docs/pages/config.md` (famiglia di ruolo), `handbook/public/manual.md` §Team assistant, `handbook/restricted/TEST_CASES.md` (casi PA nuovi, PA-M2 riscritto), `docs/db/migrations.md`.
- **Security surface:** yes — input (attributi del ruolo: validazione server, solo admin/sysadmin; la descrizione è testo libero, mostrato sempre come testo), route (forma nuova di `/rank`, `/chat` ed `explain_resource`), rendering of user data (nomi nella sezione "Proposed team" e nell'Excel come testo, mai come formula o HTML).

## Criteri di accettazione

### Ciclo 1
1. Un test automatico fa girare il golden set sintetico, stampa la metrica per caso e complessiva, e fallisce se scende sotto la soglia scritta nella Spec.
2. Lo script dei casi reali, su uno stack con un file di casi fuori dal repo, stampa la stessa metrica; senza file termina con un messaggio d'uso.
3. Il controllo di fedeltà segnala la conversazione Kestrel registrata (l'affermazione "medical experience" e il punteggio 25.3 presentato come quello della tabella) e accetta una risposta che usa solo dati dei tool.
4. Lo script live fa girare gli scenari fissi con Claude reale e stampa un esito per scenario; senza `ANTHROPIC_API_KEY` si ferma con un messaggio.

### Ciclo 2
5. Con la fixture Kestrel, Fabrizio Fortini non compare tra le alternative di Medical Writer.
6. Due persone con lo stesso topic "direct", una con 2 h e una con 200 h, ricevono componenti topic diverse, crescenti con le ore.
7. Le ore sul progetto target non cambiano componente task e topic: un test confronta lo stesso profilo con e senza quelle ore; `hoursOnProject` le riporta ancora.
8. `explain_resource` per un'alternativa restituisce un solo punteggio, uguale a quello della riga della tabella Alternative, con `usedInTable`.
9. In `master-roles.html` un admin imposta reparto, disciplina, seniority e descrizione di un ruolo, li salva e li ritrova dopo il reload; un utente non admin riceve 403 dalla route; uno stale save riceve 409 STALE; una descrizione con `<script>` compare come testo.
10. Un candidato di un'altra disciplina, o con seniority fuori dall'intervallo ammesso, non entra in Alternative né in Available, ed `explain_resource` dice perché.
10b. Dopo la migrazione i 58 ruoli esistenti hanno i valori iniziali del file `role-attributes.csv`; un ruolo senza valore (per esempio `GREENLIGHT SHARED RESOURCE`, senza reparto) è gestito secondo la regola decisa nella Spec.
11. Su un progetto senza tag, il pannello e la risposta della chat mostrano l'avviso.
12. Il controllo di fedeltà del ciclo 1 passa sulle risposte registrate dopo la modifica del prompt; nessuna risposta contiene `includeAlternatives` o i pesi; i ruoli compaiono con la label.
13. La metrica del golden set sintetico è uguale o migliore di quella del ciclo 1; la Spec riporta i due valori.

### Ciclo 3
14. Con una fixture in cui la stessa persona è prima su due ruoli e ha ore libere solo per uno, la proposta congiunta la assegna a un solo ruolo e assegna l'altro al candidato successivo.
15. Nessuna persona della proposta risulta oltre le proprie ore libere nella finestra (test sul risultato).
16. Un ruolo senza candidati validi compare nella proposta come scoperto, con il motivo.
17. La sezione "Proposed team" compare sopra le tre tabelle (drawer, schermo intero, telefono) ed è nell'export Excel come foglio o sezione; un nome che inizia con `=` resta testo.
18. Il risultato di `rank_team` passato alla chat contiene la proposta; il controllo di fedeltà accetta una risposta che la racconta.

### Tutti i cicli
19. Passano i test `node:test` di `api/`, `npm test` e `scripts/run-tests.sh`; documenti della lista nei Vincoli aggiornati.

## Scope escluso (confermato dall'utente)

- Gli altri suggerimenti della discussione: ranking per task, recency, somiglianza semantica, capacità reale (part-time, ferie), competenze dichiarate, azione "assegna", what-if, avvisi proattivi, costo e margine, pseudonimizzazione dei nomi verso l'LLM.
- Assegnare tag o famiglie ai dati DEMO o reali oltre al valore iniziale deciso dalla Spec; cambiare l'obiettivo di 32 h/settimana.
- Una UI per creare o modificare i casi del golden set.
- Il controllo di fedeltà a runtime (prima di mostrare la risposta), un cambio di modello o provider, il modello locale.

## Domande aperte per /brainstorming

- **Regola delle alternative:** stessa disciplina e seniority entro ±N livelli: quanto vale N, e se vale in entrambe le direzioni (un senior su un task junior è meno grave del contrario?).
- **Discipline adiacenti:** su Kestrel "Module writing" è venduto sia al Medical Writer sia al Copywriter. Basta una lista curata di discipline adiacenti, o conviene ricavarle dai task che vendono più ruoli insieme?
- **Ruoli senza attributi** (senza reparto o senza seniority): esclusi dalle alternative o ammessi senza filtro?
- **Colonna `team` esistente** (valorizzata per 2 ruoli su 58, non letta da nessuno): rimossa, sostituita dal reparto o lasciata?
- **Valori iniziali:** nel repo dentro la migrazione (le descrizioni vengono da un documento aziendale e finirebbero nell'export verso Bitbucket) o caricati a mano dal file esterno?
- **Metrica del golden set:** top-1, precision@3 o overlap pesato; soglia iniziale; quanti casi sintetici.
- **Formato dei giudizi reali** e dove sta il file (fuori dal repo, percorso passato allo script).
- **Fedeltà:** come si estraggono persone, numeri e affermazioni dal testo libero in modo deterministico (nomi noti, numeri con tolleranza di arrotondamento) e cosa conta come "affermazione qualitativa".
- **Topic:** saturazione (k) e se il "context" resta a 0.4 o diventa proporzionale.
- **Escludere il target:** anche dalla componente ruolo (`roleHours`) o solo da task e topic? Effetto sulla continuità di chi lavora già sul progetto.
- **Team congiunto:** un ruolo con molte ore necessarie può richiedere due persone? Ordine del greedy (ruolo più scarso prima o ore più alte prima); quale tabella fornisce i candidati (Best, Available, entrambe).
- **Avviso senza tag:** dove compare nel pannello.

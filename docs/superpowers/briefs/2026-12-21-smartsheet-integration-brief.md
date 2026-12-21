# Brief — Integrazione con Smartsheet: creazione del foglio e Gantt in sola lettura

**Tipo:** nuova funzionalità (Scenario 1), confermato dall'utente il 2026-12-21.
**Brief started:** 2026-12-21 12:46
**Security surface:** yes — route (nuove rotte per creare, collegare e leggere un foglio), permissions (chi crea o collega), rendering of user data (contenuto dei fogli, scritto fuori da PDash, mostrato nelle pagine), credenziale di un servizio esterno (token API Smartsheet)
**Stato:** parcheggiato dall'utente per un ciclo futuro, senza data.

**Origine:** discussione del 2026-12-21. L'utente vuole dare ad admin e account una vista di dove si trova un progetto per fasi e milestone. Smartsheet è lo strumento aziendale, verificato dall'utente; Notion è stato scartato. Il modello è stato concordato così: PDash crea il foglio una volta, su richiesta; da lì i due strumenti vivono ciascuno la propria vita e PDash si limita a leggere il foglio per disegnarne il Gantt.

## Fatti verificati con la prova tecnica (2026-12-21)

La prova è stata fatta su un account Smartsheet di tipo developer (datacenter USA), con script tenuti fuori dal repo in `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\`. Esito:

- **Creazione e lettura funzionano.** Le API creano un foglio in un workspace con fasi come righe padre, task figli con inizio e fine, righe milestone e una colonna con l'ID del task PDash, e lo rileggono intatto.
- **L'aggiornamento sul posto funziona:** righe aggiornate, righe cancellate, foglio rinominato.
- **La lettura di ritorno rileva le modifiche** fatte a mano in Smartsheet (date spostate, milestone spostata), confrontandole con le date PDash.
- **L'ID del task PDash è un legame stabile** anche se una riga viene rinominata.
- **Gantt e dipendenze non si attivano via API** (`ganttEnabled` e `dependenciesEnabled` sono in sola lettura). Senza dipendenze Smartsheet non ricalcola le righe padre e accetta date nel fine settimana.
- **L'endpoint dei template pubblici non esiste più** (`/2.0/templates/public` risponde 404) e l'account non ha template.
- **Il nome di un foglio è limitato a 50 caratteri:** un nome più lungo non è stato applicato.
- **Il token è legato alla regione:** quello dell'account USA è rifiutato da `api.smartsheet.eu`.
- **L'API richiede un piano Business o superiore:** il piano Free non è più disponibile.

## Comportamento atteso

1. **Collegare un progetto a un foglio**, sempre con un'azione manuale nella vista del progetto:
   - **Create in Smartsheet:** copia il foglio template aziendale nel workspace configurato e lo riempie con le fasi (righe padre), i task del progetto (righe figlie, con inizio e fine), le milestone e l'ID di ogni task PDash. Al termine PDash memorizza il collegamento.
   - **Link existing sheet:** collega un foglio già esistente, per i progetti già aperti a mano in Smartsheet.
   - **Open in Smartsheet:** apre il foglio collegato.
   - **Unlink:** toglie il collegamento senza toccare il foglio.
   - Se la creazione fallisce, il progetto resta com'era, con un messaggio e la possibilità di riprovare.
2. **Dopo la creazione PDash legge soltanto.** Non scrive più nulla nel foglio. Le modifiche fatte in Smartsheet (date, righe nuove, rinomine) non cambiano i task di PDash.
3. **Tab Gantt nella vista di progetto del portfolio**, in sola lettura:
   - fasi comprimibili, task come barre e milestone come rombi;
   - le date di PDash come baseline in trasparenza, per vedere gli slittamenti;
   - una linea per oggi;
   - in testata "Synced …", un pulsante Refresh e Open in Smartsheet.
   - Un progetto non collegato mostra uno stato vuoto con le azioni del punto 1, per chi ha il permesso.
4. **Timeline della Program Dashboard:**
   - un progetto collegato mostra le date reali lette da Smartsheet, con le fasi come segmenti e le milestone come rombi;
   - un progetto non collegato resta visibile con le sue date PDash, marcato "not connected";
   - il clic su un progetto apre il suo tab Gantt.
5. **Indicatore di slittamento nella panoramica del portfolio**, per esempio "N milestones late", per i progetti collegati.
6. **Collegamento interrotto:** se il foglio è stato cancellato, spostato o non è più accessibile all'account di servizio, la vista mostra "Link broken" con le azioni per ricollegare o scollegare, mai un Gantt vuoto senza spiegazione.
7. **Visibilità:** chi vede il progetto in PDash vede il suo Gantt, anche senza licenza o accesso al foglio in Smartsheet.

## Vincoli

- **Tutte le chiamate a Smartsheet partono dal server.** La CSP ha `connect-src 'self'` (`nginx.conf`) e il token non deve mai raggiungere il browser né comparire nei log.
- **Configurazione dal server (`.env`):** token dell'account di servizio, host della regione (`api.smartsheet.com` o `api.smartsheet.eu`), workspace di destinazione e ID del foglio template.
- **Dati inviati alla creazione: solo struttura e date** (fasi, task, inizio e fine, milestone, ID del task PDash). Niente ore, importi, tariffe, ruoli o persone.
- **Template aziendale preparato a mano**, con vista Gantt e dipendenze già attive: le API non le attivano.
- **Contenuto letto da Smartsheet:** si mostra solo con binding di testo, mai `v-html`.
- **Save contract:** il collegamento salvato sul progetto passa da `versionedWrite` lato server e da `apiSave` lato pagina (`scripts/save-contract-guard.test.js`).
- **Nessun build step.** Il Gantt si disegna con SVG/CSS propri, oppure con una libreria CDN a versione esatta con SRI e `crossorigin` (`scripts/cdn-integrity-guard.test.js`) e l'origine aggiunta alla CSP (`scripts/security-headers-guard.test.js`).
- **Rete:** serve HTTPS in uscita da `pdash-api` verso Smartsheet. Nessuna chiamata in entrata, quindi niente webhook.
- **Test senza rete:** Smartsheet va simulato nei test unitari e nel profilo di integrazione (`scripts/run-tests.sh`).
- **Nome del foglio:** al massimo 50 caratteri, con una regola di accorciamento.
- **Account:** la produzione richiede l'account aziendale (piano Business o superiore), un utente di servizio e l'approvazione di IT. Il DPO va sentito solo se tra i dati inviati entrassero dati personali, che questo Brief esclude.
- Probabile migrazione per memorizzare il collegamento sul progetto, applicata a mano (`docs/db/migrations.md`).
- Testi dell'interfaccia in inglese.

## Criteri di accettazione

1. Su un progetto non collegato, un utente con il permesso vede Create in Smartsheet e Link existing sheet; un utente senza permesso non vede le azioni.
2. Create in Smartsheet produce, nel workspace configurato, una copia del template con una riga padre per fase, una riga figlia per task con le date del task PDash, le righe milestone secondo la regola scelta e l'ID del task PDash su ogni riga di task.
3. Il foglio creato non contiene ore, importi, tariffe, ruoli né nomi di persone.
4. Dopo la creazione o il collegamento il progetto porta il link al foglio, e Open in Smartsheet apre quel foglio.
5. Unlink rimuove il collegamento e lascia il foglio intatto in Smartsheet.
6. Una creazione fallita (Smartsheet irraggiungibile o token non valido) lascia il progetto senza collegamento e mostra un errore con l'azione per riprovare.
7. Il tab Gantt di un progetto collegato mostra fasi, task e milestone con le date lette dal foglio, la baseline PDash, la linea di oggi e l'ora dell'ultima lettura; Refresh rilegge il foglio.
8. Una data cambiata in Smartsheet appare nel Gantt di PDash dopo un Refresh, e i task di PDash restano invariati.
9. Una riga aggiunta in Smartsheet appare nel Gantt e non crea un task in PDash.
10. Un foglio cancellato o non più accessibile produce lo stato "Link broken" con le azioni per ricollegare o scollegare.
11. Nella Timeline della Program Dashboard i progetti collegati mostrano date, fasi e milestone di Smartsheet, e quelli non collegati le date PDash con la marcatura "not connected".
12. La panoramica del portfolio mostra l'indicatore di slittamento sui progetti collegati con almeno una milestone in ritardo, secondo la definizione scelta in `/brainstorming`.
13. Il token non compare in nessuna risposta API, pagina o riga di log.
14. Il testo letto dal foglio, anche se contiene markup, viene mostrato come testo.

## Scope escluso

Confermato dall'utente il 2026-12-21:

- Qualsiasi scrittura verso Smartsheet dopo la creazione (nessuna sincronizzazione bidirezionale).
- Creazione automatica del foglio a Generate project.
- Import in PDash dei task aggiunti in Smartsheet.
- Aggiornamento in tempo reale via webhook.
- Accesso per singolo utente (OAuth): un solo account di servizio.
- Un foglio collegato a più progetti PDash (caso pluriennale).
- Pagina admin di configurazione: la configurazione sta nel `.env`.
- Ore, importi, tariffe, ruoli e persone nel foglio (vedi Vincoli).

## Domande aperte per `/brainstorming`

1. **Permessi.** Chi crea o collega? L'utente valuta un nuovo ruolo "delivery" per l'admin e lo deciderà più avanti. Se il ruolo nasce, è un ciclo a sé o fa parte di questo?
2. **Regola delle milestone.** Fine di ogni fase (come nella prova), un flag sul task nella proposta, oppure solo le righe marcate in Smartsheet al momento della lettura?
3. **Baseline.** Il Gantt confronta con le date PDash correnti dei task o con una fotografia presa alla creazione o al collegamento?
4. **Contratto del foglio.** Quali colonne e convenzioni PDash si aspetta (Start, Finish, milestone, gerarchia, ID PDash), e cosa mostra quando un foglio collegato non le rispetta?
5. **Lettura e cache.** Dove si tiene la cache (memoria o DB), per quanto tempo, e quando si rilegge (apertura del tab, Refresh, job periodico). La Timeline di programma legge più fogli insieme.
6. **Definizione di "milestone late"** per l'indicatore del portfolio: data corrente oltre la baseline, data passata e non completata, o entrambe.
7. **Posizione delle azioni:** vista di progetto del portfolio, `project-config.html` o entrambe.
8. **Disegno del Gantt:** SVG proprio o libreria CDN; resa su tablet e smartphone.
9. **Link existing sheet:** come si sceglie il foglio (URL o ID incollato, elenco del workspace) e come si verifica che l'account di servizio lo veda.
10. **Suddivisione in cicli.** Proposta discussa: creazione e collegamento → Gantt del progetto → Timeline di programma e indicatore del portfolio.
11. **Ambiente di sviluppo:** account developer USA per i test manuali, poi l'account aziendale (regione da verificare).

Brief ready. Next step: /brainstorming.

# Smartsheet, ciclo 1: creare e collegare il foglio di un progetto — design spec

**Date:** 2026-12-30
**Brief started:** 2026-12-21 12:46
**Brief:** `docs/superpowers/briefs/2026-12-21-smartsheet-integration-brief.md`
**Scenario:** 1 (nuova funzionalità)
**Security surface:** yes — route (rotte nuove per creare, collegare, scollegare e leggere il collegamento), permissions (scritture solo admin e sysadmin), credenziale di un servizio esterno (token Smartsheet nel `.env`, chiamate in uscita da `pdash-api`), rendering of user data (nome del foglio scritto fuori da PDash), external link (permalink del foglio aperto in una nuova scheda)

## 1. Suddivisione

L'integrazione del Brief si fa in tre cicli, scelta dell'utente del 2026-12-30:

1. **Questo ciclo:** Create in Smartsheet, Link existing sheet, Open in Smartsheet e Unlink nella vista progetto del portfolio, con il collegamento e la fotografia delle date salvati in PDash.
2. Tab Gantt in sola lettura nella vista progetto del portfolio: lettura del foglio, cache, Refresh, stato "Link broken", baseline dalla fotografia.
3. Timeline della Program Dashboard e indicatore di slittamento nella panoramica del portfolio.

Restano aperte per i cicli 2 e 3 le domande 5, 6 e 8 del Brief (cache, definizione di "milestone late", disegno del Gantt).

## 2. Fatti verificati

Sul codice, il 2026-12-30, a `main` `29c9340e`:

- `project_tasks` (`001_initial.sql`) ha nome, date `CHAR(8)` (`012_project_task_date_char8.sql`), `completed`, risorse e ordine, ma nessuna fase. Le fasi esistono solo nella versione della proposta (`phases.version_id`, `001_initial.sql`). PDash non ha milestone.
- La testata della vista progetto di `portfolio.html` (riga 364-367) ha i pulsanti Configure, Planning e Share (`ph-btn`).
- Nel profilo di test di `scripts/run-tests.sh`, `ANTHROPIC_BASE_URL` punta a un server finto ospitato dal container `test` (`http://test:4010`).
- In `docker-compose.yml` il servizio `api` riceve le variabili una per una nel blocco `environment`.

Sull'account developer Smartsheet (USA), il 2026-12-30, con una lettura:

- `GET /2.0/sheets/<codice del permalink>` risponde 200 con il foglio e il suo ID numerico: il codice di 40 caratteri dell'URL `https://app.smartsheet.com/sheets/<codice>` basta per identificare il foglio.
- Il resto della prova tecnica del 2026-12-21 è nel Brief (creazione e lettura, Gantt e dipendenze non attivabili via API, nome del foglio di 50 caratteri al massimo, token legato alla regione).

## 3. Il foglio creato

- **Template** preparato a mano nell'account Smartsheet, con vista Gantt e dipendenze attive e le colonne Task Name (primaria), Start, Finish, Duration, Predecessors, Milestone (casella) e PDash task ID.
- **Create** copia il template nel workspace configurato con il nome `<codice progetto> <nome progetto>`, accorciato a 50 caratteri con "…". Prima di scrivere righe controlla che il template abbia quelle colonne; se ne manca una si ferma con errore senza lasciare un foglio.
- **Righe:**
  - una riga padre per fase della versione della proposta collegata al progetto, nell'ordine della proposta;
  - sotto ogni fase, i task di progetto abbinati per nome ai task di quella fase, con Start, Finish e PDash task ID;
  - i task di progetto senza corrispondenza in una fase finale "Other tasks", creata solo se non vuota;
  - per ogni fase, una riga milestone "<fase> complete" alla data di fine della fase.
- **Date delle righe padre:** non scritte; con le dipendenze attive le calcola Smartsheet dai figli.
- **Mai nel foglio:** ore, importi, tariffe, ruoli, persone.
- **Milestone con le dipendenze attive:** il modo in cui Smartsheet accetta una milestone (durata 0, casella Milestone) si verifica come primo passo del Piano, sull'account developer, con il template preparato dall'utente.
- **Errore a metà:** se le righe non si scrivono dopo la copia, PDash prova a cancellare la copia e non salva il collegamento; se anche la cancellazione fallisce, il messaggio riporta il nome del foglio rimasto.
- **Fotografia:** dopo un Create riuscito PDash salva le date di fasi, task e milestone scritte nel foglio. È la baseline del ciclo 2.

## 4. Link, Open, Unlink

- **Link existing sheet** accetta l'URL di un foglio (`https://app.smartsheet.com/sheets/<codice>…`, anche su `smartsheet.eu`) o l'ID numerico. PDash legge il foglio con l'account di servizio e controlla che sia accessibile, che abbia almeno una colonna di tipo data per l'inizio e una per la fine, e che non sia già collegato a un altro progetto. Salva ID numerico, permalink, nome e origine `linked`; nessuna fotografia.
- **Messaggi:**
  - riferimento non riconosciuto: "Paste a Smartsheet sheet link or sheet ID";
  - foglio non accessibile: "PDash cannot open this sheet. Share it with <service account> and try again";
  - colonne mancanti: "The sheet needs a start and a finish date column";
  - foglio già collegato: "This sheet is already linked to project <codice>".
- **Open in Smartsheet** apre il permalink salvato in una nuova scheda (`rel="noopener"`); si accetta solo un permalink `https` su un host `smartsheet.com` o `smartsheet.eu`.
- **Unlink** chiede conferma con la modale dell'app, poi cancella collegamento e fotografia; il foglio in Smartsheet resta com'è. Dopo un Unlink il progetto torna "Not connected" e accetta un nuovo Create o Link.
- **Stato:** "Not connected" oppure "Connected · <nome foglio> · created|linked <data> by <nome>". Nessun controllo del foglio in questo ciclo: lo stato "Link broken" arriva nel ciclo 2.

## 5. Backend

- **Migrazione 045:**
  - `project_smartsheet_links`: `project_id` (chiave primaria, `ON DELETE CASCADE`), `sheet_id` (unico), `permalink`, `sheet_name`, `origin` (`created` | `linked`), `linked_by`, `linked_at`, `version`;
  - `project_smartsheet_baseline`: `project_id` (`ON DELETE CASCADE`), `kind` (`phase` | `task` | `milestone`), `name`, `pdash_task_id` (null per fasi e milestone), `start_date`, `end_date`, `sort_order`.
- **Rotte** sotto `/api/projects/:id/smartsheet`:
  - `GET`: lo stato del collegamento e `configured`, per chi vede il progetto;
  - `POST …/create`, `POST …/link` (body `{ ref }`), `DELETE` (Unlink, con la `version` del collegamento): `requireAuth, requireAdmin`;
  - le tre scritture passano da `versionedWrite` sull'entità registrata del collegamento; Create e Link creano la riga, quindi non portano una versione e un collegamento già esistente risponde 409.
- **Risposte d'errore:**
  - `400 { code: 'SMARTSHEET_RULE' }`: riferimento non valido, colonne mancanti nel foglio o nel template;
  - `409`: progetto già collegato, foglio già collegato a un altro progetto, `STALE`;
  - `502 { code: 'SMARTSHEET_UNAVAILABLE' }`: Smartsheet irraggiungibile, timeout, token rifiutato;
  - `503 { code: 'SMARTSHEET_NOT_CONFIGURED' }`: configurazione mancante.
- **`api/src/services/smartsheet.js`** è l'unico modulo che chiama Smartsheet: timeout per chiamata, `fetch` iniettabile, errori con testi fissi. Il token, gli header e il corpo delle risposte Smartsheet non compaiono mai in una risposta API né in una riga di log; nei log va solo lo stato HTTP.
- **`api/src/lib/smartsheet-sheet.js`**, puro: abbinamento dei task alle fasi, righe e milestone, accorciamento del nome, lettura del riferimento (URL o ID), controllo delle colonne, forma della fotografia.
- **Configurazione** dal `.env`, passata in `docker-compose.yml`: `SMARTSHEET_TOKEN`, `SMARTSHEET_BASE_URL` (default `https://api.smartsheet.com/2.0`; `https://api.smartsheet.eu/2.0` per l'Europa; nel profilo di test il server finto), `SMARTSHEET_WORKSPACE_ID`, `SMARTSHEET_TEMPLATE_ID`, `SMARTSHEET_SERVICE_ACCOUNT` (l'email mostrata nei messaggi). Senza token, workspace o template il collegamento è `configured: false`.
- **Rilascio:** variabili d'ambiente nuove richiedono di ricreare il container `pdash-api` sullo stack principale, oltre alla migrazione 045; la ricreazione non è coperta dalla deroga del Gate 4 e si chiede esplicitamente, dopo un backup.

## 6. Interfaccia (`portfolio.html`, vista progetto)

- Un pulsante "Smartsheet" con menu nella riga `ph-btn` della testata, solo per admin e sysadmin:
  - non collegato: Create in Smartsheet, Link existing sheet…;
  - collegato: Open in Smartsheet, Unlink.
- Configurazione mancante: pulsante disabilitato con `title="Smartsheet is not configured"`.
- Sotto la testata una riga di stato per admin e sysadmin.
- Link existing sheet apre una modale con il campo per l'URL o l'ID e l'errore in linea.
- Create mostra lo spinner nel pulsante; un errore mostra il messaggio con "Try again".
- Le scritture passano da `apiSave`; un `409 STALE` mostra Reload; dopo un successo la pagina adotta la risposta del server.
- Il nome del foglio e ogni testo da Smartsheet sono mostrati con binding di testo, mai `v-html`.
- Gli utenti senza ruolo admin non vedono nulla di Smartsheet in questo ciclo.
- Testi in inglese.

## 7. Test, verifica, documenti

- `node:test`: le regole pure di `smartsheet-sheet.js`; il servizio con un `fetch` finto (testi fissi senza token, cancellazione della copia su errore a metà, timeout).
- Profilo di `scripts/run-tests.sh`: un server Smartsheet finto nel container `test`, come quello di `ANTHROPIC_BASE_URL`; in `test-api.js` una serie `SS-xx` su Create, Link, Unlink, 403 per un utente semplice, foglio già collegato, riferimento non valido, not configured, assenza del token nelle risposte.
- vitest sulla pagina: voci del menu per stato e per ruolo, modale di Link, errori, nessun `v-html`.
- Verifica visiva con `scripts/shoot.mjs` sullo stack del branch.
- Verifica a mano sull'account developer USA: un Create e un Link veri, con il template preparato dall'utente.
- Documenti: `handbook/restricted/ARCHITECTURE.md` §5 e §6, `docs/db/migrations.md`, `docs/api/` (servizio e regole), `docs/pages/portfolio.md`, `docs/prd/reporting.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`, `docs/ops/` (configurazione del `.env` e preparazione del template).

## Criteri di accettazione

1. **Azioni per ruolo** — admin e sysadmin vedono il menu Smartsheet nella vista progetto; un utente semplice no, e le rotte di scrittura gli rispondono 403.
2. **Create** — produce nel workspace configurato una copia del template con una riga per fase, i task abbinati con date e PDash task ID, "Other tasks" per i task senza fase e una milestone per fase; salva collegamento e fotografia.
3. **Contenuto** — il foglio creato non contiene ore, importi, tariffe, ruoli né persone.
4. **Create fallito** — Smartsheet irraggiungibile, token rifiutato o righe non scritte lasciano il progetto senza collegamento e senza foglio parziale (o con il nome del foglio rimasto nel messaggio), con un errore e "Try again".
5. **Link** — un URL o un ID di un foglio accessibile con colonne data viene collegato con origine `linked` e senza fotografia; i quattro casi di errore mostrano i loro messaggi e non salvano nulla.
6. **Un foglio, un progetto** — un foglio già collegato a un progetto non si collega a un altro.
7. **Open** — apre il foglio collegato in una nuova scheda.
8. **Unlink** — dopo conferma rimuove collegamento e fotografia e lascia il foglio in Smartsheet.
9. **Non configurato** — senza configurazione il menu è disabilitato con il suo `title` e le scritture rispondono 503.
10. **Token** — il token non compare in nessuna risposta API, pagina o riga di log.
11. **Testo da Smartsheet** — il nome del foglio, anche con markup, è mostrato come testo.
12. **Test** — `npm test` e `scripts/run-tests.sh` verdi, guardie incluse.
13. **Prova reale** — un Create e un Link riusciti sull'account developer USA.
14. **Documenti** — i file di §7 descrivono il comportamento.

## Scope escluso

Dal Brief, confermato il 2026-12-21: scritture verso Smartsheet dopo la creazione, creazione automatica a Generate project, import dei task aggiunti in Smartsheet, webhook, OAuth per utente, un foglio per più progetti, pagina admin di configurazione, ore, importi, tariffe, ruoli e persone nel foglio.

Di questo ciclo: tab Gantt, lettura del foglio dopo il collegamento, cache, Refresh, "Link broken" (ciclo 2); Timeline di programma e indicatore di slittamento (ciclo 3); un campo fase o milestone sui task di PDash; un ruolo "delivery".

## Decisioni aperte

1. **Tre cicli: collegamento, Gantt del progetto, Timeline e indicatore.** Alternativa scartata: due cicli o uno solo. Perché: scelta dell'utente; ogni ciclo consegna qualcosa di usabile.
2. **Fasi dalla versione della proposta collegata, task abbinati per nome, "Other tasks" per gli altri.** Alternativa scartata: elenco piatto, oppure un campo fase sui task di progetto. Perché: scelta dell'utente; i task di progetto non hanno fase e la prova tecnica ha usato questa regola.
3. **Una milestone a fine di ogni fase alla creazione.** Alternativa scartata: nessuna milestone, oppure un flag sul task in PDash. Perché: scelta dell'utente; il PM le cambia poi in Smartsheet.
4. **Create, Link e Unlink solo per admin e sysadmin.** Alternativa scartata: chi può modificare il progetto, oppure un ruolo "delivery" nuovo. Perché: scelta dell'utente.
5. **Link con l'URL incollato o l'ID, risolto con `GET /sheets/<codice>`.** Alternativa scartata: scelta da un elenco del workspace. Perché: richiesta dell'utente, verificata sull'account developer; i fogli fatti a mano possono avere fasi e informazioni diverse da PDash, accettato dall'utente.
6. **Fotografia delle date solo per i fogli creati da PDash; nessuna baseline per i fogli collegati.** Alternativa scartata: fotografia anche al Link, oppure date PDash correnti. Perché: scelta dell'utente.
7. **Azioni nella testata della vista progetto del portfolio.** Alternativa scartata: `project-config.html` o entrambe. Perché: scelta dell'utente; è dove arriva il Gantt del ciclo 2 e le azioni sono immediate, non legate al Save del form.
8. **Collegamento e fotografia in tabelle proprie con rotte dedicate.** Alternativa scartata: colonne su `projects`. Perché: proposta raccomandata e scelta dell'utente; un Link non cambia la versione del progetto né si mescola con il Save di project-config.
9. **Smartsheet simulato da un server finto nel profilo di `scripts/run-tests.sh`.** Alternativa scartata: solo `fetch` iniettato nei test unitari. Perché: scelta dell'utente; `test-api.js` prova Create e Link di prima mano senza rete.
10. **Date delle righe padre lasciate a Smartsheet.** Alternativa scartata: scriverle da PDash. Perché: presentato nel design e approvato; con le dipendenze attive Smartsheet le calcola dai figli.
11. **Errore a metà di Create: cancellazione della copia, nessun collegamento.** Alternativa scartata: salvare il collegamento a un foglio incompleto. Perché: presentato nel design e approvato.

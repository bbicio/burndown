# Handoff — Pipeline reporting: serie di sette cicli (target, pesi, snapshot, nuova pagina)

**Scritto:** 2026-12-18, al termine della sessione di analisi e di design.
**Per:** la sessione che apre il ciclo 1 (Brief con `feature-brief`, poi `/brainstorming`, Spec, Piano).

## Dove siamo

Nessun codice scritto. Sono finiti: la riflessione sul reporting finanziario della pipeline, il brief per Claude Design, le tavole di Claude Design e il brief per Claude Code. **Il piano dei sette cicli qui sotto è stato approvato dall'utente.**

| Artefatto | Path |
|---|---|
| Brief per Claude Design (v2, formule normative in §2) | `docs/superpowers/design/Pipeline-Reporting/2026-12-17-brief-claude-design-pipeline-reporting.md` |
| Brief per Claude Code (decisioni, dati, tavole, §11 "per lo spec") | `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` |
| Tavole statiche PR-1…PR-25h, indice con le note (in italiano) | `docs/superpowers/design/Pipeline-Reporting/boards/` (`index.html`) |
| Sorgenti delle tavole (valori esatti, stati) | `docs/superpowers/design/Pipeline-Reporting/source/*.dc.html` |
| Memoria di progetto | `project_pipeline_reporting_redesign.md` (indice `MEMORY.md`) |

- **Stato git:** la cartella `Pipeline-Reporting/` è **non tracciata**. Per PROCESS.md (nota sugli handoff di design) va **committata prima di aprire il worktree**. Anche questo handoff va committato.
- Il brief per Claude Code è un **input** della fase Brief: le sue affermazioni sul codice vanno verificate in `/brainstorming`, non assunte.

## Decisioni già prese (non riaprirle)

- **Perimetro:** i pesi esistono solo come configurazione (Master Data) e come interruttore **Total / Weighted** della nuova pagina, applicato ai **totali di fase della pipeline**, mai a un singolo deal, POT o cliente. Board `pipeline.html`, scheda POT, pagina e drawer POT di Master Data restano come oggi. Verranno aggiornati in cicli successivi, non in questa serie.
- **Target della pipeline:** a mano, in ordini (solo fee, EUR), obbligatorio alla creazione. Revisioni con importo, motivo e **data di efficacia oggi o futura, mai nel passato**, quindi le letture passate non cambiano. La prima revisione ha come data quella di creazione e nessun motivo. Storico visibile in Master Data e nella nuova pagina; nel grafico ogni modifica è una pietra miliare.
- **Pesi:** globali, uguali per ogni anno, SIP 1 · Expected 70 · Anticipated 90 · Committed 100, Draft e Canceled fissi a 0; valori 0–100 **non decrescenti** (tutti a 100 annulla il peso); validazione anche sul server; nessun motivo richiesto; si salvano dopo la conferma (PR-6b).
- **To be identified** = max(0, target − importo mostrato dall'interruttore), sempre con il suffisso della lettura. Copertura = Totale / target, sempre sul totale. Il POT speciale "Unassigned / To be Identified" verrà rinominato "General target · unassigned clients" **nel ciclo che toccherà la pagina POT, non in questa serie**.
- **Snapshot:** a livello di deal (versione, fase, fee, valuta, valore EUR, peso del momento) più phasing mensile di proposal e progetti; automatici a fine mese e su richiesta; mai modificati né cancellati; "Late" se presi più di un giorno dopo; ogni snapshot si legge con i propri pesi. "Today" è la lettura live.
- **Pagina:** admin e sysadmin, voce subito dopo Planning, quattro tab URL-driven (Overview · Clients · Phasing · Snapshots), anno, As of e interruttore anche nell'URL.
- **Phasing di Master Data:** le uscite (due voci del menu "⋯", due pulsanti nella testata POT) si nascondono dietro un **interruttore unico** (costante, come `PROJECT_REMOVAL_ENABLED`) nello stesso ciclo che porta la scheda Phasing; il codice e l'URL restano, un ciclo successivo li rimuove.
- **Esportazione:** nessun pulsante in questa serie; si verifica alla fine.
- **Cap "To be identified" sul grafico:** spento (PR-20 è la variante scartata, solo riferimento).

## La serie

| # | Ciclo | Contenuto | Tavole |
|---|---|---|---|
| 1 | **Target e pesi** | Migrazione (revisioni del target, pesi), rotte e validazione client/server (`amountError`, modulo date), `POST /api/pipeline-years` che richiede il target, libreria pura di calcolo con `node:test` (pesato, gap, copertura con arrotondamento, target in vigore), Master Data lista (colonna, riga nuovo anno, modifica, storico, card pesi, menu, link in testata POT, phasing nascosto) | PR-2…PR-8 |
| 2 | **Motore degli snapshot (backend)** | Tabelle, servizio a livello di deal con la regola della versione di riferimento, job mensile (recupero dopo fermo, Late/Failed), snapshot su richiesta, rotte di lettura "as of". Da mettere in produzione presto: la storia parte da qui | — |
| 3 | **Phasing negli snapshot** | Estrazione del calcolo da `api/src/routes/reporting.js` in un servizio condiviso, parità live/snapshot con test, snapshot di proposal e progetti | — |
| 4 | **Pagina: shell e Overview** | Voce di navigazione, testata, As of, Compare, interruttore, tessere, barra, movimenti con riconciliazione, URL condiviso, stati | PR-1, 9–12, 21, 25a–e |
| 5 | **Grafico, drawer, snapshot manuali** | Grafico di evoluzione con pietre miliari, drawer storia del deal, modale "Take snapshot", tab Snapshots con target history | PR-13, 14, 19, 25f–h |
| 6 | **Tab Clients** | Per client e per owner, "No POT" a due livelli, riga di controllo, giorni nella fase | PR-15–17, 22 |
| 7 | **Tab Phasing** | Versione datata con Forecast evolution, contatore dei deal senza date; qui si nascondono le uscite di Master Data | PR-18, 23 |

Ogni ciclo include il proprio adattamento a tablet e smartphone. Un ciclo alla volta, ciascuno in un worktree creato dopo il merge del precedente (PROCESS.md).

## Fatti verificati sul codice (2026-12-18)

- Ultima migrazione esistente: `040_team_assistant_settings.sql` (il prossimo numero lo conferma lo Spec). Il modello "tabella a riga unica registrata come entità del contratto di salvataggio" è già in `040_team_assistant_settings.sql` e vale come precedente per i pesi.
- `change_log` (`037_save_contract.sql`): uno snapshot completo per ogni salvataggio, con `user_id` e `at`. **Non esiste alcuna data di cambio fase** su proposal o versioni.
- I totali per fase usano `potVersionsCte()` (`api/src/routes/pots.js`, `GET /pipeline-summary`), cioè **una versione per proposal**. Gli snapshot e la nuova pagina devono usare la stessa regola.
- Il phasing di proposal (`GET /api/reporting/phasing`) e di progetti (`/project-phasing`) è calcolato **dentro la rotta** in `api/src/routes/reporting.js`.
- Il worker dei profili (`api/src/services/profile-worker.js`): controllo ogni 60 secondi, impostazioni in `app_settings`, ultimo run in memoria. Il job mensile ne segue il pattern ma deve tenere lo stato nel database.
- Chart.js è caricato solo da `portfolio.html` e `program.html` (CDN con SRI), con il pattern `js/lib/chart-today.js`.
- La pagina nuova richiede un file in `js/pages/` (nessuno script inline per la CSP) e di essere registrata nel modello di navigazione (`js/lib/nav-model.test.js`).

## Da settare nello Spec (non risolto dal brief)

1. **Storia della fase di un deal** ("chi l'ha spostato", "giorni nella fase"): derivarla da `change_log` (confronto tra snapshot consecutivi) o registrare un evento. Il brief non lo dice nel modello dati; verificare il nome dell'entità delle versioni nel registro.
2. **Come si calcola e si conserva il phasing degli snapshot** (granularità, conservazione dei progetti): brief §11.
3. **Grafico:** Chart.js con plugin o SVG disegnato.
4. **Come girano il job di fine mese e come si registra e riprova un fallimento.**
5. **Pipeline "legacy"** senza target: poiché lo strumento non è ancora in uso, probabilmente nessun backfill; mostrare l'avviso "Set a target" come da tavole. Confermare.
6. **Nginx:** la nuova pagina radice `.html` deve essere servita. Verificare in `nginx.conf`, `scripts/lib/nginx-locations.mjs` e `scripts/nginx-serve.test.js` come sono servite le pagine radice oggi (nel controllo fatto non è comparsa nessuna regola con il nome di una singola pagina).
7. **Test da aggiornare nel ciclo 1:** i casi di `test-api.js` che creano anni (il target diventa obbligatorio) e i test di Master Data sulle colonne e sui pulsanti di phasing. Usare `grep -rln '<nome>' js/lib scripts api/src test-api.js` come da CLAUDE.md.
8. **Guardie probabili:** `js/lib/nav-model.test.js`, `page-head-guard`, `nav-shell-guard`, `money-guard`, `dates-guard`, `security-headers-guard`, `cdn-integrity-guard` (se si usa Chart.js), `save-contract-guard`.

## Sicurezza dell'infrastruttura (CLAUDE.md)

Le migrazioni si applicano a mano; prima di toccare lo stack principale, `scripts/backup-db.sh`. Nessun `docker compose down/up/restart` sullo stack `burndown` senza snapshot e senza conferma; mai `-v`. Il riavvio di `api` dopo il merge è la sola deroga di `/finish-cycle` Gate 4. Per verificare, preferire `scripts/test-branch.sh` e `scripts/run-tests.sh`.

## Primo passo per la sessione che riparte

1. Committare `docs/superpowers/design/Pipeline-Reporting/` e questo handoff (l'utente decide come: ramo o commit diretto, PROCESS.md).
2. Leggere questo handoff, il brief per Claude Code (§3, §4, §6, §11) e la memoria `project_pipeline_reporting_redesign.md`.
3. Avviare il **ciclo 1** con `feature-brief` (Brief), poi `/brainstorming` con le verifiche sul codice elencate sopra. Dichiarare modalità, modello e classe di rischio come da PROCESS.md §6.1 e §6.1b.

## Fuori da questa serie

Modifiche a board, scheda POT, pagina e drawer POT, rinomina del POT generale, pesi su deal, POT, clienti o phasing, esportazioni, avvisi a soglia, tassi di conversione e tempo di chiusura, legame tra le due proposal di un deal spezzato, probabilità per singolo deal, tabella piatta dei deal, confronto tra più anni, rimozione delle viste phasing di Master Data.

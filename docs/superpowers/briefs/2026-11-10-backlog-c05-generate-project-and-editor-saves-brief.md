# Brief — backlog, ciclo 5: coerenza delle tariffe e difetti di project-config

**Tipo:** audit-fix (Scenario 3). Raggruppamento confermato dall'utente il 2026-11-10, riscritto il 2026-11-20 dopo il re-triage sul codice (`ee74d808`): la serie save-contract (c2, c3) ha tolto il tema dei fallimenti parziali.
**Brief started:** 2026-11-20 21:20
**Security surface:** no
**Origine:** `docs/BACKLOG.md`, voci B-230, B-228, B-227, B-201, B-218, B-202, B-240, B-241, B-244, B-083 (aperte); B-163, B-232, B-233, B-234, B-238, B-225, B-220 (da chiudere senza codice). Re-triage del 2026-11-20.
**Sequenza concordata:** vedi `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md`.

## Problema

Restano due gruppi di difetti nell'editor. Primo: la tariffa di un ruolo non ha un'unica nozione di "custom" — il caricamento della struttura, l'export XLS e la conferma di refresh del cambio la ricavano ciascuno a modo suo, e l'input della tariffa interpreta il testo a ogni battitura. Secondo: in `project-config.html` alcuni indicatori e la navigazione fra sezioni mostrano numeri o stati che non corrispondono a ciò che l'utente può correggere. A parte, la data degli actual è letta in UTC.

## Comportamento attuale

- **Tariffe (cost grid).** B-230: `cgLoadStructureFromApi` prende `hasOverride` dalla prima riga di task e marca `rateUnsaved` solo ricostruendo i ruoli da zero. B-228: l'export XLS marca "✎ custom" confrontando con la tariffa EUR del registro invece di leggere `rateIsCustom`. B-227: il testo della conferma di refresh promette "a rate reset uses the new rate", ma il reset esiste solo per i ruoli Custom. B-201: l'input della tariffa legge il testo a ogni battitura (avviso "Format" che lampeggia su testo intermedio, `,5` rifiutato). B-218: all'uscita con testo invalido si ripristina il valore al focus e si perde un valore valido digitato prima.
- **Tariffe (project-config).** B-202: il testo invalido della tariffa è indicizzato per posizione di riga.
- **project-config.** B-240: l'avviso di split e il pallino dei Tasks contano task che la pagina non permette di correggere. B-241: l'IntersectionObserver sovrascrive la sezione attiva appena scelta con un clic. B-244: con un task escluso, Totals mostra tutti i task mentre il bilancio del phasing confronta con i soli fatturabili.
- **Date.** B-083: la data degli actual è letta come mezzanotte UTC mentre "oggi" è locale (`js/api-sync.js`, `js/lib/portfolio-calc.js`).

## Righe da chiudere senza codice (re-triage 2026-11-20)

- B-163, B-232, B-233, B-234: Generate e Add tasks sono una sola richiesta al server (`_generateProject`, `_addTasksToProject`, save-c3); non esiste più un esito parziale.
- B-238: `js/lib/project-push-result.js` non esiste più.
- B-225: niente più autosave sovrapposti né callback `onServerRate`/`onPatched` (save-c2); resta solo il Set `_cgCurrencyChangePending`, costo di manutenzione e non difetto.
- B-220: il viewer non ha Save e project-config salva solo con Save; la scrittura su blur resta nella sua bozza.

## Comportamento atteso

- Una sola regola decide se la tariffa di un ruolo è custom; caricamento, export e testi la usano.
- L'input della tariffa non interpreta né segnala il testo intermedio; un valore valido digitato non va perso all'uscita.
- Gli indicatori di project-config contano solo ciò che l'utente vede e può correggere; la sezione scelta con un clic resta attiva.
- La data dell'actual si confronta come giorno di calendario.

## Vincoli

- Per evidenze e righe vale la riga di `docs/BACKLOG.md`; i numeri di riga citati lì sono slittati, si cerca per pattern.
- Prima di toccare una voce il ciclo la riverifica sul codice. Una voce già risolta o non più sensata si chiude con il comando eseguito in `Verified how`, senza codice.
- Un file `js/*.js`, `js/lib/*.js` o `css/*.css` toccato richiede di aggiornare tutti i riferimenti `?v=N`.
- Una route modificata richiede `docker compose restart api` sullo stack principale: solo nella deroga del Gate 4 step 7 di `/finish-cycle`.
- Tutto il testo visibile all'utente è in inglese.

## Criteri di accettazione

1. Le sette righe da chiudere hanno `State` closed e un comando in `Verified how`.
2. Un test vitest per la regola "custom" usata da caricamento ed export (B-230, B-228).
3. Un test per B-083 su giorni di calendario in fusi diversi.
4. `npm test` passa; una verifica manuale per B-201/B-218 sulla cost grid.

## Scope escluso esplicitamente

- Le regole di periodo (ciclo 3).
- L'overlay di salvataggio (ciclo 6).
- La riattivazione dell'autosave (`CG_AUTOSAVE_ENABLED`).

## Guardia sui finding nuovi

Un difetto nuovo scoperto durante il `/brainstorming` o l'esecuzione di questo ciclo non va corretto qui. Va isolato e proposto come Brief a sé, oppure come riga di `docs/BACKLOG.md` (PROCESS.md, Scenario 3).

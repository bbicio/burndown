# Brief — cost grid: gli errori di validazione nel form, non accanto a Save

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-11-23. Opzione A dell'analisi d'impatto in conversazione (solo browser, nessuna modifica dell'API).
**Brief started:** 2026-11-23 15:31
**Security surface:** no
**Sequenza:** prima del ciclo 4 dell'indice (`docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md`), su richiesta dell'utente.

## Comportamento attuale

- **Un solo testo accanto a Save.** `costgrid.html` riga 67 mostra `saveStateText` (`js/pages/costgrid.js` riga 71): con `status === 'failed'` scrive "Not saved: " + `saveState.message`. Il messaggio arriva da due sorgenti:
  - il blocco del Save per celle di tariffa o PTC con testo non valido (`cgSetSaveBlock`, `js/costgrid.js`; testo di `invalidCellsMessage` in `js/lib/cg-rates.js`);
  - il rifiuto del server (`js/api-sync.js` riga 180). La risposta è `{ error, code }`: un solo messaggio, nessun campo indicato, e il servizio si ferma al primo errore (`ruleError` in `api/src/services/cost-grid-save.js` riga 18).
- **Rifiuti del server legati a un campo** (`api/src/services/cost-grid-save.js`):
  - periodo della versione (`periodChangeError`, riga 39);
  - date dei task (`taskDatesError`, righe 99 e 155);
  - ore vendute non valide (righe 114, 120);
  - tariffa, PTC e override di tariffa con importo non valido (`amountError`, righe 129, 138, 144).
- **Rifiuti non legati a un campo:** stage (righe 45-46), cambio valuta (righe 67-68 e 78), struttura malformata (riga 105), versione bloccata (`api/src/routes/cost-grids.js` riga 474), conflitto `STALE`, rete e permessi (`js/api-sync.js` riga 180, con Reload per `conflict`/`unknown`).
- **Cosa è già segnato nel form:**
  - celle di tariffa e PTC: contorno rosso e nota "Format: …" (`rateInvalid`/`ptcInvalid`, `js/pages/costgrid.js`);
  - date picker: un testo fuori limite o non leggibile è rifiutato con un messaggio rosso sotto il campo e il valore resta quello di prima (`js/cg-controls.js` riga 206);
  - task fuori periodo: banner in alto (`outOfPeriodMessage`, `js/pages/costgrid.js` riga 297) ed etichetta "Outside the proposal period" sul task (`costgrid.html` riga 426, `isTaskOutOfPeriod` riga 1125).
- **Ore vendute:** un valore non valido apre un modal (`showInfo`) e la cella si svuota (`onHoursBlur`, `js/pages/costgrid.js` riga 1037, con `isValidSoldHours` di `js/lib/cfg-parse.js`).
- **Card chiudibili:** Offer details, Tags e Sharing si chiudono e lo stato è salvato in `PDash_cgSections:<cgId>` (`js/pages/costgrid.js` righe 568 e 629).

## Comportamento atteso

- Al clic su Save il browser controlla la bozza, prima di inviare, con le regole gemelle già esistenti:
  - periodo: `periodError` (`js/lib/dates.js`);
  - date dei task contro il periodo: `taskPeriodError` (`js/lib/dates.js`);
  - tariffe, PTC e override di tariffa: le regole di importo della valuta (`readMoneyInput` e i decimali della valuta, `js/lib/money.js`);
  - ore vendute: `isValidSoldHours` (`js/lib/cfg-parse.js`).
- Ogni campo che non passa è segnato nel form, tutti insieme e non solo il primo, con l'idioma già in uso: contorno rosso più una nota breve o un tooltip nelle celle della tabella, il messaggio sotto il campo per i campi dell'intestazione.
- Con almeno un campo segnato il Save non invia nulla. Accanto a Save resta solo un riepilogo ("N fields to fix") con un'azione che porta al primo campo segnato: apre la card che lo contiene se è chiusa, scorre fino al campo e gli dà il focus.
- Un campo segnato perde il segno quando viene corretto; con l'ultimo corretto il riepilogo sparisce.
- I rifiuti che il controllo del browser non vede (vedi Escluso) restano accanto a Save come oggi.

## Vincoli

- Nessuna route e nessuna risposta dell'API cambiano.
- Le regole si prendono dai moduli gemelli già esistenti (`js/lib/dates.js`, `js/lib/money.js`, `js/lib/cfg-parse.js`), senza riscriverle (`CLAUDE.md`, "Money formatting and parsing" e "Dates").
- La logica che dalla bozza ricava l'elenco dei campi da segnare sta in una funzione pura di `js/lib/` testata con vitest.
- Contratto di salvataggio invariato (`CLAUDE.md`, "Save contract"): Save resta l'unico salvataggio e la pagina adotta la risposta del server.
- Testi in inglese; nessuno script inline né attributo `on…=` (CSP); cache-busting di ogni file versionato toccato.
- Classe di rischio attesa `high-risk`: money e date.
- **Security surface:** no — nessun nuovo input, route, permesso o rendering di dati utente; si cambia dove si mostra un errore.

## Criteri di accettazione

1. Una bozza con due errori in campi diversi (per esempio un PTC con troppi decimali e un task con la data fuori periodo): al clic su Save non parte nessuna richiesta, entrambi i campi sono segnati e accanto a Save c'è "2 fields to fix".
2. L'azione del riepilogo porta al primo campo segnato anche dentro una card chiusa: la card si apre, il campo è visibile e ha il focus.
3. Corretto un campo, il suo segno sparisce e il conteggio scende; corretti tutti, il Save invia la versione.
4. Un rifiuto del server non coperto dal controllo del browser (per esempio uno stage non valido) si mostra ancora accanto a Save.
5. Un test vitest sulla funzione pura copre ogni regola (periodo, date dei task, tariffa, PTC, override, ore vendute) con un caso valido e uno non valido.
6. `npm test` passa.

## Escluso dallo scope (confermato dall'utente)

- Un riferimento al campo nei rifiuti del server (opzione B dell'analisi): i rifiuti solo-server restano accanto a Save.
- La stessa modifica in `project-config.html`.
- Gli errori non legati a un campo: `STALE` con Reload, rete, permessi, versione bloccata, stage, cambio valuta.
- Nuove regole sui nomi di proposta, fase o task (vuoti o duplicati): si spostano solo le regole che esistono già.

## Domande aperte per `/brainstorming`

1. **Ore vendute non valide.** Oggi apre un modal e svuota la cella. Deve diventare un segno sulla cella come per tariffa e PTC (il testo resta e blocca il Save), oppure il modal resta e il controllo del Save copre solo i valori già nella bozza?
2. **Quando si controlla.** Solo al clic su Save (e su "Save first?" prima di Generate, Publish, New version e Clone), oppure anche all'uscita da ogni campo?
3. **Blocco per tariffa e PTC.** Il blocco di questo ciclo (`cgSetSaveBlock` con "Fix the highlighted amounts before saving: …") va ricondotto allo stesso riepilogo "N fields to fix", o resta com'è?
4. **Dati già invalidi.** Un periodo o una data di task già invalidi prima delle regole oggi sono tollerati finché non si toccano (`CLAUDE.md`, "Dates"): il controllo del browser li segna e blocca il Save, o li lascia passare come fa il server?
5. **Task fuori periodo.** Banner ed etichetta esistono già: il controllo del Save li conta nel riepilogo, o restano un avviso a parte?

Brief ready. Next step: /brainstorming.

# Brief — Team assistant: aiuto, schermo intero ed export Excel

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-12-15.
**Brief started:** unknown
**Security surface:** yes — rendering of user data (il file .xlsx porta nomi di persone, progetti, task e rationale)

## Comportamento attuale

- **Apertura.** Il pulsante "Team assistant" nella toolbar della pagina (`planning.html` riga 46) è visibile solo ad admin e sysadmin (`isAdminUser`).
- **Header del pannello** (`planning.html` righe 401-405): titolo "Team assistant" e pulsante di chiusura. Nessun aiuto: l'unico testo di orientamento è l'hint "What do you want to do? Pick a project…" (riga 418).
- **Layout** (`css/planning.css` righe 398-430): drawer laterale di larghezza fissa `min(940px, 100vw)` che entra da destra sopra un backdrop. Una sola colonna, dall'alto in basso: riga di setup (select del progetto, "Calculate team", "New chat"), chat limitata a `max-height: 34vh`, casella del messaggio, tabelle nello spazio che resta.
- **Telefono (sotto 768px)** (`css/planning.css` righe 451-460): il pannello è già a schermo intero e ogni persona è una card (`ta-pcards`).
- **Tabelle.** `taTables = { best, alternative, available }`, in quest'ordine; una sezione per ruolo, 12 colonne: Resource, Role, Score, h on role, Tags, Similar projects, Similar tasks, Topics, Free h/wk, Current load, h on project, Rationale. Il testo delle righe viene da `rowView` (`js/lib/team-assistant-ui.js` riga 14), i titoli da `tableTitle` (riga 50).
- **Stato tenuto dalla pagina** (`js/pages/planning.js` riga 54, `taApply` riga 420): `taTables`, `taParams` (i vincoli attivi), `taRoles`. Il riepilogo `requirement` non è conservato, solo i codici dei ruoli.
- **Nessun export delle tabelle.** L'"Export XLS" della pagina esporta solo la griglia di planning (`exportCurrentView` / `buildStyledExcelExport`, `js/pages/planning.js` righe 547-625), con ExcelJS 4.4.0 dal CDN (`planning.html` riga 518).
- **Idiomi esistenti da riusare:** il popover della legenda (`legendOpen` / `legendBtn` / `legendInfo`, `.pl-popover`), chiuso dal click fuori (`onDocClick`) e da Esc (`onDocKeydown`, `js/pages/planning.js` righe 700-720); il focus trap del drawer (riga 707); le icone `maximize`, `minimize` e `info` di `js/lib/icons.js`.

## Comportamento atteso

1. **Aiuto.** Un'icona info nell'header del pannello, accanto al titolo, apre un popover con: come funziona l'assistente (scegli un progetto, poi "Calculate team" o la chat; Claude interpreta le frasi, calcolo e tabelle vengono dal server) e le definizioni di **Best team**, **Alternative team** e **Available team**. Si chiude col click fuori, con Esc e con l'icona. Con il popover aperto, il primo Esc chiude solo il popover, il secondo il drawer.
2. **Schermo intero.** Da 768px in su, un toggle nell'header passa il pannello dal drawer allo schermo intero. A schermo intero la conversazione sta a **sinistra** (setup, starter, chat, casella del messaggio) e i suggerimenti a **destra** (riga d'errore e le tre tabelle); ogni colonna scorre per conto suo e la chat non è più limitata a 34vh. Ridurre riporta al drawer attuale. Chiudere il pannello conserva la scelta per il resto della visita, non tra sessioni. Sul telefono nulla cambia.
3. **Export Excel.** Un pulsante di download nel pannello, attivo solo quando ci sono tabelle, produce un `.xlsx` con un primo foglio di riepilogo (progetto, data, vincoli attivi `taParams` in forma leggibile) e un foglio ciascuno per **Best**, **Alternative** e **Available**, con le sezioni per ruolo e le stesse 12 colonne dello schermo (valori da `rowView`). Una sezione vuota mostra la sua nota.

## Vincoli

- **Solo frontend:** nessuna modifica di backend, API o migrazioni; l'export usa le tabelle già in memoria.
- **Nessuna libreria nuova:** si riusa ExcelJS, già caricato con versione esatta e SRI (`scripts/cdn-integrity-guard.test.js`).
- **Regole dei file:** la logica pura (righe dei fogli, vincoli in forma leggibile) in `js/lib/team-assistant-ui.js` con test vitest; `?v=N` aggiornati ovunque cambiano (`team-assistant-ui.js`, `planning.css`, `planning.js`); nessuno script inline (CSP); colori dai token.
- **Accessibilità:** toggle e icona di aiuto con `aria-label` e `aria-expanded`; il focus trap include i nuovi controlli; l'ordine di Esc descritto sopra.
- **Lingua:** testi dell'interfaccia in inglese.
- **Documentazione:** `docs/pages/planning.md`, `handbook/public/manual.md` §Team assistant, `handbook/restricted/TEST_CASES.md` (nuovi casi PL), `docs/js/lib.md` se si aggiungono helper a `team-assistant-ui.js`.
- **Security surface:** yes — rendering of user data. Il popover è testo statico; il file Excel porta nomi di persone, progetti e task e i rationale: vanno scritti come celle di testo, mai come formule.

## Criteri di accettazione

1. **Icona di aiuto** — visibile a un admin nell'header del pannello accanto al titolo, con `aria-label`; il click apre il popover con spiegazione e le tre definizioni; click fuori, Esc o l'icona lo chiudono.
2. **Ordine di Esc** — con il popover aperto, il primo Esc chiude solo il popover; il secondo chiude il drawer e il focus torna al pulsante "Team assistant".
3. **Presenza del toggle** — da 768px in su l'header mostra il toggle; sotto 768px non c'è.
4. **Layout a schermo intero** — con tabelle calcolate e qualche messaggio scambiato, il pannello copre la finestra con la conversazione a sinistra e le tre tabelle a destra; le due colonne scorrono in modo indipendente.
5. **Ritorno al drawer** — ridurre riporta il drawer com'è oggi; chiudere e riaprire nella stessa visita mantiene l'ultima scelta.
6. **Telefono** — a 390px il pannello si comporta come oggi (PL-56).
7. **Pulsante di download** — disattivo senza tabelle, attivo dopo "Calculate team" o dopo una risposta della chat che ha prodotto tabelle.
8. **Contenuto del file** — il `.xlsx` si apre in Excel con quattro fogli (Summary, Best, Alternative, Available); ogni sezione di ruolo ha le 12 colonne con gli stessi valori dello schermo; il riepilogo elenca progetto, data e vincoli attivi.
9. **Testo, non formule** — un nome di progetto o task che inizia con `=` compare nel file come testo, non come formula.
10. **Test e documenti** — passano i test vitest dei nuovi helper; i riferimenti `?v=` concordano (`js/lib/foundations-guard.test.js`, `nav-shell-guard`); `docs/pages/planning.md`, manuale e TEST_CASES aggiornati.

## Scope escluso (confermato dall'utente)

- Qualunque modifica a punteggio, pesi o logica delle tre tabelle (`team-scoring.js`, `team-ranking.js`).
- L'export della conversazione.
- Salvare la scelta dello schermo intero tra sessioni (servirebbe una chiave `localStorage` nuova).
- Un divisore ridimensionabile fra le due colonne.
- Modifiche al layout del telefono e all'"Export XLS" della griglia di planning.
- Assegnare tag ai dati DEMO (attività dati separata).
- Una versione PDF o di stampa dei suggerimenti.

## Domande aperte per /brainstorming

- Testo e lunghezza del popover; se cita anche le componenti del punteggio e l'obiettivo di 32 h/settimana, o rimanda al manuale.
- La ripartizione delle due colonne a schermo intero e dove stanno toggle e pulsante di download nell'header.
- Lo stile del file Excel: semplice, o con colori e bordi dell'export esistente (`buildStyledExcelExport`).
- Il nome del file.
- Cosa mostra la colonna destra a schermo intero prima che esista una tabella.

# Team assistant: aiuto, schermo intero ed export Excel — design spec

**Date:** 2026-12-15
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-15-team-assistant-help-fullscreen-export-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering of user data (il file .xlsx porta nomi di persone, progetti, task e rationale)

Il pannello Team assistant di `planning.html` riceve tre cose: un'icona di aiuto nell'header con un popover che spiega come funziona e cosa sono Best, Alternative e Available team; un toggle che lo porta a schermo intero con la conversazione a sinistra e i suggerimenti a destra; un pulsante che scarica le tre tabelle in un `.xlsx`. Solo frontend: file toccati `planning.html`, `js/pages/planning.js`, `css/planning.css`, `js/lib/team-assistant-ui.js`; nessuna route, migrazione o libreria nuova.

## 1. Fatti verificati

Il comportamento attuale è nel Brief, con le righe citate. In più, verificati per il design:

- Il popover della legenda della griglia (`planning.html`, `.pl-legend-info` con `legendBtn`/`legendOpen` e `#plEstimatesPopover`) usa `.pl-popover` (`css/planning.css`): `position: absolute` sotto il pulsante, larghezza `min(520px, 90vw)`, `z-index: var(--z-dropdown)`. Il pannello è `position: fixed` senza `overflow`, quindi un popover nell'header non viene tagliato.
- Le soglie del backend: `MIN_ALT_SCORE = 30` (`api/src/lib/team-scoring.js`), `WEEKLY_TARGET_HOURS = 32` (`api/src/lib/team-load.js`).
- `isPhone` (sotto 768px) e `isTablet` sono dati della pagina aggiornati da `matchMedia` (`js/pages/planning.js`).
- Il focus trap del drawer (`onDocKeydown`) cerca i controlli con `querySelectorAll` dentro `#teamAssistantPanel` e scarta quelli con `offsetParent === null`: i nuovi pulsanti entrano da soli, quelli nascosti restano fuori.
- ExcelJS 4.4.0 è già caricato da `planning.html` (CDN con SRI); non è fra le dipendenze di sviluppo (`package.json`), quindi i test vitest non possono costruire un file vero.
- Versioni attuali: `css/planning.css?v=2`, `js/lib/team-assistant-ui.js?v=3`, `js/pages/planning.js?v=1`.

## 2. Struttura del pannello

- **Prima di ogni modifica, un characterization test** (vitest, legge `planning.html`) fissa il pannello di oggi: l'ordine header → setup → chat → composer → tabelle, il pulsante di chiusura, la select del progetto. Il test resta e, aggiornato per i due wrapper, protegge drawer e telefono.
- Il contenuto esistente si raggruppa in due wrapper, senza cambiarne l'ordine:
  - `.ta-convo`: setup (select, "Calculate team", "New chat"), starter, hint, chat, composer;
  - `.ta-results`: riga d'errore (`taError`) e tabelle.
- Nel drawer i due wrapper si impilano come oggi (`.ta-convo` non si restringe, `.ta-results` prende lo spazio che resta e scorre).
- La classe `ta-full` sul pannello si applica solo quando `taFull && !isPhone`.

## 3. Header

Da sinistra: icona team, titolo "Team assistant", pulsante **ⓘ**; allineati a destra: **Download XLSX**, **toggle schermo intero**, **chiudi**.

- **ⓘ**: icona `info`, `aria-label="How the Team assistant works"`, `aria-expanded`, `aria-controls` verso il popover.
- **Download XLSX**: icona `download` più testo, disattivo quando `taTables` è vuoto; presente a ogni larghezza, telefono compreso.
- **Toggle**: icone `maximize`/`minimize`, `aria-pressed`, `aria-label` "Expand to full screen" / "Exit full screen"; nascosto sotto 768px (`v-if="!isPhone"`).

## 4. Popover di aiuto

- Stesso schema del popover della legenda: `.pl-popover`, `role="dialog"`, titolo e paragrafi.
- Il testo sta in una costante esportata, `TEAM_ASSISTANT_HELP` in `js/lib/team-assistant-ui.js`, che il markup si limita a mostrare:
  - **How it works** — "Pick a project that is in Planning, then press Calculate team or ask in the chat. The server ranks people from their actuals (hours in the role, matching tags, similar tasks, topics) and from their free hours: a 32 h week minus their load on other projects. The chat turns your sentences into constraints and explains the result; it never computes scores."
  - **Best team** — "People with the project's role, ranked by score."
  - **Alternative team** — "People with another role whose experience scores at least 30."
  - **Available team** — "The same candidates, re-ranked by score weighted by their free hours over the project's window."
- Un test vitest verifica che il 30 e il 32 del testo coincidano con `MIN_ALT_SCORE` e `WEEKLY_TARGET_HOURS` del backend, letti dai file di `api/src/lib/`.
- Chiusura: click fuori o di nuovo su ⓘ (`onDocClick`); **Esc** chiude prima il popover e rimette il focus su ⓘ, poi un secondo Esc chiude il drawer come oggi.

## 5. Schermo intero (da 768px in su)

- Il pannello copre la finestra (`inset: 0`, larghezza 100vw), resta un dialog sopra il backdrop.
- Griglia a due colonne: a sinistra `.ta-convo`, `minmax(320px, 34%)`; a destra `.ta-results`, il resto. Ogni colonna scorre per conto suo; niente divisore.
- Colonna sinistra: setup in alto, chat che riempie l'altezza (senza il limite di 34vh), composer fisso in basso.
- Colonna destra senza tabelle: "The best, alternative and available teams appear here. Pick a project, then press Calculate team or ask in the chat."
- `taFull` è un dato della pagina: sopravvive a chiusura e riapertura durante la visita, non tra sessioni (nessuna chiave `localStorage`).
- Esc a schermo intero chiude il pannello come oggi; la scelta resta.
- Restringere sotto 768px con lo schermo intero attivo passa al layout del telefono; allargare lo ripristina.

## 6. Export Excel

**Helper puri in `js/lib/team-assistant-ui.js`** (con `window.` bridge, test vitest):

- `describeParams(params)` → righe leggibili dei vincoli attivi: ruoli, persone escluse, tag richiesti e preferiti (`list: value`), ore libere minime a settimana, righe per ruolo, finestra `from – to`, alternative on/off. Senza vincoli: `["None"]`.
- `teamSheetRows(sections)` → per una tabella, la lista delle righe del foglio: per ogni ruolo una riga titolo, l'intestazione delle 12 colonne, le righe dati, oppure la nota della sezione quando è vuota. Ogni riga dati ha Score, h on role, Current load e h on project come **numeri** (dagli stessi arrotondamenti di `rowView`) e le altre colonne come le **stringhe** mostrate a schermo (`rowView`), compreso "Free h/wk" nella forma "12 avg / 8 min".
- `teamExportFilename(projectLabel, ymd)` → `team_<project>_<YYYY-MM-DD>.xlsx`; `<project>` è l'etichetta con ogni sequenza di caratteri diversi da lettere e cifre sostituita da `-`, senza `-` ai bordi, al massimo 60 caratteri; se resta vuoto, `project`.

**Nella pagina** (`js/pages/planning.js`), un metodo `taExport()` costruisce il file con ExcelJS:

- foglio **Summary**: Project (etichetta della select), Generated (data e ora locali), Constraints (`describeParams(taParams)`, una riga ciascuno);
- fogli **Best**, **Alternative**, **Available** da `teamSheetRows`.
- Ogni cella riceve una stringa o un numero, mai un oggetto formula: un testo che inizia con `=` resta testo.
- Stile leggero: intestazione in grassetto con lo sfondo di intestazione dell'export esistente, righe titolo dei ruoli in grassetto, larghezze di colonna fisse, testo a capo nella colonna Rationale.
- Download con lo stesso meccanismo di `buildStyledExcelExport` (Blob, link temporaneo, `revokeObjectURL`).

## 7. Versioni, documenti, verifica

- `?v=`: `js/lib/team-assistant-ui.js` 3 → 4, `css/planning.css` 2 → 3, `js/pages/planning.js` 1 → 2.
- Documenti: `docs/pages/planning.md` (sezione Team assistant), `handbook/public/manual.md` §Team assistant, `handbook/restricted/TEST_CASES.md` (nuovi casi PL per aiuto, schermo intero, export), `docs/js/lib.md` (`team-assistant-ui.js`).
- Una verifica visiva con `scripts/shoot.mjs` a 1440, 1024, 768 e 390px.

## Criteri di accettazione

1. **Icona di aiuto** — visibile a un admin nell'header del pannello accanto al titolo, con `aria-label`; il click apre il popover con la spiegazione e le definizioni di Best, Alternative e Available team; click fuori, Esc o l'icona lo chiudono.
2. **Ordine di Esc** — con il popover aperto, il primo Esc chiude solo il popover e il focus va su ⓘ; il secondo chiude il drawer e il focus torna al pulsante "Team assistant".
3. **Testo allineato al backend** — il test vitest conferma che le soglie citate dal popover coincidono con `MIN_ALT_SCORE` e `WEEKLY_TARGET_HOURS`.
4. **Presenza del toggle** — da 768px in su l'header mostra il toggle con `aria-pressed`; sotto 768px non c'è.
5. **Layout a schermo intero** — con tabelle calcolate e qualche messaggio, il pannello copre la finestra con la conversazione a sinistra e le tre tabelle a destra; le due colonne scorrono in modo indipendente; senza tabelle la destra mostra il testo di attesa.
6. **Ritorno al drawer** — ridurre riporta il drawer com'è oggi (characterization test verde); chiudere e riaprire nella stessa visita mantiene l'ultima scelta.
7. **Telefono** — a 390px il pannello si comporta come oggi (PL-56), con in più l'icona di aiuto e il pulsante di download.
8. **Pulsante di download** — disattivo senza tabelle, attivo dopo "Calculate team" o dopo una risposta della chat che ha prodotto tabelle.
9. **Contenuto del file** — il `.xlsx` si apre in Excel con i fogli Summary, Best, Alternative, Available; ogni sezione di ruolo ha le 12 colonne con gli stessi valori dello schermo, Score e ore come numeri; il riepilogo elenca progetto, data e vincoli attivi; il nome è `team_<project>_<YYYY-MM-DD>.xlsx`.
10. **Testo, non formule** — i test di `teamSheetRows` e `describeParams` confermano che ogni valore è una stringa o un numero; un nome di progetto o task che inizia con `=` compare nel file come testo (verifica manuale al Gate 2).
11. **Versioni e documenti** — i riferimenti `?v=` concordano (guard esistenti verdi); `docs/pages/planning.md`, manuale, TEST_CASES e `docs/js/lib.md` aggiornati.

## Scope escluso

- Qualunque modifica a punteggio, pesi o logica delle tre tabelle (`api/src/lib/team-scoring.js`, `api/src/lib/team-ranking.js`).
- L'export della conversazione.
- Salvare la scelta dello schermo intero tra sessioni.
- Un divisore ridimensionabile fra le due colonne.
- Modifiche al layout del telefono oltre ai due controlli nuovi nell'header, e all'"Export XLS" della griglia di planning.
- Assegnare tag ai dati DEMO.
- Una versione PDF o di stampa dei suggerimenti.

## Decisioni aperte

1. **Raggruppare il pannello esistente in due wrapper più una classe `ta-full`.** Alternativa scartata: una vista a schermo intero con markup duplicato, o una pagina separata. Perché: un solo markup, e il drawer resta invariato.
2. **Testo di aiuto in una costante di libreria, verificato contro le soglie del backend.** Alternativa scartata: testo scritto nell'HTML, o solo un link al manuale. Perché: un test segnala il disallineamento quando i pesi vengono ritoccati.
3. **Nessun link al manuale nel popover.** Alternativa scartata: un link "More in the user manual". Perché: il popover copre già le definizioni e il manuale è raggiungibile da Help.
4. **Esc chiude il pannello anche a schermo intero, e la scelta resta.** Alternativa scartata: Esc che prima esce dallo schermo intero. Perché: coincide con il comportamento attuale del drawer e richiede un tasto in meno.
5. **Colonne `minmax(320px, 34%)` e il resto, senza divisore.** Alternativa scartata: 50/50. Perché: le tabelle hanno 12 colonne e hanno bisogno della larghezza.
6. **Pulsante di download nell'header, telefono compreso.** Alternativa scartata: sopra le tabelle, o solo su desktop. Perché: sempre nello stesso posto e utile a ogni larghezza.
7. **Excel con stile leggero e colonne numeriche come numeri.** Alternativa scartata: celle senza stile, o la palette completa di `buildStyledExcelExport`. Perché: leggibile e ordinabile senza copiare lo schema di colori della griglia.
8. **"Free h/wk" come testo dello schermo.** Alternativa scartata: due colonne Free avg e Free min. Perché: il Brief chiede le stesse 12 colonne dello schermo.
9. **Toggle con `aria-pressed`.** Alternativa scartata: `aria-expanded`, citato dal Brief. Perché: è un interruttore a due stati, non qualcosa che mostra un contenuto; ⓘ tiene `aria-expanded`.

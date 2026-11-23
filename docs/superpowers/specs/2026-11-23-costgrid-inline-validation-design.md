# Cost grid: gli errori di validazione nel form — design spec

**Date:** 2026-11-23
**Brief started:** 2026-11-23 15:31
**Brief:** `docs/superpowers/briefs/2026-11-23-costgrid-inline-validation-brief.md`
**Scenario:** 2 (evoluzione)
**Classe di rischio:** high-risk (money e date: importi di tariffa e PTC, date di periodo e task; solo frontend, nessuna route o migrazione)
**Security surface:** no

Prima di salvare, l'editor della cost grid ricava dalla bozza l'elenco dei campi che il server rifiuterebbe e li segna nel form, tutti insieme. Accanto a Save resta un riepilogo con il conteggio e un'azione che porta al primo campo. I rifiuti che il browser non può prevedere restano accanto a Save come oggi.

## 1. Fatti verificati

- Accanto a Save c'è un solo testo, `saveStateText` (`js/pages/costgrid.js`): "Not saved: " + il messaggio del blocco (`cgSetSaveBlock`, `js/costgrid.js`) o del rifiuto del server (`js/api-sync.js`, `{ error, code }`, un messaggio, nessun campo).
- Il server controlla al Save, fermandosi al primo errore (`api/src/services/cost-grid-save.js`):
  - ore vendute con `isValidSoldHours`;
  - tariffa del ruolo e PTC del task con `amountError` (≥ 0, decimali della valuta, ≤ `MAX_DECIMAL_10_2` = 99999999.99), nella valuta dopo l'header di questo Save;
  - date dei task con `taskDatesError`;
  - il periodo con `periodChangeError`, che tollera un periodo invalido già salvato finché non cambia.
- L'override di tariffa per task (`tr.rateOverride`) è controllato solo per un task senza `hours`. L'editor manda sempre `hours` e non ha un campo per l'override.
- `readMoneyInput` (`js/lib/money.js`) rifiuta un testo con più decimali di quelli della valuta. Un valore già nella bozza può però essere invalido senza che nessuno lo digiti: un PTC `12.5` in una versione portata a JPY.
- `onHoursBlur` (`js/pages/costgrid.js`): un valore di ore non valido apre `showInfo`, cancella la cella e perde il valore.
- I date picker (`js/cg-controls.js`) rifiutano un testo non leggibile o fuori `min`/`max` con il loro messaggio (`.cg-ctl-error`). Non scrivono mai un valore invalido nella bozza.
- Il periodo sta nella card Offer details, chiudibile (`offerDetailsCollapsed`, salvata in `PDash_cgSections:<cgId>`).
- I task fuori periodo hanno già un banner (`outOfPeriodMessage`) e l'etichetta "Outside the proposal period" (`isTaskOutOfPeriod`).

## 2. Il modulo puro `js/lib/cg-validation.js`

`cgDraftIssues(draft, ctx)` restituisce l'elenco ordinato dei campi da segnare. Ogni voce è `{ key, kind, roleCode?, taskId?, message }`.

- `kind` è uno di `rate`, `ptc`, `hours`, `taskStart`, `taskEnd`, `periodStart`, `periodEnd`.
- `key` è stabile e unico per campo: `rate:<roleCode>`, `ptc:<taskId>`, `hours:<taskId>:<roleCode>`, `taskStart:<taskId>`, `taskEnd:<taskId>`, `periodStart`, `periodEnd`.
- **Ordine:** quello della pagina. Prima il periodo; poi le tariffe, in ordine di colonna; poi, fase per fase e task per task, date, ore per colonna e PTC.

`ctx` è `{ currencies, basePeriod: { startDate, endDate }, rateText, ptcText, hoursText }`:
- `basePeriod` è il periodo della base salvata;
- `rateText`, `ptcText` e `hoursText` sono le mappe dei testi rifiutati all'uscita dal campo, per chiave.

**Regole, in quest'ordine per campo; la prima che fallisce dà il messaggio:**

1. **Testo rifiutato.** Una chiave presente in `rateText`/`ptcText`/`hoursText` è un problema.
   - Messaggio di tariffa e PTC: `Format: <moneyFormatExample>`.
   - Messaggio delle ore: `Allowed: whole hours or .25, .5, .75`.
2. **Valore della bozza.**
   - Tariffa e PTC: `amountRuleError(value, currency, max)`, gemella di `amountError` del server, con lo stesso testo di errore e la stessa regola su ≥ 0, decimali della valuta (`currencyInfo(code, currencies).digits`) e massimo `99999999.99`. Un PTC vuoto o `null` non è un problema.
   - Ore: `isValidSoldHours`, solo per un valore maggiore di 0.
3. **Date dei task.** Per ogni task con almeno una data:
   - `periodError(start, end, { kind: 'day', label })` per l'ordine delle date;
   - poi `taskPeriodError` contro il periodo della bozza, che individua la data fuori periodo (`taskStart` o `taskEnd`) secondo il messaggio.
   - Un problema di ordine va su `taskEnd`.
4. **Periodo.** `periodError(startDate, endDate, { kind: 'month' })` conta solo se il periodo della bozza è diverso da `basePeriod`: un periodo invalido già salvato resta tollerato, come per il server. Un problema di ordine va su `periodEnd`.

`cgIssuesSummary(count)` → `null` per 0, altrimenti `1 field to fix` / `<n> fields to fix`.

Il modulo importa `js/lib/money.js`, `js/lib/dates.js` e `js/lib/cfg-parse.js` con i loro `?v=` correnti, e ha il bridge `window.cgDraftIssues` / `window.cgIssuesSummary`.

## 3. La pagina (`js/pages/costgrid.js`, `costgrid.html`)

- **Mappe dei testi.**
  - `rateInvalid` e `ptcInvalid` restano come sono.
  - Si aggiunge `hoursInvalid`, per chiave `<taskId>:<roleCode>`.
  - `onHoursBlur` usa lo stesso schema delle altre due celle:
    - un testo valido entra nella bozza;
    - un testo non valido resta nella cella e in `hoursInvalid`, e la bozza non cambia (niente `showInfo`, niente cancellazione);
    - un testo vuoto vale 0.
  - `pruneInvalid` e l'azzeramento all'apertura di una versione coprono anche `hoursInvalid`.
- **`issues`** è un computed: `window.cgDraftIssues(draft, ctx)`, con `basePeriod` letto dalla base salvata.
  - `issueByKey` è una mappa per chiave.
  - Ogni campo legge da lì il suo segno: contorno rosso (`is-invalid`) più la nota sotto la cella di tariffa (`cg-rate-note`) e il tooltip `title` per PTC e ore. Per le date, un `.cg-ctl-error` sotto il picker.
  - Ogni campo porta `data-issue-key`.
- **Blocco del Save.** Il watcher su `rateInvalid`/`ptcInvalid` di oggi è sostituito da un watcher su `issues`, che chiama `cgSetSaveBlock(window.cgIssuesSummary(issues.length))`.
  - `cgSetSaveBlock`, `cgSaveVersion`, `cgNeedsSaveFirst` e `cgConfirmSaveFirst` (`js/costgrid.js`) restano invariati.
  - `invalidCellsMessage` (`js/lib/cg-rates.js`) non ha più chiamanti e si toglie.
- **Accanto a Save.** Con un blocco attivo lo stato mostra "Not saved: <n> fields to fix" e un pulsante **Go to first**, sulla stessa riga del pulsante Reload di oggi. Go to first:
  1. apre la card Offer details se il primo problema è `periodStart`/`periodEnd` e la card è chiusa;
  2. dopo il `$nextTick`, cerca `[data-issue-key="<key>"]`, lo porta in vista (`scrollIntoView({ block: 'center' })`) e mette il focus sul suo primo elemento focusabile.
- **Quando compaiono i segni.** Il testo digitato si segna all'uscita dal campo. Un valore della bozza si segna appena la bozza cambia: è un computed. Il banner dei task fuori periodo resta, e quei task sono anche nel conteggio.
- **Rifiuti del server.** Stage, cambio valuta, struttura, versione bloccata, `STALE`, rete e permessi restano nel testo accanto a Save, invariati.

## 4. Cache-busting e documenti

- Ogni file versionato toccato porta i suoi `?v=` aggiornati in tutto il repo. `js/lib/cg-validation.js` nasce `?v=1`, caricato da `costgrid.html` come modulo prima di `js/pages/costgrid.js`.
- `docs/pages/costgrid.md`, `docs/js/lib.md`, `handbook/restricted/TEST_CASES.md` (CG-105, CG-108, CG-121 e un caso nuovo per il riepilogo), `handbook/public/manual.md`, `docs/prd/pipeline.md` §4.

## Criteri di accettazione

1. **Funzione pura** — `js/lib/cg-validation.test.js` copre ogni regola con un caso valido e uno non valido:
   - testo rifiutato di tariffa, PTC e ore;
   - valore della bozza di tariffa, PTC e ore;
   - data di task fuori periodo e date invertite;
   - periodo invertito cambiato, e lo stesso periodo invertito già salvato (tollerato);
   - più l'ordine e le chiavi.
2. **Parità col server** — un test confronta `amountRuleError` con `amountError` di `api/src/lib/money-rules.js` su una tabella di valori e valute (decimali, negativi, massimo, non numeri).
3. **Ore** — un test sulla pagina: un'ora non valida all'uscita resta nella cella, la bozza non cambia, nessun `showInfo`.
4. **Save bloccato** — un test: con due problemi `cgSaveVersion` non invia, lo stato dice `2 fields to fix`; con zero problemi salva.
5. **Go to first** — un test: con il primo problema sul periodo e la card chiusa, la card si apre e il focus va sul campo.
6. **Suite** — `npm test` passa.
7. **Verifica manuale** — Nel browser:
   - un PTC `12,5` su una versione portata a JPY è segnato subito, e il Save dice `1 field to fix`;
   - un'ora `2.3` resta nella cella, segnata;
   - Go to first, con la card Offer details chiusa e un periodo invertito, apre la card e porta al campo.

## Scope escluso

- Un riferimento al campo nei rifiuti del server (opzione B del Brief).
- La stessa modifica in `project-config.html`.
- Gli errori non legati a un campo: `STALE` con Reload, rete, permessi, versione bloccata, stage, cambio valuta.
- Nuove regole sui nomi di proposta, fase o task.
- L'override di tariffa per task: l'editor non ha il campo, e il server lo controlla solo per un task senza `hours`.

## Decisioni aperte

1. **Le ore non valide diventano un segno sulla cella.** Alternativa scartata: il modal che cancella la cella. Perché: il valore digitato non si perde ed è lo stesso idioma di tariffa e PTC; confermato dall'utente.
2. **I segni compaiono all'uscita dal campo e il Save ricontrolla tutta la bozza.** Alternativa scartata: segni solo al Save. Perché: coerente con le celle di tariffa e PTC di oggi; confermato dall'utente.
3. **Il blocco di tariffa e PTC confluisce nel riepilogo.** Alternativa scartata: due testi accanto a Save. Perché: un solo meccanismo e un solo testo; confermato dall'utente.
4. **Il periodo invalido già salvato resta tollerato; i task fuori periodo contano sempre.** Alternativa scartata: bloccare anche il periodo pregresso. Perché: come il server; confermato dall'utente.
5. **Un modulo puro che elenca i problemi della bozza.** Alternativa scartata: mappe di errore per tipo di campo e un controllo separato al Save. Perché: una sola fonte per segni, conteggio e blocco, testabile da sola.
6. **La regola degli importi è una gemella di `amountError`, pinnata da un test di parità.** Alternativa scartata: controllare solo il testo digitato con `readMoneyInput`. Perché: un valore già nella bozza può diventare invalido con un cambio di valuta senza che nessuno lo digiti.
7. **L'override di tariffa per task resta fuori.** Alternativa scartata: controllarlo come le tariffe. Perché: l'editor non ha il campo e manda sempre `hours`, quindi il server non lo controlla.

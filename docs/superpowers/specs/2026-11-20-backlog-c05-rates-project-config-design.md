# Backlog, ciclo 5: coerenza delle tariffe e difetti di project-config — design spec

**Date:** 2026-11-20
**Brief started:** 2026-11-20 21:20
**Brief:** `docs/superpowers/briefs/2026-11-10-backlog-c05-generate-project-and-editor-saves-brief.md`
**Scenario:** 3 (audit-fix, righe di `docs/BACKLOG.md`)
**Classe di rischio:** high-risk (money e valute: input di tariffe e PTC; solo frontend, nessuna route o migrazione)
**Security surface:** no

La cella della tariffa e del PTC della cost grid legge il testo solo all'uscita dal campo. L'export XLS dice "custom" quando lo dice l'editor. La conferma di refresh del cambio descrive ciò che succede davvero. In project-config l'avviso di split conta solo i task correggibili, la sezione scelta con un clic resta attiva e il bilancio del phasing dice che confronta con il totale fatturabile. Le date degli actual si leggono come giorni di calendario locali.

## 1. Fatti verificati

- `rateIsCustom` ha già una fonte unica: la colonna `task_roles.rate_is_custom`, letta da `cgLoadStructureFromApi` (`js/api-sync.js`) e salvata dal Save della versione. L'export XLS del foglio Rate Card (`js/costgrid.js`, `allRoles.find(gr => gr.code === r.roleCode)?.rate`) la ignora e confronta `r.rate` con la tariffa EUR del registro.
- La cella della tariffa (`onRateInput`, `js/pages/costgrid.js`) e quella del PTC (`onPtcInput`) leggono il testo con `readMoneyInput` a ogni battitura e scrivono nella bozza; all'uscita con testo invalido ripristinano il valore al focus (`onRateBlur`, `onPtcBlur`).
- project-config conferma phasing, PTC e tariffa all'uscita dal campo (`onPhasingBlur`, `onPtcBlur`, la tariffa con `rateInvalid`) e rifiuta il Save con "Some hourly rates are not valid amounts" finché resta un testo invalido.
- Dopo `refreshRate` l'editor ricalcola solo i ruoli senza tariffa salvata (`cgSyncRoleRatesToBaseline(false, true)`); il reset (`resetRoleRate`) è offerto solo ai ruoli Custom. Il testo di `confirmRefreshRate` (`js/pages/pipeline.js`) promette "a rate reset uses the new rate".
- Sul DB principale `task_roles` ha 0 righe su 86 con `rate_override` NULL e 0 ruoli con tariffe o `rate_is_custom` discordanti dentro una versione (query del 2026-11-20).
- `splitWarning` e il pallino dei Tasks (`js/pages/project-config.js`) contano ogni task con mesi e split invalido; `spreadAllTasks` agisce solo su task di più mesi non completati; `splitReadOnly` rende lo split di sola lettura per un task di un mese o completato.
- `scrollToSection` imposta `activeSection` e lancia uno scroll morbido; l'IntersectionObserver di `observeSections` lo sovrascrive durante lo scroll.
- `distributedBudget`/`distributedHours` sommano solo i task fatturabili; Totals e il footer della tabella sommano tutti i task.
- Le date degli actual si leggono in un solo punto, `refreshTimesheetDataFromApi` (`js/api-sync.js`, `new Date(r.date)`), da cui leggono reporting e Program Dashboard.

## 2. Cost grid

### 2.1 Conferma all'uscita dal campo (B-201, B-218)

Tariffa del ruolo e PTC del task, in `js/pages/costgrid.js` e `costgrid.html`:
- `input` salva solo il testo grezzo; nessun parsing, nessuna nota, nessuna scrittura nella bozza.
- All'uscita, il testo si legge con `readMoneyInput`:
  - **valido**: il valore va nella bozza; per la tariffa `rateIsCustom` si ricalcola contro la baseline presa al focus; il campo si riformatta;
  - **invalido**: il campo resta segnato con il suo testo e la nota "Format: …"; la bozza non cambia; il segno resta finché il campo non riceve un testo valido o vuoto;
  - **vuoto**: la tariffa torna alla baseline (`resetRoleRate`, come oggi); il PTC vale 0.
- Il segno di invalido è per cella (ruolo o task), non uno solo per pagina, così più celle invalide restano visibili.
- Il Save della versione è rifiutato finché esiste una cella invalida, con il messaggio di project-config: "Some hourly rates are not valid amounts" per le tariffe, l'analogo per i PTC.
- I totali di colonna e il fee si aggiornano all'uscita dal campo.

La logica di stato della cella (testo grezzo → esito valido/invalido/vuoto) va in una funzione pura di `js/lib/` per i test.

### 2.2 Export XLS, foglio Rate Card (B-228)

In `js/costgrid.js`:
- "Override" legge `r.rateIsCustom`.
- "Default Rate" è la baseline nella valuta della versione, calcolata con `resolveRoleRate` come per il link "reset"; non la tariffa EUR del registro.

### 2.3 Testo della conferma di refresh del cambio (B-227)

In `js/pages/pipeline.js`, `confirmRefreshRate`: le tariffe già salvate della versione restano; la nuova tariffa vale per i ruoli aggiunti dopo, per un cambio di rate card e per il reset di un ruolo Custom. Nessun cambio di comportamento.

## 3. project-config

In `js/pages/project-config.js` e `project-config.html`:
- **B-240.** Un solo predicato, "split correggibile e invalido" (più di un mese, non completato, split non valido), usato da `splitWarning`, dal pallino dei Tasks e da `spreadAllTasks`.
- **B-241.** Dopo `scrollToSection`, l'IntersectionObserver non cambia `activeSection` fino a `scrollend`, o a un timeout dove `scrollend` manca.
- **B-244.** La riga di bilancio del phasing e i messaggi del pallino nominano il totale fatturabile ("… of … billable · balanced", "… does not add up to the billable budget/hours"). Totals e footer restano su tutti i task.

## 4. Date degli actual (B-083)

`refreshTimesheetDataFromApi` legge `YYYY-MM-DD` come mezzanotte locale tramite una funzione pura in `js/lib/`; un valore non in quel formato resta letto come oggi.

## 5. Righe chiuse senza codice

In `docs/BACKLOG.md`, `State` closed e il comando in `Verified how`:
- B-163, B-232, B-233, B-234: Generate e Add tasks sono una richiesta sola (`_generateProject`, `_addTasksToProject`).
- B-238: `js/lib/project-push-result.js` non esiste.
- B-225: niente autosave sovrapposti né `onServerRate`/`onPatched`; resta `_cgCurrencyChangePending`.
- B-220: il viewer non ha Save; la scrittura su blur resta nella sua bozza.
- B-230: irraggiungibile, 0 righe con `rate_override` NULL o discordanti sul DB principale.
- B-202: funziona; nessun percorso di riordino o inserimento in mezzo.

## 6. Cache-busting e documentazione

- Ogni `js/*.js`, `js/lib/*.js` o `css/*.css` toccato porta i suoi `?v=N` aggiornati in tutto il repo.
- `docs/pages/costgrid.md`, `docs/pages/project-config.md`, `docs/js/lib.md` per le nuove funzioni pure, `handbook/restricted/TEST_CASES.md` se un caso descrive la cella della tariffa.

## Criteri di accettazione

1. **Righe chiuse** — Le nove righe della §5 hanno `State` closed e un comando in `Verified how`.
2. **Cella di tariffa e PTC** — Un test vitest sulla funzione di stato della cella: testo valido, invalido e vuoto, per tariffa e PTC, e nessuna scrittura su testo intermedio.
3. **Save con cella invalida** — Un test vitest che il Save della versione è rifiutato con una cella invalida.
4. **Export XLS** — Un test vitest che l'export legge `rateIsCustom` e scrive la baseline nella valuta della versione.
5. **Split di project-config** — Un test vitest sul predicato di split usato dai tre punti di project-config.
6. **Date degli actual** — Un test vitest sul parsing locale delle date in due fusi (`TZ`).
7. **Suite** — `npm test` passa.
8. **Verifica manuale** — Nel browser: nella cost grid, digitare `1.` e poi `1.234` non mostra "Format"; un testo invalido all'uscita resta segnato e blocca il Save; in project-config un clic su Tags evidenzia Tags anche a fine scroll.

## Scope escluso

- Le regole di periodo (ciclo 3).
- L'overlay di salvataggio (ciclo 6).
- La riattivazione dell'autosave (`CG_AUTOSAVE_ENABLED`).
- Il riallineamento automatico delle tariffe dopo un refresh del cambio.
- La scrittura diretta `Api.costGrids.versions.refreshRate` (contratto di salvataggio).

## Decisioni aperte

1. **Conferma all'uscita dal campo per tariffa e PTC.** Alternativa scartata: parsing per battitura più tollerante. Perché: elimina insieme il lampeggio della nota e la perdita del valore, ed è l'idioma già usato in project-config; confermato dall'utente.
2. **Un testo invalido all'uscita resta segnato e non ripristina il valore al focus.** Alternativa scartata: il ripristino della decisione 5 di currency-f1. Perché: confermato dall'utente.
3. **Il Save della cost grid è rifiutato con una cella invalida.** Alternativa scartata: salvare il valore precedente. Perché: coerenza con project-config; confermato dall'utente.
4. **"Default Rate" dell'export è la baseline nella valuta della versione.** Alternativa scartata: lasciare la tariffa EUR del registro. Perché: le due colonne devono essere nella stessa valuta e coincidere con l'editor.
5. **B-227 si chiude con il solo testo.** Alternativa scartata: un reset "Outdated" sui ruoli non Custom, o il riallineamento automatico. Perché: una versione salvata tiene le sue tariffe a prescindere dallo stato; confermato dall'utente.
6. **B-202 e B-230 si chiudono senza codice.** Alternativa scartata: indicizzare il testo invalido per risorsa e ricalcolare `hasOverride` su tutte le righe. Perché: nessun percorso li raggiunge oggi; confermato dall'utente per B-202.
7. **B-083 si corregge nel parsing, non nei confronti.** Alternativa scartata: confrontare stringhe `YYYY-MM-DD` in `portfolio-calc.js`. Perché: un solo punto di lettura copre reporting e Program Dashboard.

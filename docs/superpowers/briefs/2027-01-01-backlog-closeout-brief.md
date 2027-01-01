# Brief — chiusura della riverifica del backlog, senza codice

**Tipo:** scenario 3 (audit-fix), no-code. Raggruppamento confermato dall'utente il 2027-01-01.
**Brief started:** 2027-01-01 19:29
**Origine:** `docs/superpowers/audits/2027-01-01-backlog-reverification-audit.md`, finding F1, F2, F3, F4, F6, F7 e le note solo documentali della sezione "Out of scope / roadmap notes" (B-057, B-058, B-059, B-336, B-362, B-382, B-454, B-475, B-544). F5 (le 30 decisioni) è fuori da questo ciclo: va a `/brainstorming` una decisione alla volta, a partire da B-319/B-320 e B-024.
**Sostituisce:** `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md` e i brief dei cicli 4, 6–14 dello stesso giorno, come indice dei cicli.

## Problema

`docs/BACKLOG.md` dichiara 352 righe `open`, ma lo stato di una riga vale quanto il suo `Verified how`, e la riverifica del 2027-01-01 ha trovato:
- 14 righe già risolte;
- 91 comandi che non funzionano più come scritti;
- 6 duplicati;
- 13 righe con la gravità sbagliata;
- un indice di cicli che non copre 128 righe aperte.

Finché il tracker resta così, ogni ciclo successivo parte da dati falsi. Sei documenti vivi e tre righe del tracker stesso descrivono inoltre come vera una cosa che non lo è più.

## Comportamento attuale

L'appendice del report dà, per ogni riga aperta, l'esito, la priorità e l'evidenza a `eed7c68a`. In sintesi:
- **Chiuse o obsolete secondo l'audit (F1):** B-060, B-061, B-123, B-251, B-275, B-389, B-391, B-433, B-563, B-573 (chiuse); B-120, B-224, B-349, B-353 (obsolete). Per B-251, B-433, B-573 e B-120 l'evidenza è un'assenza al grep, quindi indizio e non prova.
- **Da portare a P1 (F2):** B-024, B-270, B-303, B-367, B-384, B-444, B-489, B-490, B-496, B-505, B-510, B-556, B-560.
- **Comando rotto (F3):** le righe segnate `CMD` nell'appendice, con la collocazione attuale del costrutto.
- **Duplicati (F4):** B-064 → B-056, B-144 → B-030, B-291 → B-304, B-316 → B-082, B-356 → B-355, B-577 → B-582.
- **Proposte di scarto (F6):** B-021, B-026, B-027, B-028, B-032, B-055, B-079, B-119, B-126, B-206, B-467, B-469.
- **Indice (F7):** la tabella dei gruppi del report (S1, S2, N1, N2, A1, P1, U1–U7, H1–H2), in cui ogni riga sopravvissuta sta in un solo gruppo.
- **Documenti:**
  - `docs/BACKLOG.md`: il comando di "Triage coverage" contiene un `\n` letterale e seleziona solo ottobre (B-057, B-058); la regola 2 contiene una frase tolta altrove (B-059).
  - `docs/pages/config.md`: titolo su un modal che non esiste più (B-336).
  - PRD §9: ancora intitolato "Settings" (B-362).
  - `docs/pages/team.md`: conteggi scritti nel testo (B-382).
  - Citazioni nude di `TEST_CASES.md` (B-454).
  - `handbook/public/manual.md`: dice che i viewer non possono caricare gli actuals (B-475).
  - `docs/api/lib.md`: cita ancora il `PUT` di struttura, che è stato rimosso (B-544).

## Comportamento atteso

- **Righe risolte:** ogni riga di F1 passa a `closed <data>` con in `Verified how` il comando eseguito nella sessione del ciclo e il suo esito. Le quattro con evidenza debole si chiudono solo se un controllo positivo (una lettura del costrutto o un test mirato) conferma l'esito; altrimenti restano `open` con la collocazione aggiornata.
- **Priorità:** le 13 righe di F2 dichiarano la priorità P1 nel modo che `docs/BACKLOG.md` adotterà per le priorità (vedi Decisioni aperte).
- **Comandi:** ogni riga di F3 ha in `Verified how` un comando che gira sul codice di oggi, con la data del ciclo.
- **Duplicati:** ogni duplicato di F4 è unito alla riga che resta, che ne riporta il contenuto utile. L'ID del duplicato non si riusa (regola 4 del file).
- **Scarti:** ogni riga di F6 riceve una decisione dell'utente, presa nel ciclo: chiusa come "dropped" con il motivo, oppure lasciata aperta.
- **Righe riconfermate aperte:** ricevono la data del ciclo in `Verified how`.
- **Nuovo indice:** un file in `docs/superpowers/briefs/` elenca i gruppi con le loro righe e l'ordine concordato:
  1. S1 e S2;
  2. la decisione su B-319/B-320, poi N1, N2, A1, P1;
  3. U1–U7 e H1–H2.

  L'indice di novembre rimanda al nuovo; i brief di novembre dei cicli 4, 6–14 sono dichiarati superati.
- **Documenti:** le frasi false delle righe documentali sono corrette o tolte (le regole di `CLAUDE.md` "Writing documentation"), e le loro righe chiuse con il comando che lo prova. B-475 corregge il manuale solo dopo aver verificato nel codice chi può usare l'upload.

## Vincoli

- **Solo testo:** si toccano `docs/BACKLOG.md`, l'indice dei cicli, i documenti elencati e `handbook/public/manual.md`. Nessun file di codice, nessuna migrazione, nessun riavvio.
- **Nessuna riga chiusa sulla sola parola del report:** ogni chiusura riesegue il comando nella sessione del ciclo (regola 3 di `docs/BACKLOG.md`).
- **Evidenza:** l'appendice del report è il punto di partenza, non l'evidenza finale: la riga di `docs/BACKLOG.md` cita ciò che il ciclo ha eseguito.
- **Citazioni di percorsi:** nel formato della regola 1 di `docs/BACKLOG.md`; `scripts/doc-paths-guard.test.js` le controlla.
- **Lingua:** il testo del manuale utente è in inglese.
- **Classificazione:** la classifica il meccanismo di `/finish-cycle` (`scripts/classify-cycle.mjs`); un handbook document è no-code.
- **Security surface:** no.

## Criteri di accettazione

1. **Nessuna riga falsa:** ogni riga di F1 è `closed` con un comando eseguito nel ciclo, oppure `open` con il motivo per cui la chiusura non è stata confermata.
2. **Comandi vivi:** nessuna riga `open` ha un `Verified how` che cita una posizione inesistente a HEAD. Controllo: per ogni riga, il file citato esiste e il pattern citato compare.
3. **Duplicati uniti:** i sei ID di F4 non compaiono più come righe `open`.
4. **Scarti decisi:** ogni riga di F6 porta la decisione dell'utente.
5. **Priorità visibili:** le 13 righe P1 sono riconoscibili come tali nel file.
6. **Indice nuovo:** ogni riga `open` di `docs/BACKLOG.md` compare in esattamente un gruppo del nuovo indice, oppure nell'elenco delle decisioni.
7. **Documenti corretti:** le frasi di B-057, B-058, B-059, B-336, B-362, B-382, B-454, B-475 e B-544 non sono più false, e le righe sono chiuse.
8. **Guard:** `scripts/doc-paths-guard.test.js`, `scripts/handbook-guard.test.js` e `scripts/decision-ledger-guard.test.js` passano.

## Scope escluso esplicitamente

- **Codice:** qualsiasi correzione di codice, comprese le righe P1. Le righe aperte vanno ai gruppi del nuovo indice.
- **Decisioni di F5:** una alla volta in `/brainstorming`.
- **Brief dei gruppi:** i brief di S1, S2 e degli altri gruppi si scrivono dopo questo ciclo, dal nuovo indice.
- **Triage dei report precedenti al 2026-10-01:** è la lacuna dichiarata in "Triage coverage".
- **Verifiche da browser, database o screen reader:** le righe `UNVERIFIABLE` restano `open` con `unverified — <cosa serve>`.

## Decisioni aperte per `/brainstorming`

- **Come rendere visibile la priorità in `docs/BACKLOG.md`:** una colonna nuova (tocca ogni riga e il parser di chi legge la tabella), un prefisso nel `What`, oppure solo l'appartenenza a un gruppo del nuovo indice.
- **Forma del nuovo indice:** un file unico con tabella gruppi → righe, oppure un file per gruppo come a novembre.
- **Comando di "Triage coverage" (B-057/B-058):** correggerlo, o sostituirlo con una frase che non dipenda dal mese.

## Guardia sui finding nuovi

Un difetto nuovo scoperto durante il `/brainstorming` o l'esecuzione di questo ciclo non va corretto qui: va isolato e proposto come Brief a sé, oppure come riga nuova di `docs/BACKLOG.md` (PROCESS.md, Scenario 3). Vale anche per le righe riverificate che si rivelassero diverse da come le descrive il report: si aggiorna la riga, non si corregge il codice.

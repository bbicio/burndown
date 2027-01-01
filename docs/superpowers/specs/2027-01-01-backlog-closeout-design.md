# Chiusura della riverifica del backlog — design spec

**Date:** 2027-01-01
**Brief started:** 2027-01-01 19:29
**Brief:** `docs/superpowers/briefs/2027-01-01-backlog-closeout-brief.md`
**Audit:** `docs/superpowers/audits/2027-01-01-backlog-reverification-audit.md`
**Scenario:** 3 (audit-fix), no-code
**Security surface:** no

## 1. Fatti verificati (2027-01-01, su `main` a `5ed4ffce`)

- La tabella `Items` di `docs/BACKLOG.md` ha le colonne `ID | Origin | What | Where | State | Verified how`, 583 righe, 352 `open`. Nessuno script legge la tabella per colonne: `scripts/doc-paths-guard.test.js` ne legge i percorsi, e `/finish-cycle` Gate 5 step 2b scrive le righe rimandando all'intestazione del file ("Read that file's own header for what a row must contain").
- L'appendice dell'audit dà, per ogni riga aperta, l'esito, la priorità e l'evidenza a `eed7c68a`. Tra `eed7c68a` e `5ed4ffce` sono cambiati solo l'audit e il brief, nessun file citato dalle righe.
- L'indice di novembre, `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md`, elenca i cicli 0–14 per brief e ordine; non contiene le righe nate dopo il 2026-11-10.

## 2. Design

### 2.1 Forma del tracker

- `docs/BACKLOG.md` guadagna la colonna `Group` tra `State` e `Verified how`:

  ```
  ID | Origin | What | Where | State | Group | Verified how
  ```

  I valori ammessi:
  - il codice di un gruppo dell'indice (S1, S2, N1, N2, A1, P1, U1–U7, H1, H2);
  - `D`, per una decisione da portare a `/brainstorming`;
  - `—`, per una riga chiusa o non ancora assegnata.
- L'intestazione ("How to read a row") dice che cosa contiene `Group`: una riga nuova nasce con `—` finché non è assegnata a un gruppo, e la priorità di una riga è quella del suo gruppo, definita nell'indice.
- "Triage coverage" perde il comando (B-057, B-058) e diventa una frase: i report dal 2026-10-01 sono triagiati, da allora Gate 5 step 2b scrive ogni follow-up accettato, e i report precedenti restano la lacuna dichiarata.
- La regola 2 perde la frase sul "real top-level directory" (B-059).
- `/finish-cycle` non cambia.

### 2.2 Indice dei gruppi

- Un file nuovo, `docs/superpowers/briefs/2027-01-01-backlog-groups-index.md`, con una tabella: codice, nome, priorità, tema in una riga, posizione nell'ordine, brief (vuoto finché non esiste).
- L'ordine:
  1. S1 e S2;
  2. la decisione su B-319/B-320;
  3. N1, N2, A1, P1;
  4. U1–U7 e H1–H2.

  Il gruppo D non ha posizione: le sue voci vanno a `/brainstorming` una alla volta, con B-024, B-496 e B-319/B-320 in testa.
- L'indice riporta il comando che elenca le righe di un gruppo (un grep sulla colonna `Group`) e rimanda al ciclo privacy del Team assistant, accanto a S1.
- Le righe di un gruppo non sono elencate nell'indice: vivono solo nella colonna `Group`.
- L'indice di novembre guadagna in testa una riga che rimanda al nuovo. I brief dei cicli 4 e 6–14 non si modificano: il nuovo indice li dichiara superati.

### 2.3 Operazioni sulle righe

Una riscrittura con script usa e getta, tenuto nel gitignored `.superpowers/` e mai committato, più la parte di giudizio fatta a mano.

**Via script:**
- ogni riga riceve `Group`: `—` se `closed`, altrimenti il gruppo della tabella dell'audit, oppure `D` se l'esito dell'audit è "decide";
- le righe riconfermate aperte (279) e quelle non verificabili (29) ricevono in `Verified how` l'evidenza del 2027-01-01 (file, riga, pattern) seguita da `re-verified 2027-01-01`. Per le non verificabili resta `unverified — <cosa serve>`, aggiornato. Le 30 decisioni ricevono l'evidenza allo stesso modo;
- i percorsi sono scritti secondo la regola 1 del file.

**A mano, rieseguendo il comando nella sessione del ciclo:**
- **Chiusure:** le 10 chiuse e le 4 obsolete di F1 passano a `closed 2027-01-01`, con il comando e il suo esito. Le 4 con evidenza debole (B-251, B-433, B-573, B-120) si chiudono solo dopo una lettura del costrutto che conferma l'esito; altrimenti restano `open` con la posizione aggiornata.
- **Duplicati (F4):** la riga che resta assorbe in una clausola quello che il duplicato aggiungeva. Il duplicato passa a `closed 2027-01-01` con `merged into B-xxx`; il suo ID resta riservato (regola 4).
- **Scarti (F6):** le 12 righe scelte dall'utente (B-021, B-026, B-027, B-028, B-032, B-055, B-079, B-119, B-126, B-206, B-467, B-469) passano a `closed 2027-01-01` con `dropped — <motivo in una frase>`.

### 2.4 Documenti

Per ogni riga documentale si corregge o si toglie la frase falsa (le regole di `CLAUDE.md` "Writing documentation"), poi la riga si chiude con il grep che lo prova:
- **B-057, B-058, B-059:** `docs/BACKLOG.md`, come in 2.1.
- **B-336:** il titolo "Rate-update confirmation modal (2026-09)" di `docs/pages/config.md` e la sezione che descrive come attuale un modal che la pagina non ha più.
- **B-362:** il titolo di PRD §9 in `docs/prd/notifications.md`, e i punti che lo citano: l'indice di `PRD.md` e la tabella di instradamento di `.claude/skills/sync-docs/SKILL.md`.
- **B-382:** i conteggi scritti nel testo di `docs/pages/team.md`.
- **B-454:** le citazioni nude di `TEST_CASES.md` in `docs/pages/{config,costgrid,planning,profile,project-config}.md` e `docs/api/profile-engine.md`, che diventano `handbook/restricted/TEST_CASES.md`.
- **B-475:** la frase di `handbook/public/manual.md` sui viewer e l'upload. Prima si legge nel codice chi può usare Load Actuals, Load XLS e `POST /api/timesheets/upload`; poi la frase dice quello che il codice fa.
- **B-544:** le frasi di `docs/api/lib.md` che citano ancora il `PUT` di struttura.

### 2.5 Verifica

- Uno script di controllo, usa e getta, lanciato nel ciclo. Per ogni riga `open` controlla che:
  - `Group` sia un valore ammesso;
  - il primo file citato in `Verified how` esista;
  - il primo pattern fra backtick dopo quel file compaia nel file.
- Le guardie: `scripts/doc-paths-guard.test.js`, `scripts/handbook-guard.test.js`, `scripts/decision-ledger-guard.test.js`, `scripts/claude-md-guard.test.js`, e `npx vitest run scripts/ js/lib/test-cases-parse.test.js`.
- Nessuno stack, nessun riavvio, nessuna migrazione.

### 2.6 Commit

1. Intestazione e colonna, con i valori di `Group` e le riconferme.
2. Chiusure, duplicati e scarti.
3. Documenti.
4. Nuovo indice e rimando da quello di novembre.

## 3. Scope escluso

- Qualsiasi correzione di codice, comprese le righe P1.
- Le 30 decisioni: qui ricevono solo `Group` = `D`.
- I brief dei gruppi: si scrivono dopo, uno alla volta, dal nuovo indice.
- Il triage dei report precedenti al 2026-10-01.
- Verifiche da browser, database o screen reader.
- Una guardia permanente sulla colonna `Group` o sui comandi di `Verified how`.

## Criteri di accettazione

1. **Colonna Group** — ogni riga della tabella `Items` ha sette celle; ogni riga `closed` ha `Group` = `—`; ogni riga `open` ha un codice dell'indice oppure `D`.
2. **Chiusure** — le 14 righe di F1 sono `closed 2027-01-01` con un comando eseguito nel ciclo, oppure `open` con il motivo per cui la chiusura non è stata confermata.
3. **Duplicati** — B-064, B-144, B-291, B-316, B-356, B-577 sono `closed` con `merged into` la riga che resta.
4. **Scarti** — le 12 righe di F6 sono `closed` con `dropped —` e un motivo.
5. **Comandi vivi** — lo script di controllo non trova nessuna riga `open` con un file mancante o un pattern assente.
6. **Intestazione** — "How to read a row" descrive `Group`; "Triage coverage" non contiene più un comando; la regola 2 non contiene "real top-level directory".
7. **Indice** — `docs/superpowers/briefs/2027-01-01-backlog-groups-index.md` esiste, ha tutti i gruppi usati nella colonna `Group` e l'ordine di 2.2; l'indice di novembre rimanda a esso.
8. **Documenti** — le frasi di B-336, B-362, B-382, B-454, B-475, B-544 non sono più false e le righe sono chiuse; B-475 è corretto dopo la lettura del codice dell'upload.
9. **Guardie** — `npx vitest run scripts/ js/lib/test-cases-parse.test.js` passa.

## Decisioni aperte

1. **Colonna `Group` in `docs/BACKLOG.md`, con la priorità data dal gruppo.** Alternativa scartata: una colonna `Priority` in più, l'appartenenza solo nell'indice, o nessuna colonna. Perché: l'appartenenza vive in un solo posto, e una riga nuova riempie un solo campo (`—`).
2. **Un indice unico dei gruppi, senza liste di ID; i brief dei gruppi si scrivono quando tocca a loro.** Alternativa scartata: un brief per gruppo scritto subito, oppure l'indice dentro `docs/BACKLOG.md`. Perché: i brief di novembre sono invecchiati prima di essere eseguiti.
3. **"Triage coverage" diventa una frase.** Alternativa scartata: correggere il comando, oppure togliere la sezione. Perché: una frase non richiede manutenzione e conserva la lacuna dichiarata.
4. **Le 12 righe suggerite sono scartate tutte** (decisione dell'utente). Alternativa scartata: tenerle, oppure deciderle una per una. Perché: sono cosmetiche, di prestazioni a dimensioni che non si verificano, o nit di processo il cui report andrebbe riletto.
5. **Riscrittura con script usa e getta più giudizio a mano.** Alternativa scartata: tutto a mano. Perché: 352 righe trascritte a mano ripetono il difetto che l'audit ha trovato.
6. **Le righe "decide" hanno `Group` = `D` anche quando l'audit le aveva messe in un gruppo di correzione** (B-024 e B-496 in S1, B-319/B-320 in N1). Alternativa scartata: lasciarle nel gruppo. Perché: un ciclo non può eseguire una riga finché la decisione non è presa; l'indice le mette in testa alle decisioni.

# Chiusura della riverifica del backlog — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allineare `docs/BACKLOG.md` alla riverifica del 2027-01-01. Si aggiungono la colonna `Group`, le riconferme, le chiusure, i duplicati e gli scarti, si correggono i documenti falsi e si scrive il nuovo indice dei gruppi.

**Architecture:** Uno script usa e getta (gitignored, mai committato) legge l'appendice e la tabella dei gruppi dell'audit committato e riscrive la tabella `Items`. Chiusure, duplicati, scarti e documenti si fanno a mano, rieseguendo il comando nella sessione. Un secondo script usa e getta controlla il risultato.

**Tech Stack:** Markdown, Node (script usa e getta), vitest per le guardie.

**Spec:** `docs/superpowers/specs/2027-01-01-backlog-closeout-design.md`
**Branch:** `backlog-closeout`
**Risk class:** standard — tocca un file di processo (`.claude/skills/sync-docs/SKILL.md`, per B-362); nessuna categoria `high-risk`

**Indipendenza dei task:** non indipendenti. Tutti toccano `docs/BACKLOG.md`, e i task 2–4 partono dalla colonna `Group` del task 1.

## Global Constraints

- Nessun file di codice: solo `docs/`, `handbook/public/manual.md`, `PRD.md`, `.claude/skills/sync-docs/SKILL.md`, l'indice in `docs/superpowers/briefs/`.
- Nessuna riga chiusa sulla sola parola del report: il comando si riesegue nella sessione e si scrive in `Verified how` con il suo esito (regola 3 di `docs/BACKLOG.md`).
- Percorsi scritti secondo la regola 1 di `docs/BACKLOG.md`: path tra backtick, numero di riga fuori (`` `js/core.js` line 145 ``).
- Un ID non si riusa (regola 4 di `docs/BACKLOG.md`).
- Gli script usa e getta vivono in `.superpowers/backlog-closeout/`, che è gitignored; non si committano. Si scrivono con Write, mai con `node -e` né con un heredoc che contenga barre rovesciate.
- Nessun PowerShell `Set-Content` sui file (BOM). Nei test vitest si lancia da PowerShell con cwd `C:\…` (maiuscola).
- Il testo del manuale utente è in inglese.

## Review Focus

1. **Righe con `||` nel `What`:** l'inserimento della colonna deve ancorarsi alla cella `State`, non contare le pipe, o quelle righe perdono una cella. Pinnato dal controllo "sette celle" del task 1.
2. **Percorsi alla radice** (`test-api.js`, `master-pipelines.html`): sono invisibili a `scripts/doc-paths-guard.test.js` (regola 2). Il controllo del task 1 verifica anche quelli.
3. **Evidenza dell'audit che cita un file spostato** (codice passato da `*.html` a `js/pages/*.js`): l'evidenza è già quella a `eed7c68a`. Se il controllo trova un pattern assente, la riga si corregge a mano, non si salta.
4. **Righe chiuse nel ciclo:** prendono `Group` = `—`. Il controllo del task 1 rigira dopo i task 2 e 3.
5. **Una riga nuova scritta da `/finish-cycle` Gate 5 step 2b** dopo questo ciclo: l'intestazione deve dire che nasce con `Group` = `—`. Il task 1 lo scrive, e il criterio 6 lo verifica.

---

### Task 1: Colonna `Group`, intestazione e riconferme

**Files:**
- Create (gitignored): `.superpowers/backlog-closeout/apply.mjs`, `.superpowers/backlog-closeout/check.mjs`
- Modify: `docs/BACKLOG.md` (intestazione: "How to read a row", regola 2, "Triage coverage"; tabella `Items`)

**Docs:** `docs/BACKLOG.md` — è il documento che il task cambia.

**Interfaces:**
- Produces: la colonna `Group` tra `State` e `Verified how`, sette celle per riga; `check.mjs`, che stampa una riga per difetto ed esce con codice ≠ 0 se ne trova.

- [ ] **Step 1: scrivere `check.mjs`.** Per ogni riga della tabella `Items` controlla:
  - sette celle, con la cella `State` come ancora, come in `extract.mjs` dell'audit;
  - `closed` ⇒ `Group` = `—`;
  - `open` ⇒ `Group` ∈ {S1, S2, N1, N2, A1, P1, U1–U7, H1, H2, D};
  - per le righe `open`: ogni percorso tra backtick in `Verified how` esiste, e il primo token tra backtick dopo il primo percorso, se non è esso stesso un percorso, compare nel file (`includes`).- [ ] **Step 2: eseguire `node .superpowers/backlog-closeout/check.mjs`.** Expected: FAIL, sei celle per riga e nessun `Group`.
- [ ] **Step 3: scrivere ed eseguire `apply.mjs`.** Legge `docs/superpowers/audits/2027-01-01-backlog-reverification-audit.md` (appendice e tabella dei gruppi) e riscrive la tabella `Items`. Per ogni riga:
  - `Group`:
    - `closed` → `—`;
    - esito `DECIDE` → `D`;
    - nei gruppi "Merge" e "Suggested drops" dell'audit → il gruppo che la riga avrebbe altrimenti (il task 2 la chiude);
    - altrimenti il gruppo dell'audit.
  - `Verified how` per le righe `OPEN`, `UNVERIFIABLE`, `DECIDE`: l'evidenza dell'appendice con i percorsi avvolti in backtick, seguita da `, re-verified 2027-01-01`. Per `UNVERIFIABLE` il testo inizia con `unverified — `.
  - Le righe `CLOSED`/`OBSOLETE` dell'audit restano per ora `open` con l'evidenza: le chiude il task 2.
- [ ] **Step 4: intestazione a mano (Edit).**
  - "How to read a row" descrive `Group`: codice di un gruppo dell'indice, `D` per una decisione, `—` per una riga chiusa o non ancora assegnata; una riga nuova nasce con `—`; la priorità è quella del gruppo, definita in `docs/superpowers/briefs/2027-01-01-backlog-groups-index.md`.
  - La regola 2 perde la frase "the guard's `ROOTED` test requires a real top-level directory as the first path segment".
  - "Triage coverage" perde il blocco di codice e diventa la frase della spec §2.1.
  - L'intestazione della tabella diventa `| ID | Origin | What | Where | State | Group | Verified how |`.
- [ ] **Step 5: eseguire `check.mjs`.** Expected: solo difetti di pattern assente su righe da correggere a mano. Correggerle una per una nella riga (non nello script), poi rieseguire fino all'uscita 0.
- [ ] **Step 6: eseguire le guardie.** `npx vitest run scripts/doc-paths-guard.test.js scripts/claude-md-guard.test.js`. Expected: PASS.
- [ ] **Step 7: commit.**

```bash
git add docs/BACKLOG.md
git commit -m "docs(backlog): Group column, header rules and the 2027-01-01 reconfirmations"
```

### Task 2: Chiusure, duplicati e scarti

**Files:**
- Modify: `docs/BACKLOG.md`

**Docs:** `docs/BACKLOG.md` — è il documento che il task cambia.

**Interfaces:**
- Consumes: la colonna `Group` e `check.mjs` del task 1.

- [ ] **Step 1: chiusure (F1).** Per B-060, B-061, B-123, B-275, B-389, B-391, B-563 (chiuse) e B-224, B-349, B-353 (obsolete), rieseguire il comando dell'evidenza. Se l'esito conferma, la riga diventa `closed 2027-01-01` con `Group` `—` e, in `Verified how`, il comando e l'esito.
- [ ] **Step 2: le quattro deboli.** B-251, B-433, B-573, B-120: leggere il costrutto, cioè rispettivamente il parsing delle chiavi dei blocchi in `js/pages/portfolio.js`, il blocco `testMailFailures` di `test-api.js`, la regola del punteggio in `api/src/lib/team-ranking.js` e il test CTA di `js/lib/page-head-guard.test.js`. Chiudere solo se la lettura conferma; altrimenti lasciare `open` con la posizione aggiornata e il motivo.
- [ ] **Step 3: duplicati (F4).**
  - B-064 → B-056, B-144 → B-030, B-291 → B-304, B-316 → B-082, B-356 → B-355, B-577 → B-582.
  - La riga che resta assorbe in una clausola quello che il duplicato aggiungeva.
  - Il duplicato diventa `closed 2027-01-01`, `Group` `—`, con `merged into B-xxx` in `Verified how`.
- [ ] **Step 4: scarti (F6).**
  - B-021, B-026, B-027, B-028, B-032, B-055, B-079, B-119, B-126, B-206, B-467, B-469.
  - Diventano `closed 2027-01-01`, `Group` `—`, con `dropped — <motivo in una frase>`. Il motivo è la nota dell'audit: cosmetico, prestazioni a dimensioni non raggiunte, oppure nit di processo con report da rileggere.
- [ ] **Step 5: eseguire `check.mjs` e le guardie del task 1.** Expected: uscita 0 e PASS.
- [ ] **Step 6: commit.**

```bash
git add docs/BACKLOG.md
git commit -m "docs(backlog): close resolved rows, merge duplicates, drop the twelve agreed rows"
```

### Task 3: Documenti falsi

**Files:**
- Modify: `docs/BACKLOG.md`, `docs/pages/config.md`, `docs/prd/notifications.md`, `PRD.md`, `.claude/skills/sync-docs/SKILL.md`, `docs/pages/team.md`, `docs/pages/costgrid.md`, `docs/pages/planning.md`, `docs/pages/profile.md`, `docs/pages/project-config.md`, `docs/api/profile-engine.md`, `handbook/public/manual.md`, `docs/api/lib.md`

**Docs:** tutti i documenti elencati in **Files**: il task è la loro correzione.

**Interfaces:**
- Consumes: le intestazioni corrette dal task 1 (B-057, B-058, B-059).

- [ ] **Step 1: B-336.** `docs/pages/config.md`: togliere, o riscrivere come storia datata, la sezione "Rate-update confirmation modal (2026-09)", che descrive come attuali `#crRateConfirmModal` e `confirmUpdateCurrencyRate`. Prova: `grep -rn "crRateConfirmModal" master-currencies.html js/pages/master-currencies.js` non trova nulla.
- [ ] **Step 2: B-362.** PRD §9:
  - il titolo "Settings" di `docs/prd/notifications.md` diventa "Privacy Notice", il nome della pagina che lo ha sostituito;
  - stesso nome nella riga dell'indice di `PRD.md` (riga con "Settings, notifications, Team assistant") e nella tabella di instradamento di `.claude/skills/sync-docs/SKILL.md`;
  - il numero §9 resta (i numeri non si rinumerano).
- [ ] **Step 3: B-382.** `docs/pages/team.md`: riscrivere le due frasi con conteggi scritti nel testo ("The four fields", "the two strongest") senza numeri, oppure citando il test che li misura.
- [ ] **Step 4: B-454.** Nei sei file elencati, ogni citazione nuda di `` `TEST_CASES.md` `` diventa `` `handbook/restricted/TEST_CASES.md` ``. Prova: `grep -n "\`TEST_CASES.md\`" <file>` non trova nulla.
- [ ] **Step 5: B-475.** Leggere chi può caricare gli actuals:
  - `POST /api/timesheets/upload` in `api/src/routes/timesheets.js` (middleware e controllo di permesso);
  - Load Actuals e Load XLS in `js/pages/project-config.js`, `planning.html` e `js/pages/planning.js` (condizioni `v-if`/`disabled`).

  Poi la frase di `handbook/public/manual.md` che dice "viewers cannot" dice quello che il codice fa, in inglese.
- [ ] **Step 6: B-544.** `docs/api/lib.md`: le frasi che citano il `PUT` di struttura (rimosso) nominano il Save versionato (`PUT /api/cost-grids/:id/versions/:vId`).
- [ ] **Step 7: chiudere le righe documentali.** In `docs/BACKLOG.md`, B-057, B-058, B-059, B-336, B-362, B-382, B-454, B-475 e B-544 diventano `closed 2027-01-01`, `Group` `—`, con il grep che prova la correzione.
- [ ] **Step 8: eseguire check e guardie.** `node .superpowers/backlog-closeout/check.mjs`, poi `npx vitest run scripts/ js/lib/test-cases-parse.test.js`. Expected: uscita 0 e PASS.
- [ ] **Step 9: commit.**

```bash
git add docs handbook PRD.md .claude/skills/sync-docs/SKILL.md
git commit -m "docs: correct the documents the backlog re-verification found false"
```

### Task 4: Indice dei gruppi

**Files:**
- Create: `docs/superpowers/briefs/2027-01-01-backlog-groups-index.md`
- Modify: `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md` (una riga in testa)

**Docs:** i due indici in **Files**.

**Interfaces:**
- Consumes: i valori della colonna `Group` dopo i task 1–3.

- [ ] **Step 1: scrivere l'indice.**
  - Una tabella `Codice | Nome | Priorità | Tema | Ordine | Brief` con i gruppi S1, S2, N1, N2, A1, P1, U1–U7, H1, H2 e D, con nomi e temi della tabella dei gruppi dell'audit.
  - Priorità: S1 e S2 P1; N1 e N2 P2; A1 P2; P1 P3; U1–U7 e H1–H2 P4; D variabile.
  - Ordine come nella spec §2.2; D senza posizione, con B-024, B-496, B-319/B-320 in testa.
  - Brief vuoto.
  - Sotto la tabella:
    - il comando `grep -E '^\| B-[0-9]+ \|.*\| <codice> \| ' docs/BACKLOG.md`;
    - il rimando al ciclo privacy del Team assistant accanto a S1;
    - la frase che dichiara superati i brief `docs/superpowers/briefs/2026-11-10-backlog-c04…c14-*.md`.
- [ ] **Step 2: rimando da novembre.** In testa a `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md`, una riga che rimanda al nuovo indice e lo dichiara sostitutivo dal 2027-01-01.
- [ ] **Step 3: verifica.** Ogni valore di `Group` usato in `docs/BACKLOG.md`, tranne `—`, compare nella tabella dell'indice. Controllo: `grep -oE '\| (S[12]|N[12]|A1|P1|U[1-7]|H[12]|D) \| ' docs/BACKLOG.md | sort -u` confrontato con i codici dell'indice. Poi `npx vitest run scripts/doc-paths-guard.test.js scripts/decision-ledger-guard.test.js`. Expected: nessun codice mancante, PASS.
- [ ] **Step 4: commit.**

```bash
git add docs/superpowers/briefs/2027-01-01-backlog-groups-index.md docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md
git commit -m "docs(backlog): groups index replacing the 2026-11-10 cycle order"
```

## Decisioni aperte

1. **Esecuzione nativa.** Alternativa scartata: subagent-driven. Perché: i quattro task toccano lo stesso file e sono sequenziali, e il lavoro è trascrizione e verifica sotto uno script di controllo; un reviewer per task aggiungerebbe poco rispetto alla revisione finale.
2. **`check.mjs` verifica il primo token tra backtick dopo il primo percorso, non ogni token.** Alternativa scartata: controllare ogni token dell'evidenza. Perché: le evidenze mescolano pattern e prosa; il primo token è il pattern per costruzione dello script del task 1, il resto darebbe falsi difetti.
3. **Le righe "Merge" e "Suggested drops" prendono un gruppo nel task 1 e lo perdono nel task 2.** Alternativa scartata: dare loro subito `—`. Perché: il task 1 resta una trasformazione meccanica uguale per tutte le righe aperte, e la chiusura, con il suo comando, sta tutta nel task 2.
4. **Il titolo di PRD §9 diventa "Privacy Notice".** Alternativa scartata: "Settings and Privacy Notice". Perché: la pagina Settings non esiste più, e `privacy-notice.html` ne ha preso il posto.

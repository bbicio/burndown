# Handoff — Portfolio: Sold, Spent e Variance dalle ore vendute dei task: avvio dello sviluppo

**Scritto:** 2026-12-30, dopo Brief, Spec e Piano.
**Per:** la sessione che esegue il Piano (nativa) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief | `docs/superpowers/briefs/2026-12-30-portfolio-sold-from-tasks-brief.md` | `0b60da90` |
| Spec | `docs/superpowers/specs/2026-12-30-portfolio-sold-from-tasks-design.md` | `b6adb871` |
| Piano (3 task) | `docs/superpowers/plans/2026-12-30-portfolio-sold-from-tasks.md` | `581a6467` |

- Le decisioni sono tutte dell'utente o approvate in chat il 2026-12-30: le 8 decisioni della Spec e le 5 del Piano. **Non chiedere di nuovo:** si esegue.
- **Worktree già creato:**
  - `.claude/worktrees/portfolio-sold-from-tasks`, branch `portfolio-sold-from-tasks`, da `main` a `581a6467`;
  - `.env` già copiato;
  - `npm ci` non ancora fatto;
  - nessun codice scritto;
  - nessuno stack di branch acceso.
- `main` locale è avanti di 3 commit più questo handoff, non pushati: li porta su `origin` il merge di `/finish-cycle`.
- **Il ciclo Smartsheet C2 (tab Gantt) riprende dopo questo ciclo**, per scelta dell'utente.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** nativa (`superpowers:executing-plans`): tre task fortemente sequenziali sugli stessi moduli, nessuna migrazione, nessuna API.
- **Modello:** l'utente sceglie il modello della sessione (`/model sonnet` per implementare); `/finish-cycle` torna su Opus.
- **Classe di rischio:** `high-risk` (importi; `js/lib/portfolio-calc.js` caricato da più pagine). Ogni `/code-review` a effort high; lo skip completo del Gate 3 non si applica. Nessun file in `api/`: niente `run-tests.sh`, niente restart dell'API al merge.
- **Branch:** `portfolio-sold-from-tasks`.

## Primo passo

1. `cd` nel worktree e controllo: `git -C .claude/worktrees/portfolio-sold-from-tasks branch --show-current` deve stampare `portfolio-sold-from-tasks`. Mai `EnterWorktree`.
2. `npm ci` nella radice del worktree.
3. Leggere Spec e Piano per intero, poi `superpowers:executing-plans` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine:** Task 1 → 2 → 3.
- **Vitest da PowerShell** con path `C:\…`: da Git Bash vitest non trova i test e risponde "no tests".
- **Cache-busting:** i valori sono nei Global Constraints del Piano:
  - `portfolio-calc.js` 8→9, anche negli `import` di `program-calc.js` e `project-report-calc.js`;
  - `program-calc.js` 4→5;
  - `pages/portfolio.js` 3→4, anche in `js/lib/portfolio-smartsheet.test.js:73`;
  - `pages/program.js` 1→2.
- **Cosa fissa il comportamento di oggi:**
  - `js/lib/program-calc.test.js:40`: test del fallback, da invertire;
  - `docs/prd/reporting.md` righe 30, 41, 67;
  - `handbook/public/manual.md`: card, List e Program Dashboard;
  - `handbook/restricted/TEST_CASES.md`: i casi della card e del programma.

  Il contatore di `js/lib/test-cases-parse.test.js` segue ogni caso aggiunto.
- **Fuori scope:** `pinnedSummary` e burndown restano sul phasing; `budgetBadgeHtml` resta; i dati DEMO non si toccano.
- **Modifiche ai file:** solo Edit/Write; mai `node -e`, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md): nessun `docker compose` sullo stack `burndown`, mai `-v`.
- **Verifica visiva (Task 3):**
  - `scripts/shoot.mjs` sullo stack del branch, PNG riletti;
  - DEMO Arden Developer Hub 2026 deve mostrare Sold, Variance e barra;
  - un progetto HITA deve mostrare gli stessi importi di prima, a meno dei centesimi.
- **Chiusura:** revisione finale in background al commit dell'ultimo task (PROCESS.md §6.4), poi subito `/finish-cycle`; mai `superpowers:finishing-a-development-branch`.

# Handoff — Smartsheet C2: la card Schedule con il Gantt: avvio dello sviluppo

**Scritto:** 2026-12-30, dopo Spec e Piano.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief della serie | `docs/superpowers/briefs/2026-12-21-smartsheet-integration-brief.md` | — |
| Spec | `docs/superpowers/specs/2026-12-30-smartsheet-c2-schedule-design.md` | `6a030106` |
| Piano (7 task) | `docs/superpowers/plans/2026-12-30-smartsheet-c2-schedule.md` | `ab9ab2bf` |

- Le decisioni sono tutte dell'utente o approvate in chat il 2026-12-30: le 12 decisioni della Spec e le 9 del Piano (le prime tre del Piano correggono la Spec: risposta più larga di `/schedule`, nessuna esenzione nel save-contract guard, nessun metodo in `js/api.js`). **Non chiedere di nuovo:** si esegue.
- **Worktree già creato:**
  - `.claude/worktrees/smartsheet-c2-schedule`, branch `smartsheet-c2-schedule`, da `main` a `ab9ab2bf`;
  - `.env` già copiato;
  - `npm ci` non ancora fatto (radice e `api/`);
  - nessun codice scritto; nessuno stack di branch acceso.
- `main` locale è avanti di 2 commit più questo handoff, non pushati: li porta su `origin` il merge di `/finish-cycle`.
- C1 è su `main` (`d0276868`); il ciclo `portfolio-sold-from-tasks` (`ea70dea3`) è passato fra C1 e C2.
- Le directory `.claude/worktrees/pipeline-reporting-e2-year-grid/` e `smartsheet-c1-create-link/` sono resti non registrati in git: non toccarle.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven (`superpowers:subagent-driven-development`), il Task 1 lo fa il coordinatore con l'utente.
- **Modello:** implementatori e revisori per task su Sonnet; revisione finale e `/security-review` in background su Opus (`model: opus`).
- **Classe di rischio:** `high-risk` (migrazione 046, rotte nuove aperte a chiunque abbia accesso al progetto, chiamata in uscita con credenziale). Ogni `/code-review` a effort high; lo skip completo del Gate 3 non si applica.
- **Branch:** `smartsheet-c2-schedule`.

## Primo passo

1. Controllo: `git -C .claude/worktrees/smartsheet-c2-schedule branch --show-current` deve stampare `smartsheet-c2-schedule`. Mai `EnterWorktree`.
2. `npm ci` nella radice del worktree e in `api/`.
3. Leggere Spec e Piano per intero, poi `superpowers:subagent-driven-development` sul Piano.
4. Task 1 (sonda): servono l'utente (colonna `% Complete` aggiunta a mano su una copia, condivisione tolta a un foglio di prova) e le variabili `SMARTSHEET_*` del `.env` del checkout principale. Lo script vive fuori repo in `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c2.mjs`; stampa solo `token: set|missing`, mai il token.

## Regole di esecuzione da non perdere

- **Ordine:** 1 → 2 → 3 → 4 → 5; 6 può andare in parallelo a 2-5; 7 dopo 6 e dopo il contratto del 4.
- **Vitest da PowerShell** con `npx.cmd` e path `C:\…`: da Git Bash vitest non trova i test.
- **Backend:** `cd api && node --test src/<file>` per i task 2-4; `scripts/run-tests.sh` solo al Task 5, preceduto da `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD`, entrambi nel rapporto del subagent (serve a `/finish-cycle` Gate 1 per saltare la rilettura).
- **Cache-busting:** `pages/portfolio.js` 4→5 (anche in `js/lib/portfolio-smartsheet.test.js` e nelle altre guardie che lo fissano); `css/portfolio.css` 9→10 in `portfolio.html` e `program.html`; `schedule-view.js` nuovo a `?v=1`; `smartsheet-view.js` resta a 2 se non toccato.
- **Guardie che reagiscono:** `scripts/architecture-guard.test.js` (tabella 046 e due rotte in `handbook/restricted/ARCHITECTURE.md` §5/§6, sul branch); il contatore di `js/lib/test-cases-parse.test.js` segue ogni caso aggiunto a `TEST_CASES.md`.
- **Save contract:** la lettura è un upsert in `withTransaction`; `project_smartsheet_readings` non è fra le tabelle registrate, quindi niente esenzioni (un'esenzione vuota fa fallire la guardia).
- **Modifiche ai file:** solo Edit/Write; mai `node -e`, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md): nessun `docker compose` sullo stack `burndown`, mai `-v`; ogni subagent lo riceve scritto nel prompt.
- **Token Smartsheet:** mai stampato, mai in un commit; `.env` mai committato.
- **Verifica visiva (Task 7):** `scripts/shoot.mjs` sullo stack del branch a 1440, 1024, 768, 390, admin e utente semplice, PNG riletti; Link broken e non collegato almeno a 1440. Sullo stack del branch Smartsheet punta all'account developer reale: un foglio collegato serve per vedere il Gantt.
- **Rilascio** (Gate 4): migrazione 046 applicata dopo il backup, restart di `pdash-api` coperto dalla deroga; nessuna variabile nuova in produzione.
- **Chiusura:** revisione finale e `/security-review` in background al commit dell'ultimo task (PROCESS.md §6.4), poi subito `/finish-cycle`; mai `superpowers:finishing-a-development-branch`.

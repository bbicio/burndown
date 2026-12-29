# Handoff — Pipelines & POTs: pipeline completa e pesata: avvio dello sviluppo

**Scritto:** 2026-12-29, dopo Brief, Spec e Piano.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief | `docs/superpowers/briefs/2026-12-29-pipelines-pots-total-weighted-brief.md` | `cd8ec127` |
| Spec | `docs/superpowers/specs/2026-12-29-pipelines-pots-total-weighted-design.md` | `cd8ec127` |
| Piano (6 task) | `docs/superpowers/plans/2026-12-29-pipelines-pots-total-weighted.md` | `ea1c0fd6` |
| Backlog | `docs/BACKLOG.md` B-579, B-580 (B-581 chiuso da `fix-target-history-space`, `fd31b140`) | `abdf3da1`, `3cbe87e7` |

- Tutte le decisioni sono dell'utente o approvate in chat il 2026-12-29: le 9 decisioni della Spec e le 8 del Piano (classe **`high-risk`**, **subagent-driven**, `pipelineTotals` in un modulo nuovo `js/lib/pipeline-weights.js`, Master Data dal bridge `window.pipelineTotals`, elenco/tabella/drawer e riepilogo in due task, pesi del tab POT letti una volta per pagina, un bump per file, PRD e manuale nei task).
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso. `main` locale è avanti di 2 commit più questo handoff, non pushati (il merge di `/finish-cycle` li porta su `origin`).

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven: sei task, backend e due pagine, interfacce fra il modulo puro e le pagine.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus; revisori dei Task 3-4 su Opus (layout e pagina più grandi).
- **Classe di rischio:** `high-risk` (permesso cambiato su `GET /api/app-settings/stage-weights`, importi). Ogni `/code-review` a effort high; lo skip completo del Gate 3 non si applica; `security-scope` chiederà la `/security-review` (rotta in `api/`).
- **Branch:** `pipelines-pots-total-weighted`.

## Primo passo

1. Dal checkout principale su `main`:
   ```bash
   git worktree add .claude/worktrees/pipelines-pots-total-weighted -b pipelines-pots-total-weighted
   git -C .claude/worktrees/pipelines-pots-total-weighted branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale (mai committarlo). `npm ci` nella radice **e in `api/`**.
3. Leggere Spec e Piano per intero, poi `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine:** 1 e 2 indipendenti; 3 dopo 2; 4 dopo 3; 5 dopo 2; 6 per ultimo. Mai due implementatori insieme. I Task 3 e 4 toccano gli stessi file (`master-pipelines.html`, `js/pages/master-pipelines.js`, il test nuovo, `TEST_CASES.md`, PRD): serializzarli; il Task 5 tocca anch'esso `TEST_CASES.md` e il manuale.
- **Backend:** `scripts/run-tests.sh` al Task 1, con `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` subito prima, entrambi nel rapporto (conta come `<backend-green-sha>` a Gate 1). SW-05 cambia significato (GET 200 per un plain user, PUT 403): nessun id nuovo.
- **Ciò che fissa il comportamento di oggi** (noto in anticipo): `test-api.js` riga ~1536 (`SW-05 GET as a plain user → 403`); `docs/api/app-settings.md` ("`403` for a plain user"); `handbook/restricted/ARCHITECTURE.md` §5 riga `GET /api/app-settings/stage-weights` (Auth `admin`); `TEST_CASES.md` MD-15 (Pipelines & POTs), PTU-08 (small screens), i casi P-1x del tab POT; `docs/prd/master-data.md` e `handbook/public/manual.md` sul riepilogo "Committed + Anticipated / Gap to target". `grep` prima di cambiare una copy o un tag; il contatore di `js/lib/test-cases-parse.test.js` segue ogni caso aggiunto.
- **Cache-busting:** valori del Piano (Global Constraints): `pipeline-weights.js` nuovo `?v=1`, `pipeline-calc.js` 7→8, `js/pages/pipeline.js` 2→3, `css/pipeline.css` 5→6 solo se toccato, `js/pages/master-pipelines.js` 5→6; `js/lib/pipeline-reporting-view.js` resta `?v=10` (`pipeline-weights.js` lo importa a quel valore).
- **Copy e regole:** le stringhe esatte sono nei Global Constraints del Piano; achievement e gap restano su C + A reali ovunque; schede per smartphone di Master Data invariate.
- **Dispatch:** file condivisi nella cartella SDD passati per path (vincoli, metodo dei revisori); rapporto scritto con Write; ogni path modificato dentro il worktree, `git -C <checkout principale> status --short` vuoto prima del commit. Nessuna tavola Claude Design: il riepilogo segue la bozza A descritta nella Spec §4.
- **Modifiche ai file:** solo Edit/Write; mai `node -e`, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md): nessun `docker compose` sullo stack `burndown`, mai `-v`; nessuna migrazione; al merge `/finish-cycle` Gate 4 fa backup e restart dell'API (la diff tocca `api/`).
- **Verifica visiva (Task 6):** `scripts/shoot.mjs` sullo stack del branch, PNG riletti; tab POT anche con un utente user; parità del Weighted con `pipeline-reporting.html` per un anno.
- **Chiusura:** revisione finale in background al commit dell'ultimo task (PROCESS.md §6.4), insieme alla `/security-review`, poi subito `/finish-cycle`; mai `superpowers:finishing-a-development-branch`.

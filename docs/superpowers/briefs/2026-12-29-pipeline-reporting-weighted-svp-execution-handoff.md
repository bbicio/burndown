# Handoff — Pipeline reporting: Weighted in tutta la pagina e vista "Sold vs planned": avvio dello sviluppo

**Scritto:** 2026-12-29, dopo Brief, Spec e Piano.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief | `docs/superpowers/briefs/2026-12-29-pipeline-reporting-weighted-sold-vs-planned-brief.md` | `fa89cbde` |
| Spec | `docs/superpowers/specs/2026-12-29-pipeline-reporting-weighted-sold-vs-planned-design.md` | `fa89cbde` |
| Piano (9 task) | `docs/superpowers/plans/2026-12-29-pipeline-reporting-weighted-sold-vs-planned.md` | `5484e275` |
| Ciclo precedente chiuso (7) | `docs/superpowers/reports/2026-12-29-pipeline-reporting-c7-phasing-finish-cycle.md` | `6d325f5b`, `e9622a26` |

- Tutte le decisioni sono dell'utente o approvate in chat il 2026-12-29: le 10 decisioni della Spec e le 7 del Piano (classe **`high-risk`**, **subagent-driven**, backend in due task, `weighAmount` in `pipeline-reporting-view.js`, `buildSoldPlannedChart` in `pipeline-forecast-chart.js`, un bump per file, PRD nel Task 8).
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso. `main` locale è avanti di 2 commit più questo handoff, non pushati.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven: nove task, backend e frontend, interfacce fra moduli puri e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk` (migrazione 044, scrittura su `PUT /api/app-settings/stage-weights`, importi). Ogni `/code-review` a effort high; lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-weighted-svp`.

## Primo passo

1. Dal checkout principale su `main`:
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-weighted-svp -b pipeline-reporting-weighted-svp
   git -C .claude/worktrees/pipeline-reporting-weighted-svp branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale (mai committarlo). `npm ci` nella radice **e in `api/`** (il ciclo ha backend).
3. Leggere Spec e Piano per intero, poi `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine:** 1 e 3 indipendenti; 2 dopo 1; 4 e 5 dopo 3; 6 dopo 4; 7 dopo 2, 4 e 5; 8 dopo 6 e 7; 9 per ultimo. Mai due implementatori insieme. I Task 7 e 8 toccano gli stessi file (pagina, CSS, test della pagina, `TEST_CASES.md`, manuale): serializzarli.
- **Backend:** `scripts/run-tests.sh` ai Task 1 e 2, con `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` subito prima, entrambi nel rapporto (conta come `<backend-green-sha>` a Gate 1). Id nuovi SW-06..SW-08, SNP-33..SNP-35 (`scripts/test-api-ids-guard.test.js`). SNP-33 ripristina i pesi iniziali alla fine.
- **Test che fissano ciò che cambia** (noti in anticipo): `js/lib/pipeline-reporting-page.test.js` righe ~1869, ~2267, ~2877-2878, ~2912, ~2947, ~2988, ~3057 ("Real values · weighting not applied here yet", `.pr-ph-reserved`); `TEST_CASES.md` PRO-64..PRO-71 che citano la nota; `docs/pages/pipeline-reporting.md` "Movements over the year" ("independent of … Total / Weighted"). `grep` prima di cambiare una copy o un tag.
- **Cache-busting:** valori del Piano (Global Constraints), un bump per file nel branch; l'`import` di `pipeline-clients.js` dentro `pipeline-phasing.js` va a `?v=4`, quello di `pipeline-reporting-view.js` nei moduli che lo importano a `?v=10`.
- **Dispatch:** file condivisi nella cartella SDD passati per path (vincoli, metodo dei revisori, tavole); rapporto scritto con Write; ogni path modificato dentro il worktree, `git -C <checkout principale> status --short` vuoto prima del commit; tavole aperte da implementatori e revisori dei Task 7-9.
- **Modifiche ai file:** solo Edit/Write; mai `node -e`, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md): nessun `docker compose` sullo stack `burndown`, mai `-v`; migrazione 044 applicata solo al DB del branch (porta 5433) e da `run-tests.sh`; al merge la applica `/finish-cycle` Gate 4 con backup e restart dell'API.
- **Chiusura:** revisione finale in background al commit dell'ultimo task (PROCESS.md §6.4), poi subito `/finish-cycle`; mai `superpowers:finishing-a-development-branch`.

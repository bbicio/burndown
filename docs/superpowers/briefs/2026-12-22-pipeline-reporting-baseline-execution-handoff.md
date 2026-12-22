# Handoff — Pipeline reporting, ciclo Baseline: avvio dello sviluppo

**Scritto:** 2026-12-22, dopo Brief, Spec e Piano del ciclo Baseline.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief | `docs/superpowers/briefs/2026-12-22-pipeline-reporting-baseline-brief.md` | `08fc47f2` |
| Spec | `docs/superpowers/specs/2026-12-22-pipeline-reporting-baseline-design.md` | `f63477a4` |
| Piano (6 task) | `docs/superpowers/plans/2026-12-22-pipeline-reporting-baseline.md` | `eb724e80` |
| Ciclo precedente chiuso (E2) | `docs/superpowers/reports/2026-12-22-pipeline-reporting-e2-year-grid-finish-cycle.md` | `9876c85a`, `b93744c3` |

- Tutte le decisioni sono già dell'utente o confermate da lui in chat il 2026-12-22:
  - le decisioni 1-9 della Spec, comprese la 8 (lettura di Compare scartata, non evitata) e la 9 (modulo nuovo `js/lib/pipeline-upcoming.js`), nate scrivendola;
  - le 4 decisioni del Piano, con la classe **`high-risk`** (categoria money o valute) e la modalità **subagent-driven**.
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven, per §6.1: sei task, due indipendenti (1 e 2), interfacce fra serie, viste e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk`, categoria money o valute. Ogni `/code-review` del ciclo gira quindi a effort high, e lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-baseline`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `eb724e80`):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-baseline -b pipeline-reporting-baseline
   git -C .claude/worktrees/pipeline-reporting-baseline branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). `npm ci` solo nella radice: il ciclo non tocca `api/`.
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere (lezioni di E1 ed E2)

- **Ordine dei task:** 1 e 2 in qualunque ordine; 3 dopo 2; 4 dopo 2 e 3; 5 dopo 1 e 4; 6 per ultimo. Mai due implementatori insieme. Una revisione può girare mentre lavora l'implementatore successivo solo su file disgiunti.
- **Dispatch:**
  - un file di vincoli comune, un file di metodo per i revisori e un file di note di stile nella cartella SDD del piano, passati per path;
  - gli implementatori scrivono il rapporto **con il tool Write** nel path dato;
  - **ogni path da modificare è dentro il worktree**: in E2 un implementatore ha modificato per errore `pipeline-reporting.html` del checkout principale;
  - i revisori dei task di pagina (4-6) **devono riportare il confronto** con la colonna Today, con la griglia Over the year e con le tavole PR-09/PR-21/PR-24: in E2 un implementatore non aveva aperto le tavole.
- **Cache-busting:**
  - valori su `main` a `eb724e80`: `pipeline-evolution-series.js?v=2`, `pipeline-evolution-chart.js?v=11`, `pipeline-evolution-lines.js?v=8`, `pipeline-reporting-view.js?v=6`, `pipeline-reporting.js?v=14`, `pipeline-reporting.css?v=11`, `money.js?v=8`; il modulo nuovo parte da `?v=1`;
  - un bump per file per branch: le modifiche successive sullo stesso branch tengono il valore già bumpato (ruling di E2);
  - un modulo che cambia anche solo la riga di import va bumpato.
- **Specificità CSS:** in E2 due regole `.pr-yg-table th, td` hanno annullato allineamento e padding delle classi di colonna. Una classe di colonna dentro una tabella va scritta come `.<tabella> .<classe>`, con un test che la fissa.
- **Doc dopo ogni fix:** chi corregge il codice rilegge anche le frasi di `docs/` e `handbook/` che lo descrivono.
- **Test durante i task:** vitest solo sui file toccati e sulle guardie indicate, dal tool PowerShell, mai dal cwd `c:/…` di Git Bash. In un titolo di test fra apici singoli, niente apostrofi.
- **Modifiche ai file:** solo con Edit/Write, mai `node -e`, heredoc con barre rovesciate, Get-Content/Set-Content. Dopo ogni `.html`: nessun BOM, nessun U+FFFD, e `git diff --stat` uguale a `--ignore-cr-at-eol`.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, mai `-v`;
  - Task 6 con `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433, una branch stack per volta);
  - dati di verifica solo sul DB del branch (container `pdash-db-pipeline-reporting-baseline`);
  - lo stack resta acceso fino al "yes" del Gate 2.
- **Task 6:**
  - le foto vanno rilette con Read e rifatte dopo ogni fix;
  - un popover si cattura con `mouseenter` e senza `--full`;
  - per le pagine lunghe serve una foto `--full`, perché quella senza mostra solo la parte alta;
  - i PNG stanno in `shots/` del worktree, che sparisce con il worktree: il rapporto riporta il confronto PNG per PNG.
- **Prima di rimuovere il worktree** (Gate 4):
  - copiare il ledger SDD (`.superpowers/sdd/<piano>/progress.md`) in `<checkout principale>/.superpowers/cycle-log/`;
  - smontare lo stack di branch solo dopo la risposta dell'utente;
  - spostare la cartella corrente della sessione PowerShell fuori dal worktree, altrimenti la cartella resta occupata.

## Chiusura

- Al commit dell'ultimo task partono in background, entrambi con `model: opus`:
  - la revisione finale dell'intero branch: `/code-review` a **effort high** su `main...HEAD`, con la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger, svolta dall'agente senza invocare la skill;
  - `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` (rendering di dati utente).
- L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- **Gate 4:** il diff non tocca `api/`, quindi né backup automatico né restart di `pdash-api`. Nessuna migrazione.

## Dati e contesto utili

- **Main stack oggi:** nessuno snapshot; il primo fine mese automatico è il 2026-12-31, preso il 2027-01-01. Il 2027 è Upcoming fino al 31 dicembre 2026 compreso.
- **Fee in EUR:** `feeEur = feeOriginal / currency_rate` della versione di riferimento della proposta (`api/src/lib/pot-fee-sql.js:37-42`); la pagina lo dichiara nella nota "Fees only, in EUR (other currencies at each version's rate)".
- **Regola dell'utente:** Draft non compare mai nei report.
- **Dopo questo ciclo:** cicli 6 (tab Clients) e 7 (tab Phasing) della serie, oppure il ciclo privacy/purpose dell'assistente. Va chiesto all'utente.

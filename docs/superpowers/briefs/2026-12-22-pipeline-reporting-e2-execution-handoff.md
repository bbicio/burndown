# Handoff — Pipeline reporting ciclo E2: avvio dello sviluppo

**Scritto:** 2026-12-22, dopo Spec e Piano del ciclo E2.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief dei due cicli (E1, E2) | `docs/superpowers/briefs/2026-12-21-pipeline-reporting-evolution-and-year-grid-brief.md` | `3230db59` |
| Spec E2 | `docs/superpowers/specs/2026-12-22-pipeline-reporting-e2-year-grid-design.md` | `cac90682` |
| Piano E2 (7 task) | `docs/superpowers/plans/2026-12-22-pipeline-reporting-e2-year-grid.md` | `6595f66c` |
| Mock-up (sezione "Movements over the year", variante 1) | https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR | — |
| Ciclo E1 chiuso | `docs/superpowers/reports/2026-12-22-pipeline-reporting-e1-evolution-views-finish-cycle.md` | `f4de4c2e`, `35e67e6f` |

- Le decisioni 1-7 della Spec sono dell'utente o confermate da lui in chat il 2026-12-22: tre risposte sue (deal usciti mostrati di default, punto "fee changed" sul fee originale, 150–500 deal per anno) e il design presentato senza modifiche.
- **Da confermare prima di eseguire:**
  - la **decisione 8 della Spec**, nata scrivendola e non presentata in chat: sotto 768px le colonne Client e Fee escono dalla tabella e vanno nel `title` del nome, e le pill mostrano la sola iniziale;
  - le **4 decisioni del Piano**, soprattutto la n. 1: classe `high-risk`, perché il Task 2 aggiunge `Api.pipelineReporting.yearGrid` a `js/api.js`, caricato da 22 pagine. L'alternativa è leggere con `apiFetch` dentro la pagina e restare `standard`.
- Chiedi all'utente se vuole cambiare una di queste cinque; con nessun cambio si esegue.
- Nessun codice scritto. Nessun worktree aperto. Stack di branch spento (smontato al Gate 2 di E1).

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven, per §6.1: rotta API nuova e task indipendenti (1, 3 e 4).
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk`, per la categoria "file condiviso caricato da più pagine" (`js/api.js`). Ogni `/code-review` del ciclo gira quindi a effort high, e lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-e2-year-grid`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `6595f66c`):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-e2-year-grid -b pipeline-reporting-e2-year-grid
   git -C .claude/worktrees/pipeline-reporting-e2-year-grid branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). `npm ci` nella radice **e** in `api/` (il ciclo tocca il backend: `node --test` e `scripts/run-tests.sh`).
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere (lezioni di E1)

- **Ordine dei task:** 1, 3 e 4 in qualunque ordine; 2 dopo 1; 5 dopo 2, 3 e 4; 6 dopo 5; 7 per ultimo.
  - Mai due implementatori sugli stessi file insieme.
  - `docs/js/lib.md` è toccato dai Task 3 e 4: se si parallelizza con una revisione in corso, staging per path esplicito e controllo del proprio hunk.
- **Dispatch:**
  - un file di vincoli comune e un file di metodo per i revisori nella cartella SDD del piano, passati per path;
  - mock-up trascritto in un file di note, perché è un artifact privato e gli agenti non possono aprirlo;
  - gli implementatori devono scrivere il rapporto **con il tool Write** nel path dato (in E1 uno non l'aveva fatto).
- **Cache-busting:**
  - quando un modulo `js/lib` cambia anche solo la riga di import (perché ha bumpato un modulo che importa), il suo `?v=` va bumpato in tutti i riferimenti. In E1 un fix l'aveva dimenticato.
  - `js/api.js` va bumpato in tutte le pagine che lo caricano.
  - Valori su `main` a `6595f66c`: `css/pipeline-reporting.css?v=10`, `js/lib/pipeline-reporting-view.js?v=5`, `js/lib/pipeline-evolution-series.js?v=2`, `js/lib/pipeline-evolution-chart.js?v=11`, `js/lib/pipeline-evolution-lines.js?v=8`, `js/pages/pipeline-reporting.js?v=13`, `js/lib/money.js?v=8`, `js/lib/dates.js?v=9`.
  - Il `?v=` di `js/api.js` va letto con grep.
- **Doc dopo ogni fix:** in E1 ogni round di fix ha lasciato una frase falsa nei documenti. Chi corregge il codice rilegge anche le frasi di `docs/` che lo descrivono.
- **Test durante i task:**
  - vitest solo sui file toccati, dal tool PowerShell, mai dal cwd `c:/…` di Git Bash;
  - backend: `cd api && node --test src/lib/pipeline-year-grid.test.js`;
  - `scripts/run-tests.sh` (Task 2): prima unit test api e `node --check`, mai insieme a `npm test`, e leggere il log per "Unexpected error".
- **Modifiche ai file:**
  - solo con Edit/Write, mai `node -e`, heredoc con barre rovesciate, Get-Content/Set-Content;
  - dopo ogni `.html`, nessun BOM e nessun U+FFFD, e `git diff --stat` uguale a `--ignore-cr-at-eol`.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, mai `-v`;
  - Task 7 con `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433, una branch stack per volta);
  - dati di verifica solo sul DB del branch (container `pdash-db-pipeline-reporting-e2-year-grid`);
  - nel `.env` c'è un solo account per gli snapshot: in E1 se n'è preso uno via API e gli altri sono stati clonati via SQL sul DB del branch.
- **Task 7:**
  - le foto vanno rilette con Read e rifatte dopo ogni fix: in E1 alcune erano rimaste vecchie;
  - un popover o un elemento fisso si cattura con `mouseenter` e senza `--full`;
  - i PNG stanno in `shots/` del worktree, che sparisce con il worktree: il rapporto del Task 7 riporta il confronto PNG per PNG;
  - lo stack resta acceso fino al "yes" del Gate 2.
- **Prima di rimuovere il worktree** (Gate 4): copiare il ledger SDD (`.superpowers/sdd/<piano>/progress.md`) in `<checkout principale>/.superpowers/cycle-log/`, perché `git worktree remove` lo cancella.

## Chiusura

- Al commit dell'ultimo task partono in background:
  - la revisione finale dell'intero branch: `/code-review` a **effort high** su `main...HEAD`, con un agente Opus che riceve la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger;
  - `/security-review`, che `security-scope` chiederà: rotta e rendering di dati utente.
- L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- **Gate 4:** il diff tocca `api/`, quindi `scripts/backup-db.sh` automatico prima del merge e `docker compose restart api` automatico dopo (unica deroga nominata in CLAUDE.md). Nessuna migrazione.

## Dati e contesto utili

- **Main stack oggi:** nessuno snapshot; il primo fine mese automatico è il 2026-12-31, preso il 2027-01-01. Sul main il 2026 mostrerà solo Today in dicembre, il 2027 sarà vuoto.
- **Regola dell'utente:** Draft non compare mai nei report e un deal parte sempre da SIP (già vero per le righe di deal, `api/src/services/pipeline-snapshots.js:23-36`).
- **Dopo questo ciclo:** cicli 6 (tab Clients) e 7 (tab Phasing) della serie Pipeline reporting, oppure il ciclo privacy/purpose dell'assistente, che in memoria è in coda dopo Pipeline reporting. Va chiesto all'utente.

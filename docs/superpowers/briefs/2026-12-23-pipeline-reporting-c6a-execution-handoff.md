# Handoff — Pipeline reporting, ciclo 6a (tab Clients): avvio dello sviluppo

**Scritto:** 2026-12-23, dopo Brief, Spec e Piano del ciclo 6a.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief (ciclo 6 intero) | `docs/superpowers/briefs/2026-12-22-pipeline-reporting-c6-clients-brief.md` | `5fd3b85e` |
| Spec (ciclo 6a) | `docs/superpowers/specs/2026-12-23-pipeline-reporting-c6a-clients-design.md` | `20cd43e9`, `9dd01533` |
| Piano (6 task) | `docs/superpowers/plans/2026-12-23-pipeline-reporting-c6a-clients.md` | `69bd5fe7` |
| Ciclo precedente chiuso (Baseline) | `docs/superpowers/reports/2026-12-22-pipeline-reporting-baseline-finish-cycle.md` | `3dd15c39`, `89fe92d5` |

- Tutte le decisioni sono dell'utente o confermate da lui in chat il 2026-12-22/23:
  - il ciclo 6 è diviso in 6a (questo) e 6b (POT details, Linked projects, giorni nella fase, link della proposta);
  - il backlog è escluso per intero;
  - le decisioni 1-11 della Spec, comprese la 10 e la 11 nate scrivendola;
  - le 5 decisioni del Piano: classe **`high-risk`**, modalità **subagent-driven**, `asOf` non valido → 404 come `/deals`, pagina in due task, URL nel Task 4.
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven, per §6.1: sei task, due indipendenti (1 e 3), interfacce fra rotta, modulo e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk` (rotta nuova, `js/api.js` in 22 pagine, somme di importi). Ogni `/code-review` del ciclo gira a effort high; lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-c6a-clients`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `69bd5fe7`):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-c6a-clients -b pipeline-reporting-c6a-clients
   git -C .claude/worktrees/pipeline-reporting-c6a-clients branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). `npm ci` nella radice **e in `api/`**: il ciclo tocca il backend.
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere (lezioni di E1, E2 e Baseline)

- **Ordine dei task:** 1 e 3 in qualunque ordine; 2 dopo 1; 4 dopo 2 e 3; 5 dopo 4; 6 per ultimo. Mai due implementatori insieme, anche per un fix round: un fix aspetta che l'implementatore in corso finisca. Una revisione può girare mentre lavora l'implementatore successivo solo su file disgiunti.
- **Dispatch:**
  - nella cartella SDD del piano tre file condivisi, passati per path: vincoli comuni, metodo dei revisori, note di stile (tavole PR-15/16/17/22);
  - gli implementatori scrivono il rapporto **con il tool Write** nel path dato;
  - **ogni path da modificare è dentro il worktree**; prima del commit l'implementatore verifica che `git -C <checkout principale> status --short` non stampi nulla;
  - le tavole vanno **aperte** dagli implementatori e dai revisori dei Task 4-6, con il confronto riportato: nel ciclo Baseline l'implementatore del Task 6 non le aveva aperte;
  - un implementatore che trova un difetto in un file di un altro task lo riporta come concern, non lo corregge.
- **Backend (Task 1-2):**
  - prima di ogni `scripts/run-tests.sh` (circa 6 minuti): `cd api && npm test`, `node --check` sui file toccati, comandi concatenati con `&&`, mai in parallelo con `npm test` della radice; leggere il log per "Unexpected error";
  - il rapporto del Task 2 riporta `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` (vuoto) e `git rev-parse HEAD` subito prima di `run-tests.sh`, così Gate 1 può saltare la seconda esecuzione;
  - la rotta va in `handbook/restricted/ARCHITECTURE.md` §5 sul branch (`scripts/architecture-guard.test.js`).
- **Cache-busting:**
  - valori su `main` a `69bd5fe7`: `js/api.js?v=27` (22 pagine), `js/pages/pipeline-reporting.js?v=15`, `css/pipeline-reporting.css?v=12`, `js/lib/pipeline-reporting-view.js?v=7`, `js/lib/master-pipelines.js?v=2`, `money.js?v=8`; il modulo nuovo `pipeline-clients.js` parte da `?v=1`;
  - un bump per file per branch: le modifiche successive sullo stesso branch tengono il valore già bumpato;
  - un modulo che cambia anche solo la riga di import va bumpato;
  - il bump di `js/api.js` tocca 22 pagine: modifica letterale del solo tag, poi nessun BOM, nessun U+FFFD, `git diff --stat` uguale a `--ignore-cr-at-eol` (E2 l'ha fatto così).
- **Specificità CSS:** classi di colonna scritte `.pr-cl-table .pr-cl-<col>`, con un test che le fissa.
- **Doc dopo ogni fix:** chi corregge il codice rilegge anche le frasi di `docs/` e `handbook/` che lo descrivono. Nel ciclo Baseline la revisione finale ha trovato manuale, PRD e un caso di test che descrivevano ancora il comportamento vecchio: il Task 5 rilegge anche le frasi esistenti del manuale e del PRD sul tab Clients ("Coming soon").
- **Test durante i task:** vitest solo sui file toccati e sulle guardie indicate, dal tool PowerShell, mai dal cwd `c:/…` di Git Bash. In un titolo di test fra apici singoli, niente apostrofi. Nessuna asserzione che non possa fallire (round 2 del ciclo Baseline).
- **Modifiche ai file:** solo con Edit/Write, mai `node -e`, heredoc con barre rovesciate, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, mai `-v`;
  - `scripts/run-tests.sh` usa uno stack effimero, senza porte host;
  - Task 6 con `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433, una branch stack per volta);
  - dati di verifica solo sul DB del branch;
  - lo stack resta acceso fino al "yes" del Gate 2.
- **Task 6:**
  - le foto vanno rilette con Read e rifatte dopo ogni fix;
  - per le pagine lunghe serve una foto `--full`;
  - i PNG stanno in `shots/` del worktree, che sparisce con il worktree: il rapporto riporta il confronto PNG per PNG;
  - il coordinatore rilegge almeno la foto By client a 1440 e quella del telefono.
- **Prima di rimuovere il worktree** (Gate 4):
  - copiare il ledger SDD (`.superpowers/sdd/<piano>/progress.md`) in `<checkout principale>/.superpowers/cycle-log/`;
  - smontare lo stack di branch solo dopo la risposta dell'utente;
  - spostare la cartella corrente della sessione PowerShell fuori dal worktree.

## Chiusura

- Al commit dell'ultimo task partono in background, entrambi con `model: opus`:
  - la revisione finale dell'intero branch: `/code-review` a **effort high** su `main...HEAD`, con la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger, svolta dall'agente senza invocare la skill;
  - `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` (rotta nuova e rendering di dati utente).
- L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- **Gate 4:** il diff tocca `api/`, quindi backup automatico (`scripts/backup-db.sh`) e restart di `pdash-api` (derogazione del Gate 4 step 7). Nessuna migrazione.

## Dati e contesto utili

- **POT:** target in `pots`, storico in `pot_history` (`changed_at`, `old_value`, `new_value`); un POT cancellato perde lo storico. I POT speciali hanno `special_label` e nessun cliente.
- **Divergenza voluta da Master Data:** un deal con POT di cliente e POT di gruppo conta solo nel primo; la pagina POT di Master Data lo conta in entrambi (`scopeFilter`, `api/src/routes/pots.js:206-212`). Va scritta in `docs/pages/pipeline-reporting.md`.
- **Gruppo di oggi:** l'assegnazione ai POT di gruppo usa `clientGroups` della rotta, non il `clientGroupId` salvato nello snapshot.
- **Main stack oggi:** nessuno snapshot; il primo fine mese automatico è il 2026-12-31, preso il 2027-01-01. Dati DEMO (prefisso `DEMO`) nel DB principale.
- **Regola dell'utente:** Draft non compare mai nei report.
- **Dopo questo ciclo:** il ciclo 6b (POT details, Linked projects, giorni nella fase, link della proposta), da Brief → brainstorming partendo dal Brief del ciclo 6, che ne contiene già le domande 5-7.

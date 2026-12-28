# Handoff — Pipeline reporting, ciclo 6b (POT details, Linked projects, Days in stage, link della proposta): avvio dello sviluppo

**Scritto:** 2026-12-28, dopo Spec e Piano del ciclo 6b.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief (ciclo 6 intero, domande 5-7) | `docs/superpowers/briefs/2026-12-22-pipeline-reporting-c6-clients-brief.md` | `5fd3b85e` |
| Spec (ciclo 6b) | `docs/superpowers/specs/2026-12-28-pipeline-reporting-c6b-pot-actions-design.md` | `801c28d5` |
| Piano (6 task) | `docs/superpowers/plans/2026-12-28-pipeline-reporting-c6b-pot-actions.md` | `d2e26258` |
| Ciclo precedente chiuso (6a) | `docs/superpowers/reports/2026-12-23-pipeline-reporting-c6a-clients-finish-cycle.md` | `7b46e497`, `84d407ac` |

- Tutte le decisioni sono dell'utente o confermate da lui in chat il 2026-12-28:
  - le decisioni 1-10 della Spec;
  - le 5 decisioni del Piano: classe **`high-risk`**, modalità **subagent-driven**, drawer chiuso al cambio di anno o As of, un solo drawer alla volta, pagina in due task (Task 4 e 5).
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven, per §6.1: sei task, due indipendenti (1 e 3), interfacce fra rotta, modulo e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk` (somme e scarti di importi nel drawer, rotta con dati di utenti). Ogni `/code-review` del ciclo gira a effort high; lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-c6b-pot-actions`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `d2e26258` e questo handoff):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-c6b-pot-actions -b pipeline-reporting-c6b-pot-actions
   git -C .claude/worktrees/pipeline-reporting-c6b-pot-actions branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). `npm ci` nella radice **e in `api/`**: il ciclo tocca il backend.
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere (lezioni di 6a, E1, E2, Baseline)

- **Ordine dei task:** 1 e 3 in qualunque ordine; 2 dopo 1; 4 dopo 2 e 3; 5 dopo 4; 6 per ultimo. Mai due implementatori insieme, anche per un fix round. Una revisione può girare mentre lavora l'implementatore successivo solo su file disgiunti.
- **Dispatch:**
  - nella cartella SDD del piano tre file condivisi, passati per path: vincoli comuni, metodo dei revisori, note di stile (tavole PR-15/16/22);
  - gli implementatori scrivono il rapporto **con il tool Write** nel path dato;
  - **ogni path da modificare è dentro il worktree**; prima del commit l'implementatore verifica che `git -C <checkout principale> status --short` non stampi nulla;
  - le tavole vanno **aperte** da implementatori e revisori dei Task 4-6, con il confronto riportato;
  - un implementatore che trova un difetto in un file di un altro task lo riporta come concern, non lo corregge.
- **Ricerca dei test che fissano ciò che si cambia** (Gate 1 rosso del 6a): prima di cambiare una forma o un tag, `grep` dei test che fissano quella forma (`readPotsAt`, chiavi della risposta `/pots`, `pipeline-clients.js?v=`, `pipeline-reporting.js?v=`, `pipeline-reporting.css?v=`, il blocco dei `<script>` della pagina in `js/lib/pipeline-reporting-page.test.js`), non solo del tag `?v=`.
- **Backend (Task 1-2):**
  - prima di ogni `scripts/run-tests.sh` (circa 6 minuti): `cd api && npm test`, `node --check` sui file toccati, comandi concatenati con `&&`, mai in parallelo con `npm test` della radice; leggere il log per "Unexpected error";
  - il Task 2 parte dal **characterization test** (Step 1) eseguito su `main` prima di toccare il servizio;
  - il rapporto del Task 2 riporta `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` (vuoto) e `git rev-parse HEAD` subito prima di `run-tests.sh`, così Gate 1 può saltare la seconda esecuzione;
  - Review Focus 3 (versione spostata al 2027): se il Save della versione rifiuta il cambio di `pipeline_year` su una versione con progetti, farlo come sysadmin e scriverlo nel rapporto; se nessuna via API lo permette, fermarsi e riportarlo come concern invece di scrivere nel DB a mano;
  - i giorni del `PTR`/SNP vicini a mezzanotte: usare il giorno di Roma (fix `05d9873d` del 6a).
- **Cache-busting** (valori su `main` a `d2e26258`): `js/lib/pipeline-clients.js?v=1`→`2` (Task 3), `js/pages/pipeline-reporting.js?v=16`→`17` e `css/pipeline-reporting.css?v=13`→`14` (Task 4); `money.js?v=8`, `master-pipelines.js?v=2`, `dates.js?v=9` invariati; `js/api.js` non cambia. Un bump per file per branch; modifica letterale del tag, poi nessun BOM, nessun U+FFFD, `git diff --stat` uguale a `--ignore-cr-at-eol`.
- **Specificità CSS:** classi di colonna scritte `.pr-cl-table .pr-cl-<col>` (nuove `.pr-cl-days`, `.pr-cl-actions`), aggiunte al test che le fissa.
- **Vue dev build:** `toggleMenu` lancia `this.$el.querySelector is not a function` solo nel build di sviluppo (preesistente, report 6a); non è un difetto del ciclo, non correggerlo qui.
- **Doc dopo ogni fix:** chi corregge il codice rilegge anche le frasi di `docs/` e `handbook/` che lo descrivono. Il Task 4 toglie dalle "Accepted differences" di `docs/pages/pipeline-reporting.md` le voci "belong to the next cycle" che chiude; il Task 5 rilegge manuale e PRD §4.10 sul tab Clients.
- **Test durante i task:** vitest solo sui file toccati e sulle guardie indicate, dal tool PowerShell, mai dal cwd `c:/…` di Git Bash. In un titolo di test fra apici singoli, niente apostrofi. Nessuna asserzione che non possa fallire.
- **Modifiche ai file:** solo con Edit/Write, mai `node -e`, heredoc con barre rovesciate, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, mai `-v`;
  - `scripts/run-tests.sh` usa uno stack effimero, senza porte host;
  - Task 6 con `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433, una branch stack per volta; non smontare quella di un'altra sessione);
  - dati di verifica solo sul DB del branch;
  - lo stack resta acceso fino al "yes" del Gate 2.
- **Task 6:**
  - le foto vanno rilette con Read e rifatte dopo ogni fix; `--settle 3000` o un `waitFor` sul selettore;
  - i dati devono avere **più owner** (il 6a non ha mai visto By owner con più owner) e un cliente con POT proprio dentro un gruppo con POT;
  - i PNG stanno in `shots/` del worktree, che sparisce con il worktree: il rapporto riporta il confronto PNG per PNG;
  - il coordinatore rilegge almeno la foto del POT aperto con il menu a 1440, il drawer a 1440 e la card del telefono.
- **Prima di rimuovere il worktree** (Gate 4):
  - copiare il ledger SDD (`.superpowers/sdd/<piano>/progress.md`) in `<checkout principale>/.superpowers/cycle-log/`;
  - smontare lo stack di branch solo dopo la risposta dell'utente;
  - spostare la cartella corrente della sessione PowerShell fuori dal worktree.

## Chiusura

- Al commit dell'ultimo task partono in background, entrambi con `model: opus`:
  - la revisione finale dell'intero branch: `/code-review` a **effort high** su `main...HEAD`, con la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger, svolta dall'agente senza invocare la skill;
  - `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` (rotta estesa e rendering di dati utente: nomi di progetti, note dello storico, nomi di chi ha cambiato un target).
- L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- **Gate 4:** il diff tocca `api/`, quindi backup automatico (`scripts/backup-db.sh`) e restart di `pdash-api` (derogazione del Gate 4 step 7). Nessuna migrazione.

## Dati e contesto utili

- **Decisioni dell'utente da non reinterpretare:**
  - Linked projects = progetti dei clienti del POT la cui versione collegata ha `pipeline_year` = l'anno, di qualunque stato; l'anno segue la proposta d'origine (spostata al 2027 → il progetto segue);
  - un cliente con POT proprio dentro un gruppo con POT esce dalla riga dei membri **e** dal menu progetti del gruppo;
  - drawer POT details proprio della pagina, sola lettura, cifre del POT intero (filtri ignorati, con la frase);
  - Days in stage alla data di As of; "—" con "Not recorded" senza eventi nel `change_log`.
- **Lavoro su due anni:** si rappresenta con due proposte; il link fra le due resta parcheggiato nella serie (non è in scope).
- **Rotta di Master Data:** `GET /api/pots/:id/details` e il drawer di `master-pipelines.html` non cambiano e non si usano.
- **Versione di riferimento:** `ref_v` (`api/src/lib/pot-fee-sql.js`) preferisce la versione con progetti collegati; i deal live portano quella `versionId`, quelli di uno snapshot la `version_id` salvata.
- **Main stack oggi:** il primo snapshot di fine mese automatico è il 2026-12-31, preso il 2027-01-01. Dati DEMO (prefisso `DEMO`) nel DB principale.
- **Regola dell'utente:** Draft non compare mai nei report.
- **Dopo questo ciclo:** ciclo 7 (Phasing) o il ciclo privacy dell'assistente — chiedere all'utente.

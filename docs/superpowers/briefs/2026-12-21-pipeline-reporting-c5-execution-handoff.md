# Handoff — Pipeline reporting ciclo 5: avvio dello sviluppo

**Scritto:** 2026-12-21, dopo Spec e Piano del ciclo 5.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Handoff del ciclo (input del brainstorming) | `docs/superpowers/briefs/2026-12-21-pipeline-reporting-c5-handoff.md` | `7b0f5fe7` |
| Spec (ratificato senza modifiche) | `docs/superpowers/specs/2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots-design.md` | `e63f1dc1` |
| Piano (10 task) | `docs/superpowers/plans/2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots.md` | `53dec0d7` |

- Le 19 decisioni dello Spec sono state confermate dall'utente senza modifiche; non si riaprono.
- Il Piano porta altre 5 decisioni nel suo ledger. La richiesta di questo handoff vale come via libera all'esecuzione con la modalità dichiarata.
- Nessun codice scritto. Nessun worktree aperto.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven (`superpowers:subagent-driven-development`). Dieci task, di cui cinque indipendenti (1, 3, 4, 5, 9), più una rotta API nuova.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk`, per permessi (rotta admin nuova, scrittura raggiungibile da un pulsante, limite di frequenza) e per `js/api.js`, file condiviso. Ogni `/code-review` del ciclo gira a effort high.
- **Branch:** `pipeline-reporting-c5-chart-drawer-snapshots`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `53dec0d7`):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-c5-chart-drawer-snapshots -b pipeline-reporting-c5-chart-drawer-snapshots
   git -C .claude/worktrees/pipeline-reporting-c5-chart-drawer-snapshots branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`: entrare con `cd` e usare i path del worktree anche negli strumenti di file.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). Eseguire `npm ci` nella radice e in `api/`.
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine dei task:** 1, 3, 4, 5 e 9 in qualunque ordine; 2 dopo 1; poi 6 → 7 → 8, in sequenza, perché toccano gli stessi file della pagina; 10 per ultimo.
- **Prompt di dispatch** (PROCESS.md §6.1):
  - path assoluto del worktree;
  - la lista **Files** del task, con l'istruzione di aprire i file prima di modificarli;
  - il blocco **Interfaces** dei task da cui dipende;
  - per i Task 6-10, i path delle tavole della riga **Boards**, con la richiesta di un confronto tavola-markup.
  
  Un revisore riceve lo stesso path, la stessa lista, le tavole e il range di commit da rivedere.
- **Fixture dei test:** devono avere la forma reale delle risposte API. Le chiavi dei pesi sono minuscole (`sip`, `expected`, `anticipated`, `committed`): nel ciclo 4 una maiuscola sfuggita ai test l'ha trovata solo la verifica visiva.
- **Test durante i task:** solo i file toccati (`npx vitest run <file>` dal tool PowerShell, mai dal cwd `c:/…` di Git Bash; backend con `cd api && node --test src/<file>`).
- **`scripts/run-tests.sh`:** solo nel Task 2, al suo passo verde. Prima `cd api && npm test`, `node --check test-api.js`, `git status --porcelain api test-api.js` e `git rev-parse HEAD`. Nel log cercare anche `Unexpected error`. Mai in parallelo a `npm test`.
- **Modifiche via script:** un solo script per sessione, scritto con Write, CRLF-aware, che si ferma se un'ancora manca. Mai `node -e` né heredoc con barre rovesciate; mai Get-Content/Set-Content sugli HTML (aggiungono un BOM).
- **Cache-busting:** ogni file versionato modificato porta tutti i suoi `?v=N` del repo allo stesso nuovo `N`, `js/api.js` compreso.
- **Docs nei task:** ogni task aggiorna i documenti della sua riga **Docs** nello stesso commit.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, e mai `-v`;
  - la verifica del Task 10 usa `scripts/test-branch.sh up` dal worktree (porte 8081, 3001, 5433, una sola branch stack per volta: non smontare quella di un'altra sessione);
  - l'SQL di preparazione dati va solo sul DB del branch (`127.0.0.1:5433`), mai su `pdash-db`.
- **Task 10:** i PNG di `scripts/shoot.mjs` vanno riletti con Read e confrontati con le tavole, uno per uno. Lo stack di branch resta acceso: lo spegne solo il "yes" dell'utente al Gate 2.

## Chiusura

- Al commit dell'ultimo task parte in background la revisione finale dell'intero branch: `/code-review` a effort high su `main...HEAD`, eseguita da un agente Opus che riceve la Review Focus del Piano.
  - Nello stesso momento parte `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` come prima riga.
  - L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. **Mai** `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- Gate 4: la rotta nuova richiede `scripts/backup-db.sh` dal checkout principale e poi `docker compose restart api`. È l'unica deroga, senza `down` e senza `-v`. Nessuna migrazione da applicare.

## Dati e contesto utili

- **Main stack oggi:**
  - nessuno snapshot;
  - `change_log` ha 70 righe `cost_grid_version` dal 2026-12-15, con 33 cambi di fase sulle proposte DEMO;
  - il primo snapshot automatico è il fine mese del 2026-12-31, preso il 2027-01-01.
- **Dataset DEMO:** le proposte con prefisso `DEMO` del main vengono clonate dallo stack di branch.
- **Dopo questo ciclo:** il ciclo 6 (tab Clients) riusa o sostituisce la regola del POT del drawer (decisione 3 dello Spec) e i giorni nella fase si leggono con `api/src/lib/deal-history.js`.

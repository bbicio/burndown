# Handoff — Pipeline reporting ciclo E1: avvio dello sviluppo

**Scritto:** 2026-12-21, dopo Spec e Piano del ciclo E1.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief dei due cicli (E1 Evolution, E2 Movements over the year) | `docs/superpowers/briefs/2026-12-21-pipeline-reporting-evolution-and-year-grid-brief.md` | `3230db59` |
| Spec E1 | `docs/superpowers/specs/2026-12-21-pipeline-reporting-e1-evolution-views-design.md` | `a991acd9`, `3e7e68ab` |
| Piano E1 (8 task) | `docs/superpowers/plans/2026-12-21-pipeline-reporting-e1-evolution-views.md` | `bfa066b3` |
| Mock-up delle opzioni (opzione E = Lines) | https://claude.ai/artifact/Cc9C6GmzAA3QcgJDXasijR | — |

- Le 10 decisioni dello Spec sono dell'utente, prese in chat il 2026-12-21; non si riaprono.
- Il Piano porta altre 5 decisioni nel suo ledger. La richiesta di questo handoff vale come via libera all'esecuzione con la modalità dichiarata.
- Nessun codice scritto. Nessun worktree aperto. Il ciclo 5 è chiuso (`1fdcbb4a`, report `docs/superpowers/reports/2026-12-21-pipeline-reporting-c5-chart-drawer-snapshots-finish-cycle.md`).
- E2 ("Movements over the year") non è in questo ciclo: ha il suo brainstorming dopo E1, dalle domande 6-8 del Brief.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven (`superpowers:subagent-driven-development`). Otto task, due indipendenti (1, 2), interfacce fra modello della serie, tre rese e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `standard` — solo frontend, nessuna rotta né scrittura, nessun file condiviso fra pagine. Ogni `/code-review` del ciclo gira a effort medium.
- **Branch:** `pipeline-reporting-e1-evolution-views`.

## Primo passo

1. Dal checkout principale, su `main` aggiornato (contiene `bfa066b3`):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-e1-evolution-views -b pipeline-reporting-e1-evolution-views
   git -C .claude/worktrees/pipeline-reporting-e1-evolution-views branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`: entrare con `cd` e usare i path del worktree anche negli strumenti di file.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). Eseguire `npm ci` nella radice; in `api/` non serve, nessun file backend.
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine dei task:** 1 e 2 in qualunque ordine; 3 e 4 dopo 2; 5 dopo 1 e 2 (stesso file di 1); 6 dopo 3, 4 e 5; 7 dopo 6; 8 per ultimo. Mai due implementatori sugli stessi file insieme.
- **Prompt di dispatch** (PROCESS.md §6.1):
  - path assoluto del worktree;
  - la lista **Files** del task, con l'istruzione di aprire i file prima di modificarli;
  - il blocco **Interfaces** dei task da cui dipende;
  - per i Task 6-8, il mock-up e le tavole PR-09/PR-21/PR-24 come riferimento di stile, con la richiesta di un confronto.
  
  Un revisore riceve lo stesso path, la stessa lista, i riferimenti e il range di commit da rivedere.
- **Revisioni in un subagente:** mai la skill `code-review` dentro un agente (si biforca e i finding arrivano dopo il rapporto); l'agente fa la revisione da sé secondo il metodo di `/code-review`.
- **Fixture dei test:** forma reale delle risposte API. Chiavi dei pesi minuscole (`sip`, `expected`, `anticipated`, `committed`), chiavi di `stages` maiuscole (`SIP`, `Expected`, `Anticipated`, `Committed`, `Canceled`).
- **Date:** un giorno `YYYY-MM-DD` resta com'è; un timestamp diventa il suo giorno Europe/Rome (lezione del ciclo 5: il troncamento a dieci caratteri dava il giorno UTC).
- **Test durante i task:** solo i file toccati (`npx vitest run <file>` dal tool PowerShell, mai dal cwd `c:/…` di Git Bash). `scripts/run-tests.sh` non serve: nessun file di `api/`, `test-api.js` o della sua infrastruttura cambia.
- **Modifiche ai file:** solo con Edit/Write. Mai `node -e` né heredoc con barre rovesciate; mai Get-Content/Set-Content né un giro latin1 sugli HTML (BOM e caratteri corrotti nel ciclo 5); dopo ogni modifica di un `.html`, nessun BOM e nessun U+FFFD. Le terminazioni di riga restano quelle del file (`git diff --stat` uguale a `--ignore-cr-at-eol`).
- **Cache-busting:** ogni file versionato modificato porta tutti i suoi `?v=N` allo stesso nuovo `N`. Valori su `main` a `bfa066b3`: `css/pipeline-reporting.css?v=5`, `js/lib/pipeline-reporting-view.js?v=2`, `js/lib/pipeline-evolution-chart.js?v=3`, `js/pages/pipeline-reporting.js?v=8`.
- **Test esistenti che fissano il comportamento vecchio:** il Task 3 cambia la firma di `buildEvolutionChart`; prima di dichiararlo fatto, cercare con `grep -rln 'buildEvolutionChart\|CHART_BOX' js scripts` ogni test e chiamata. Nel ciclo 5 un test vecchio non elencato nel Piano ha fatto rosso il Gate 1.
- **Docs nei task:** ogni task aggiorna i documenti della sua riga **Docs** nello stesso commit. `scripts/architecture-guard.test.js` non scatta (nessuna rotta né tabella).
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, e mai `-v`;
  - la verifica del Task 8 usa `scripts/test-branch.sh up` dal worktree (porte 8081, 3001, 5433, una sola branch stack per volta: non smontare quella di un'altra sessione);
  - SQL e `POST` di preparazione dati solo sullo stack di branch (`127.0.0.1:5433`, `http://localhost:8081`), mai su `pdash-db` né su `http://localhost`;
  - il limite di Take snapshot è per utente: alternare admin e sysadmin.
- **Task 8:** l'anno "Current" è il 2026 fino al 31 dicembre; i PNG di `scripts/shoot.mjs` vanno riletti con Read e confrontati uno per uno. Lo stack di branch resta acceso: lo spegne solo il "yes" dell'utente al Gate 2.

## Chiusura

- Al commit dell'ultimo task parte in background la revisione finale dell'intero branch: `/code-review` a effort medium su `main...HEAD`, eseguita da un agente Opus che riceve la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger.
  - Nello stesso momento parte `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` come prima riga.
  - L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. **Mai** `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- Gate 4: il diff non tocca `api/`, quindi né backup né riavvio di `pdash-api`; nessuna migrazione.

## Dati e contesto utili

- **Main stack oggi:**
  - nessuno snapshot; il primo fine mese automatico è il 2026-12-31, preso il 2027-01-01;
  - quindi sul main l'anno 2026 mostrerà solo Today in dicembre, e il 2027 sarà "Upcoming" e vuoto fino a fine gennaio 2027.
- **Regola dell'utente:** Draft non compare mai nei report, un deal parte sempre da SIP (già vero per i dati degli snapshot, `api/src/services/pipeline-snapshots.js:23-34`).
- **Dopo questo ciclo:** brainstorming di E2 "Movements over the year" (griglia deal × mesi con l'etichetta ripetuta in ogni mese, variante 1 del mock-up), sullo stesso asse gennaio–dicembre e con la stessa regola di Today.

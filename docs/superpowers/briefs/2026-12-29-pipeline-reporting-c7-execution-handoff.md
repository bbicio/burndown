# Handoff — Pipeline reporting, ciclo 7 (tab Phasing, uscite phasing di Master Data nascoste): avvio dello sviluppo

**Scritto:** 2026-12-29, dopo Brief, Spec e Piano del ciclo 7.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief | `docs/superpowers/briefs/2026-12-28-pipeline-reporting-c7-phasing-brief.md` | `ef056b37` |
| Spec | `docs/superpowers/specs/2026-12-29-pipeline-reporting-c7-phasing-design.md` | `ef056b37` |
| Piano (7 task) | `docs/superpowers/plans/2026-12-29-pipeline-reporting-c7-phasing.md` | `2ea46ebe` |
| Ciclo precedente chiuso (6b) | `docs/superpowers/reports/2026-12-28-pipeline-reporting-c6b-pot-actions-finish-cycle.md` | `4b0c0681`, `70cad24e` |

- Tutte le decisioni sono dell'utente o confermate da lui in chat il 2026-12-28/29:
  - le decisioni 1-10 della Spec;
  - le 6 decisioni del Piano: classe **`high-risk`**, modalità **subagent-driven**, geometria del grafico in un modulo a sé, counter proprio del tab, snapshot on request trasformati in `month_end` sul solo DB del branch, pagina in tre task (Task 3, 4, 5).
- **Non chiedere di nuovo:** si esegue.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso. Niente è stato pushato (`main` locale avanti di 2 commit più questo handoff).

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven, per §6.1: sette task, tre indipendenti (1, 2, 6), interfacce fra moduli puri e pagina.
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus.
- **Classe di rischio:** `high-risk` (money/valute; `js/api.js` caricato da più pagine). Ogni `/code-review` del ciclo gira a effort high; lo skip completo del Gate 3 non si applica.
- **Branch:** `pipeline-reporting-c7-phasing`.

## Primo passo

1. Dal checkout principale, su `main` (contiene `2ea46ebe` e questo handoff):
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-c7-phasing -b pipeline-reporting-c7-phasing
   git -C .claude/worktrees/pipeline-reporting-c7-phasing branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale nel worktree (mai committarlo). `npm ci` nella radice; `api/` non serve (nessun cambio di backend).
3. Leggere Spec e Piano per intero, poi invocare `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere (lezioni di 6a, 6b, E1, E2, Baseline)

- **Ordine dei task:** 1, 2 e 6 in qualunque ordine; 3 dopo 1 e 2; 4 dopo 3; 5 dopo 4; 7 per ultimo. Mai due implementatori insieme, anche per un fix round. Una revisione può girare mentre lavora l'implementatore successivo solo su file disgiunti (Task 6 tocca solo file di Master Data: disgiunto da 1-5, ma **non** da `handbook/restricted/TEST_CASES.md` del Task 5 e da `handbook/public/manual.md`: serializzare quei due file).
- **Dispatch:**
  - nella cartella SDD del piano tre file condivisi, passati per path: vincoli comuni, metodo dei revisori, note di stile (tavole PR-18, PR-23, PR-07a, PR-07b);
  - gli implementatori scrivono il rapporto **con il tool Write** nel path dato;
  - **ogni path da modificare è dentro il worktree**; prima del commit l'implementatore verifica che `git -C <checkout principale> status --short` non stampi nulla;
  - le tavole vanno **aperte** da implementatori e revisori dei Task 3-7, con il confronto riportato;
  - un implementatore che trova un difetto in un file di un altro task lo riporta come concern, non lo corregge.
- **Ricerca dei test che fissano ciò che si cambia:** prima di cambiare una forma o un tag, `grep` dei test che la fissano, non solo del `?v=`. Noti in anticipo:
  - `js/lib/pipeline-reporting-page.test.js` righe ~24-37 (Phasing `aria-disabled` / "Coming soon"), ~134, ~1023, ~1063, ~1946 (`selectTab('phasing')` oggi rifiutato) e il blocco dei `<script>` della pagina;
  - `js/lib/master-pipelines-target-ui.test.js` "the phasing entries stay", `js/lib/master-pipelines-reporting-link.test.js` (link), `js/lib/master-data-guard.test.js:458-459` (`master-pipelines.js?v=2`);
  - i riferimenti a `js/api.js?v=28` in 22 pagine (`grep -rl "api.js?v=28" --include=*.html .`).
- **Cache-busting** (valori su `main` a `2ea46ebe`): `js/api.js` 28→29 e `js/lib/pipeline-reporting-view.js` 8→9 (Task 1); `js/pages/pipeline-reporting.js` 17→18 e `css/pipeline-reporting.css` 14→15 (Task 3, poi invariati); `js/lib/master-pipelines.js` 2→3 e `js/pages/master-pipelines.js` 4→5 (Task 6); `pipeline-phasing.js?v=1`, `pipeline-forecast-chart.js?v=1` nuovi. Un bump per file per branch; modifica letterale del tag, poi nessun BOM, nessun U+FFFD, `git diff --stat` uguale a `--ignore-cr-at-eol`.
- **Parità con Master Data (Task 2):** il test confronta con `phasingTotals`/`filterPhasingRows` di `js/lib/master-pipelines.js` **senza filtro POT**; con il filtro POT la regola è quella del tab Clients (`assignDeals`) e può differire: è voluto (Spec, decisione 2), non è un difetto.
- **Forecast (Task 2, 4):** finestra e `closedUntil` come nei Global Constraints del Piano; on-request mai; sempre EUR; nessun grafico sul phone.
- **Vue dev build:** `toggleMenu` lancia `this.$el.querySelector is not a function` solo nel build di sviluppo (preesistente); non correggerlo qui.
- **Doc dopo ogni fix:** chi corregge il codice rilegge anche le frasi di `docs/` e `handbook/` che lo descrivono; il Task 6 rilegge `docs/pages/config.md` sulle uscite phasing (oggi dice "the phasing entries and buttons stay").
- **Test durante i task:** vitest solo sui file toccati e sulle guardie indicate, dal tool PowerShell, mai dal cwd `c:/…` di Git Bash. In un titolo di test fra apici singoli, niente apostrofi. Nessuna asserzione che non possa fallire.
- **Modifiche ai file:** solo con Edit/Write, mai `node -e`, heredoc con barre rovesciate, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md):
  - nessun `docker compose` sullo stack `burndown`, mai `-v`;
  - Task 7 con `scripts/test-branch.sh up` dal worktree (porte 8081/3001/5433, una branch stack per volta; non smontare quella di un'altra sessione);
  - l'`UPDATE pipeline_snapshots … kind = 'month_end'` del Task 7 va **solo** sul DB del branch (porta 5433 / container del branch), mai su `pdash-db`; il comando esatto nel rapporto;
  - lo stack resta acceso fino al "yes" del Gate 2.
- **Task 7:**
  - foto rilette con Read e rifatte dopo ogni fix; `--settle 3000` o un `waitFor` sul selettore;
  - dati con un deal non EUR (meglio anche uno senza decimali), un deal senza date, due progetti dello stesso deal, un cliente con POT proprio dentro un gruppo con POT;
  - i PNG stanno in `shots/` del worktree, che sparisce con il worktree: il rapporto riporta il confronto PNG per PNG;
  - il coordinatore rilegge almeno la foto del tab a 1440 con il Forecast, quella del phone con il sheet di un mese e il menu "⋯" di Master Data.
- **Prima di rimuovere il worktree** (Gate 4):
  - copiare il ledger SDD (`.superpowers/sdd/<piano>/progress.md`) in `<checkout principale>/.superpowers/cycle-log/`;
  - smontare lo stack di branch solo dopo la risposta dell'utente;
  - spostare la cartella corrente della sessione PowerShell fuori dal worktree.

## Chiusura

- Al commit dell'ultimo task partono in background, entrambi con `model: opus`:
  - la revisione finale dell'intero branch: `/code-review` a **effort high** su `main...HEAD`, con la Review Focus del Piano e le righe `minor (deferred)` e `Ruling:` del ledger, svolta dall'agente senza invocare la skill;
  - `/security-review`, se `node scripts/security-scope.mjs` non stampa `skip` (rendering di dati utente: nomi di proposte, clienti e progetti in tabella, popover, sheet e `<title>` SVG).
- L'esecutore non fa un fix pass: i finding sono il round 1 del Gate 3 (PROCESS.md §6.4).
- Subito dopo `/finish-cycle`. Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.
- **Gate 4:** il diff non tocca `api/`: nessun backup né restart di `pdash-api`, nessuna migrazione; nginx serve i file nuovi senza reload (stesse regole `js/lib/*.js`).

## Dati e contesto utili

- **Decisioni dell'utente da non reinterpretare:**
  - Forecast: **tutti** gli snapshot di fine mese con phasing dell'anno fino ad As of (dei 12 mesi prima, per un anno non iniziato), non gli ultimi tre della tavola;
  - linea As of piena sui mesi chiusi, tratteggiata dopo; linee dei fine mese sempre tratteggiate;
  - Canceled esclusi ovunque nel tab;
  - deal senza date in un popover, solo in Proposal;
  - solo il link "Open in Pipeline reporting" della testata POT di Master Data porta a `tab=phasing`;
  - backend escluso: nessuna rotta cambia.
- **Main stack oggi:** nessuno snapshot di fine mese con phasing; il primo automatico è il 2026-12-31, preso il 2027-01-01. Fino ad allora il Forecast mostra solo la linea As of sul main. Dati DEMO (prefisso `DEMO`) nel DB principale.
- **Regola dell'utente:** Draft non compare mai nei report.
- **Fuori ciclo:** rimozione delle viste phasing di Master Data e delle rotte `/api/reporting/*phasing` (ciclo successivo); l'export XLS resta raggiungibile solo per URL.
- **Dopo questo ciclo:** la serie Pipeline reporting è completa; il prossimo candidato è il ciclo privacy dell'assistente — chiedere all'utente.

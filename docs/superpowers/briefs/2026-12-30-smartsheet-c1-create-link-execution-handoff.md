# Handoff — Smartsheet, ciclo 1 (create e link): avvio dello sviluppo

**Scritto:** 2026-12-30, dopo Spec e Piano.
**Per:** la sessione che esegue il Piano (subagent-driven) e chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit su `main` |
|---|---|---|
| Brief (Scenario 1, ripreso dal parcheggio) | `docs/superpowers/briefs/2026-12-21-smartsheet-integration-brief.md` | già su `main` |
| Spec | `docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md` | `add0e83b`, `b1f06bbf` |
| Piano (6 task) | `docs/superpowers/plans/2026-12-30-smartsheet-c1-create-link.md` | `62d54919` |

- L'integrazione è divisa in tre cicli (scelta dell'utente): **C1** questo (Create, Link, Open, Unlink, collegamento e fotografia salvati); C2 tab Gantt, cache, Refresh, "Link broken"; C3 Timeline di programma e indicatore di slittamento. Il ciclo privacy dell'assistente viene dopo.
- Decisioni dell'utente o approvate in chat il 2026-12-30: le 11 della Spec e le 9 del Piano (classe **`high-risk`**, **subagent-driven**, tabella del collegamento con `id` proprio e `project_id UNIQUE`, fotografia legata al collegamento, fasi senza task abbinati omesse, milestone alla Finish più tardiva, abbinamento senza maiuscole, stub su 4020 in `test-api.js`, `canAccess` in `api/src/services/project-access.js`).
- **Non chiedere di nuovo:** si esegue, salvo il prerequisito sotto.
- Nessun codice scritto. Nessun worktree aperto. Nessuno stack di branch acceso. I commit di Spec, Piano e handoff sono su `main` locale, non pushati (il merge di `/finish-cycle` li porta su `origin`).

## Prerequisito dell'utente (bloccante per il Task 1)

- Nell'account developer Smartsheet **USA**: un foglio template con vista Gantt e dipendenze attive e le colonne Task Name (primaria), Start, Finish, Duration, Predecessors, Milestone (casella), PDash task ID.
- Nel `.env` del checkout principale: `SMARTSHEET_TOKEN` (dal file `C:\Users\Fabrizio.Fortini\Progetti\.smartsheet-token`, **mai stampato**), `SMARTSHEET_TEMPLATE_ID`, `SMARTSHEET_WORKSPACE_ID` (workspace di prova), `SMARTSHEET_SERVICE_ACCOUNT`; `SMARTSHEET_BASE_URL` non serve (default USA).
- Prima di partire chiedere all'utente se è pronto; controllare le variabili stampando solo `set|missing`.

## Dichiarazioni (PROCESS.md §6.1, §6.1b)

- **Modalità:** subagent-driven: migrazione, API nuova, più di 5 file, task indipendenti dichiarati nel Piano. **Il Task 1 lo fa il coordinatore** (serve il template dell'utente e scrive nell'account developer).
- **Modello:** implementatori `model: sonnet`; coordinatore e revisione finale su Opus; revisori dei Task 4 e 6 su Opus.
- **Classe di rischio:** `high-risk` (migrazione 045, permessi, credenziale esterna). Ogni `/code-review` a effort high; lo skip completo del Gate 3 non si applica; `security-scope` chiederà la `/security-review`.
- **Branch:** `smartsheet-c1-create-link`.

## Primo passo

1. Dal checkout principale su `main`:
   ```bash
   git worktree add .claude/worktrees/smartsheet-c1-create-link -b smartsheet-c1-create-link
   git -C .claude/worktrees/smartsheet-c1-create-link branch --show-current
   ```
   Se il secondo comando non stampa il nome del branch, fermarsi. Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale (mai committarlo). `npm ci` nella radice **e in `api/`**.
3. Leggere Spec e Piano per intero, poi `superpowers:subagent-driven-development` sul Piano.

## Regole di esecuzione da non perdere

- **Ordine:** Task 1 (coordinatore) prima di tutti: il suo rapporto `docs/superpowers/reports/2026-12-30-smartsheet-c1-probe.md` fissa endpoint e forma della milestone per i Task 2, 3 e 5. Poi 2 → 3 → 4 → 5; il 6 dopo l'1, contro il contratto del Task 4. Mai due implementatori insieme; 5 e 6 toccano entrambi `TEST_CASES.md`: serializzarli.
- **Task 1:** script fuori repo in `C:\Users\Fabrizio.Fortini\Progetti\pdash-smartsheet-poc\probe-c1.mjs`; crea un foglio `PDash probe <timestamp>` e lo cancella alla fine; non stampa mai token né header. Se nessuna variante di milestone è accettata, Ruling nel ledger (milestone come righe normali con la casella).
- **Backend:** `scripts/run-tests.sh` solo al Task 5, con `git status --porcelain -- api/ test-api.js docker-compose.yml scripts/run-tests.sh` e `git rev-parse HEAD` subito prima, nel rapporto (conta come `<backend-green-sha>` a Gate 1). Lo stub Smartsheet è su `0.0.0.0:4020` nel container `test`, come lo stub LLM su 4010 (`startLlmStub`, `test-api.js` ~riga 5440).
- **Fatti del codice già verificati:** `versionedWrite` blocca per `WHERE id = $1` (da qui `id` proprio sulla tabella); entità registrate in `api/src/services/saved-entities.js` (`entities`, riga ~156); `canAccess` in `api/src/routes/projects.js` riga 26; router progetti montato in `api/src/index.js` riga 69 (`/api/projects` è fra i `PLANNING_WRITE_PREFIXES`, innocuo); testata della vista progetto in `portfolio.html` riga ~364; `dashboardProjectId` impostato in `js/pages/portfolio.js` riga 1107; `showConfirm` in `js/core.js` riga 287; fasi senza date (`phases`), task di proposta e di progetto con date `YYYYMMDD`; ultima migrazione 044.
- **Cache-busting:** `js/pages/portfolio.js` 1→2; `js/lib/smartsheet-view.js` nuovo `?v=1`; `css/portfolio.css` +1 solo se toccato (anche in `program.html`).
- **Copy e regole:** testi esatti nei Global Constraints del Piano; mai ore, importi, ruoli, persone nel foglio; token mai in risposte o log; niente `v-html` sul testo Smartsheet; permalink aperto solo su host `smartsheet.com`/`smartsheet.eu`.
- **Dispatch:** path assoluto del worktree e lista file del task in ogni prompt; rapporto scritto con Write; `git -C <checkout principale> status --short` vuoto prima del commit.
- **Modifiche ai file:** solo Edit/Write; mai `node -e`, Get-Content/Set-Content.
- **Infrastruttura** (CLAUDE.md): nessun `docker compose` sullo stack `burndown`, mai `-v`. **Al merge:** migrazione 045 applicata dal Gate 4; le variabili nuove richiedono di **ricreare** il container `api` (`docker compose up -d api`), non solo il restart della deroga: chiedere conferma esplicita dopo il backup, e prima l'utente aggiunge le variabili al `.env` del checkout principale (già fatto per il Task 1).
- **Verifica visiva (Task 6):** `scripts/shoot.mjs` sullo stack del branch, vista progetto da admin collegata e non collegata, 1440 e 1024, PNG riletti. Prova reale (criterio 13): un Create e un Link sull'account developer al Gate 2.
- **Chiusura:** revisione finale in background al commit dell'ultimo task (PROCESS.md §6.4), insieme alla `/security-review`, poi subito `/finish-cycle`; mai `superpowers:finishing-a-development-branch`.

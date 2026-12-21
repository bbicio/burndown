# Handoff — Pipeline reporting ciclo 4: shell della pagina e Overview

**Scritto:** 2026-12-21, dopo il merge del ciclo 3 (`73b2e0f4`).
**Per:** la sessione che apre il ciclo 4: `/brainstorming`, poi Spec e Piano.

## Stato della serie

| # | Ciclo | Stato |
|---|---|---|
| 1 | Target e pesi | Mergiato 2026-12-18 (`e757ceba`), migrazione 041 |
| 2 | Motore degli snapshot | Mergiato 2026-12-18 (`721f5c6f`), migrazione 042, job di fine mese attivo |
| 3 | Phasing negli snapshot | Mergiato 2026-12-21 (`73b2e0f4`), migrazione 043 |
| **4** | **Pagina: shell e Overview** | **Da aprire** |
| 5 | Grafico, drawer, snapshot manuali | — |
| 6 | Tab Clients | — |
| 7 | Tab Phasing | — |

Il piano dei sette cicli e le decisioni di serie sono in `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` ("Decisioni già prese"): valgono ancora e non si riaprono. I report dei tre cicli chiusi: `docs/superpowers/reports/2026-12-18-pipeline-reporting-c1-target-weights-finish-cycle.md`, `docs/superpowers/reports/2026-12-18-pipeline-reporting-c2-snapshot-engine-finish-cycle.md`, `docs/superpowers/reports/2026-12-21-pipeline-reporting-c3-snapshot-phasing-finish-cycle.md`.

## Da leggere prima

| Cosa | Path |
|---|---|
| Brief per Claude Code: §2 precedenze, §3 decisioni sulle tavole, §5 definizioni, §7 pagina, §7.1 Overview, §8 schermi piccoli, §9 stati | `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` |
| Brief per Claude Design, **§2 (formule normative)** e §4.1 (regole dei movimenti) | `docs/superpowers/design/Pipeline-Reporting/2026-12-17-brief-claude-design-pipeline-reporting.md` |
| Tavole del ciclo: **PR-01, PR-09, PR-10, PR-11, PR-12a, PR-12b, PR-21, PR-25a…PR-25e** | `docs/superpowers/design/Pipeline-Reporting/boards/` (`index.html` con le note) |
| Sorgenti delle tavole (valori esatti, stati) | `source/PipelineReporting.dc.html`, `source/PipelineReportingNav.dc.html`, `source/PipelineReportingResponsive.dc.html` |
| Rotte già pronte | `docs/api/pipeline-snapshots.md` |
| Memoria di progetto | `project_pipeline_reporting_redesign.md` |

Il brief per Claude Code è un input: le sue affermazioni sul codice si verificano in `/brainstorming`, come nei cicli 1-3.

## Contenuto del ciclo 4

Dalla riga 4 della serie e dal brief §7 / §7.1:

- **Nuova pagina** (nome proposto `pipeline-reporting.html`), solo admin e sysadmin: shell (`#app-shell`), testata `.ph`, `v-cloak`, script in `js/pages/`, CSS di pagina.
- **Voce di navigazione** "Pipeline reporting" subito dopo Planning (PR-01): sidebar aperta, rail con tooltip, barra degli schermi piccoli. I non admin non vedono nulla di diverso.
- **Testata:** sottotitolo con anno e data "as of" (più "· read only" su una data passata), menu anno (PR-12b), menu **As of** (PR-12a: Today + ogni snapshot; quelli su richiesta con la loro etichetta), interruttore **Total / Weighted** (predefinito Total).
- **Tab nell'URL**: in questo ciclo funziona solo Overview. Anno, As of, interruttore e Compare vanno nell'URL, così una vista si può condividere.
- **Overview** (brief §7.1, punti 1, 2, 3 e 5):
  - **Compare with:** predefinito lo snapshot di fine mese prima della data As of; disabilitato con "No earlier snapshot to compare with" quando manca.
  - **Tessere:** target, Committed, Total o Weighted amount, Coverage, To be identified / Over target. Ognuna mostra la variazione rispetto alla data di confronto, più la nota "Target changed" e quella sui pesi diversi fra le due date.
  - **Barra di avanzamento per fase**, con il segmento tratteggiato "To be identified" e la tacca del target.
  - **Movimenti** con le righe esclusive e la riga di riconciliazione.
- **Banner di sola lettura** su una data passata (PR-11).
- **Stati** PR-25a…e: caricamento, nessuno snapshot, un solo snapshot, nessun deal, errore. Più "Over target", deal non EUR, pesi diversi fra due snapshot, target pianificato.
- **Tablet e smartphone** dell'Overview (PR-21).

## Confine con il ciclo 5 (non in questo ciclo)

- Il **grafico di evoluzione** (PR-09 lo mostra nell'Overview) e la scelta della data con un clic su una colonna.
- Il **drawer della storia del deal** (PR-13): in questo ciclo una riga dei movimenti non apre nulla, o apre la proposal; lo decide lo Spec.
- La **modale "Take snapshot"** (PR-14), il **tab Snapshots** (PR-19), il banner dello snapshot fallito con Retry (PR-25f).
- Gli stati PR-25g (pesi cambiati) e PR-25h (target pianificato) toccano anche il grafico: qui solo la parte di tessere e note.

Lo Spec dice cosa mostrare al posto delle parti del ciclo 5 (spazio vuoto, pulsante nascosto, tab disabilitati), senza costruirle.

## Fatti verificati oggi (2026-12-21)

- **Dati già serviti dalle rotte del ciclo 2**, tutte `requireAuth, requireAdmin`. Sono descritte in `docs/api/pipeline-snapshots.md`:
  - `GET /api/pipeline-reporting/reading?year&asOf`: per fase, `total`, `weighted`, pesi, target in vigore a `asOf`, `coverage`, `toBeIdentified`. Basta per tessere, barra e nota del target, a una data o all'altra.
  - `GET /api/pipeline-reporting/deals?year&asOf`: le righe dei deal (fase, `feeEur`, cliente, owner, versione). È la base dei movimenti.
  - `GET /api/pipeline-snapshots?year`: alimenta il menu As of (anche `late`, `phasingRecorded`, `failedMonthEnd`).
  - `GET /api/pipeline-years`: dà `offers` per anno e, a un admin, `target` / `scheduledTarget`; alimenta il menu anno.
- **Nessuna rotta né libreria calcola i movimenti.** La classificazione (priorità Lost, Won, New, Advanced, Moved back, Value changed, Removed; un deal una volta sola; riconciliazione) è lavoro di questo ciclo. Lo Spec decide se è una funzione pura in `js/lib/` o `api/src/lib/`, servita da una rotta oppure calcolata nel browser sulle due liste di deal.
- **Navigazione:** `js/nav.js` ha `NAV_MAIN` (Pipeline, Portfolio, Planning) **senza** campo `roles`; solo i `NAV_GROUPS` (Admin, Sysadmin) sono filtrati per ruolo. Una voce principale riservata agli admin è quindi una novità del modello. Test da tenere verdi: `js/lib/nav-model.test.js` (lista degli id), `nav-layout-guard`, `nav-shell-guard`, `nav-tooltip`, `page-head-guard`. Le icone stanno in `js/lib/icons.js`.
- **Nginx:** `nginx.conf` serve ogni pagina radice con `location ~ ^/[A-Za-z0-9_-]+\.html$`, quindi `pipeline-reporting.html` non richiede una regola nuova. Lo verificano `scripts/nginx-serve.test.js` e `scripts/lib/nginx-locations.mjs`.
- **Chart.js** è caricato solo da `portfolio.html` e `program.html` (CDN `chart.js@4.4.0` con SRI), con il pattern `js/lib/chart-today.js`. Serve solo al ciclo 5, se il grafico lo usa.
- **Dati del main stack:**
  - **Nessuno snapshot** in `pipeline_snapshots`. Il primo automatico è quello di fine mese del 2026-12-31, preso il 2027-01-01.
  - Gli anni 2025, 2026 e 2027 non hanno revisioni del target (legacy).
  - Le proposal DEMO stanno nel 2026 (9, una Canceled) e nel 2027 (7).
  - Lo stack di branch clona questi dati: per vedere confronti e movimenti servono snapshot presi sul branch (`POST /api/pipeline-snapshots`) e un target impostato da Master Data.
- **Ultima migrazione:** 043.

## Da decidere nello Spec

1. **Movimenti:** dove vive il calcolo (lib pura condivisa, rotta nuova o browser). Poi i casi limite:
   - un deal che passa da Canceled a una fase aperta;
   - un deal spostato a un altro anno: va in "Removed" da un lato e in "New" dall'altro;
   - una variazione dovuta solo al cambio, con la nota "exchange rate only";
   - la riga Lost, quando la proposal era già Canceled alla data di confronto.

   I test si scrivono sulla regola "le righe sommano alla variazione del Total amount".
2. **Che cosa mostra Overview nelle parti del ciclo 5** (grafico, Take snapshot, tab Clients/Phasing/Snapshots).
3. **Anno senza target** (legacy, come tutti gli anni del main oggi): tessere e barra senza target, oppure un avviso. Il brief §4 dice che l'avviso "Set a target" è solo delle pagine admin di Master Data.
4. **Voce di navigazione riservata:** come si estende il modello di `js/nav.js` (un `roles` sulle voci di `NAV_MAIN`?) senza rompere le guardie.
5. **URL:** nomi dei parametri, valori non validi (anno inesistente, snapshot di un altro anno, `asOf` sconosciuto), interazione con `PDash_pipelineYear` di `pipeline.html` (nuova chiave in `localStorage` = la `keep` Set di `core.js`).
6. **Verifica visiva:** se e come confrontare con le tavole a più larghezze (`scripts/shoot.mjs`, PROCESS.md §6.6), con quali stati e con quali dati sullo stack di branch.
7. **Classe di rischio** (PROCESS.md §6.1b): pagina nuova riservata agli admin, probabilmente nessuna migrazione.

## Da portare avanti dai cicli precedenti

- **Ciclo 2:** l'etichetta di uno snapshot si mostra solo con binding di testo, mai `v-html`. Facoltativi: testo fisso per i fallimenti in `pipeline_snapshot_runs` e un limite di frequenza su `POST /api/pipeline-snapshots`.
- **Ciclo 1:** il sottotitolo della card Pipelines e la nota della lista di Master Data hanno ancora il vecchio testo rispetto a PR-02. Le etichette delle tessere dei pesi sono maiuscole, mentre la tavola le vuole con la sola iniziale maiuscola. Fuori dal perimetro del ciclo 4, salvo decisione diversa.
- **Ciclo 3:** un progetto collegato senza phasing non compare nella lettura `kind=project`. Riguarda il ciclo 7, non questo.

## Processo

- Scenario 1 (nuova feature). `/brainstorming` parte da questo handoff, senza un nuovo `feature-brief`, come i cicli 2 e 3. Lo Spec porta il registro delle decisioni di PROCESS.md §6b.
- **Tavole in ogni dispatch:** implementatori e revisori ricevono i path delle tavole e riportano un confronto tavola-markup.
- Worktree con `git worktree add` (PROCESS.md §6.1b), `.env` copiato dal checkout principale, `npm ci` nella radice e in `api/`. Vitest dal tool PowerShell o da un path `C:/…`.
- Infrastruttura (CLAUDE.md): nessun `docker compose down/up/restart` né `-v` sullo stack `burndown`; per verificare, `scripts/test-branch.sh` e `scripts/run-tests.sh`.

## Primo passo

1. Committare questo handoff (l'utente decide se su un ramo o con un commit diretto).
2. Leggere quanto elencato in "Da leggere prima" e aprire le tavole del ciclo.
3. Avviare `/brainstorming` sul ciclo 4 con le verifiche sul codice qui sopra. Alla fine dichiarare modalità, modello e classe di rischio (PROCESS.md §6.1, §6.1b).

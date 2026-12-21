# Handoff — Pipeline reporting ciclo 5: grafico, drawer della storia, snapshot manuali, tab Snapshots

**Scritto:** 2026-12-21, dopo il merge del ciclo 4 (`8ead2fbb`).
**Per:** la sessione che apre il ciclo 5: `/brainstorming`, poi Spec e Piano.

## Stato della serie

| # | Ciclo | Stato |
|---|---|---|
| 1 | Target e pesi | Mergiato 2026-12-18 (`e757ceba`), migrazione 041 |
| 2 | Motore degli snapshot | Mergiato 2026-12-18 (`721f5c6f`), migrazione 042, job di fine mese attivo |
| 3 | Phasing negli snapshot | Mergiato 2026-12-21 (`73b2e0f4`), migrazione 043 |
| 4 | Pagina: shell e Overview | Mergiato 2026-12-21 (`8ead2fbb`), solo frontend |
| **5** | **Grafico, drawer, snapshot manuali, tab Snapshots** | **Da aprire** |
| 6 | Tab Clients | — |
| 7 | Tab Phasing | — |

Le decisioni di serie sono in `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` ("Decisioni già prese"): valgono ancora e non si riaprono. Il ciclo 4 è descritto dal suo Spec `docs/superpowers/specs/2026-12-21-pipeline-reporting-c4-overview-design.md` (§7 elenca le parti lasciate a questo ciclo) e dal report `docs/superpowers/reports/2026-12-21-pipeline-reporting-c4-overview-finish-cycle.md`.

## Da leggere prima

| Cosa | Path |
|---|---|
| Brief per Claude Code: §3 (P3: nessun cap sul grafico), §7 testata (Take snapshot), §7.1 punti 4, 6, 7, §7.4, §8, §9 | `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` |
| Brief per Claude Design, §2 (formule normative) | `docs/superpowers/design/Pipeline-Reporting/2026-12-17-brief-claude-design-pipeline-reporting.md` |
| Tavole del ciclo: **PR-09** (grafico nell'Overview), **PR-13** (drawer), **PR-14** (modale), **PR-19** (tab Snapshots), **PR-25b** (pulsante "Take first snapshot"), **PR-25f…PR-25h**, **PR-21** (tablet e smartphone dell'Overview) e **PR-24** (tab Snapshots a schede sul telefono, Take snapshot in fondo); PR-20 è la variante scartata, solo riferimento | `docs/superpowers/design/Pipeline-Reporting/boards/` (`index.html` con le note) |
| Sorgenti delle tavole | `source/PipelineReporting.dc.html` (stati `drawer=true`, `modal=true`, `tab=snapshots`, `state=failedsnap / weights / scheduled`), `source/PipelineReportingResponsive.dc.html` |
| Pagina com'è oggi | `docs/pages/pipeline-reporting.md`, `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `js/lib/pipeline-reporting-view.js` |
| Rotte | `docs/api/pipeline-snapshots.md` |
| Memoria di progetto | `project_pipeline_reporting_redesign.md` |

Il brief per Claude Code è un input: le sue affermazioni sul codice si verificano in `/brainstorming`.

## Contenuto del ciclo 5

Dalla riga 5 della serie e dal brief:

- **Grafico di evoluzione** (§7.1 punto 4, PR-09):
  - una colonna impilata per ogni snapshot di **fine mese** più Today; gli snapshot su richiesta non si disegnano;
  - linea del target a gradini, con un rombo magenta e un'etichetta a ogni cambio (motivo al passaggio del mouse);
  - un cambio pianificato tratteggiato oltre Today, con un rombo vuoto (PR-25h);
  - un marcatore "W" fra due colonne con pesi diversi (PR-25g);
  - un clic su una colonna imposta As of.
  - Va fra la barra e i Movimenti (Spec c4 §5).
- **Drawer della storia del deal** (§7.1 punto 6, PR-13):
  - drawer a destra di 560px, a tutto schermo sul telefono;
  - intestazione con nome, cliente, POT e owner;
  - tessere: fase attuale, fee, "in stage since";
  - linea del fee nel tempo;
  - timeline di snapshot (marcatori quadrati) e cambi di fase (punti magenta, chi l'ha spostato, fee prima → dopo);
  - "Open cost grid ↗"; nessun valore pesato.
  - Si apre dal nome del deal nei Movimenti: oggi quel nome è un link a `costgrid.html` nella stessa scheda (decisione 8 dello Spec c4).
  - Risponde alla domanda posta dall'utente al Gate 3 del ciclo 4: dove si vede tutta la storia di un deal lungo la pipeline. I Movimenti mostrano solo la variazione netta fra due date.
- **Take snapshot** (§7 testata, §7.1 punto 7, PR-14):
  - pulsante nella testata, disabilitato su una data passata; icona con tooltip sul tablet, in fondo al tab sul telefono;
  - modale con un'etichetta facoltativa ("shown in the As of menu"), che spiega cosa si registra e che lo snapshot non si modifica né si cancella;
  - "Take first snapshot" nella riga di PR-25b.
- **Tab Snapshots** (§7.4, PR-19):
  - riga "Snapshots are taken at every month-end and on request. They are never edited or deleted.";
  - tabella: as of, pill di tipo, pill Late / Failed, etichetta, preso il + da chi, deal, Total, Weighted, pesi;
  - card **Target history**, in sola lettura ("Edited in Master Data");
  - banner dello snapshot di fine mese fallito, con **Retry snapshot** (PR-25f).
- **Tab nell'URL:** Snapshots diventa un tab vero (oggi `?tab=` diverso da `overview` ricade su Overview). Clients e Phasing restano "Coming soon" fino ai cicli 6 e 7.

## Fatti verificati oggi (2026-12-21)

- **Rotte già servite**, tutte `requireAuth, requireAdmin`; dettaglio in `docs/api/pipeline-snapshots.md`:
  - `GET /api/pipeline-snapshots?year`: ogni snapshot ha già `kind`, `label`, `takenAt`, `takenBy`, `late`, `weights`, `deals`, `total`, `weighted` dell'anno, più `failedMonthEnd`. Basta per la tabella del tab Snapshots e, filtrando i `month_end`, per le colonne del grafico.
  - `POST /api/pipeline-snapshots` `{ label? }`: crea uno snapshot `on_request`. Etichetta oltre 80 caratteri o non testo → `400 SNAPSHOT_RULE`.
  - `POST /api/pipeline-snapshots/retry`: rifà il fine mese dell'ultimo mese. Risponde `409 SNAPSHOT_EXISTS` o `409 SNAPSHOT_BUSY`.
  - `GET /api/pipeline-years/:id/targets`: la storia del target, dalla più recente, per la card e per i gradini del grafico. `GET /api/pipeline-years` dà anche `scheduledTarget`.
- **Manca una rotta per la storia di un singolo deal.** Il ciclo 2 ha deciso (`docs/api/pipeline-snapshots.md`, "Stage history"): nessuna tabella di eventi. Chi ha spostato un deal, quando, e i giorni nella fase si ricavano da `change_log` (`entity_type = 'cost_grid_version'`, `snapshot->>'pipeline'`, `user_id`, `at`) sulle versioni della proposal, più le righe degli snapshot. Il lettore nasce con il ciclo che lo usa: questo per il drawer, il 6 per i giorni nella fase. Prima della migrazione 037 non c'è storia. **Il ciclo 5 ha quindi una parte di backend**, almeno una rotta di lettura nuova; nessuna migrazione prevista.
- **Il fee "prima → dopo" di un cambio di fase** non è un campo di `change_log`. Lo snapshot di `cost_grid_version` porta l'intestazione della versione e la `structure`, non un fee calcolato. Va deciso nello Spec.
- **Chart.js** è caricato solo da `portfolio.html` e `program.html`: `chart.js@4.4.0/dist/chart.umd.min.js` con SRI e `crossorigin`, e il pattern `js/lib/chart-today.js`. Una CDN in una pagina nuova passa da `scripts/cdn-integrity-guard.test.js` e dalla CSP (`scripts/security-headers-guard.test.js`).
- **La pagina oggi** (`docs/pages/pipeline-reporting.md`):
  - nessuno spazio riservato al grafico;
  - nessun Take snapshot;
  - tab Clients / Phasing / Snapshots con `aria-disabled="true"` e senza `aria-controls` / `tabpanel`;
  - `resolveReportingState` riporta sempre `tab: 'overview'`;
  - liste di snapshot e letture in cache per anno e per (anno, asOf), compresa la lettura `today`, per tutta la sessione;
  - il contatore di richiesta (`createRequestCounter`) scarta le risposte superate.
- **Dati del main stack** (letti oggi): nessuno snapshot e nessuna revisione del target; `change_log` ha già righe `cost_grid_version`, quindi il drawer ha una storia reale anche senza snapshot. Il primo snapshot automatico è il fine mese del 2026-12-31, preso il 2027-01-01. Sullo stack di branch si ottengono uno snapshot `on_request` per chiamata (`POST /api/pipeline-snapshots`) e un solo `month_end` con `retry`. **Un grafico con più colonne di fine mese richiede dati preparati apposta**: righe inserite nel DB dello stack di branch, oppure uno script di seed.
- **Ultima migrazione:** 043.

## Da decidere nello Spec

1. **Storia del deal:**
   - rotta (nome, forma, `requireAdmin`);
   - fonte dei cambi di fase (`change_log`) e della linea del fee (le righe degli snapshot del deal, o il fee ricalcolato dalla `structure` del registro);
   - cosa mostrare prima della migrazione 037 o senza snapshot;
   - "in stage since" quando la fase non è mai cambiata dentro il registro.
2. **Grafico:**
   - Chart.js (come Portfolio e Program) o SVG disegnato a mano;
   - fonte dei dati (`GET /api/pipeline-snapshots` filtrato sui `month_end` più la lettura Today, gradini da `/:id/targets`);
   - il clic su una colonna;
   - la lettura Weighted;
   - tablet e telefono.
3. **Take snapshot:**
   - le cache da invalidare dopo il `POST`: lista degli snapshot, menu As of e Compare predefinito;
   - lo stato del pulsante su una data passata;
   - la gestione di `SNAPSHOT_RULE`.
4. **Tab Snapshots e fallimento:**
   - il valore `tab` nell'URL e il ripiego;
   - il testo mostrato nel banner PR-25f: oggi `failedMonthEnd.error` è il testo dell'errore registrato dal job (vedi "Da portare avanti");
   - la risposta a `409 SNAPSHOT_EXISTS` / `SNAPSHOT_BUSY` del Retry.
5. **Tab accessibili:** con un secondo tab attivo servono `aria-controls`, `tabpanel` e le frecce fra i tab (riga minore del ciclo 4).
6. **Pulsanti "Open in Pipeline reporting" di Master Data** (`master-pipelines.html`, oggi disabilitati con "Not available yet."): abilitarli qui (anno nell'URL) o in un ciclo a parte. `docs/prd/master-data.md` dice ancora "shown disabled until that page exists".
7. **Lettura live a due richieste** (ciclo 4, Gate 3 F4): le tessere vengono da `reading`, le righe dei Movimenti da `deals`. La riconciliazione Total oggi prende i due estremi dalle liste dei deal. Se questo ciclo tocca comunque il backend, una lettura live unica è un'opzione, non un obbligo.
8. **Verifica visiva:** stati, larghezze e dati sullo stack di branch (vedi "Dati del main stack"), con `scripts/shoot.mjs` (PROCESS.md §6.6).
9. **Classe di rischio** (PROCESS.md §6.1b): una rotta nuova sotto `requireAdmin` e un'azione che scrive (Take snapshot) → probabilmente high-risk (permessi).

## Da portare avanti dai cicli precedenti

- **Ciclo 4** (`docs/superpowers/reports/2026-12-21-pipeline-reporting-c4-overview-finish-cycle.md`, "Roadmap notes"):
  - differenze estetiche aperte: a capo dell'etichetta dell'achievement e altezza del banner "Back to today" a 390px, a capo della testata a 1024px;
  - il bordo del banner d'errore uguale al fondo;
  - il sottotesto "Set when the pipeline was created" della tessera del target, non reso;
  - la cache della lettura `today` per tutta la sessione;
  - il bump transitivo dei `?v=` non è guardato da un test (B-200).
- **Ciclo 2:**
  - l'etichetta di uno snapshot solo con binding di testo, mai `v-html`;
  - facoltativi: testo fisso per i fallimenti in `pipeline_snapshot_runs`, che con PR-25f diventa testo mostrato all'utente, e un limite di frequenza su `POST /api/pipeline-snapshots`, che con il pulsante diventa raggiungibile da un clic.
- **Ciclo 1:** i residui di testo di Master Data rispetto a PR-02. Fuori perimetro, salvo decisione diversa.
- **Ciclo 3:** un progetto collegato senza phasing non compare nella lettura `kind=project`. Riguarda il ciclo 7.

## Processo

- Scenario 1 (nuova feature). `/brainstorming` parte da questo handoff, senza un nuovo `feature-brief`, come i cicli 2-4. Lo Spec porta il registro delle decisioni di PROCESS.md §6b.
- **Tavole in ogni dispatch:** implementatori e revisori ricevono i path delle tavole e riportano un confronto tavola-markup. Nel ciclo 4 la verifica visiva ha trovato un difetto che i test non vedevano (chiavi dei pesi lette con la maiuscola): i fixture dei test seguono la forma reale delle risposte API.
- Worktree con `git worktree add` (PROCESS.md §6.1b), `.env` copiato dal checkout principale, `npm ci` nella radice e, con una rotta nuova, in `api/`. Vitest dal tool PowerShell.
- Infrastruttura (CLAUDE.md): nessun `docker compose down/up/restart` né `-v` sullo stack `burndown`; per verificare, `scripts/test-branch.sh` e `scripts/run-tests.sh`. Con una rotta nuova, Gate 4 riavvia `pdash-api` (unica deroga).

## Primo passo

1. Committare questo handoff.
2. Leggere quanto elencato in "Da leggere prima" e aprire tutte le tavole del ciclo (PROCESS.md §6.6.1).
3. Avviare `/brainstorming` sul ciclo 5 con le verifiche qui sopra. Alla fine dichiarare modalità, modello e classe di rischio (PROCESS.md §6.1, §6.1b).

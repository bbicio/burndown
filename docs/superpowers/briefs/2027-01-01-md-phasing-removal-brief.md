# Brief — Rimozione delle viste phasing di Master Data e dell'export XLS

**Brief started:** 2027-01-01 17:15
**Scenario:** 2 (evoluzione)
**Origine:** voce aperta della serie Pipeline reporting ("removing the Master Data phasing views and `/api/reporting/*phasing` routes", ciclo 7 `6d325f5b`); decisione dell'utente del 2027-01-01 di eliminare del tutto la funzionalità, export XLS compreso, con 404 sulle vecchie URL.

## Comportamento attuale (main a `7268bc06`)

**Vista Phasing di Master Data** (`master-pipelines.html`, livello `phasing`)
- Raggiungibile solo da URL `?year=Y&phasing=proposal|project` (`parseMdpUrl`/`buildMdpUrl`, `js/lib/master-pipelines.js` righe 18-33): gli ingressi (menu riga, menu scheda, header POT, righe 483-485, 575-578, 723-731) sono dietro `v-if="phasingEntries"`, che legge `MD_PHASING_ENTRIES_ENABLED = false` (`js/lib/master-pipelines.js` riga 7, `js/pages/master-pipelines.js` riga 5).
- Markup: "VIEW C" righe 897-989 (toolbar Stage/Client/POT, All in EUR | Original currency, tabella mesi, footer) e CSS `.mdp-phasing-*`/`.mdp-ph-*` nello `<style>` della pagina (righe 73, 184-187, 226, 298-299, 314-315 e il blocco tabella).
- Stato e metodi in `js/pages/master-pipelines.js`: `phasingMode`, `phasing`, `phasingYearLoaded`, `phFilter`, `phAmounts` (righe 18-28), computed `ph*` (righe 153-191), ramo `phasing` di `applyState` (righe 286-290), toggle `md-layout--wide` (riga 301), breadcrumb (riga 314), `resetPhasing`/`ensurePhasing`/`toggleStage`/`clearPhFilter`/`cellCode`/`cellValue`/`rowTotal`/`rowHasAmounts`/`rowHref`/`rowSub`/`rowCur` (righe 707-753).
- Funzioni pure usate solo da questa vista: `rowMonthAmount`, `rowCurrency`, `filterPhasingRows`, `phasingTotals`, `stageCounts` (`js/lib/master-pipelines.js` righe 92-140, bridge riga 156-157).
- Client API: `Api.reporting.phasing` e `Api.reporting.projectPhasing` (`js/api.js` righe 242-243), chiamati solo da `ensurePhasing` (riga 718).
- Export XLS: link `Export XLS` solo in modalità Proposal (riga 908) verso `/api/exports/phasing?year=`.

**Route**
- `GET /api/reporting/phasing` (`api/src/routes/reporting.js` righe 204-247): ogni versione non Draft dell'anno, mesi tagliati all'anno con `clipToYear`, totali in EUR. Conta ogni versione di una proposta, non solo quella di riferimento (**B-443**).
- `GET /api/reporting/project-phasing` (righe 250-290): `projects.phasing` dei progetti delle versioni dell'anno, Draft e Canceled esclusi.
- `GET /api/exports/phasing` (`api/src/routes/exports.js` righe 264-fine route): XLS con foglio € e foglio ore, versioni di riferimento Committed + Anticipated, `phasingByVersion(rows, { perRowRate: true })`, `clipToYear`.

**Codice condiviso**
- `api/src/services/phasing.js`: `versionPhasingRows` ha tre filtri — `{ versionIds }` (snapshot), `{ year, referenceOnly, stages }` (solo export), `{ year }` (solo `/reporting/phasing`); `projectPhasingRows` ne ha due — `{ versionIds }` (snapshot), `{ year, excludeStages }` (solo `/reporting/project-phasing`).
- `api/src/lib/phasing.js`: `clipToYear` usato solo dalle tre route; l'opzione `perRowRate` di `phasingByVersion` usata solo dall'export. `monthsBetween`, `distribute`, `phasingByVersion`, `projectMonths`, `roundMonth`, `phasingReading` servono agli snapshot e alla lettura "as of".
- Commenti di testa di `services/phasing.js` e `lib/phasing.js` elencano le tre route come consumatori.

**Test che dipendono dalle parti da rimuovere**
- `test-api.js` `testPhasingRoutes` (PHS-01..05, riga ~1910): fissano i numeri del calcolo (mesi a cavallo d'anno, USD a cambio 2, versione senza date, phasing di progetto) attraverso le vecchie route e l'XLS; passano `ph`/`pp` a `testSnapshotPhasing`, dove **SNP-15** confronta la lettura dello snapshot con le vecchie route.
- `api/src/lib/phasing.test.js`: test di `clipToYear` (righe 83-87, 116-118) e di `perRowRate` (riga 130).
- `js/lib/master-pipelines.test.js`, `master-pipelines-target-ui.test.js` (flag), `master-pipelines-pot-details.test.js` (Export XLS riga 163, `phasingTotals` riga 175, testi della vista), `js/lib/pipeline-phasing.test.js` (parità con `phasingTotals`/`filterPhasingRows`, righe 119-138).
- `handbook/restricted/TEST_CASES.md`: PHS-01..05, SNP-15, MD-04 (parte phasing), PP-39, PP-40, PTU-07 (nota sulle URL), PRO-65 (parità con Master Data).

**Documenti che descrivono la funzione**
- `handbook/restricted/ARCHITECTURE.md` righe 1185-1186, 1195; `docs/api/exports.md` (dice che l'XLS è "still live"); `docs/prd/notifications.md` riga 13; `docs/pages/config.md` (riga 15 e sezioni phasing); `docs/pages/pipeline.md` riga 128; `docs/api/services.md` riga 50; `docs/api/lib.md`; `CLAUDE.md` riga dell'elenco route di `exports.js`; `docs/BACKLOG.md` B-443 (open).
- `handbook/public/manual.md` riga 632 già indica la tab Phasing di Pipeline reporting come luogo del phasing.

## Comportamento atteso

- `master-pipelines.html` non ha più il livello `phasing`: un URL `?year=Y&phasing=…` apre la pagina come senza il parametro `phasing` (lista o POT dell'anno, secondo gli altri parametri).
- Non esistono più `MD_PHASING_ENTRIES_ENABLED`, gli ingressi `phasingEntries`, il markup/CSS della vista, lo stato e i metodi `ph*`/phasing della pagina, le funzioni pure usate solo dalla vista, `Api.reporting.phasing`/`projectPhasing`.
- `GET /api/reporting/phasing`, `GET /api/reporting/project-phasing` e `GET /api/exports/phasing` rispondono 404 (route rimosse).
- Il codice rimasto senza chiamanti è rimosso: `clipToYear`, l'opzione `perRowRate`, i filtri `{ year }`/`{ year, referenceOnly, stages }` di `versionPhasingRows` e `{ year, excludeStages }` di `projectPhasingRows`, con i rispettivi test unitari e i commenti che citano le route.
- La copertura del calcolo fissata da PHS-01..03 passa su `GET /api/pipeline-reporting/phasing?asOf=today` (kind `proposal` e `project`) con la stessa fixture; PHS-04 e PHS-05 sulle vecchie route spariscono; SNP-15 è rimosso o riformulato senza le vecchie route.
- B-443 chiuso come risolto dalla rimozione.
- Documentazione allineata: nessun documento vivo descrive le route, l'XLS o la vista come esistenti.

## Vincoli

- Nessuna migrazione. Al merge serve il riavvio di `pdash-api` (route rimosse) — la derogazione di `/finish-cycle` Gate 4 step 7.
- Cache-busting: bump `?v=N` di ogni riferimento a `js/api.js` e `js/lib/master-pipelines.js` (e di `js/pages/master-pipelines.js` se versionato); `css/style.css` solo se si tocca `md-layout--wide` (vedi domande aperte).
- Regola dei simboli rimossi (CLAUDE.md): ogni task che rimuove una funzione, route o metodo `Api.*` elenca nei **Files** tutti i test trovati con `grep -rln '<name>' js/lib scripts api/src test-api.js`.
- `scripts/save-contract-guard.test.js`: nessun metodo `Api.*` di scrittura coinvolto (i due rimossi sono letture); `scripts/doc-paths-guard.test.js` e `architecture-guard.test.js` devono restare verdi dopo le modifiche a ARCHITECTURE.md.
- Testi utente in inglese.
- **Security surface:** yes — route (solo rimozione di tre route admin in lettura; nessuna route nuova, nessun input nuovo).

## Criteri di accettazione

1. `GET /api/reporting/phasing?year=Y`, `GET /api/reporting/project-phasing?year=Y` e `GET /api/exports/phasing?year=Y` come admin rispondono 404.
2. `/master-pipelines.html?year=Y&phasing=proposal` e `&phasing=project` mostrano la pagina dell'anno senza vista phasing e senza errori in console.
3. `grep -rn "MD_PHASING_ENTRIES_ENABLED\|phasingEntries\|filterPhasingRows\|phasingTotals(\|clipToYear\|perRowRate\|reporting/phasing\|reporting/project-phasing\|exports/phasing\|projectPhasing" js api/src test-api.js *.html` non trova nulla (esclusi i nomi omonimi di altre funzionalità, es. `phasingTotals` di `js/pages/costgrid.js`, da distinguere nel Plan).
4. `versionPhasingRows` e `projectPhasingRows` accettano solo `{ versionIds }`.
5. `test-api.js` verifica su `/api/pipeline-reporting/phasing?asOf=today` gli stessi numeri di PHS-01..03 (A: gen 20 h/2000, feb 20 h/2000, mar 10 h/1000, dicembre dell'anno prima escluso; B: nov e dic 10 h/500 USD, `amountEur` 250; C senza mesi e `phased` false; progetto gen 1000, feb 500) e `scripts/run-tests.sh` è verde.
6. `npm test` e i test backend (`cd api && node --test`) verdi.
7. B-443 chiuso in `docs/BACKLOG.md` con la verifica; i documenti elencati in "Comportamento attuale" aggiornati; i casi PHS/SNP-15/MD-04/PP-39/PP-40/PTU-07/PRO-65 di TEST_CASES.md rimossi o riscritti.
8. La tab Phasing di Pipeline reporting e gli snapshot continuano a dare gli stessi numeri (SNP-13, SNP-14, SNP-17, PRO-64 invariati e verdi).

## Scope escluso (confermato dall'utente)

- Nessun export sostitutivo (nessun Export XLS nella tab Phasing di Pipeline reporting).
- Pipeline reporting invariato: route `/api/pipeline-reporting/phasing`, tab Phasing, cattura degli snapshot, filtri `{ versionIds }` dei servizi.
- Gli altri phasing invariati: card Monthly Phasing del cost grid, phasing di `project-config.html`.
- Le tre route CSV senza UI di `exports.js` e la dipendenza `xlsx` (upload timesheet, `seed-smoke.js`) restano.

## Domande aperte per /brainstorming

1. **`md-layout--wide`** (`css/style.css` righe 230-231) serve solo al livello phasing: rimuoverlo comporta il bump di `style.css` su ogni pagina (guard `foundations-guard`); lasciarlo è CSS morto. Quale delle due?
2. **SNP-15:** rimuoverlo, o riformularlo come confronto tra lettura snapshot e valori attesi espliciti (già coperti da SNP-14 + PHS riscritti)?
3. **PRO-65** (parità con Master Data): rimuoverlo o sostituirlo con un caso di parità diverso?
4. **Redirect del parametro `phasing`:** basta ignorarlo (comportamento atteso) o va riscritto l'URL senza il parametro (`history.replaceState`)?

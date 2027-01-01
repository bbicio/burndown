# Rimozione delle viste phasing di Master Data e dell'export XLS — design spec

**Date:** 2027-01-01
**Brief started:** 2027-01-01 17:15
**Brief:** `docs/superpowers/briefs/2027-01-01-md-phasing-removal-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (rimozione di `GET /api/reporting/phasing`, `GET /api/reporting/project-phasing`, `GET /api/exports/phasing`, tutte admin in lettura); nessuna route nuova, nessun input nuovo, nessun permesso cambiato
**Backlog:** B-443

## 1. Fatti verificati (2027-01-01, su `main` a `7268bc06`)

Il comportamento attuale, con righe e file, è nel Brief ("Comportamento attuale"). In sintesi:

- La vista Phasing di `master-pipelines.html` (VIEW C, righe 897-989) si apre solo da URL `?year=Y&phasing=proposal|project`; i suoi ingressi sono dietro `MD_PHASING_ENTRIES_ENABLED = false` (`js/lib/master-pipelines.js` riga 7). Legge `Api.reporting.phasing`/`projectPhasing` (`js/api.js` righe 242-243) e offre il link `Export XLS` (riga 908).
- `GET /api/reporting/phasing` e `/project-phasing` (`api/src/routes/reporting.js` righe 204-290) e `GET /api/exports/phasing` (`api/src/routes/exports.js` riga 264) sono i soli chiamanti di `clipToYear`, dell'opzione `perRowRate` di `phasingByVersion` (`api/src/lib/phasing.js`) e dei filtri per anno di `versionPhasingRows`/`projectPhasingRows` (`api/src/services/phasing.js`).
- `.md-layout--wide` (`css/style.css` righe 230-231) è impostata solo dal livello phasing (`js/pages/master-pipelines.js` riga 301); `js/lib/master-data-guard.test.js` righe 370-371 la pinna.
- `ACTIVE_STAGES`, `rowMonthAmount`, `rowCurrency`, `filterPhasingRows`, `phasingTotals`, `stageCounts` di `js/lib/master-pipelines.js` sono usati solo dalla vista (e dai loro test, più il test di parità di `js/lib/pipeline-phasing.test.js` righe 119-138). `js/lib/pipeline-phasing.js` ha un suo `ACTIVE_STAGES` locale, non toccato.
- `test-api.js` `testPhasingRoutes` (PHS-01..05) fissa i numeri del calcolo attraverso le vecchie route; passa `ph`/`pp` a `testSnapshotPhasing`, dove SNP-15 confronta la lettura dello snapshot con esse.
- `phasingTotals` di `js/pages/costgrid.js` riga 306 è una computed della card Monthly Phasing del cost grid, omonima e non coinvolta.

## 2. Design

### 2.1 Caratterizzazione prima della rimozione

Il primo task aggiunge a `test-api.js`, nella stessa funzione e con la stessa `phasingFixture`, i controlli su `GET /api/pipeline-reporting/phasing?year=<year>&asOf=today`:

- `kind=proposal`: entità di A con mesi `{ <year>-01: 20 h / 2000 / 2000 €, <year>-02: 20 h / 2000 / 2000 €, <year>-03: 10 h / 1000 / 1000 € }` e nessun mese dell'anno precedente; B con `<year>-11` e `<year>-12` a 10 h, `amountOriginal` 500, `amountEur` 250; C con `months` vuoto e `phased` false.
- `kind=project`: il progetto generato da A con `<year>-01` 1000 e `<year>-02` 500, `hours` null, nessun mese dell'anno precedente.

I nuovi controlli prendono gli ID PHS-01 (mesi per proposta), PHS-02 (importi in EUR) e PHS-03 (phasing di progetto). Girano accanto ai vecchi controlli in un run di `scripts/run-tests.sh` mentre le vecchie route esistono ancora: il verde prova che la route di Pipeline reporting dà gli stessi numeri. Solo dopo parte la rimozione.

### 2.2 Rimozione frontend

- `master-pipelines.html`: VIEW C, i blocchi `v-if="phasingEntries"` (menu riga, menu scheda, header POT), le regole CSS `.mdp-phasing-*` e `.mdp-ph-*` dello `<style>` della pagina e quelle che nascondono/mostrano `.mdp-phasing-btn`/`.mdp-phasing-menu` nei media query. Il link "Open in Pipeline reporting" dell'header POT resta.
- `js/pages/master-pipelines.js`: `phasingEntries`, `phasingMode`, `phasing`, `phasingYearLoaded`, `phFilter`, `phAmounts`, `activeStages`; computed `phState`…`phForeignCurrencies`; ramo `phasing` di `applyState` e parametro `phasing`; toggle di `md-layout--wide`; voce del breadcrumb; metodi `resetPhasing`, `ensurePhasing`, `toggleStage`, `clearPhFilter`, `cellCode`, `cellValue`, `rowTotal`, `rowHasAmounts`, `rowHref`, `rowSub`, `rowCur` e il commento "Phasing cells". Ogni metodo si rimuove solo dopo aver verificato con grep che non ha altri chiamanti nella pagina.
- `js/lib/master-pipelines.js`: `MD_PHASING_ENTRIES_ENABLED`, `ACTIVE_STAGES`, `PHASING_MODES`, `rowMonthAmount`, `rowCurrency`, `filterPhasingRows`, `emptyTotal`, `phasingTotals`, `stageCounts` e le loro voci nel bridge `window`. `parseMdpUrl` restituisce `{ year, pot }` e ignora `phasing`; `buildMdpUrl` non accetta più `phasing`. L'URL non viene riscritto.
- `js/api.js`: `Api.reporting.phasing` e `Api.reporting.projectPhasing`.
- `css/style.css`: le due regole `.md-layout--wide`.
- Test: `js/lib/master-pipelines.test.js`, `master-pipelines-target-ui.test.js`, `master-pipelines-pot-details.test.js` perdono i casi delle parti rimosse e ne guadagnano uno che pinna l'assenza (nessun `phasing` in `parseMdpUrl`, nessuna VIEW C, nessun `exports/phasing` nella pagina); `js/lib/pipeline-phasing.test.js` perde il test di parità; `js/lib/master-data-guard.test.js` perde le asserzioni su `.md-layout--wide`.
- Cache-busting: bump di ogni `?v=N` di `js/api.js`, `js/lib/master-pipelines.js`, `js/pages/master-pipelines.js` (se versionato) e `css/style.css` in tutte le pagine che li caricano, allo stesso nuovo `N` per file.

### 2.3 Rimozione backend

- `api/src/routes/reporting.js`: le route `/phasing` e `/project-phasing` e gli import da `../lib/phasing` e `../services/phasing` rimasti senza uso.
- `api/src/routes/exports.js`: la route `/phasing` e gli import rimasti senza uso; le tre route CSV restano.
- `api/src/services/phasing.js`: `versionPhasingRows` e `projectPhasingRows` accettano solo `{ versionIds }`; l'import di `referenceVersionsCte` si rimuove se resta senza uso; commento di testa aggiornato (consumatori: snapshot e lettura "as of").
- `api/src/lib/phasing.js`: `clipToYear` e l'opzione `perRowRate` (con il suo commento) rimossi, export aggiornato, commento di testa aggiornato.
- `api/src/lib/phasing.test.js`: i test di `clipToYear` e `perRowRate` rimossi.
- `test-api.js`: i vecchi PHS-01..05 e SNP-15 rimossi; `testSnapshotPhasing` non riceve più `ph`/`pp`; la sessione `plain`, oggi creata per PHS-05 e passata a `testSnapshotPhasing` (SNP-19), la ottiene `testSnapshotPhasing` stessa.

### 2.4 Documentazione

- `handbook/restricted/ARCHITECTURE.md`: righe delle tre route rimosse dalla tabella API; ogni altra menzione della vista phasing di Master Data.
- `docs/api/exports.md`, `docs/api/lib.md`, `docs/api/services.md`, `docs/pages/config.md`, `docs/pages/pipeline.md`, `docs/prd/notifications.md`, la riga di `api/src/routes/exports.js` nel file-structure di `CLAUDE.md`: nessuna frase descrive più le route, l'XLS o la vista come esistenti.
- `handbook/restricted/TEST_CASES.md`: PHS-01..03 riscritti sulla route di Pipeline reporting; PHS-04, PHS-05, SNP-15, PP-39, PP-40, PRO-65 rimossi; MD-04 e PTU-07 senza la parte sulle URL phasing.
- `docs/BACKLOG.md`: B-443 chiuso con la verifica (route rimossa).
- `handbook/public/manual.md`: già corretto (riga 632); verificare che nessun'altra riga citi la vista.

### 2.5 Test e deploy

- `npm test`, `cd api && node --test src/**/*.test.js`, `scripts/run-tests.sh` (una volta al Gate 1, più quella di caratterizzazione del primo task).
- Nessuno screenshot: nessuna UI nuova.
- Nessuna migrazione. Al merge riavvio di `pdash-api` (derogazione di `/finish-cycle` Gate 4 step 7).

## 3. Scope escluso

- Nessun export sostitutivo nella tab Phasing di Pipeline reporting.
- Pipeline reporting invariato: `/api/pipeline-reporting/phasing`, tab Phasing, cattura degli snapshot, filtri `{ versionIds }`.
- Card Monthly Phasing del cost grid e phasing di `project-config.html` invariati.
- Le tre route CSV di `exports.js` e la dipendenza `xlsx` restano.

## Criteri di accettazione

1. **Route rimosse** — `GET /api/reporting/phasing?year=Y`, `GET /api/reporting/project-phasing?year=Y` e `GET /api/exports/phasing?year=Y` come admin rispondono 404.
2. **Caratterizzazione** — in un run di `scripts/run-tests.sh` con le vecchie route ancora presenti, i nuovi PHS-01..03 su `/api/pipeline-reporting/phasing?asOf=today` e i vecchi PHS-01..03 sono verdi insieme.
3. **Pagina senza vista phasing** — `/master-pipelines.html?year=Y&phasing=proposal` e `&phasing=project` mostrano la pagina dell'anno (POT targets) senza vista phasing e senza errori in console; la lista e il drawer POT funzionano come prima.
4. **Nessun residuo** — `grep -rnE "MD_PHASING_ENTRIES_ENABLED|phasingEntries|filterPhasingRows|clipToYear|perRowRate|[^-]reporting/(project-)?phasing|exports/phasing|projectPhasing[:(]|md-layout--wide" js api/src test-api.js css *.html` non trova nulla (il `[^-]` lascia fuori `pipeline-reporting/phasing`, `projectPhasing[:(]` lascia fuori `projectPhasingRows`); `phasingTotals` compare solo in `js/pages/costgrid.js` e `costgrid.html`.
5. **Servizi ridotti** — `versionPhasingRows` e `projectPhasingRows` accettano solo `{ versionIds }`.
6. **Pipeline reporting invariato** — SNP-13, SNP-14, SNP-17, SNP-34 e i nuovi PHS-01..03 verdi in `scripts/run-tests.sh`; la tab Phasing di Pipeline reporting mostra gli stessi numeri di prima.
7. **Test verdi** — `npm test` e `cd api && node --test src/**/*.test.js` verdi.
8. **Cache-busting** — ogni riferimento `?v=N` a `js/api.js`, `js/lib/master-pipelines.js`, `css/style.css` (e `js/pages/master-pipelines.js` se versionato) è allo stesso nuovo `N`; `js/lib/foundations-guard.test.js` e `nav-shell-guard.test.js` verdi.
9. **Documenti allineati** — B-443 chiuso; nessun documento vivo descrive le tre route, l'XLS o la vista phasing di Master Data come esistenti; `scripts/doc-paths-guard.test.js` e `architecture-guard.test.js` verdi.

## Decisioni aperte

1. **Un solo ciclo nell'ordine caratterizzazione → frontend → backend → documentazione.** Alternativa scartata: due cicli (frontend, poi backend). Perché: le parti sono piccole e legate, spezzarle pagherebbe i gate due volte.
2. **`.md-layout--wide` rimosso, con il bump di `css/style.css` su tutte le pagine e l'aggiornamento di `master-data-guard`.** Alternativa scartata: lasciarlo come CSS morto. Perché: il Brief chiede di rimuovere il codice rimasto senza chiamanti e il bump è meccanico.
3. **SNP-15 rimosso, non riformulato.** Alternativa scartata: riformularlo con valori espliciti. Perché: i suoi valori passano nei nuovi PHS-01..03 e SNP-14 verifica già che snapshot e lettura di oggi coincidano.
4. **PRO-65 rimosso senza sostituto.** Alternativa scartata: un nuovo caso di parità. Perché: non esiste più un secondo luogo con cui confrontare la tab.
5. **Il parametro `?phasing=` viene ignorato, senza riscrivere l'URL.** Alternativa scartata: `history.replaceState` per toglierlo. Perché: la pagina si apre comunque correttamente e riscrivere l'URL è codice in più senza benefici.
6. **Gli ID PHS-01..03 passano ai nuovi controlli sulla route di Pipeline reporting.** Alternativa scartata: ID nuovi. Perché: verificano gli stessi numeri e la tracciabilità con TEST_CASES resta.

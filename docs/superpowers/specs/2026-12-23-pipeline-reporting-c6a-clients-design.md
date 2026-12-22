# Pipeline reporting, ciclo 6a: tab Clients (By client, No POT, By owner, filtri) — design spec

**Date:** 2026-12-23
**Brief started:** 2026-12-22 23:44
**Brief:** `docs/superpowers/briefs/2026-12-22-pipeline-reporting-c6-clients-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (`GET /api/pipeline-reporting/pots`, sola lettura, admin), rendering of user data (nomi di POT, clienti, gruppi, proposte, owner, solo binding di testo)

Il tab Clients di `pipeline-reporting.html` si attiva con le viste By client e By owner, i filtri Stage, Owner, Currency, la riga No POT su due livelli, la riga totale e la riga di controllo del target non allocato. Solo valori reali. Il ciclo 6b aggiungerà POT details, Linked projects, giorni nella fase e il link della proposta al cost grid.

## 1. Fatti verificati (2026-12-23, su `main` a `5fd3b85e`)

- **Tab:** Clients è `aria-disabled="true"` con titolo "Coming soon" (`pipeline-reporting.html:88-89`); `TAB_SELECTABLE = ['overview', 'snapshots']` (`js/pages/pipeline-reporting.js:9`, `:554`); l'URL conosce solo `tab=snapshots` (`js/lib/pipeline-reporting-view.js:59`, `:77`; `js/pages/pipeline-reporting.js:432`).
- **Deal alla data:** `readDeals({ year, snapshotId })` restituisce per ogni deal `costGridId`, `versionId`, `proposalName`, `stage`, `clientId`, `clientName`, `clientGroupId`, `ownerId`, `ownerName`, `currency`, `currencyRate`, `feeOriginal`, `feeEur` (`api/src/services/pipeline-snapshots.js:194-215`). Le righe live usano la stessa versione di riferimento delle rotte POT (`potVersionsCte`, `api/src/services/pipeline-snapshots.js:26-35`; `api/src/lib/pot-fee-sql.js:23-46`). La pagina le carica già come `nowDeals` (`js/pages/pipeline-reporting.js`, `load()`), con `Api.pipelineReporting.deals` (`js/api.js:211`).
- **Target del pipeline alla data:** la lettura `reading` porta `target` (`{ amount, … }` o `null`, `api/src/services/pipeline-snapshots.js:240-265`), caricata come `now`.
- **POT:** `pots` (`id`, `client_group_id`, `client_id`, `special_label`, `year`, `amount`, `created_at`) e `pot_history` (`pot_id`, `old_value`, `new_value`, `changed_by`, `changed_at`, `note`) (`api/src/db/migrations/005_drafts_pipeline_year_pot.sql:29-60`; `010_pots_special_label.sql`; `011_pot_history_note.sql`; `032_pots_special_target.sql`). Un POT cancellato cancella il suo storico (`ON DELETE CASCADE`).
- **Appartenenza nelle rotte POT:** per cliente o per gruppo del cliente, e un deal può contare in un POT di cliente e in uno di gruppo insieme (`scopeFilter`, `api/src/routes/pots.js:206-212`). I POT speciali non contano mai una proposta (B-235).
- **Raggiungimento:** `achievement(achieved, target)` → percentuale intera o `null` senza target (`js/lib/master-pipelines.js:45-49`, caricato da `master-pipelines.html:1156` a `?v=2`).
- **Versioni:** `js/api.js?v=27` in 22 pagine; `js/pages/pipeline-reporting.js?v=15`, `css/pipeline-reporting.css?v=12`, `js/lib/pipeline-reporting-view.js?v=7`.
- **Tavole:** PR-15 (By client, POT aperto), PR-16 (No POT su due livelli), PR-17 (By owner), PR-22 (telefono) in `docs/superpowers/design/Pipeline-Reporting/boards/`.

## 2. Architettura e file

**Nuovi**

| File | Contenuto |
|---|---|
| `api/src/lib/pot-target-at.js` + `.test.js` | `potTargetAt(pot, history, dateIso)` (§3), puro, `node:test`. |
| `js/lib/pipeline-clients.js` + `.test.js` | `assignDeals`, `clientsByPot`, `clientsByOwner`, `filterOptions`, `applyFilters` (§4), puri, bridge `window.*`. |

**Toccati**
- `api/src/routes/pipeline-snapshots.js` e `api/src/services/pipeline-snapshots.js`: la rotta e la lettura dei POT (§3).
- `js/api.js`: `Api.pipelineReporting.pots(year, asOf)`; `?v=27` → `28` in ogni pagina.
- `js/lib/pipeline-reporting-view.js`: `tab=clients` e `cview=owner` nell'URL.
- `pipeline-reporting.html`, `js/pages/pipeline-reporting.js`, `css/pipeline-reporting.css`: il tab (§5).
- `test-api.js`: casi SNP nuovi.
- Test vitest della pagina e della view; documenti di §6.

## 3. Server: `GET /api/pipeline-reporting/pots?year=&asOf=`

- `requireAuth, requireAdmin`; `year` validato come le altre letture del router; `asOf` = `today` o l'id di uno snapshot: id non valido 400, snapshot sconosciuto 404 (stesso comportamento di `/pipeline-reporting/deals`).
- **Risposta:** `{ asOf, pots, clientGroups }`.
  - `pots[k] = { id, kind, name, clientId, groupId, specialLabel, target, memberNames }`:
    - `kind`: `'client'` (`client_id`), `'group'` (`client_group_id`), `'special'` (`special_label`);
    - `name`: nome del cliente, del gruppo o la `special_label`;
    - `memberNames`: per un gruppo, i nomi dei clienti del gruppo **oggi**, ordinati; altrimenti `[]`;
    - `target`: il target in vigore alla data (sotto).
  - `clientGroups`: `{ <clientId>: <groupId | null> }`, il gruppo di **oggi** di ogni cliente che compare fra i deal dell'anno alla data.
- **Data di riferimento:** Today → oggi in Europe/Rome; uno snapshot → il suo `as_of`.
- **`potTargetAt(pot, history, dateIso)`:**
  - `pot.created_at` dopo la fine di `dateIso` (Europe/Rome) → `null` (il POT non esisteva; la rotta lo omette);
  - altrimenti, fra le righe di `history` con `changed_at` entro la fine di `dateIso`, l'ultima dà `new_value`;
  - nessuna riga entro la data: la prima riga successiva dà `old_value`; nessuna riga → `pot.amount`;
  - Today → `pot.amount`.
- Una query per `pots` dell'anno, una per il loro `pot_history`, una per i clienti dei gruppi e una per i gruppi dei clienti dei deal; nessuna scrittura, nessuna migrazione.

## 4. Browser: `js/lib/pipeline-clients.js`

- **`applyFilters(deals, filters)`** — `filters = { stages: string[], ownerId: string|null, currency: string|null }`; tiene solo SIP, Expected, Anticipated, Committed (Canceled fuori, Draft non arriva), poi le fasi scelte (tutte con `stages` vuoto), l'owner e la valuta.
- **`assignDeals(deals, pots, clientGroups)`** → `Map<costGridId, potId | null>`: il POT `client` con `clientId` del deal; altrimenti il POT `group` con `groupId === clientGroups[deal.clientId]`; altrimenti `null` (No POT). Un deal conta una volta.
- **`clientsByPot({ deals, pots, clientGroups, filters, pipelineTarget, currencies })`** → `{ rows, specials, noPot, total, control }`:
  - `rows`: un elemento per POT `client`/`group` con almeno un deal **o** un target, `{ potId, kind, name, sub, currencies, target, targetText, committed, anticipated, total, …Text, achievementPct, proposals }`;
    - `sub`: "Group · <memberNames uniti da ', '> · N deals" oppure "Client · N deals" ("1 deal" al singolare);
    - `currencies`: i codici diversi da EUR fra i deal della riga, ordinati;
    - `achievementPct`: `achievement(committed + anticipated, target)` importato da `./master-pipelines.js?v=2`;
    - ordine: Total amount decrescente, poi nome (`localeCompare(…, 'en')`);
    - `proposals`: `{ costGridId, name, ownerName, stage, feeText, title }`, ordinate per fase (Committed, Anticipated, Expected, SIP), poi fee decrescente, poi nome; `feeText` in EUR arrotondato, `title` "<fee originale nella valuta> · <codice>" per un deal non in EUR, altrimenti vuoto;
  - `specials`: i POT `special` con il loro target, importi 0, nessuna proposta, in ordine di nome;
  - `noPot`: `{ clientCount, dealCount, committed, anticipated, total, …Text, clients }`; `clients[k] = { clientId, name, deals, committed, anticipated, total, …Text, proposals }`, ordinati per Total decrescente, poi nome; un deal senza cliente sta sotto un cliente "No client" (`clientId: null`);
  - `total`: somma dei deal filtrati, `{ target, committed, anticipated, total, …Text, equalsPipeline }`, con `target` = somma dei target delle righe e degli speciali; `equalsPipeline` vero solo senza filtri attivi;
  - `control`: `{ unallocated, pipelineTarget, potTargets, mismatch, text }` con `potTargets` = somma dei target di tutti i POT (speciali compresi), `unallocated = pipelineTarget − potTargets`, `mismatch = unallocated !== 0`; `null` senza target del pipeline. I filtri non lo cambiano.
- **`clientsByOwner({ deals, filters, currencies })`** → `{ rows, total }`; `rows[k] = { ownerId, ownerName, initials, deals, committed, anticipated, total, …Text, share }`, `share` = quota intera del Total; ordine Total decrescente, poi nome; owner assente → "No owner".
- **`filterOptions(deals)`** → `{ stages, owners, currencies }` presenti fra i deal aperti.
- Importi con `formatMoney(n, 'EUR', currencies, { rounded: true })`; nessun `Intl.NumberFormat`.

## 5. Pagina

- **Tab:** Clients in `TAB_SELECTABLE`, senza `aria-disabled` né "Coming soon", con `role="tabpanel"` `aria-labelledby`; Phasing resta inerte. `selectTab('clients')` scrive `tab=clients`; `cview=owner` solo per By owner; i filtri restano nello stato della pagina, non nell'URL, e si azzerano al cambio d'anno.
- **Caricamento:** alla prima apertura del tab e a ogni cambio di anno o As of con il tab aperto, `Api.pipelineReporting.pots(year, asOf)` con il contatore delle richieste (`createRequestCounter`); i deal sono `nowDeals`, il target è `now.target?.amount`.
- **Testata della card "Clients":** `md-seg` By client | By owner (`aria-pressed`); i menu Stage (multiplo, con "All"), Owner e Currency (singoli, con "All") sul modello dei menu della griglia Over the year; la nota "Real values · weighting not applied here yet".
- **By client** (≥ 768px): `<table class="pr-cl-table">`:
  - colonne Client / group, POT target, Committed, Anticipated, Total amount, POT achievement · C + A (barra + %);
  - ogni riga POT: pulsante con `aria-expanded` e `aria-controls`, pill del tipo (Group / Client), pill di ogni valuta in `currencies`, `sub` sotto il nome; espansa, una tabella annidata Proposal, Owner, Stage (pill), Fee (`:title`);
  - righe speciali dopo i POT, senza espansione;
  - riga No POT: "No POT", sub "N clients without a POT target · N deals", target "—", achievement "No target"; espansa, la tabella dei clienti (Client without a POT, Deals, Committed, Anticipated, Total amount), ogni cliente espandibile nelle sue proposte;
  - riga totale "Total · Pipeline <year>" con "Equals the pipeline's Total amount" quando `equalsPipeline`;
  - riga di controllo: "Unallocated target <u> = Pipeline target <p> − POT targets <t>." più "POT targets no longer add up to the pipeline target." quando `mismatch`; senza target del pipeline: "No pipeline target set.".
- **By owner:** Account owner (iniziali + nome), Deals, Committed, Anticipated, Total amount, Share of Total amount; riga totale; frase "POT targets are per client, so By owner has no target column".
- **Stati:** scheletri durante il caricamento (animazione spenta con `prefers-reduced-motion`); errore → banner con Retry, nessun numero; nessun deal → "No deals in <year>."; nessun POT → solo No POT, totale e controllo.
- **Sotto 768px (`phone`):** card per POT (nome, pill, target, C, A, Total, barra di raggiungimento), una card No POT; un tocco apre le proposte (o i clienti) dentro la card, una card aperta alla volta; nessuno scroll orizzontale della pagina. Tra 768 e 1024px la tabella resta, con scroll orizzontale interno alla card se serve.
- **Regole:** classi di colonna `.pr-cl-table .pr-cl-<col>` con un test che le fissa; solo token (pill di fase su `--pipeline-<stage>-bg/-color`); testo dei dati solo con `{{ }}`; nessun `alert()`.
- **Cache-busting:** `js/lib/pipeline-clients.js?v=1` caricato come modulo prima dello script della pagina; `js/pages/pipeline-reporting.js` 15→16, `css/pipeline-reporting.css` 12→13, `js/lib/pipeline-reporting-view.js` 7→8, `js/api.js` 27→28 in ogni pagina.

## 6. Test, verifica visiva, documenti

**node:test** — `api/src/lib/pot-target-at.test.js`: nessuno storico; modifiche prima e dopo la data; POT creato dopo la data; modifica nello stesso giorno (fine giorno Europe/Rome); Today.

**test-api.js** — casi SNP nuovi: 403 per un user; 400 su anno non valido e su id non valido; 404 su snapshot sconosciuto; forma di `pots` e `clientGroups`; target alla data di uno snapshot preso prima di una modifica del POT; `clientGroups` col gruppo di oggi dopo lo spostamento di un cliente.

**vitest**
- `js/lib/pipeline-clients.test.js`: assegnazione cliente → gruppo → No POT; un deal in un POT di cliente il cui gruppo ha un POT conta solo nel primo; Canceled escluso; speciali a zero; ordinamenti; pill delle valute; `title` della valuta; somma uguale al totale dei deal; `equalsPipeline` falso con un filtro; controllo con e senza differenza, invariato dai filtri, `null` senza target; By owner con quote; filtri combinati; nomi con markup restituiti come testo.
- `js/lib/pipeline-reporting-view.test.js`: `tab=clients`, `cview=owner` letti e scritti.
- `js/lib/pipeline-reporting-page.test.js`: tab selezionabile; Phasing inerte; lettura con contatore al primo accesso e al cambio di As of; nessun `v-html`; classi `.pr-cl-table .pr-cl-<col>`; card sotto 768px.
- Guardie: `money-guard`, `tokens`, `foundations-guard`, `nav-shell-guard`, `security-headers-guard`, `cdn-integrity-guard`, `save-contract-guard`, `architecture-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`, `test-cases-parse`.

**Verifica visiva** (`scripts/shoot.mjs`, stack di branch, 1440/1024/390): By client con un POT aperto; No POT aperto su due livelli; By owner; un filtro attivo; As of su uno snapshot dopo una modifica di un target; telefono con le card. Confronto con PR-15, PR-16, PR-17, PR-22. Dati (POT di cliente, di gruppo, speciale; un cliente con POT proprio dentro un gruppo con POT; un deal in GBP) solo sul DB del branch.

**Documenti:** `docs/pages/pipeline-reporting.md` (tab Clients, con la divergenza da Master Data sul doppio POT); `docs/js/lib.md` (`pipeline-clients.js`); `docs/api/pipeline-snapshots.md` (rotta); `docs/api/lib.md` (`pot-target-at.js`); `docs/js/shared-libs.md` (`Api.pipelineReporting.pots`); `handbook/restricted/ARCHITECTURE.md` §5 e voce della pagina; `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md` (Pipeline reporting); `handbook/restricted/TEST_CASES.md` (casi PRO e SNP) e il conteggio in `js/lib/test-cases-parse.test.js`.

## Criteri di accettazione

1. **Tab attivo** — Clients si apre con clic e tastiera; `tab=clients` sta nell'URL e un link con `tab=clients` apre il tab; Phasing resta "Coming soon".
2. **By client** — una riga per POT di cliente o gruppo con tipo, valute, target, Committed, Anticipated, Total amount e raggiungimento C + A; i POT speciali con il loro target e importi a zero; una riga No POT senza target.
3. **Espansione** — una riga POT si apre nelle sue proposte (nome, owner, fase, fee); No POT si apre nei clienti e ogni cliente nelle sue proposte.
4. **Un deal, un POT** — un deal di un cliente con POT proprio, il cui gruppo ha un POT, conta solo nel POT del cliente.
5. **Totali** — senza filtri la riga totale è uguale al Total amount del pipeline alla stessa data e lo dice; la riga di controllo mostra il target non allocato e la frase quando i target non tornano.
6. **By owner** — una riga per owner con deal, Committed, Anticipated, Total amount e quota; nessuna colonna target; `cview=owner` nell'URL.
7. **Filtri** — Stage, Owner e Currency restringono righe e totali; la riga di controllo non cambia.
8. **Valori reali** — nessun importo pesato nel tab, anche in Weighted; la nota lo dice.
9. **As of** — con As of su uno snapshot i deal sono quelli della data e i target POT quelli in vigore a quella data; un POT creato dopo non compare.
10. **Accesso** — la rotta risponde 403 a un utente non admin.
11. **Testo** — nomi con markup appaiono come testo.
12. **Schermi** — 1440, 1024 e 390 senza scroll orizzontale della pagina; card sotto 768px.
13. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §6, confrontati con PR-15, PR-16, PR-17, PR-22.

## Scope escluso

- Ciclo 6b: POT details, Linked projects, giorni nella fase, link della proposta al cost grid.
- Ogni elemento di `docs/BACKLOG.md` (B-235, B-287, B-291, B-304, B-181, B-039 compresi) e i residui della serie.
- Tab Phasing (ciclo 7) ed esportazioni.
- Pagina e drawer POT di Master Data, Pipeline board e scheda POT; rinomina del POT generale.
- Pesi su deal, POT o clienti; tabella piatta dei deal; filtri nell'URL.
- Storico dei POT cancellati.

## Decisioni aperte

1. **Ciclo 6 diviso in 6a (questa Spec) e 6b (POT details, Linked projects, giorni nella fase).** Alternativa scartata: un ciclo unico. Perché: decisione dell'utente.
2. **Target POT a una data passata ricostruito da `pots.created_at` e `pot_history`; un POT creato dopo la data non compare; un POT cancellato sparisce anche dal passato.** Alternativa scartata: sempre il target di oggi, oppure target salvati negli snapshot (migrazione). Perché: decisione dell'utente.
3. **Gruppo del cliente letto com'è oggi, anche per una data passata; il cliente del deal resta quello della data.** Alternativa scartata: il `client_group_id` salvato nello snapshot. Perché: decisione dell'utente.
4. **Un deal con POT di cliente e POT di gruppo conta solo nel POT del cliente.** Alternativa scartata: in entrambi (come Master Data), oppure solo nel gruppo. Perché: decisione dell'utente; ogni deal conta una volta e il totale torna.
5. **POT speciali come righe con il loro target, importi a zero, senza espansione, inclusi nei "POT targets" della riga di controllo.** Alternativa scartata: solo nella riga di controllo, oppure esclusi. Perché: decisione dell'utente.
6. **Raggiungimento con `achievement()` di `js/lib/master-pipelines.js`, invariato.** Alternativa scartata: funzione propria. Perché: decisione dell'utente; stessa cifra di Master Data.
7. **Approccio A: la rotta dà POT alla data e gruppi di oggi, il modulo del browser assegna e aggrega.** Alternativa scartata: righe pronte dal server, oppure assegnazione sul server. Perché: decisione dell'utente.
8. **Filtri nello stato della pagina, non nell'URL; azzerati al cambio d'anno; Stage multiplo, Owner e Currency singoli.** Alternativa scartata: filtri nell'URL. Perché: presentato nel design (sezioni 2-3) e approvato dall'utente.
9. **Nome della proposta senza link fino al 6b.** Alternativa scartata: link al cost grid già nel 6a. Perché: presentato nel design (sezione 3) e approvato dall'utente; il link arriva con le altre azioni del 6b.
10. **POT di cliente o gruppo senza deal e con target compare come riga.** Alternativa scartata: nasconderlo. Perché: nato scrivendo la Spec, confermato dall'utente il 2026-12-23; un target senza deal è un'informazione per chi monitora (PR-15 non ha il caso).
11. **Deal senza owner sotto "No owner" in By owner; deal senza cliente sotto "No client" in No POT.** Alternativa scartata: escluderli. Perché: nato scrivendo la Spec, confermato dall'utente il 2026-12-23; altrimenti il totale non torna.

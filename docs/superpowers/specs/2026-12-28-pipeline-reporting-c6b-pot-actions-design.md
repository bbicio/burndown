# Pipeline reporting, ciclo 6b: POT details, Linked projects, Days in stage, link della proposta — design spec

**Date:** 2026-12-28
**Brief started:** 2026-12-22 23:44
**Brief:** `docs/superpowers/briefs/2026-12-22-pipeline-reporting-c6-clients-brief.md` (domande aperte 5, 6, 7)
**Spec del 6a:** `docs/superpowers/specs/2026-12-23-pipeline-reporting-c6a-clients-design.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (`GET /api/pipeline-reporting/pots` estesa, sola lettura, admin), rendering of user data (nomi di progetti, note dello storico dei target, nomi di chi ha cambiato un target, solo binding di testo)

Il tab Clients di `pipeline-reporting.html` aggiunge alle righe POT le azioni **POT details** (drawer in sola lettura) e **Linked projects** (menu dei progetti → il loro reporting), alle righe delle proposte la colonna **Days in stage** e il link del nome al cost grid. La riga dei membri di un POT di gruppo smette di elencare i clienti che hanno un POT proprio (Roadmap notes del report `docs/superpowers/reports/2026-12-23-pipeline-reporting-c6a-clients-finish-cycle.md`).

## 1. Fatti verificati (2026-12-28, su `main` a `84d407ac`)

- **Lettura POT del 6a:** `readPotsAt({ year, snapshotId, asOfIso })` (`api/src/services/pipeline-snapshots.js:220-265`) legge `pots` dell'anno, il loro `pot_history` (solo `old_value`, `new_value`, `changed_at`), i nomi dei clienti di ogni gruppo **oggi** (`memberNames`, tutti i clienti del gruppo) e `clientGroups` per i clienti dei deal. Rotta `GET /api/pipeline-reporting/pots` in `api/src/routes/pipeline-snapshots.js`.
- **Deal:** `readDeals` dà per ogni deal `costGridId`, `versionId`, `stage` (live: versione di riferimento `ref_v`, `api/src/lib/pot-fee-sql.js:21-33`, che preferisce la versione con progetti collegati; snapshot: le righe di `pipeline_snapshot_deals`).
- **Giorni nella fase:** `stageEvents(rows)` e `inStageSince(events, versionId, stage)` in `api/src/lib/deal-history.js:26-70`; `structureFee(snapshot)` restituisce 0 per uno snapshot senza `structure` (`:10-13`), quindi `stageEvents` accetta righe con il solo `pipeline`. Oggi usati solo per un deal alla volta in `readDealHistory` (`api/src/services/pipeline-snapshots.js:360-450`). Il giorno di Roma di un istante: `todayInRome(now)` (`api/src/lib/dates.js:224`).
- **Drawer POT di Master Data:** markup di `master-pipelines.html:938-1030` con Edit target e Delete, servito da `GET /api/pots/:id/details` (`api/src/routes/pots.js:290-372`), che legge solo oggi e conta un deal sia nel POT del cliente sia in quello del gruppo. Non si riusa e non cambia.
- **Progetti:** `projects.client_id`, `projects.cg_version_id`, `projects.status`, `projects.code`; il collegamento a una versione passa anche da `cg_version_projects` (`api/src/lib/pot-fee-sql.js:27-29`). Il reporting di un progetto è `/portfolio.html?projectId=<id>` (`js/pages/portfolio.js`).
- **Drawer della pagina:** il drawer Deal history (`docs/pages/pipeline-reporting.md`, "Deal history drawer") è lo schema da seguire: `role="dialog"`, `aria-modal`, scrim, focus intrappolato, Esc, ritorno del focus, schermo intero sotto 768px, "Open cost grid ↗" con `target="_blank" rel="noopener"`.
- **Versioni:** `js/pages/pipeline-reporting.js?v=16`, `css/pipeline-reporting.css?v=13`, `js/lib/pipeline-clients.js?v=1` (`pipeline-reporting.html`).
- **Tavole:** PR-15 (POT aperto con Days in stage, menu Linked projects aperto, nomi con title "Open in the cost grid"), PR-16 (proposte di un cliente di No POT con Days in stage), PR-22 (tablet: azioni dentro la riga aperta, "Owner · N days in stage"; telefono). PR-17 (By owner) non cambia.

## 2. Mappa tavole → sezioni

| Tavola | Elemento | Sezione |
|---|---|---|
| PR-15 | POT details, Linked projects ▾ nella riga POT | §5.1, §5.2, §5.4 |
| PR-15 | menu "BAY-26 … Reporting ↗" | §3 (`projects`), §4 (`projectsByPot`), §5.2 |
| PR-15, PR-16 | colonna Days in stage; nome con title "Open in the cost grid" | §3 (`stageSince`), §4, §5.3 |
| PR-22 | tablet: azioni nella riga aperta; "Owner · N days in stage" | §5.5 |
| PR-22 | telefono: card | §5.5 (le card del 6a restano; le azioni entrano nella card aperta) |
| PR-17 | By owner | invariato |

## 3. Server: `GET /api/pipeline-reporting/pots?year=&asOf=` estesa

Stessa rotta, stessi `requireAuth, requireAdmin`, stessa validazione e stessa data di riferimento del 6a (Today → oggi a Roma; snapshot → il suo `as_of`). Nessuna migrazione, nessuna scrittura. La risposta diventa `{ asOf, pots, clientGroups, projects, stageSince }`:

- **`pots[k].history`** — le righe di `pot_history` del POT con `changed_at` entro la fine della data (Europe/Rome; Today: tutte), dalla più recente: `{ changedAt, oldValue, newValue, note, changedByName }` (`changedByName` = nome e cognome dell'utente, `null` se assente).
- **`pots[k].memberNames`** di un gruppo — i clienti del gruppo **oggi**, esclusi quelli che hanno un POT di cliente fra i POT presenti alla data; ordinati.
- **`projects`** — `[{ id, code, name, status, clientId }]`: ogni progetto con `client_id` non nullo collegato (con `projects.cg_version_id` o `cg_version_projects`) a una versione con `pipeline_year` = l'anno; di qualunque stato; senza duplicati. Sempre come sono **oggi**, anche con As of su uno snapshot.
- **`clientGroups`** — esteso ai clienti dei progetti, oltre a quelli dei deal (gruppo di oggi).
- **`stageSince`** — `{ <costGridId>: { day, days, recorded } }` per ogni deal dell'anno alla data:
  - una sola query del `change_log` delle versioni dei deal (`entity_type = 'cost_grid_version'`), con il solo campo `pipeline` dello snapshot, `at` entro la fine della data;
  - `stageEvents` sulle righe, poi `inStageSince(events, deal.versionId, deal.stage)`;
  - `day` = giorno di Roma dell'ingresso (`todayInRome(new Date(date))`), `days` = giorni di calendario fra `day` e la data di riferimento; nessun evento → `{ day: null, days: null, recorded: false }`;
  - il calcolo dei giorni è una funzione pura nuova `daysInStage(sinceIso, refDay)` in `api/src/lib/deal-history.js`.
- La lettura `/pipeline-reporting/deals` (usata dall'Overview) non cambia.

## 4. Browser: `js/lib/pipeline-clients.js`

- **`projectsByPot(projects, pots, clientGroups)`** → `Map<potId, project[]>`: a un POT `client` i progetti con quel `clientId`; a un POT `group` i progetti dei clienti con `clientGroups[clientId] === groupId`, esclusi i clienti che hanno un POT `client`; nessuno ai POT `special`. Ordine per `code`, poi `name` (`localeCompare(…, 'en')`). Ogni voce: `{ id, label: '<code> <name>', status, href: '/portfolio.html?projectId=<id>' }` (id con `encodeURIComponent`).
- **Proposte** (nelle righe POT e nei clienti di No POT) guadagnano:
  - `href` = `/costgrid.html?cgId=<costGridId>&verId=<versionId>` (con `encodeURIComponent`);
  - `daysText`: "N days", "1 day", "0 days"; senza dato "—" con `daysTitle` "Not recorded"; con dato `daysTitle` "In <stage> since <data>" (data con `formatDayText` di `js/lib/dates.js`).
- **`potDetails({ potId, deals, pots, clientGroups, currencies })`** → il modello del drawer, calcolato dai deal **senza filtri** (Canceled fuori) assegnati al POT con `assignDeals`:
  - `name`, `kind`, `memberText`, `target`/`targetText`, `achievementPct` (`achievement()` di `js/lib/master-pipelines.js`), `committed`, `anticipated`, `expected`, `sip` e i loro testi;
  - le quattro parti della barra in percentuale del target (C, A, E, SIP, troncate al 100% complessivo);
  - `gap` o `over` (target − (C + A));
  - `proposals` come nelle righe, con il nome del cliente quando il POT è di gruppo;
  - `history`: `{ dateText, fromText, toText, by, note }`;
  - un POT speciale: target, storico, nessuna proposta, achievement `null`.
- Importi con `formatMoney(n, 'EUR', currencies, { rounded: true })`; nessun `Intl.NumberFormat`.

## 5. Pagina

### 5.1 Colonna azioni (By client, ≥ 768px)
- Riga POT `client`/`group`: **POT details** e **Linked projects ▾** (`aria-haspopup="listbox"`, `aria-expanded`); riga POT speciale: solo POT details; No POT e riga totale: nessuna azione. I pulsanti non espandono la riga (clic e tastiera fermano la propagazione).

### 5.2 Menu Linked projects
- Un `.pr-menu` sul modello degli altri menu della pagina (`toggleMenu`, Esc con ritorno del focus, frecce, Home/End, clic fuori). Una voce per progetto: `label`, pill di stato, "Reporting ↗", un `<a target="_blank" rel="noopener">` a `href`. Senza progetti: "No linked projects in <year>.".

### 5.3 Proposte
- Colonna nuova **Days in stage** (allineata a destra) con `daysText` e `:title="daysTitle"`.
- Il nome diventa `<a :href target="_blank" rel="noopener" title="Open in the cost grid">`; vale anche per le proposte dei clienti di No POT.

### 5.4 Drawer POT details
- `<aside class="pr-drawer pr-pot-drawer" role="dialog" aria-modal="true" aria-labelledby>` sullo scrim, come il drawer Deal history (un solo drawer aperto alla volta), schermo intero sotto 768px con la freccia "Clients".
- Intestazione: "POT · Pipeline <year>", nome, pill del tipo, `memberText`; nessun Edit, nessun Delete.
- Corpo: % raggiunta "of <target> target reached by Committed + Anticipated", barra C/A/E/SIP su `--pipeline-<stage>-color`, riquadri Committed, Anticipated, Gap to target / Over target; "Proposals · N" con la lista; "Target history" con data, "old → new", chi e la nota; con un filtro attivo la frase "Filters are not applied here.".
- Focus al pulsante di chiusura, Tab intrappolato, Esc chiude, il focus torna al pulsante POT details.

### 5.5 Tablet e telefono
- Sotto 768px le card del 6a: la card aperta mostra in testa POT details e Linked projects (pulsanti da 44px), ogni proposta "Owner · N days in stage" e il nome con il link.
- Tra 768 e 1024px resta la tabella con scroll interno alla card (accettato nel 6a).

### 5.6 Regole
- Testo dei dati solo con `{{ }}`, nessun `v-html`; solo token; testo in inglese; classe di colonna `.pr-cl-days` e `.pr-cl-actions` aggiunte al test che fissa le classi.
- **Cache-busting:** `js/lib/pipeline-clients.js` 1→2, `js/pages/pipeline-reporting.js` 16→17, `css/pipeline-reporting.css` 13→14. `js/api.js` non cambia.

## 6. Test, verifica visiva, documenti

**Characterization (prima di cambiare):** `test-api.js` fissa la forma attuale di `/pipeline-reporting/pots` (chiavi della risposta e di un POT, `memberNames` di un gruppo) e `js/lib/pipeline-clients.test.js` il `sub` attuale; i test cambiano poi con il comportamento nuovo.

**node:test** — `api/src/lib/deal-history.test.js`: `stageEvents` su righe senza `structure`; `daysInStage` (stesso giorno = 0, un giorno, ingresso alle 23:30 UTC che a Roma è il giorno dopo, data di riferimento di uno snapshot).

**test-api.js** — casi SNP nuovi: `history` tagliato alla data di uno snapshot preso prima di una modifica; `memberNames` senza il cliente con POT proprio; `projects` con un progetto della versione dell'anno, nessuno di un'altra annata, e l'anno che segue lo spostamento della versione al 2027; `stageSince` con e senza eventi; 403 per un user invariato.

**vitest**
- `js/lib/pipeline-clients.test.js`: `projectsByPot` (cliente, gruppo, esclusione del cliente con POT proprio, speciali vuoti, ordine); `href` e `daysText`/`daysTitle`; `potDetails` con un filtro attivo (cifre del POT intero), speciale, barra troncata, gap e over; nomi con markup come testo.
- `js/lib/pipeline-reporting-page.test.js`: pulsanti nella colonna azioni; menu con `aria-expanded`; drawer `role="dialog"`; nessun `v-html`; classi `.pr-cl-days`, `.pr-cl-actions`; link con `rel="noopener"`.
- Guardie come nel 6a (`money-guard`, `tokens`, `security-headers-guard`, `save-contract-guard`, `architecture-guard`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`, `test-cases-parse`, `dates-guard`).

**Verifica visiva** (`scripts/shoot.mjs`, stack di branch, 1440/1024/390): POT di gruppo aperto con Days in stage e menu Linked projects aperto; No POT su due livelli; drawer POT details (anche a schermo intero a 390); card aperta su telefono con le azioni. Confronto con PR-15, PR-16, PR-22. Dati (un cliente con POT proprio in un gruppo con POT, progetti di due annate, una proposta senza eventi nel `change_log`) solo sul DB del branch.

**Documenti:** `docs/pages/pipeline-reporting.md` (Clients tab: azioni, drawer, colonna, riga dei membri; via dalle "Accepted differences" le voci rimandate al 6b); `docs/api/pipeline-snapshots.md` (risposta estesa); `docs/api/lib.md` (`daysInStage`); `docs/js/lib.md` (`pipeline-clients.js`); `handbook/restricted/ARCHITECTURE.md` (voce della pagina, se cita la risposta); `docs/prd/pipeline.md` §4.10; `handbook/public/manual.md`; `handbook/restricted/TEST_CASES.md` (casi PRO e SNP) e il conteggio in `js/lib/test-cases-parse.test.js`.

## Criteri di accettazione

1. **POT details** — su una riga POT di cliente, di gruppo o speciale apre un drawer in sola lettura con raggiungimento, barra, riquadri, proposte e storico del target; Esc lo chiude e il focus torna al pulsante.
2. **Drawer alla data** — con As of su uno snapshot cifre e storico sono quelli della data; con un filtro attivo il drawer mostra il POT intero e lo dice.
3. **Linked projects** — il menu di un POT elenca i progetti dei suoi clienti la cui proposta d'origine sta nell'anno, e ogni voce apre `/portfolio.html?projectId=` in una nuova scheda; senza progetti dice "No linked projects in <year>.".
4. **Gruppo** — un cliente con POT proprio dentro un gruppo con POT non compare né nella riga dei membri né nel menu del gruppo.
5. **Days in stage** — ogni proposta (righe POT e clienti di No POT) mostra i giorni nella fase alla data di As of, "—" con "Not recorded" senza storia.
6. **Link della proposta** — il nome apre il cost grid della versione in una nuova scheda.
7. **Accesso** — la rotta risponde 403 a un utente non admin.
8. **Testo** — nomi di progetti, note e nomi di utenti con markup appaiono come testo.
9. **Schermi** — 1440, 1024 e 390 senza scroll orizzontale della pagina; azioni nella card aperta sul telefono; drawer a schermo intero a 390.
10. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §6, confrontati con PR-15, PR-16, PR-22.

## Scope escluso

- Ogni elemento di `docs/BACKLOG.md` e i residui della serie; tab Phasing (ciclo 7) ed esportazioni.
- Pagina e drawer POT di Master Data, la rotta `GET /api/pots/:id/details`, Pipeline board e scheda POT.
- Pesi; filtri nell'URL; azioni sulla riga No POT; progetti negli snapshot; link fra le due proposte di un deal diviso su due anni (parcheggiato nella serie).

## Decisioni aperte

1. **Approccio A: si estende la rotta `/pipeline-reporting/pots` del 6a con storico, progetti e `stageSince`, una sola richiesta.** Alternativa scartata: tre rotte nuove caricate su richiesta, oppure `GET /api/pots/:id/details`. Perché: presentato nel design e approvato dall'utente il 2026-12-28; la rotta di Master Data legge solo oggi e conta un deal due volte.
2. **Linked projects = progetti dei clienti del POT la cui versione collegata sta nell'anno del pipeline, di qualunque stato.** Alternativa scartata: progetti delle sole proposte del POT, oppure periodo del progetto. Perché: decisione dell'utente; l'anno segue la proposta d'origine.
3. **Un cliente con POT proprio dentro un gruppo con POT è escluso dalla riga dei membri e dai progetti del gruppo.** Alternativa scartata: lasciarlo, oppure escluderlo e dirlo. Perché: decisione dell'utente.
4. **POT details è un drawer proprio della pagina, in sola lettura, con le cifre del tab.** Alternativa scartata: la rotta di Master Data, oppure un link a Master Data. Perché: decisione dell'utente.
5. **Days in stage alla data di As of; "—" con "Not recorded" senza eventi.** Alternativa scartata: sempre a oggi, oppure nascosto sugli snapshot. Perché: decisione dell'utente.
6. **Il drawer mostra il POT intero, ignora i filtri e lo dice.** Alternativa scartata: seguire i filtri. Perché: presentato nel design e approvato dall'utente.
7. **Con As of su uno snapshot i progetti sono quelli di oggi.** Alternativa scartata: nascondere il menu. Perché: presentato nel design e approvato dall'utente; gli snapshot non salvano i progetti.
8. **POT speciali con POT details e senza Linked projects; No POT senza azioni.** Alternativa scartata: azioni su No POT. Perché: presentato nel design e approvato dall'utente; PR-15.
9. **Link al cost grid e al reporting in una nuova scheda.** Alternativa scartata: stessa scheda. Perché: presentato nel design e approvato dall'utente; convenzione del drawer Deal history.
10. **Menu Linked projects vuoto apribile con "No linked projects in <year>.".** Alternativa scartata: pulsante disabilitato. Perché: presentato nel design e approvato dall'utente.

# Smartsheet, ciclo 2: la card Schedule con il Gantt del foglio collegato — design spec

**Date:** 2026-12-30
**Brief started:** 2026-12-21 12:46
**Brief:** `docs/superpowers/briefs/2026-12-21-smartsheet-integration-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (due rotte nuove, `GET …/schedule` e `POST …/refresh`, aperte a chiunque abbia accesso al progetto), permissions (il Refresh fa partire dal server una chiamata a Smartsheet per conto di ogni utente con accesso), credenziale di un servizio esterno (token Smartsheet, chiamate in uscita da `pdash-api`), rendering of user data (nomi delle righe scritti in Smartsheet fuori da PDash)

## 1. Dove siamo

Ciclo 2 dei tre della Spec di C1 (`docs/superpowers/specs/2026-12-30-smartsheet-c1-create-link-design.md` §1). C1 è su `main` (`d0276868`): collegamento, fotografia delle date al Create, azioni Create, Link, Open e Unlink per admin e sysadmin. Questo ciclo legge il foglio collegato e lo mostra; il ciclo 3 porta la Timeline di programma e l'indicatore delle milestone in ritardo.

## 2. Fatti verificati

Sul codice, il 2026-12-30, a `main` `0d2dd514`:

- `readSheet` (`api/src/services/smartsheet.js:102`) legge il foglio con `pageSize=1` e tiene di ogni colonna solo `id`, `title` e `type`: non legge le righe né gli attributi di progetto delle colonne.
- `dateColumns` (`api/src/lib/smartsheet-sheet.js:102`) sceglie le prime due colonne `DATE` o `ABSTRACT_DATETIME`.
- Il finto Smartsheet del profilo di test è uno stub dentro `test-api.js` (`startSmartsheetStub`, porta 4020), scelto per ID del foglio.
- Le migrazioni arrivano a `045_project_smartsheet.sql`.
- La vista progetto di `portfolio.html` ha la card Progress (riga 448) e la card Breakdown (riga 556); la riga di stato Smartsheet di C1 è alla riga 362.
- Il probe di C1 (`docs/superpowers/reports/2026-12-30-smartsheet-c1-probe.md`): una lettura subito dopo la copia può rispondere 404 per qualche istante.

Da verificare come primo passo del Piano, sull'account developer USA, sul foglio creato dal template: come Smartsheet espone le colonne di inizio e fine del Gantt e la % completamento (attributi delle colonne nella lettura del foglio).

## 3. Lettura del foglio e cache

- **Cosa si legge:** il foglio con le sue righe. `pdash-api` ne ricava un elenco normalizzato e salva solo quello; le altre colonne del foglio (assegnatari, note, persone) non entrano in PDash e non arrivano al browser.
- **Riga normalizzata:** `{ id, parentId, level, name, start, finish, milestone, percent, pdashTaskId, order }`; date `YYYY-MM-DD`; `percent` e `pdashTaskId` null quando il foglio non li ha.
- **Regole** (modulo puro `api/src/lib/smartsheet-schedule.js`):
  - inizio e fine: le colonne che Smartsheet marca come inizio e fine del Gantt; altrimenti le colonne intitolate Start e Finish; altrimenti le prime due colonne data (la regola di `dateColumns`);
  - milestone: la casella Milestone se il foglio ha quella colonna, altrimenti una riga con inizio uguale a fine e durata 0;
  - gerarchia dal padre di ogni riga, a qualunque profondità;
  - una riga senza date resta, senza barra;
  - `pdashTaskId` dalla colonna PDash task ID se c'è.
- **Limite:** 1000 righe; oltre si salvano le prime 1000 con `truncated: true`.
- **Cache:** l'ultima lettura sta nel DB e si rilegge solo con Refresh. Fanno eccezione la prima lettura al Link e quella automatica della prima apertura dopo un Create (§5).
- **Baseline:** solo per i fogli creati da PDash, dalla fotografia di C1 (`project_smartsheet_baseline`). Un task si abbina per PDash task ID, una fase o una milestone per nome e livello. Le righe aggiunte in Smartsheet non hanno baseline. Un foglio collegato non ha baseline.

## 4. Backend

- **Migrazione 046:** `project_smartsheet_readings`:
  - `project_id` chiave primaria, FK verso `project_smartsheet_links(project_id) ON DELETE CASCADE` (un Unlink cancella la lettura);
  - `rows` (jsonb, le righe normalizzate);
  - `read_at`, `read_by` (l'ultima lettura riuscita);
  - `broken_at` (null, o il momento in cui un Refresh ha trovato il foglio sparito o non condiviso);
  - `truncated` (boolean).
- **Servizio:** `api/src/services/smartsheet.js` resta l'unico modulo che chiama Smartsheet; una lettura nuova del foglio con le righe distingue 404/403 (foglio sparito o non condiviso) da rete, timeout e token rifiutato.
- **Rotte** sotto `/api/projects/:id/smartsheet`, `requireAuth` e accesso al progetto (`api/src/services/project-access.js`), altrimenti 404:
  - `GET /schedule` → `{ reading, baseline }`: `reading` null o `{ readAt, readBy: { id, name }, rows, broken, brokenAt, truncated }`; `baseline` le righe della fotografia, vuote per un foglio collegato;
  - `POST /refresh` → rilegge il foglio e risponde come `GET /schedule`.
- **Esiti del Refresh:**
  - riuscito: salva le righe, azzera `broken_at`;
  - 404/403 da Smartsheet: salva `broken_at`, tiene le righe e risponde 200 con `broken: true`;
  - rete, timeout, token rifiutato: nessun cambio, `502 { code: 'SMARTSHEET_UNAVAILABLE' }`;
  - non configurato: `503 { code: 'SMARTSHEET_NOT_CONFIGURED' }`;
  - progetto non collegato: `409`;
  - un altro Refresh dello stesso progetto entro 30 s: `429 { code: 'SMARTSHEET_COOLDOWN', retryAfter }`.
- **Link (C1):** salva anche la prima lettura, nella stessa transazione del collegamento.
- **Save contract:** la lettura è una cache, non un'entità modificata dall'utente: si scrive con un upsert in `withTransaction`, non con `versionedWrite`, ed entra nella lista delle esenzioni di `scripts/save-contract-guard.test.js` con il motivo. Lato pagina il Refresh passa da `apiSave`.
- **Sicurezza:** il token, gli header e i corpi delle risposte Smartsheet non compaiono in una risposta API né in una riga di log; nei log solo lo stato HTTP.

## 5. Interfaccia (`portfolio.html`, vista progetto)

- **Card "Schedule"** tra Progress e Breakdown:
  - progetto collegato: la vedono tutti quelli che vedono il progetto;
  - progetto non collegato: admin e sysadmin vedono "Not connected to Smartsheet" con Create in Smartsheet e Link existing sheet…; gli altri non vedono la card.
- **Testata:** "Schedule", nome del foglio, "Synced <data e ora> by <nome>", **Refresh** (spinner durante la lettura; durante il cooldown disabilitato con "Try again in N s") e **Open in Smartsheet** (solo con un permalink valido, regola di C1). Il menu "Smartsheet" e la riga di stato di C1 restano.
- **Da 768px in su:**
  - colonna dei nomi fissa a sinistra, rientro per livello, freccia per comprimere i gruppi (aperti all'inizio); timeline a destra con l'intestazione dei mesi;
  - task come barre, con il riempimento del completamento quando `percent` c'è; gruppi come barre sottili; milestone come rombi; righe senza date solo col nome;
  - baseline come barra fantasma in trasparenza sotto la barra del foglio, rombo vuoto per una milestone;
  - linea "Today";
  - intervallo: dalla data minima alla massima di foglio e baseline, allargato ai confini del mese;
  - su tablet la timeline scorre in orizzontale accanto alla colonna dei nomi ferma;
  - `title` di ogni barra: "Start – Finish" e, con la baseline, "Baseline Start – Finish · +N days";
  - legenda: Sheet dates, PDash baseline (solo con la baseline), Milestone, Today.
- **Sotto 768px:** lista raggruppata per righe di primo livello con nome, inizio–fine, segno di milestone e, con la baseline, il chip "+N d" o "−N d".
- **Stati:**
  - nessuna lettura: spinner e un Refresh automatico, una volta sola;
  - Link broken: banner "Link broken — PDash can no longer open this sheet. Share it with <service account> or unlink it."; Unlink per admin e sysadmin (conferma di C1); sotto, l'ultima lettura attenuata con la sua data;
  - 502: "Could not reach Smartsheet. Showing the reading of <data>.";
  - non configurato: lettura visibile, Refresh disabilitato con `title="Smartsheet is not configured"`; su un progetto non collegato le azioni dello stato vuoto sono disabilitate con lo stesso `title`, come il menu di C1;
  - troncato: "Showing the first 1000 rows of the sheet.";
  - nessuna riga datata: "The sheet has no dated rows.".
- **Codice:**
  - modulo puro `js/lib/schedule-view.js` (vitest): intervallo, mesi, posizioni in %, visibilità coi gruppi compressi, slittamento in giorni, lista per telefono;
  - la pagina disegna `div` con soli binding di testo, mai `v-html`;
  - stili in `css/portfolio.css` con token esistenti (`--chart-actual` per le barre, `--chart-phasing` in trasparenza per la baseline), nessun hex;
  - `?v=` aggiornati secondo la regola del Cache-busting.
- Testi in inglese.

## 6. Test, verifica, rilascio, documenti

- **`node:test`:** regole di `smartsheet-schedule.js` (colonne, milestone, livelli, righe senza date, troncamento, abbinamento con la baseline); la lettura del servizio con un `fetch` finto (404/403 distinti da rete e timeout, testi senza token).
- **Profilo di `scripts/run-tests.sh`:** lo stub di `test-api.js` serve anche le righe e un foglio sparito (404); casi `SS-xx` nuovi:
  - `GET /schedule` e `POST /refresh` per un utente semplice con accesso (200) e senza (404);
  - cooldown 429;
  - 404 → `broken` con le righe tenute, poi un Refresh riuscito lo azzera;
  - 502 e 503;
  - il Link salva la prima lettura; l'Unlink la cancella;
  - il token in nessuna risposta.
- **vitest:** `schedule-view.js`; guardia della pagina: card per ruolo e per stato, nessun `v-html`, `?v=`.
- **Guardie:** `scripts/architecture-guard.test.js` (tabella e rotte in `handbook/restricted/ARCHITECTURE.md` §5/§6); `scripts/save-contract-guard.test.js` (esenzione della lettura).
- **Primo passo del Piano:** la prova sull'account developer di §2; le regole di §3 si fissano su quello che risponde.
- **Verifica visiva:** `scripts/shoot.mjs` sullo stack del branch a 1440, 1024, 768 e 390, PNG riletti.
- **A mano sull'account developer USA:** una data cambiata in Smartsheet compare dopo Refresh e i task di PDash restano invariati; una riga aggiunta compare e non crea un task; un foglio non più condiviso con l'account di servizio produce "Link broken".
- **Rilascio:** migrazione 046 applicata dal Gate 4 dopo il backup; restart di `pdash-api` coperto dalla deroga; nessuna variabile d'ambiente nuova.
- **Documenti:** `handbook/restricted/ARCHITECTURE.md` §5/§6, `docs/db/migrations.md`, `docs/api/smartsheet.md`, `docs/js/lib.md`, `docs/pages/portfolio.md`, `docs/prd/reporting.md`, `handbook/public/manual.md`, `handbook/restricted/TEST_CASES.md`.
- **Classe di rischio proposta per il Piano:** `high-risk` (rotte nuove, migrazione, servizio esterno, chiamata in uscita aperta a ogni utente con accesso).

## File Structure

| File | Cambio |
|---|---|
| `api/src/db/migrations/046_project_smartsheet_readings.sql` | tabella della lettura |
| `api/src/lib/smartsheet-schedule.js` + `.test.js` | normalizzazione e baseline, puri |
| `api/src/services/smartsheet.js` + `.test.js` | lettura del foglio con le righe |
| `api/src/routes/smartsheet.js` | `GET /schedule`, `POST /refresh`, prima lettura al Link |
| `test-api.js` | stub con righe e foglio sparito, casi `SS-xx` |
| `js/lib/schedule-view.js` + `.test.js` | disposizione del Gantt e lista, puri |
| `js/api.js` | metodi per `schedule` e `refresh` |
| `js/pages/portfolio.js`, `portfolio.html`, `css/portfolio.css` | card Schedule |
| guardie di pagina in `js/lib/` | card, ruoli, `?v=` |
| `scripts/save-contract-guard.test.js` | esenzione della scrittura della lettura |
| pagine e moduli che citano i file sopra con `?v=N` | bump |
| documenti di §6 | documentazione |

## Criteri di accettazione

1. **Visibilità** — un utente con accesso al progetto, anche non admin, vede la card Schedule di un progetto collegato; un utente senza accesso riceve 404 dalle due rotte.
2. **Non collegato** — admin e sysadmin vedono lo stato "Not connected to Smartsheet" con Create e Link; gli altri non vedono la card.
3. **Gantt** — fasi comprimibili, task come barre, milestone come rombi, righe senza date col solo nome, linea Today, "Synced … by …".
4. **Baseline** — su un foglio creato da PDash, le date della fotografia compaiono come barre fantasma e il `title` mostra lo slittamento in giorni; su un foglio collegato non c'è baseline.
5. **Refresh** — rilegge il foglio: una data cambiata in Smartsheet compare e i task di PDash restano invariati; una riga aggiunta compare e non crea un task.
6. **Cooldown** — un secondo Refresh dello stesso progetto entro 30 s risponde 429 e la pagina mostra "Try again in N s".
7. **Link broken** — un foglio cancellato o non più condiviso produce, al Refresh, il banner per tutti, Unlink per admin e sysadmin e l'ultima lettura attenuata; un Refresh riuscito lo toglie.
8. **Smartsheet irraggiungibile** — un errore di rete, timeout o token lascia la lettura com'era e mostra "Could not reach Smartsheet…".
9. **Prima lettura** — un Link salva subito la lettura; dopo un Create la prima apertura della card legge una volta da sola.
10. **Telefono** — sotto 768px la card mostra la lista con le date e, con la baseline, lo slittamento.
11. **Dati minimi** — la lettura salvata e la risposta contengono solo le colonne di §3; il token non compare in nessuna risposta, pagina o riga di log.
12. **Testo da Smartsheet** — i nomi delle righe, anche con markup, sono mostrati come testo.
13. **Test** — `npm test` e `scripts/run-tests.sh` verdi, guardie incluse.
14. **Documenti** — i file di §6 descrivono il comportamento.

## Scope escluso

Dal Brief, confermato il 2026-12-21: scritture verso Smartsheet dopo la creazione, creazione automatica a Generate project, import dei task aggiunti in Smartsheet, webhook, OAuth per utente, un foglio per più progetti, pagina admin di configurazione, ore, importi, tariffe, ruoli e persone.

Di questo ciclo: Relink (ricollegare a un altro foglio tenendo la baseline); rilettura periodica o all'apertura; Timeline di programma e indicatore "milestones late" (ciclo 3); la definizione di "milestone late".

## Decisioni aperte

1. **Il Gantt lo vede chiunque veda il progetto.** Alternativa scartata: solo admin e sysadmin come in C1. Perché: scelta dell'utente, come nel Brief; le azioni di scrittura restano ad admin e sysadmin.
2. **Card "Schedule" propria tra Progress e Breakdown.** Alternativa scartata: una voce "Gantt" nella card Progress, oppure schede a livello di pagina. Perché: scelta dell'utente; serve larghezza e una testata propria.
3. **Cache nel DB, riletta solo con Refresh.** Alternativa scartata: rilettura automatica quando la lettura è vecchia, cache in memoria, nessuna cache. Perché: scelta dell'utente; il ciclo 3 legge molti progetti insieme senza chiamare Smartsheet.
4. **Barre in HTML/CSS proprie, come la Timeline della Program Dashboard.** Alternativa scartata: SVG proprio, libreria CDN. Perché: scelta dell'utente; niente CDN né CSP nuove, testabile in vitest.
5. **Gantt da 768px, lista sotto.** Alternativa scartata: Gantt solo da 1024px, o Gantt a ogni larghezza. Perché: scelta dell'utente.
6. **Link broken: banner e ultima lettura tenuta, stato salvato per tutti.** Alternativa scartata: solo il banner, o stato visto solo da chi ha premuto Refresh. Perché: scelta dell'utente.
7. **Refresh per chiunque veda il progetto, con cooldown di 30 s per progetto.** Alternativa scartata: Refresh solo per admin e sysadmin. Perché: scelta dell'utente; il cooldown protegge il limite di chiamate di Smartsheet.
8. **Nessun Relink: sul link rotto solo Unlink.** Alternativa scartata: ricollegare a un altro foglio tenendo la baseline, o Unlink e Link in un passo. Perché: scelta dell'utente.
9. **Il server normalizza il foglio e salva solo nome, date, gerarchia, milestone, % e PDash task ID.** Alternativa scartata: JSON grezzo nel DB, o normalizzazione nel browser. Perché: approccio raccomandato e scelto; le persone e le altre colonne del foglio non entrano in PDash.
10. **Prima lettura al Link e alla prima apertura dopo un Create.** Alternativa scartata: card vuota fino al primo Refresh manuale, o lettura subito dopo il Create. Perché: presentato nel design e approvato; dopo la copia la lettura può dare 404 per qualche istante.
11. **La lettura si scrive fuori da `versionedWrite`, con un'esenzione nel guard.** Alternativa scartata: registrare la lettura come entità salvata. Perché: presentato nel design e approvato; è una cache, non un dato modificato dall'utente.
12. **Limite di 1000 righe con `truncated`.** Alternativa scartata: nessun limite. Perché: presentato nel design e approvato.

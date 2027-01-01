# Rimozione delle viste phasing di Master Data — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminare la vista Phasing di Master Data, le route `/api/reporting/phasing` e `/project-phasing`, l'export `/api/exports/phasing` e il codice rimasto senza chiamanti, senza perdere la copertura del calcolo.

**Architecture:** Prima si fissano su `/api/pipeline-reporting/phasing?asOf=today` i numeri che oggi danno le vecchie route (caratterizzazione, provata con le vecchie route ancora presenti); poi si rimuove il frontend, poi il backend con i suoi test; la documentazione viaggia nei task che la rendono falsa.

**Tech Stack:** Vue 3 da CDN, Express, node:test, vitest, `test-api.js` via `scripts/run-tests.sh`.

**Spec:** `docs/superpowers/specs/2027-01-01-md-phasing-removal-design.md`
**Branch:** `md-phasing-removal`
**Risk class:** high-risk — file condivisi caricati da più pagine (`js/api.js` da 22 pagine, `css/style.css` da 21)

**Indipendenza dei task:** non indipendenti. Task 1 deve essere verde prima di Task 3 (prova la parità con le route che Task 3 rimuove); Task 2 e Task 3 toccano file disgiunti ma Task 4 chiude i documenti di entrambi.

## Global Constraints

- Nessuna migrazione; al merge riavvio di `pdash-api` (derogazione Gate 4 step 7).
- Testi utente in inglese.
- Cache-busting: ogni `?v=N` di un file modificato sale allo stesso nuovo `N` in tutte le pagine: `js/api.js?v=29` → `v=30` (22 pagine), `css/style.css?v=38` → `v=39` (21 pagine, più `js/lib/nav-shell-guard.test.js` riga 100), `js/lib/master-pipelines.js?v=3` → `v=4`, `js/pages/master-pipelines.js?v=6` → `v=7`. Trovarle con `grep -rn "<path>?v=" --include=*.html .`.
- Modifiche via script: un unico script scritto con Write (CRLF-aware, `split`/`join`, errore su ancora mancante), mai `node -e` né heredoc con barre rovesciate; modifiche singole con Edit. Mai PowerShell `Set-Content` sugli HTML (BOM).
- Durante i task si lanciano solo i test toccati: `npx vitest run <file>` da PowerShell con cwd `C:\…` (maiuscolo); backend `cd api && node --test src/<file>`.
- Fuori scope: export sostitutivo; `/api/pipeline-reporting/phasing`, tab Phasing, snapshot, filtri `{ versionIds }`; card Monthly Phasing del cost grid (`phasingTotals` di `js/pages/costgrid.js` è un'altra funzione); route CSV di `exports.js`; dipendenza `xlsx`.

## Review Focus

1. `?year=Y&phasing=proposal&pot=<id>` — oggi `phasing` vince su `pot`; dopo, la pagina deve aprire il drawer di quel POT, non una pagina vuota. Pinnato in Task 2 Step 1.
2. `?year=Y&phasing=project` su un anno senza POT — la pagina dell'anno si apre con il suo stato vuoto, senza errori in console (verifica manuale del Gate 2, criterio 3).
3. La sequenza di `test-api.js`: i nuovi PHS leggono `today` prima che `testSnapshotPhasing` aggiunga D (Canceled) e raddoppi le ore di A (SNP-17); spostarli dopo li farebbe fallire. Pinnato dalla posizione in Task 1.
4. `testSnapshotPhasing` usa la sessione `plain` per SNP-19: tolto PHS-05, se la sessione non arriva più SNP-19 viene saltato in silenzio (`if (plain)`). Pinnato in Task 3 Step 5.
5. Il guard `scripts/test-api-ids-guard.test.js`: i nuovi PHS-01..03 stanno nella stessa funzione dei vecchi; un PHS in un'altra funzione lo farebbe fallire.

---

### Task 1: Caratterizzazione — PHS-01..03 su `/api/pipeline-reporting/phasing?asOf=today`

**Files:**
- Modify: `test-api.js` (`testPhasingRoutes`, subito dopo i controlli PHS-03 esistenti e prima di PHS-04)
- Modify: `handbook/restricted/TEST_CASES.md` (righe PHS-01..03, 598-600)

**Docs:** `handbook/restricted/TEST_CASES.md` — PHS-01..03 descritti sulla route di Pipeline reporting.

**Interfaces:**
- Consumes: `phasingFixture()` → `{ year, a, b, c, projectId, … }`; `q(path)` e `same(x, y)` locali di `testPhasingRoutes`.
- Produces: i controlli con etichette `PHS-01 pipeline-reporting …`, `PHS-02 pipeline-reporting …`, `PHS-03 pipeline-reporting …` che Task 3 conserva.

- [ ] **Step 1: Scrivere i controlli**

```js
// PHS-01..03 on the "as of" reading, the numbers the live routes above give (spec 2027-01-01 §2.1).
const rp = await q(`/api/pipeline-reporting/phasing?year=${year}&asOf=today&kind=proposal`);
const rEnt = id => (rp.data?.entities || []).find(e => e.entityId === id);
ok(rp.status === 200 && same(rEnt(a.vId)?.months, {
  [`${year}-01`]: { hours: 20, amountOriginal: 2000, amountEur: 2000 },
  [`${year}-02`]: { hours: 20, amountOriginal: 2000, amountEur: 2000 },
  [`${year}-03`]: { hours: 10, amountOriginal: 1000, amountEur: 1000 },
}), `PHS-01 pipeline-reporting A: Jan 20/2000, Feb 20/2000, Mar 10/1000, no month of the year before (got ${JSON.stringify(rEnt(a.vId)?.months)})`);
ok(same(rEnt(b.vId)?.months, {
  [`${year}-11`]: { hours: 10, amountOriginal: 500, amountEur: 250 },
  [`${year}-12`]: { hours: 10, amountOriginal: 500, amountEur: 250 },
}) && rEnt(b.vId)?.currency === 'USD', `PHS-01 pipeline-reporting B: Nov and Dec 10/500 USD, no month of the next year (got ${JSON.stringify(rEnt(b.vId))})`);
ok(rEnt(c.vId)?.phased === false && same(rEnt(c.vId)?.months, {}), `PHS-01 pipeline-reporting C (no dates): phased false, no months (got ${JSON.stringify(rEnt(c.vId))})`);
```

PHS-02: `rp.data.totals` uguale a dodici mesi `{ hours: 0, amountEur: 0 }` con `-01` `{20, 2000}`, `-02` `{20, 2000}`, `-03` `{10, 1000}`, `-11` `{10, 250}`, `-12` `{10, 250}` (ordine chiavi `hours`, `amountEur`). PHS-03: lettura `kind=project`, entità `projectId` con `months` uguale a `{ [year-01]: { hours: null, amountOriginal: 1000, amountEur: 1000 }, [year-02]: { hours: null, amountOriginal: 500, amountEur: 500 } }` e `costGridId === a.cgId`; `totals[year-01].hours === null`.

Se un valore esatto differisce (ordine chiavi, arrotondamento), il controllo usa il valore osservato **solo** se coincide con quello della vecchia route nello stesso run; un valore diverso dalla vecchia route è un blocco da riportare, non da adattare.

- [ ] **Step 2: Controlli rapidi**

Run: `cd api && npm test && cd .. && node --check test-api.js`
Expected: test backend verdi, nessun errore di sintassi.

- [ ] **Step 3: Aggiornare TEST_CASES.md e committare**

PHS-01..03: passo "`GET /api/pipeline-reporting/phasing?year=&asOf=today&kind=proposal`" (PHS-03 `kind=project`), esiti con i valori sopra.

```bash
git add test-api.js handbook/restricted/TEST_CASES.md
git commit -m "test(phasing): PHS-01..03 pin the numbers on the as-of reading (characterization)"
```

- [ ] **Step 4: Run di caratterizzazione**

Run: `git status --porcelain api test-api.js && git rev-parse HEAD && bash scripts/run-tests.sh`
Expected: vecchi e nuovi PHS-01..03 verdi nello stesso run; nel log nessun `Unexpected error`. Riportare output di status/HEAD ed esito.

---

### Task 2: Rimozione frontend

**Files:**
- Modify: `master-pipelines.html` (VIEW C righe 897-989; blocchi `v-if="phasingEntries"` righe 483-485, 575-578, 723-731; CSS `.mdp-phasing-*`/`.mdp-ph-*` e le regole `.mdp-phasing-btn`/`.mdp-phasing-menu` nei media query; `?v=` dei quattro file)
- Modify: `js/pages/master-pipelines.js` (righe 5, 15-29, 153-191, 274-301, 314, 707-753)
- Modify: `js/lib/master-pipelines.js` (righe 3-33, 92-140, bridge 156-157)
- Modify: `js/api.js` (righe 242-243)
- Modify: `css/style.css` (righe 230-231)
- Modify: le 22 pagine con `js/api.js?v=29` e le 21 con `css/style.css?v=38`
- Test: `js/lib/master-pipelines.test.js`, `js/lib/master-pipelines-target-ui.test.js`, `js/lib/master-pipelines-pot-details.test.js` (righe 156-185), `js/lib/pipeline-phasing.test.js` (righe 6, 119-138), `js/lib/master-data-guard.test.js` (righe 367-372, 417-420, 513-…), `js/lib/nav-shell-guard.test.js` (riga 100)

**Docs:** `docs/pages/config.md` (riga 15 e sezioni sulla vista phasing), `handbook/restricted/TEST_CASES.md` (PP-39, PP-40, PRO-65 rimossi; MD-04 e PTU-07 senza le URL phasing), `docs/js/lib.md` (voci delle funzioni rimosse di `master-pipelines.js`, se presenti), `docs/js/shared-libs.md` (`Api.reporting`, se citato).

**Interfaces:**
- Produces: `parseMdpUrl(search) → { year: number|null, pot: string|null }`; `buildMdpUrl({ year, pot }) → string`. `applyState({ year, pot })`.

- [ ] **Step 1: Scrivere i test che falliscono**

In `js/lib/master-pipelines.test.js`, `describe('parseMdpUrl / buildMdpUrl')` riscritto:

```js
expect(parseMdpUrl('')).toEqual({ year: null, pot: null });
expect(parseMdpUrl('?year=2026')).toEqual({ year: 2026, pot: null });
expect(parseMdpUrl('?year=2026&pot=abc')).toEqual({ year: 2026, pot: 'abc' });
expect(parseMdpUrl('?year=2026&phasing=project')).toEqual({ year: 2026, pot: null });
expect(parseMdpUrl('?year=2026&pot=abc&phasing=proposal')).toEqual({ year: 2026, pot: 'abc' });
expect(buildMdpUrl({ year: 2026, pot: 'x' })).toBe('?year=2026&pot=x');
```

più i casi invalidi esistenti senza `phasing`. Un nuovo `it('the phasing level is gone')` in `master-pipelines-pot-details.test.js`: la pagina non contiene `level === 'phasing'`, `exports/phasing`, `phasingEntries`, `mdp-ph-`; `js/pages/master-pipelines.js` non contiene `ensurePhasing`, `phasingMode`, `md-layout--wide`; `js/api.js` non contiene `/reporting/phasing` né `projectPhasing:`; `css/style.css` non contiene `md-layout--wide`. In `master-pipelines.test.js`, `window.MD_PHASING_ENTRIES_ENABLED` è `undefined` dopo l'import del modulo.

- [ ] **Step 2: Verificare che falliscano**

Run: `npx vitest run js/lib/master-pipelines.test.js js/lib/master-pipelines-pot-details.test.js`
Expected: FAIL sui nuovi casi.

- [ ] **Step 3: Rimuovere il codice**

Le parti elencate nella Spec §2.2. Ogni metodo o computed si toglie dopo `grep -n '<nome>' master-pipelines.html js/pages/master-pipelines.js` senza altri usi. Nel ramo `applyState` restano `list` e `pots`; `resetPhasing()` sparisce anche dalle chiamate nei rami rimasti. Rimuovere i test delle parti tolte: `characterization: phasing filter and EUR totals`, `phasingTotals`, `stageCounts`, `rowMonthAmount`/`rowCurrency`/`ACTIVE_STAGES`, `MD_PHASING_ENTRIES_ENABLED` (`master-pipelines.test.js`); il `describe` del flag e `keeps the phasing level and its Export XLS` (`master-pipelines-target-ui.test.js`; `the card subtitle no longer mentions phasing` resta); il `describe('phasing (proposal and project)')` (`master-pipelines-pot-details.test.js`); il test di parità e l'import da `./master-pipelines.js` (`pipeline-phasing.test.js`); `wide mode`, l'asserzione `this.phasing[mode]` e `phasing keeps its name column sticky` (`master-data-guard.test.js`). Bump dei quattro `?v=` e di `nav-shell-guard.test.js`.

- [ ] **Step 4: Verificare**

Run: `npx vitest run js/lib/master-pipelines.test.js js/lib/master-pipelines-pot-details.test.js js/lib/master-pipelines-target-ui.test.js js/lib/pipeline-phasing.test.js js/lib/master-data-guard.test.js js/lib/nav-shell-guard.test.js js/lib/foundations-guard.test.js js/lib/api-pipeline-reporting.test.js`
Expected: PASS.

- [ ] **Step 5: Documenti e commit**

```bash
git add -A master-pipelines.html js css *.html docs handbook
git commit -m "feat(master-data): remove the Master Data phasing views and Api.reporting.phasing/projectPhasing"
```

---

### Task 3: Rimozione backend e dei test sulle vecchie route

**Files:**
- Modify: `api/src/routes/reporting.js` (righe 5-6, 203-290)
- Modify: `api/src/routes/exports.js` (righe 5-6, route da riga 263 alla fine della route)
- Modify: `api/src/services/phasing.js`
- Modify: `api/src/lib/phasing.js` (righe 1-5, 39-41, 62, 68-72, 150)
- Test: `api/src/lib/phasing.test.js` (righe 4, 83-87, 116-118, 130-…), `test-api.js` (`testPhasingRoutes`, `testSnapshotPhasing`)

**Docs:** `handbook/restricted/ARCHITECTURE.md` (righe 1185-1186, 1195 e altre menzioni), `docs/api/exports.md`, `docs/api/lib.md`, `docs/api/services.md`, `docs/pages/pipeline.md` riga 128, `docs/prd/notifications.md` riga 13, `CLAUDE.md` (riga di `api/src/routes/exports.js`), `handbook/restricted/TEST_CASES.md` (PHS-04, PHS-05, SNP-15 rimossi), `docs/BACKLOG.md` (B-443 closed, verifica: `grep -n "'/phasing'" api/src/routes/reporting.js` vuoto).

**Interfaces:**
- Produces: `versionPhasingRows(db, { versionIds })`, `projectPhasingRows(db, { versionIds })` — un filtro senza `versionIds` lancia `Error('versionIds required')`; `phasingByVersion(rows)` senza opzioni; `module.exports` di `lib/phasing.js` = `{ monthsBetween, distribute, phasingByVersion, projectMonths, roundMonth, phasingReading }`; `testSnapshotPhasing(fx)`.

- [ ] **Step 1: Scrivere i test che falliscono**

In `api/src/lib/phasing.test.js`: `assert.strictEqual(require('./phasing').clipToYear, undefined)`. Un nuovo `api/src/services/phasing.test.js` (pure, db finto `{ query: () => { throw new Error('no query') } }`): `versionPhasingRows(db, { year: 2026 })` e `projectPhasingRows(db, { year: 2026, excludeStages: [] })` rifiutano con `/versionIds required/`; con `{ versionIds: [] }` risolvono `[]`.

- [ ] **Step 2: Verificare che falliscano**

Run: `cd api && node --test src/lib/phasing.test.js src/services/phasing.test.js`
Expected: FAIL.

- [ ] **Step 3: Rimuovere il codice**

Route, opzione `perRowRate` (il corpo somma `h * rate`), `clipToYear`, rami per anno dei servizi, import rimasti senza uso (`referenceVersionsCte`, `isAdminRole` in `reporting.js` solo se non usato da altre route — verificare con grep). Commenti di testa: consumatori = snapshot e lettura "as of". Test di `clipToYear` e `perRowRate` rimossi.

- [ ] **Step 4: Verificare**

Run: `cd api && node --test src/lib/phasing.test.js src/services/phasing.test.js && npm test`
Expected: PASS.

- [ ] **Step 5: `test-api.js`**

Rimuovere i vecchi PHS-01..03 (le letture `/api/reporting/phasing` e `/project-phasing`), PHS-04, PHS-05 e SNP-15. `testSnapshotPhasing(fx)` ottiene `const plain = await getPlainUserCookie();` al suo inizio, e SNP-19 non è più dietro `if (plain)`: `ok(!!plain, 'SNP-19 setup: a plain-user session')` prima del controllo. Rinominare `testPhasingRoutes` in `testPhasingReading` (chiamante incluso) e il suo `section` in `'Phasing reading'`.

- [ ] **Step 6: Documenti, commit, run**

```bash
git add api test-api.js handbook docs CLAUDE.md
git commit -m "feat(api): remove /api/reporting/phasing, /project-phasing and the phasing XLS export; closes B-443"
```

Run: `cd api && npm test && cd .. && node --check test-api.js && git status --porcelain api test-api.js && git rev-parse HEAD && bash scripts/run-tests.sh`
Expected: verde, SNP-13/14/17/19/34 e PHS-01..03 presenti e verdi, nessun `Unexpected error`.

---

### Task 4: Residui e guard della documentazione

**Files:**
- Modify: ogni file che il grep del criterio 4 della Spec trova ancora; `handbook/public/manual.md` solo se cita la vista.

**Docs:** quelli trovati dal grep qui sotto; nessun altro.

- [ ] **Step 1: Grep dei residui**

Run: `grep -rnE "MD_PHASING_ENTRIES_ENABLED|phasingEntries|filterPhasingRows|clipToYear|perRowRate|[^-]reporting/(project-)?phasing|exports/phasing|projectPhasing[:(]|md-layout--wide" js api/src test-api.js css *.html` e `grep -rnE "[^-]reporting/(project-)?phasing|exports/phasing|Proposal phasing view|phasing=proposal|phasing=project" --include=*.md . | grep -v "docs/superpowers/\(reports\|specs\|plans\|briefs\|audits\|design\)\|node_modules\|\.superpowers"`
Expected: codice vuoto; ogni riga Markdown rimasta è storica (datata) o va corretta.

- [ ] **Step 2: Guard**

Run: `npx vitest run scripts/doc-paths-guard.test.js scripts/architecture-guard.test.js scripts/claude-md-guard.test.js scripts/handbook-guard.test.js scripts/test-api-ids-guard.test.js scripts/decision-ledger-guard.test.js`
Expected: PASS.

- [ ] **Step 3: Commit** (solo se Step 1 ha trovato qualcosa)

```bash
git add -A docs handbook CLAUDE.md
git commit -m "docs: no live document describes the removed phasing routes or views"
```

## Decisioni aperte

1. **Esecuzione nativa proposta.** Alternativa scartata: subagent-driven. Perché: i task sono sequenziali (Task 1 prova ciò che Task 3 rimuove) e sono cancellazioni guidate da grep, dove un reviewer per task aggiungerebbe poco rispetto alla revisione finale high.
2. **`versionPhasingRows`/`projectPhasingRows` senza `versionIds` lanciano `Error('versionIds required')`.** Alternativa scartata: tornare `[]` in silenzio. Perché: un chiamante futuro che passi un filtro per anno riceverebbe zero righe senza accorgersene.
3. **`testPhasingRoutes` rinominata `testPhasingReading`.** Alternativa scartata: tenere il nome. Perché: le route che nominava non esistono più.
4. **SNP-19 non più saltato senza sessione `plain`.** Alternativa scartata: lasciare `if (plain)`. Perché: tolto PHS-05, un setup fallito nasconderebbe il controllo dei permessi.

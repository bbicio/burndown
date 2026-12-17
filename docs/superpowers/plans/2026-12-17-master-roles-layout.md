# Roles & rates: Group by, colonna Discipline, popover informativi — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** in `master-roles.html`:
- raggruppamento a scelta Department / Family / Team, ricordato nel browser;
- ruoli ordinati per seniority dentro un gruppo;
- colonna Discipline;
- popover informativi, aperti al click, su Department, Discipline, Family e Seniority.

**Architecture:**
- La logica sta in helper puri di `js/lib/master-roles.js`, testati con vitest: gruppi, scelta salvata, testi, posizione del popover.
- La pagina (`master-roles.html` + `js/pages/master-roles.js`) li consuma.
- C'è un solo popover per pagina, in `position: fixed`, fuori dai contenitori con overflow.
- La chiave localStorage entra nel `keep` di `js/core.js`.
- Nessuna modifica al server.

**Tech Stack:** Vue 3 da CDN, vitest + jsdom; nessuna dipendenza nuova.

**Spec:** `docs/superpowers/specs/2026-12-17-master-roles-layout-design.md`
**Branch:** `master-roles-layout`
**Risk class:** high-risk — tocca `js/core.js`, file condiviso caricato da più pagine (chiave nel `keep` e `?v=` su ogni pagina)

**Task indipendenti:** no.
- Il Task 1 cambia la forma restituita da `groupRoles`, che i Task 2 e 3 consumano.
- Il Task 3 usa la riga strumenti e le colonne del Task 2.
- Il Task 4 verifica l'insieme.

## Global Constraints

- **Valori di Group by:** `'department' | 'family' | 'team'`, default `'department'`. Chiave localStorage `PDash_rolesGroupBy`. Etichette `Department`, `Family`, `Team`. Nome del gruppo vuoto: `Not set`.
- **Testi dei popover** (inglese, identici; esistono solo in `js/lib/master-roles.js` e, copiati, nel manuale):
  - Department: `The part of the agency the role belongs to. The Team assistant can look for people of a department.`
  - Discipline: `The craft of the role. A discipline belongs to one family: picking one already in use fills in its family, and giving it another family moves its other roles too.`
  - Family: `Roles that can stand in for one another. The Team assistant proposes alternatives only from the same family; a role without a family gets none.`
  - Seniority: `` `From 1 (most junior) to 9 (most senior). The Team assistant proposes as alternatives roles of the same family from ${below} levels below to ${above} above the required one; a role without a seniority gets none. Set the window in Team assistant alternatives below.` ``
- **Pulsanti info:** `aria-label="About <Label>"`. Id del popover `mdrInfoPop`. Classi `.mdr-info-btn`, `.mdr-info-pop`, `.mdr-tools`.
- **`?v=N`:**
  - una sola salita per file in tutto il branch: `js/lib/master-roles.js` 2→3, `js/pages/master-roles.js` 4→5, `js/core.js` 17→18;
  - va aggiornato ogni riferimento del repo (`grep -rn "<file>?v=" --include=*.html --include=*.js . | grep -v node_modules | grep -v .claude/worktrees`), compresi `js/lib/master-data-guard.test.js:207` e `js/lib/nav-shell-guard.test.js:101`.
- **Frontend:**
  - nessuno script inline né `on…=`;
  - valori interpolati con `{{ }}`, mai `v-html`;
  - colori solo da token;
  - testi in inglese.
- **La sezione "Team assistant alternatives"** (`master-roles.html` righe 377-406) non cambia.
- **Infrastruttura:** nessun comando Docker lifecycle sul main stack. La verifica visiva usa lo stack di branch (`scripts/test-branch.sh up`).
- **Docs:** ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
- **Esecuzione:**
  - `git worktree add .claude/worktrees/master-roles-layout -b master-roles-layout`, poi `npm ci` nella radice e copia di `.env` (PROCESS.md §6.1b, §6.2);
  - modifiche con l'Edit tool;
  - nessun `node -e` o heredoc con barre rovesciate;
  - niente Get-Content/Set-Content sugli HTML (BOM).

## Review Focus

1. **localStorage che lancia un'eccezione** (finestra privata, dati del sito bloccati): la pagina si apre raggruppata per Department e il cambio di Group by funziona, senza salvare. Task 2 (guard: lettura e scrittura in `try/catch`).
2. **Valore salvato non valido** (`'discipline'`, `''`, `null`, un valore di una versione futura): si usa Department. Task 1 (`readGroupBy falls back to department`).
3. **Seniority vuota in forme diverse** (`null`, `undefined`, `''`): il ruolo va in fondo al gruppo, non in testa come se fosse 0. Task 1 (`roles without seniority go last whatever the empty form`).
4. **Popover vicino al bordo** (header Seniority a destra a 1024px, pannello a 390px): il popover resta dentro il viewport con margine 8px e si apre sopra il pulsante quando sotto non c'è spazio. Task 3 (`infoPopPosition` testata).
5. **Popover aperto quando cambia il contesto** (cambio di Group by che nasconde la sua colonna, chiusura del pannello, scroll della tabella): il popover si chiude e non resta orfano. Task 3 (guard su `closeInfo` in `setGroupBy`, `closePanel` e nei listener di scroll).

---

### Task 1: helper puri — gruppi per campo, scelta salvata, testi

**Files:**
- Modify: `js/lib/master-roles.js` (`groupRoles` righe 34-45, bridge righe 128-133)
- Modify: `master-roles.html` (righe 308-318 e 353-354: `g.team` diventa `g.key`/`g.name`; riga 595 `?v=3`)
- Modify: `js/pages/master-roles.js` (`isGroupOpen`/`toggleGroup` righe 159-165 ricevono il gruppo)
- Test: `js/lib/master-roles.test.js`, `js/lib/master-roles-page-guard.test.js` (riga 87), `js/lib/master-data-guard.test.js` (riga 207)

**Docs:** `docs/js/lib.md`, sezione `master-roles.js`: `groupRoles(roles, field)` e la sua forma, `GROUP_BY_FIELDS`, `readGroupBy`, `ATTRIBUTE_INFO_FIELDS`, `attributeInfo`.

**Interfaces:**
- Produces:
  - `GROUP_BY_FIELDS: ['department', 'family', 'team']` (frozen);
  - `GROUP_BY_LABELS: { department: 'Department', family: 'Family', team: 'Team' }`;
  - `readGroupBy(value) → 'department'|'family'|'team'`;
  - `groupRoles(roles, field = 'team') → Array<{ key: string, name: string, notSet: boolean, roles: Role[], missing: number }>`, dove `key` è il valore in minuscolo, oppure `''` per Not set;
  - `ATTRIBUTE_INFO_FIELDS: ['department', 'discipline', 'family', 'seniority']`;
  - `ATTRIBUTE_LABELS: { department: 'Department', discipline: 'Discipline', family: 'Family', seniority: 'Seniority' }`;
  - `attributeInfo(field, { below, above }) → string` (Global Constraints), `''` per un campo sconosciuto.

  Tutti pubblicati sul `window`.
- La pagina, in questo task: `isGroupOpen(g)` e `toggleGroup(g)`. `closedTeams` contiene ancora `g.key`. Il Task 2 lo rinomina.

- [ ] **Step 1: Scrivi i test che falliscono** in `master-roles.test.js` (`describe('groupRoles by field')`, `readGroupBy`, `attributeInfo`):
  - `groups by department, case and outer spaces aside, keeping the first spelling`:
    - input `[{department:'Account'},{department:'account '},{department:'Media'}]`;
    - `names` = `['Account','Media']`;
    - il primo gruppo ha 2 ruoli e `key === 'account'`.
  - `puts Not set last for each field`:
    - con department `''`/`null` e `family` vuota, l'ultimo gruppo è `{ name: 'Not set', notSet: true, key: '' }`;
    - per `team`, un ruolo con `code: ''` finisce in Not set.
  - `orders roles by seniority descending, then label`: seniority `3, 7, 7, null` con label `B, Z, A, C` → `['A','Z','B','C']`.
  - `roles without seniority go last whatever the empty form`: `null`, `undefined` e `''` vanno dopo seniority 1.
  - `counts missing rates per group` con `rate: 0` e `rate: null`.
  - `defaults to team`: `groupRoles(roles)` equivale a `groupRoles(roles, 'team')`.
  - Aggiorna il test esistente (riga 60): `g.team` diventa `g.name`. Riallinea l'ordine dentro un gruppo, ora per seniority (assente = per label).
  - `readGroupBy falls back to department`: `'family'`→`'family'`, `'team'`→`'team'`; `'discipline'`, `''`, `null`, `undefined`, `'FAMILY'` → `'department'`.
  - `attributeInfo`:
    - i quattro testi identici a Global Constraints;
    - `attributeInfo('seniority', { below: 3, above: 0 })` contiene `from 3 levels below to 0 above`;
    - `attributeInfo('other', …) === ''`.
- [ ] **Step 2: Esegui** `npx vitest run js/lib/master-roles.test.js`. Atteso: FAIL (`readGroupBy is not a function`, gruppi con `team`).
- [ ] **Step 3: Implementa** in `js/lib/master-roles.js` le esportazioni di Interfaces.
  - Usa il `key()` esistente.
  - Per `team`, il valore è `extractTeam(code)`, con `—` trattato come vuoto.
  - La seniority vuota è `s === '' || s == null`.
  - Aggiungi tutto al bridge.
- [ ] **Step 4: Adatta la pagina.**
  - In `master-roles.html`:
    - `:key="g.team"` → `:key="g.key"`;
    - `isGroupOpen(g.team)`/`toggleGroup(g.team)` → `isGroupOpen(g)`/`toggleGroup(g)`;
    - `{{ g.team }}` → `{{ g.name }}`, nella tabella e in `.mdr-card-team`.
  - In `js/pages/master-roles.js`, `isGroupOpen(g)`/`toggleGroup(g)` usano `g.key`.
  - Aggiorna il page guard riga 87 a `isGroupOpen(g)`.
  - Porta `master-roles.js?v=2` a `?v=3` in `master-roles.html:595`, in `master-data-guard.test.js:207` e in ogni altro riferimento trovato con grep.
- [ ] **Step 5: Esegui** `npx vitest run js/lib/master-roles.test.js js/lib/master-roles-page-guard.test.js js/lib/master-data-guard.test.js`. Atteso: PASS.
- [ ] **Step 6: Commit** `feat(master-roles): groupRoles by field, readGroupBy, attribute info texts`.

---

### Task 2: Group by, colonna Discipline, card su telefono, memoria della scelta

**Files:**
- Modify: `master-roles.html`:
  - riga strumenti `.mdr-tools` sopra `.mdr-scroll`;
  - `.mdr-phone-bar` (righe 277-290);
  - `thead` (righe 298-305);
  - righe (322-344);
  - card (359);
  - CSS `.mdr-tools`, regola `min-width` sotto i 1280px (riga 167);
  - `?v=5` di `js/pages/master-roles.js`.
- Modify: `js/pages/master-roles.js`:
  - `data`: `groupBy`, `closedGroups`;
  - `computed`: `groupedRoles`, `visibleAttrCols`;
  - `methods`: `setGroupBy`;
  - lettura iniziale.
- Modify: `js/core.js` riga 4 (`keep` + `'PDash_rolesGroupBy'`).
- Modify: ogni `.html` che carica `js/core.js?v=17` → `?v=18`. Trovali con `grep -rln "js/core.js?v=17" --include=*.html .`.
- Test: `js/lib/master-roles-page-guard.test.js` (nuovo `describe('master-roles layout')`), `js/lib/nav-shell-guard.test.js:101`

**Docs:**
- `CLAUDE.md`, "Data strategy": `PDash_rolesGroupBy` nell'elenco delle chiavi localStorage;
- `docs/pages/config.md`: nuova sezione "Roles & rates layout (2026-12-17)", Group by e colonne, e la riga "List" della sezione Roles & rates;
- `docs/prd/master-data.md` riga 89: raggruppamento e Discipline;
- `handbook/public/manual.md` (sezione Roles and rates, intorno alla riga 596): Group by, ordine per seniority, colonna Discipline;
- `handbook/restricted/TEST_CASES.md`: MD-16 ("Groups are sorted by team" diventa "Groups follow Group by…") e un nuovo caso `MD-NN` (prossimo numero libero) per Group by e la memoria della scelta.

**Interfaces:**
- Consumes: `GROUP_BY_FIELDS`, `GROUP_BY_LABELS`, `readGroupBy`, `groupRoles(roles, field)` (Task 1).
- Produces:
  - `groupBy: string`;
  - `setGroupBy(field)`, che il Task 3 estende con `closeInfo()`;
  - `visibleAttrCols → Array<'discipline'|'family'|'seniority'>`, cioè `['discipline','family','seniority']` senza il campo di `groupBy`;
  - `closedGroups: Set<string>` con chiavi `groupBy + ':' + g.key`.

- [ ] **Step 1: Scrivi i test che falliscono** nel nuovo `describe('master-roles layout')`:
  - **segmented:**
    - `html` contiene `class="mdr-tools"` e `aria-label="Group by"`;
    - un `v-for` su `groupByFields` con `:aria-pressed="groupBy === f"` e `@click="setGroupBy(f)"`;
    - il segmented compare due volte, nella riga strumenti e nel `.mdr-phone-bar`;
  - **colonne:**
    - `thead` itera `visibleAttrCols`;
    - contiene l'etichetta `Discipline`;
    - il `colspan` della riga gruppo è `columns.length + visibleAttrCols.length + 3`;
  - **card:** contiene `[r.discipline, r.family, r.seniority ? 'seniority ' + r.seniority : '']`;
  - **memoria:**
    - `between('setGroupBy(field) {', …)` contiene `localStorage.setItem('PDash_rolesGroupBy'` dentro un `try {`;
    - la lettura iniziale contiene `window.readGroupBy(` dentro un `try {`;
  - **chiavi dei gruppi:**
    - `isGroupOpen` usa `this.groupBy + ':' + g.key`;
    - `closedTeams` non compare più;
  - **keep:** `read('js/core.js')` contiene `'PDash_rolesGroupBy'` nella riga di `keep`.

  Aggiorna `nav-shell-guard.test.js:101` a `js/core.js?v=18`.
- [ ] **Step 2: Esegui** `npx vitest run js/lib/master-roles-page-guard.test.js js/lib/nav-shell-guard.test.js`. Atteso: FAIL.
- [ ] **Step 3: Implementa la pagina.**
  - `groupBy` parte da `'department'`. Nel `mounted`, o dove la pagina inizializza, fai `try { this.groupBy = window.readGroupBy(localStorage.getItem('PDash_rolesGroupBy')); } catch {}`.
  - `setGroupBy(field)`: assegna `readGroupBy(field)`, poi `try { localStorage.setItem(...) } catch {}`.
  - `groupedRoles` passa `this.groupBy`.
  - `closedTeams` diventa `closedGroups`.
  - Le celle attributo: `v-for="f in visibleAttrCols"`.
    - `discipline` e `family` sono testo con `title`, oppure `—` (`.mdr-attr-empty`).
    - `seniority` è `.mdr-attr.is-num`.
  - Il `min-width` della tabella sotto i 1280px conta 150px per ogni colonna testo e 84px per Seniority: usa una variabile `--mdr-attrs-w` calcolata in uno `:style`, come `--mdr-cols`.
  - `.mdr-tools`: flex, gap `var(--space-2)`, `margin-bottom: var(--space-3)`; etichetta "Group by" in `--text-muted`, 12px.
  - Su telefono la riga sta nel `.mdr-phone-bar` con i pulsanti a 44px, e la `.mdr-tools` del corpo è nascosta sotto i 768px.
- [ ] **Step 4: `js/core.js` e `?v=`.**
  - Aggiungi `'PDash_rolesGroupBy'` al `keep`.
  - Porta tutti i `js/core.js?v=17` a `?v=18`, con un Edit per file o con `sed -i 's#js/core.js?v=17#js/core.js?v=18#'` sui file elencati dal grep (`sed` non tocca il BOM).
  - Controlla con `grep -rn "js/core.js?v=17" --include=*.html --include=*.js . | grep -v node_modules | grep -v .claude/worktrees`, che deve dare nessun risultato.
  - Porta `js/pages/master-roles.js?v=4` a `?v=5`.
- [ ] **Step 5: Esegui** `npx vitest run js/lib/master-roles-page-guard.test.js js/lib/nav-shell-guard.test.js js/lib/foundations-guard.test.js js/lib/master-roles.test.js scripts/claude-md-guard.test.js`. Atteso: PASS.
- [ ] **Step 6: Commit** `feat(master-roles): Group by department/family/team, Discipline column, remembered choice`.

---

### Task 3: popover informativi e rimozione di `taHint`

**Files:**
- Modify: `js/lib/master-roles.js` (nuova `infoPopPosition`, bridge)
- Modify: `master-roles.html`:
  - pulsanti `.mdr-info-btn` negli header attributo e sulle quattro etichette del pannello (righe 462-463 e 480);
  - `#mdrInfoPop` come ultimo figlio di `#app`, prima della chiusura alla riga 560;
  - rimozione della riga `{{ taHint }}` (495);
  - CSS `.mdr-info-btn`, `.mdr-info-pop`.
- Modify: `js/pages/master-roles.js`:
  - `data.info`;
  - `methods` `toggleInfo`, `closeInfo`, `infoText`;
  - listener di `pointerdown`, scroll e resize;
  - Esc in `onPanelKeydown`;
  - `closeInfo()` in `setGroupBy` e `closePanel`;
  - rimozione del computed `taHint`.
- Test: `js/lib/master-roles.test.js`, `js/lib/master-roles-page-guard.test.js`. La riga 207 (`{{ taHint }}`) viene sostituita, vedi sotto.

**Docs:**
- `handbook/public/manual.md`: un paragrafo "Info icons" con i quattro testi copiati identici, quello di Seniority con 2 e 1;
- `docs/pages/config.md`: popover, `taHint` tolto, e il paragrafo "Team assistant alternatives", dove si legge "The role panel's hint (`taHint`) reads the saved window" e ora va il popover di Seniority;
- `handbook/restricted/TEST_CASES.md`: il caso `MD-NN` del Task 2, con apertura e chiusura dei popover e il testo di Seniority dopo un Save della finestra.

**Interfaces:**
- Consumes:
  - `ATTRIBUTE_INFO_FIELDS`, `ATTRIBUTE_LABELS`, `attributeInfo` (Task 1);
  - `visibleAttrCols`, `setGroupBy` (Task 2);
  - `ta.origBelow`/`ta.origAbove` (esistenti).
- Produces:
  - `infoPopPosition(anchor: {top,bottom,left}, pop: {width,height}, viewport: {width,height}, margin = 8) → { top, left, above: boolean }`, pura;
  - `info: { field: string|null, top, left, above }`;
  - `toggleInfo(field, event)`, `closeInfo(returnFocus = false)`.

- [ ] **Step 1: Scrivi i test che falliscono.**
  - In `master-roles.test.js`, `infoPopPosition`:
    - `opens below, left-aligned`: anchor `{top:100,bottom:120,left:50}`, pop `{width:320,height:100}`, viewport `{width:1400,height:900}` → `{ top: 128, left: 50, above: false }`.
    - `clamps inside the right edge`: left 1300 → `left: 1400 - 320 - 8 = 1072`.
    - `clamps at the left margin on a narrow phone`: viewport 390, pop 351, left 300 → `left: 31`; left 0 → `left: 8`.
    - `opens above when there is no room below`: anchor `{top:850,bottom:870}`, height 100, viewport 900 → `{ top: 850 - 8 - 100, above: true }`.
  - In `master-roles-page-guard.test.js` (`describe('master-roles info popovers')`):
    - **pulsanti:**
      - c'è un `class="mdr-info-btn"` con `:aria-label="'About ' + attrLabels[f]"` negli header, dentro il `v-for` di `visibleAttrCols`;
      - nel pannello c'è un pulsante per ciascuna delle quattro etichette: `toggleInfo(a.key, $event)` nel `v-for` di `attrFields` e `toggleInfo('seniority', $event)`;
      - ognuno ha `:aria-expanded` e `@click.stop`;
    - **popover:**
      - `id="mdrInfoPop"` compare dopo `</aside>` e fuori da `class="mdr-scroll"`, cioè l'indice è maggiore della chiusura di `.mdr-drawer-wrap`;
      - interpola `{{ infoText }}` e non usa `v-html`;
    - **testi:** nessuno dei quattro testi di Global Constraints compare in `master-roles.html` o in `js/pages/master-roles.js` (`rawReadFileSync`, `scripts/lib/page-source.setup.mjs`);
    - **chiusura:**
      - `between('setGroupBy(field) {', …)` e `between('closePanel()', …)` contengono `this.closeInfo(`;
      - `onPanelKeydown` controlla `this.info.field` prima di chiudere il pannello;
      - un listener `scroll` con `capture: true` chiama `closeInfo`;
    - **`taHint`:** il test della riga 207 diventa `the Seniority popover reads the window in use`:
      - `html` non contiene `taHint`;
      - `infoText` passa `{ below: this.ta.origBelow, above: this.ta.origAbove }`.

    Il resto del blocco "team assistant alternatives" resta invariato.
  - **Guard del manuale**, nello stesso file: `handbook/public/manual.md` contiene `attributeInfo(f, { below: 2, above: 1 })` per ognuno dei quattro campi (importa da `./master-roles.js`).
- [ ] **Step 2: Esegui** `npx vitest run js/lib/master-roles.test.js js/lib/master-roles-page-guard.test.js`. Atteso: FAIL.
- [ ] **Step 3: Implementa `infoPopPosition`** in `js/lib/master-roles.js`:
  - `left = clamp(anchor.left, margin, viewport.width - pop.width - margin)`, con minimo `margin`;
  - sotto, se `anchor.bottom + margin + pop.height <= viewport.height - margin`; altrimenti sopra, con `top = anchor.top - margin - pop.height`.
- [ ] **Step 4: Implementa la pagina.**
  - `toggleInfo(field, event)`:
    - stesso campo già aperto → `closeInfo()`;
    - altrimenti salva il pulsante (`event.currentTarget`), imposta `field` e, in `$nextTick`, misura `#mdrInfoPop` e assegna `infoPopPosition(btn.getBoundingClientRect(), {width, height}, {innerWidth, innerHeight})`.
  - `infoText` (computed): `attributeInfo(info.field, { below: ta.origBelow, above: ta.origAbove })`.
  - **Listener** aggiunti in `mounted` e tolti in `unmounted`:
    - `pointerdown` su `document`: chiude se il target è fuori dal popover e dal pulsante;
    - `scroll` (`capture: true`) e `resize`: chiudono.
  - **Esc:**
    - con `info.field` aperto, chiude il popover e riporta il focus al pulsante, prima di ogni altra azione di `onPanelKeydown`;
    - fuori dal pannello, un `keydown` su `document` fa lo stesso.
  - **CSS:**
    - `.mdr-info-pop`: `position: fixed`, `z-index` sopra `.mdr-drawer-wrap`, `width: min(320px, calc(100vw - 16px))`, poi i token di `.pl-popover` elencati nella Spec §4;
    - `.mdr-info-btn`: trasparente, `--text-muted`, `--focus-ring` su `:focus-visible`, 20px (44px sotto i 768px).
  - Togli il computed `taHint` e la sua riga.
- [ ] **Step 5: Esegui** `npx vitest run js/lib/master-roles.test.js js/lib/master-roles-page-guard.test.js scripts/doc-paths-guard.test.js`, poi `npm test`. Atteso: PASS.
- [ ] **Step 6: Commit** `feat(master-roles): click info popovers on Department, Discipline, Family and Seniority`.

---

### Task 4: verifica visiva e manuale sullo stack di branch

**Files:**
- Nessun file di produzione nuovo. Le correzioni emerse dagli scatti vanno nei file dei Task 2 e 3.
- Gli scatti vanno nella directory indicata da `docs/scripts/shoot.md`.

**Docs:** none — documentazione già aggiornata nei Task 2-3; una correzione visiva aggiorna `docs/pages/config.md` ("Fixed after the visual review") nello stesso commit.

- [ ] **Step 1:** `scripts/test-branch.sh up` dal worktree (`.env` copiato). Atteso: `status` dice `up`.
- [ ] **Step 2:** con `scripts/shoot.mjs` (invocazione e credenziali in `docs/scripts/shoot.md`, attenzione alla trappola worktree/`--base`), scatta `/master-roles.html` a 1400, 1200, 1024, 900 e 390px, con Group by su Department. Poi, con `--eval`, un popover di Seniority aperto a 1024 e a 390, e il pannello aperto con il popover di Family.
- [ ] **Step 3: Rileggi ogni PNG** con Read e confrontalo con `docs/superpowers/design/MD-Roles-Rates/10.7a`, `10.7b`, `10.7c` e `10.7e`. Controlla:
  - niente scroll orizzontale della tabella a 1400;
  - intestazione della card su una riga a 1024;
  - popover dentro il viewport;
  - "Not set" per ultimo;
  - la sezione "Team assistant alternatives" invariata.
- [ ] **Step 4:** correggi gli scostamenti nei file dei Task 2-3, poi esegui di nuovo `npm test` e rifai lo scatto interessato.
- [ ] **Step 5: Commit**, solo se ci sono correzioni: `fix(master-roles): visual review`.

## Decisioni aperte

1. **La posizione del popover è un helper puro, `infoPopPosition`, in `js/lib/master-roles.js`.** Alternativa scartata: calcolarla dentro il metodo della pagina. Perché: il bordo del viewport (Review Focus 4) diventa testabile con vitest senza browser.
2. **Un solo aumento di `?v=` per file in tutto il branch.** Alternativa scartata: un aumento per ogni task che tocca il file. Perché: il branch arriva al main in un solo merge, quindi una sola versione nuova basta a invalidare la cache.
3. **La verifica visiva è un task a sé (Task 4), sullo stack di branch.** Alternativa scartata: uno scatto alla fine di ogni task. Perché: le colonne del Task 2 e i popover del Task 3 si giudicano insieme alle stesse larghezze.

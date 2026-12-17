# Roles & rates: Group by, colonna Discipline, popover informativi — design spec

**Date:** 2026-12-17
**Brief started:** 2026-12-17 19:45
**Brief:** `docs/superpowers/briefs/2026-12-17-master-roles-layout-brief.md`
**Scenario:** 2 (evoluzione)
**Security surface:** yes — rendering of user data (i nomi dei gruppi e la colonna Discipline mostrano testi dei ruoli scritti dagli admin, solo come testo interpolato)

`master-roles.html` raggruppa oggi i ruoli solo per Team, cioè il prefisso del codice. Questo ciclo:
- aggiunge un raggruppamento a scelta fra Department, Family e Team, ricordato nel browser;
- ordina i ruoli dentro un gruppo per seniority;
- aggiunge la colonna Discipline;
- mette un'icona info, che si apre al click, accanto a Department, Discipline, Family e Seniority.

Nessuna modifica al server.

## 1. Fatti verificati

- `groupRoles(roles)` (`js/lib/master-roles.js` righe 34-45) raggruppa per `extractTeam(code)` e ordina i ruoli per label.
- `extractTeam` restituisce `—` solo per un codice vuoto. Un codice senza " - " dà il primo token.
- `valueOptions` (righe 77-84) confronta i valori senza distinguere maiuscole e spazi esterni.
- `closedTeams` è un `Set` in memoria (`js/pages/master-roles.js` riga 18). `isGroupOpen`/`toggleGroup` (righe 159-165) forzano aperti tutti i gruppi mentre `filtering` è vero (riga 63).
- La tabella (`master-roles.html` righe 296-349) è dentro `.mdr-scroll { overflow-x: auto }`.
  - Colonne: Role · code, Family (`.mdr-attr`, 150px), Seniority (84px), una colonna per valuta, azioni, chevron.
  - La riga gruppo occupa `columns.length + 5` colonne.
  - Sotto i 1280px: `table-layout: fixed` con `min-width` calcolata, e la riga apre il pannello.
- Card su telefono: intestazione `.mdr-card-team` e riga "Family · seniority N" (righe 353-364).
- Il corpo del pannello `.mdr-dr-body` ha `overflow-y: auto`.
  - Department, Discipline e Family vengono da `attrFields` (`js/pages/master-roles.js` righe 27-31), ciascuno con un hint.
  - Seniority è una `<select>` con l'hint "1 = most junior, 9 = most senior".
  - `taHint` (righe 55-57) è mostrato sotto Description (riga 495).
- `ta.origBelow`/`ta.origAbove` contengono la finestra salvata, letta da `GET /api/app-settings/team-assistant` in `loadAll`.
- Popover esistenti: `.pl-popover` sta in `css/planning.css`, che questa pagina non carica.
- Il `keep` di `cleanLegacyStorage` è in `js/core.js` riga 4. `js/lib/foundations-guard.test.js` fissa l'accordo dei `?v=` di `core.js` su tutte le pagine.
- Il manuale (`handbook/public/manual.md` riga 596) descrive il profilo del ruolo e cita la finestra "default 2 and 1".
- Dati su main il 2026-12-17: 58 ruoli, 11 department, 16 family. Un ruolo non ha department, family né seniority.
- Le tavole `docs/superpowers/design/MD-Roles-Rates/10.7a`–`10.7e` sono precedenti agli attributi. Non disegnano né Family/Seniority né Group by. Nessun nuovo board: si segue il loro stile.

## 2. Helper puri — `js/lib/master-roles.js`

- **`GROUP_BY_FIELDS`** = `['department', 'family', 'team']`, con le etichette `Department`, `Family`, `Team`.
- **`readGroupBy(value)`** restituisce `value` se è in `GROUP_BY_FIELDS`, altrimenti `'department'`.
- **`groupRoles(roles, field = 'team')`** — il parametro predefinito tiene validi i chiamanti di oggi.
  - **Valore di gruppo:**
    - per `team`, `extractTeam(code)`, dove `—` conta come vuoto;
    - per `department`/`family`, il campo con gli spazi esterni tolti.
  - **Chiave:** il valore in minuscolo. Il nome mostrato è la prima grafia incontrata.
  - **Ordine dei gruppi:** `localeCompare` sul nome. Il gruppo dei valori vuoti si chiama `Not set`, va sempre per ultimo e porta `notSet: true`.
  - **Ordine dentro un gruppo:**
    - seniority decrescente;
    - i ruoli con seniority `null`/vuota per ultimi;
    - poi label con `localeCompare`.
  - **Forma restituita:** `{ key, name, notSet, roles, missing }`. `key` è stabile, la chiave minuscola oppure `''` per Not set. Il campo `team` di oggi diventa `name`.
- **`ATTRIBUTE_INFO_FIELDS`** = `['department', 'discipline', 'family', 'seniority']`.
- **`attributeInfo(field, { below, above })`** restituisce il testo del popover, con le etichette `Department`, `Discipline`, `Family`, `Seniority`.
  - **Department:** "The part of the agency the role belongs to. The Team assistant can look for people of a department."
  - **Discipline:** "The craft of the role. A discipline belongs to one family: picking one already in use fills in its family, and giving it another family moves its other roles too."
  - **Family:** "Roles that can stand in for one another. The Team assistant proposes alternatives only from the same family; a role without a family gets none."
  - **Seniority:** "From 1 (most junior) to 9 (most senior). The Team assistant proposes as alternatives roles of the same family from {below} levels below to {above} above the required one; a role without a seniority gets none. Set the window in Team assistant alternatives below." — `{below}`/`{above}` sono i numeri passati.

  I quattro testi esistono solo in questo file.
- Le nuove funzioni sono pubblicate sul `window` insieme alle altre. Il `?v=` di `master-roles.js` sale.

## 3. Lista — `master-roles.html` + `js/pages/master-roles.js`

- **Selettore Group by.** Una riga di strumenti `.mdr-tools` sta nel corpo della card, sopra la tabella, a ogni larghezza. Contiene l'etichetta "Group by" e un `md-seg` (`role="group"`, `aria-label="Group by"`) con tre `md-seg-btn` (Department | Family | Team) e `aria-pressed`.
  - Sul telefono la riga sta nel `.mdr-phone-bar`, sotto il selettore di valuta. Lì i pulsanti sono alti 44px.
  - Il selettore non va nell'intestazione della card.
- **Stato.** `groupBy` parte da `readGroupBy(localStorage.PDash_rolesGroupBy)`. Ogni cambio lo scrive. Lettura e scrittura sono in `try/catch`: se il browser le rifiuta vale `'department'` e non si salva nulla.
- **`js/core.js`.** `PDash_rolesGroupBy` entra nel `keep` e il `?v=` di `core.js` sale su ogni pagina che lo carica (foundations-guard).
- **Colonne.** Role · code, Discipline, Family, Seniority, poi le valute.
  - La colonna del campo di raggruppamento si nasconde: con `groupBy === 'family'` la colonna Family non c'è. Department non ha colonna.
  - La riga gruppo e il `min-width` sotto i 1280px seguono il numero di colonne visibili.
  - Un valore vuoto mostra `—` (`.mdr-attr-empty`), come Family oggi.
  - Discipline usa `.mdr-attr` (150px a desktop) con `title`.
- **Gruppi.**
  - `groupedRoles` chiama `groupRoles(filterRoles(...), groupBy)`.
  - `closedTeams` diventa `closedGroups`, un `Set` di chiavi `groupBy + ':' + g.key`, solo in memoria.
  - `isGroupOpen(g)`/`toggleGroup(g)` mantengono la regola di `filtering`.
  - Nome, conteggio e pill "N without € rate" restano. Il gruppo Not set mostra il nome con `.mdr-attr-empty`.
- **Card su telefono.** Raggruppate allo stesso modo. La riga attributi è `[discipline, family, seniority ? 'seniority ' + n : '']`, senza le voci vuote, unite con ` · `.
- **Nuovo ruolo.** `lastTeam` continua a scegliere il Team della combo: non dipende da `groupBy`.

## 4. Popover informativi

- **Pulsanti.** Ci sono otto pulsanti `.mdr-info-btn` con l'icona `info` (`ph-icon`): accanto agli header Discipline, Family e Seniority (solo quando la colonna è visibile) e accanto alle quattro etichette del pannello (Department, Discipline, Family, Seniority).
  - Ognuno ha `type="button"`, `aria-label="About <Label>"`, `aria-expanded` e `aria-controls="mdrInfoPop"` mentre è aperto.
  - Area tattile di 44px sotto i 768px.
  - Gli header usano `@click.stop`, perché la riga e il gruppo non reagiscano.
- **Popover.** Un solo `<div id="mdrInfoPop" class="mdr-info-pop" role="dialog" :aria-label="...">` a livello di `#app`, fuori da `.mdr-scroll` e da `.mdr-drawer`.
  - È in `position: fixed`, con coordinate calcolate da `getBoundingClientRect()` del pulsante: sotto il pulsante, allineato a sinistra e riportato dentro il viewport con un margine di 8px. Si apre sopra se sotto non c'è spazio.
  - Contiene il titolo (etichetta) e il testo di `attributeInfo(field, { below: ta.origBelow, above: ta.origAbove })`, interpolati come testo.
  - **Stato:** `info: { field, anchor }`, con un solo popover aperto alla volta.
  - **Chiusura:**
    - un secondo click sullo stesso pulsante;
    - un click fuori, cioè un `pointerdown` su `document` fuori dal popover e dal pulsante;
    - Esc, che riporta il focus sul pulsante;
    - lo scroll di `.mdr-scroll`, di `.mdr-dr-body` o della finestra, e il resize;
    - la chiusura del pannello.
  - **Esc dentro il pannello.** `onPanelKeydown` chiude prima il popover e il pannello resta aperto. Il secondo Esc chiude il pannello.
  - Con il pannello aperto, il popover sta sopra il drawer (z-index).
- **Stile.** `.mdr-info-pop` nello `<style>` della pagina usa i token di `.pl-popover`: `--surface-white`, `--border-light`, `--radius-md`, `--shadow-lg`, `--text-sm`, `--leading-relaxed`, larghezza `min(320px, 90vw)`. `.mdr-info-btn` è un pulsante trasparente con `--text-muted` e `--focus-ring` al focus.
- **Pannello.** Gli hint operativi sotto i campi restano. `taHint` e la sua riga si tolgono, perché il contenuto è ora nel popover di Seniority.

## 5. Test

- **`js/lib/master-roles.test.js`:**
  - `groupRoles` per `team`, `department` e `family`:
    - "Not set" per ultimo, anche per il codice vuoto in `team`;
    - "Account" e "account " nello stesso gruppo, con la prima grafia;
    - seniority 7, 3, `null` → 7, 3, `null`;
    - parità di seniority risolta per label;
    - `missing` per gruppo.
  - Il default `field` resta `team`.
  - Si aggiornano le asserzioni esistenti che leggono `g.team` (`master-roles.test.js` riga 60, page guard riga 87) e l'ordine per label dentro un gruppo, che ora segue la seniority.
  - `readGroupBy`: valori validi e non validi.
  - `attributeInfo`: i quattro testi, con i numeri della finestra nel testo di Seniority.
- **`js/lib/master-roles-page-guard.test.js`, nuovo blocco "master-roles layout":**
  - il segmented con le tre opzioni;
  - la colonna Discipline;
  - i pulsanti info negli header e nel pannello;
  - `#mdrInfoPop` fuori da `.mdr-scroll` e `.mdr-drawer`;
  - nessuno dei quattro testi scritto in `master-roles.html` o in `js/pages/master-roles.js`;
  - `PDash_rolesGroupBy` nel `keep` di `js/core.js`;
  - `taHint` assente.

  Il blocco "team assistant alternatives" resta verde senza modifiche al markup della sezione.
- **Guard del manuale**, nello stesso file: `handbook/public/manual.md` contiene i quattro testi di `attributeInfo` resi con `{ below: 2, above: 1 }`.
- **Guard esistenti:** foundations-guard (`?v=` di `core.js`), nav-shell-guard e page-head-guard restano verdi.

## 6. Documenti

- `docs/pages/config.md`: una sezione "Roles & rates layout (2026-12-17)" e l'aggiornamento della riga "List" della sezione Roles & rates.
- `handbook/public/manual.md`: Group by, la colonna Discipline e i popover, con i quattro testi riportati identici.
- `handbook/restricted/TEST_CASES.md`: MD-16 aggiornato ("Groups are sorted by team" diventa il comportamento per Group by) e un nuovo caso MD per Group by, memoria della scelta e popover.
- `docs/prd/master-data.md`, se descrive il raggruppamento della lista.
- `docs/js/lib.md`: `master-roles.js` con i nuovi helper.

## Criteri di accettazione

1. **Group by predefinito** — alla prima visita, cioè senza la chiave, Group by è Department e i gruppi sono i department in ordine alfabetico, con "Not set" per ultimo. Lo provano `master-roles.test.js` e lo scatto riletto.
2. **Ordine** — con ciascuna delle tre opzioni, dentro un gruppo i ruoli vanno per seniority decrescente, quelli senza seniority per ultimi e poi per label. Lo prova `master-roles.test.js`.
3. **Memoria** — scelta Family e ricaricata la pagina, Group by è ancora Family. `PDash_rolesGroupBy` è nel `keep`. Lo provano il page guard e la verifica manuale.
4. **Colonne** — la colonna Discipline c'è, con `—` sui valori vuoti. La colonna del campo di raggruppamento è nascosta. Sul telefono la card mostra Discipline · Family · seniority. Lo provano il page guard e gli scatti.
5. **Popover** — le icone accanto a Discipline, Family e Seniority negli header, e accanto alle quattro etichette del pannello, si aprono al click o al tap. Si chiudono con Esc, con un click fuori, con un secondo click e con lo scroll. Esc nel pannello chiude prima il popover. Lo provano la verifica manuale e il page guard per la struttura.
6. **Finestra nel testo** — con la finestra salvata 2/1 il popover di Seniority dice "from 2 levels below to 1 above". Dopo un Save a 3/0 dice 3 e 0 senza ricaricare. Lo provano `attributeInfo` in vitest e la verifica manuale.
7. **Filtri e pill** — ricerca e Missing rates aprono tutti i gruppi con ogni opzione. Il pill "without € rate" conta per gruppo. Lo provano `master-roles.test.js` e la verifica manuale.
8. **Sezione invariata** — il markup di "Team assistant alternatives" non cambia e il suo blocco di guard passa.
9. **Suite e scatti** — `npm test` è verde. Gli scatti di `scripts/shoot.mjs` a 1400, 1200, 1024, 900 e 390px sono riletti e confrontati con le tavole `MD-Roles-Rates`: niente scroll orizzontale della tabella a 1400, e niente intestazione spezzata a 1024.
10. **Documenti** — il manuale contiene i quattro testi (guard). `docs/pages/config.md`, MD-16 e il nuovo caso descrivono Group by, la colonna Discipline e i popover.

## Scope escluso

- Correzioni dei dati dei ruoli: `HWGDEV`, `QUALITY ASSURANCE`.
- La sezione "Team assistant alternatives": nessuna modifica.
- Gruppi annidati o su più livelli.
- Server e API: nessuna rotta, migrazione o regola.
- La ricerca in Discipline o Family.
- Una colonna Department.

## Decisioni aperte

1. **Un solo popover per pagina, in `position: fixed`, posizionato dal pulsante.** Alternativa scartata: un popover posizionato dentro ogni cella, oppure il Popover di Bootstrap. Perché: `.mdr-scroll` e `.mdr-dr-body` hanno overflow e taglierebbero il popover, e Bootstrap perde le istanze quando Vue ridisegna i gruppi.
2. **Il selettore Group by sta in una riga sopra la tabella.** Alternativa scartata: l'intestazione della card. Perché: è già piena e a 1024px tornava a spezzarsi.
3. **Il selettore è un segmented `md-seg`.** Alternativa scartata: una `<select>`. Perché: tre opzioni, ed è il controllo già usato per la valuta su telefono.
4. **La colonna del campo di raggruppamento si nasconde, e non c'è una colonna Department.** Alternativa scartata: colonne fisse. Perché: il valore è già nell'intestazione del gruppo e la tabella resta stretta a 1024px.
5. **`taHint` si toglie dal pannello.** Alternativa scartata: tenerlo accanto al popover. Perché: ripeterebbe il testo di Seniority.
6. **Department e Family si raggruppano senza distinguere maiuscole e spazi esterni.** Alternativa scartata: raggruppare sul testo esatto. Perché: è la regola di `valueOptions` e del server.
7. **Lo stato aperto/chiuso dei gruppi ha chiave `campo:valore`, in memoria.** Alternativa scartata: azzerarlo a ogni cambio di Group by. Perché: tornando a un raggruppamento i gruppi si ritrovano come li si era lasciati.
8. **I testi dei popover sono quelli del §2.** Alternativa scartata: nessuna proposta. Perché: le bozze presentate in chat non sono state cambiate.
9. **La ricerca resta su label e codice.** Alternativa scartata: cercare anche in Discipline e Family. Perché: non è stato chiesto.

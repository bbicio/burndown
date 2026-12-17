# Brief — Roles & rates: raggruppamento a scelta, colonna Discipline, icone info

**Tipo:** evoluzione (Scenario 2), confermato dall'utente il 2026-12-17.
**Brief started:** 2026-12-17 19:45
**Security surface:** yes — rendering of user data (i nomi dei gruppi e la colonna Discipline mostrano testi dei ruoli scritti dagli admin; oggi Vue li interpola come testo)

**Origine:** decisioni prese dall'utente il 2026-12-17, durante il ciclo team-assistant-alternatives-window (merge `6a1c375b`, report `docs/superpowers/reports/2026-12-17-team-assistant-alternatives-window-finish-cycle.md`). Le decisioni della sezione "Decisioni già prese" sono **già prese**: `/brainstorming` non le rimette in discussione.

## Comportamento attuale

- **Raggruppamento solo per Team.** `groupRoles(roles)` (`js/lib/master-roles.js` righe 34-45) raggruppa per `extractTeam(code)`, cioè il prefisso del codice prima di " - " (righe 10-14). I team sono ordinati con `localeCompare` e, dentro un team, i ruoli per label. Non c'è un gruppo "Not set": un codice vuoto finisce nel gruppo `—`.
- **Apertura e chiusura dei gruppi.** `closedTeams` è un `Set` in memoria (`js/pages/master-roles.js` riga 18) con chiave il nome del team. `isGroupOpen`/`toggleGroup` (righe 159-165) forzano aperti tutti i gruppi mentre è attiva una ricerca o Missing rates (`filtering`, riga 63). Nulla viene salvato in localStorage.
- **Colonne della tabella.** Le colonne sono Role · code, Family, Seniority, una colonna tariffa per valuta, azioni e chevron (`master-roles.html` righe 299-304). Department e Discipline non sono in tabella. La riga gruppo occupa `columns.length + 5` colonne (riga 310).
- **Card su telefono.** Le card sono raggruppate per team (`.mdr-card-team`, riga 354) e mostrano "Family · seniority N" (riga 359).
- **Pannello.** In "Profile" ci sono Department, Discipline e Family, combo definite in `attrFields` con un hint fisso sotto ciascuna (`js/pages/master-roles.js` righe 27-31). Seniority è una `<select>` 1-9 con l'hint "1 = most junior, 9 = most senior" (`master-roles.html` righe 479-486). Sotto Description c'è `taHint` (riga 495), che legge la finestra salvata `ta.origBelow`/`ta.origAbove` (`js/pages/master-roles.js` righe 55-57).
- **Finestra del Team assistant.** `loadAll` legge `Api.appSettings.teamAssistant()`, cioè `GET /api/app-settings/team-assistant` (oggi 2 sotto / 1 sopra). La sezione "Team assistant alternatives" sta in fondo alla pagina (`master-roles.html` righe 377-406).
- **Icone info / popover.** La pagina non ne ha. Altrove esistono popover propri (`js/lib/team-assistant-ui.js`, `js/pages/team.js`, `js/pages/planning.js`, `css/controls.css`): da valutare in `/brainstorming` se riusarli.
- **localStorage.** Il `keep` Set di `cleanLegacyStorage()` (`js/core.js` riga 4) non contiene chiavi di master-roles.
- **Manuale e test.** `handbook/public/manual.md` riga 596 descrive il profilo del ruolo e la lista. Il caso manuale `MD-16` (`handbook/restricted/TEST_CASES.md` riga 574) dice "Groups are sorted by team". La pagina è fissata da `js/lib/master-roles.test.js` e `js/lib/master-roles-page-guard.test.js`.
- **Board.** `docs/superpowers/design/MD-Roles-Rates/`, cioè le tavole del redesign del 2026-11-04.

## Decisioni già prese

1. **"Group by" con tre opzioni:**
   - Department, l'opzione predefinita;
   - Family;
   - Team, cioè il prefisso del codice come oggi.

   I gruppi hanno **un solo livello**, perché i campi non sono annidati: per esempio Account VP ha department Exec e family Account.
2. **Ordine dentro un gruppo:** seniority decrescente, poi nome.
3. Un gruppo **"Not set"**, sempre in fondo, raccoglie i ruoli senza valore nel campo di raggruppamento.
4. **Nuova colonna Discipline** in tabella.
5. La scelta di Group by viene **ricordata** in una chiave `PDash_*` di localStorage, aggiunta al `keep` di `js/core.js`.
6. **Icona info.** Si apre con un click o un tap in un popover, non con un tooltip al passaggio del mouse. Sta accanto alle intestazioni di colonna e alle etichette dei campi del pannello di **Department, Discipline, Family e Seniority**. Le colonne tariffa non hanno l'icona.
7. I testi delle icone stanno **in un solo punto**, `js/lib/master-roles.js`, e il manuale li riusa.
8. Il testo di **Seniority** legge la finestra **salvata** (`GET /api/app-settings/team-assistant`) e non valori scritti nel codice.
9. **Telefono:** anche sotto i 768px c'è il selettore Group by, e la card mostra Discipline · Family · seniority.
10. **Nessun nuovo board.** Si segue lo stile del board `MD-Roles-Rates` esistente e si verifica con `scripts/shoot.mjs`.

## Comportamento atteso

- Nell'intestazione della card c'è un controllo "Group by" (Department / Family / Team), che parte da Department oppure dall'ultima scelta salvata.
- La tabella e le card del telefono si raggruppano sul campo scelto. I gruppi sono in ordine alfabetico, con "Not set" in fondo. Dentro un gruppo, i ruoli vanno per seniority decrescente e poi per nome.
- Il pill "N without € rate" e i conteggi per gruppo restano come oggi. Ricerca e Missing rates continuano ad aprire tutti i gruppi.
- La colonna Discipline è in tabella. La card del telefono mostra Discipline · Family · seniority.
- Un'icona info accanto agli header Department, Discipline, Family e Seniority, e accanto alle stesse etichette nel pannello, apre al click o al tap un popover con il testo del campo. Il popover si chiude con Esc, con un click fuori o con un secondo click.
- Il testo di Seniority cita i valori della finestra salvata, per esempio "2 below / 1 above". Dopo un Save nella sezione "Team assistant alternatives" il testo mostra subito i nuovi valori.
- La sezione "Team assistant alternatives" resta com'è.

## Vincoli

- Nessuna modifica al server: nessuna rotta, nessuna migrazione. Gruppi e ordinamento sono calcolati solo nel client, con helper puri in `js/lib/master-roles.js` testati con vitest.
- Valgono le regole di CLAUDE.md:
  - `?v=N` aggiornato su ogni file versionato modificato;
  - nuova chiave localStorage nel `keep`;
  - nessuno script inline né `on…=`, per la CSP;
  - colori solo da token, contrasto ≥ 4.5:1;
  - testi in inglese.
- I layout di oggi restano: desktop ≥ 1280px; tablet, cioè sotto i 1280px, con la riga che apre il pannello; telefono sotto i 768px con una valuta alla volta.
- Il popover è accessibile: un pulsante con `aria-expanded` e un nome leggibile, raggiungibile e azionabile da tastiera, con area tattile di 44px sul telefono.
- I valori di Department, Family e Discipline sono mostrati solo come testo interpolato, mai come markup.
- Documenti da aggiornare nello stesso ciclo:
  - `docs/pages/config.md`;
  - `handbook/public/manual.md`, con i testi presi dalle icone;
  - `handbook/restricted/TEST_CASES.md`, cioè MD-16 ed eventualmente un caso nuovo;
  - `docs/prd/master-data.md`, se descrive la lista.

## Criteri di accettazione

1. Il controllo Group by offre Department, Family e Team. Alla prima visita è selezionato Department.
2. Con ciascuna delle tre opzioni:
   - i gruppi sono in ordine alfabetico, con "Not set" in fondo quando esiste un ruolo senza quel valore;
   - dentro un gruppo, i ruoli vanno per seniority decrescente, i ruoli senza seniority per ultimi e poi per nome (test vitest sull'helper).
3. Dopo aver scelto Family e ricaricato la pagina, Group by è ancora Family. La chiave è nel `keep` di `js/core.js` (test).
4. La colonna Discipline è in tabella, con "—" quando il valore è vuoto. Sul telefono la card mostra Discipline · Family · seniority.
5. Le icone info stanno accanto agli header Department, Discipline, Family e Seniority, e alle quattro etichette nel pannello:
   - si aprono al click o al tap;
   - si chiudono con Esc o con un click fuori;
   - i loro testi vengono da `js/lib/master-roles.js` (guard test).
6. Con la finestra salvata a 2/1, il popover di Seniority dice 2 below / 1 above. Dopo un Save a 3/0 dice 3/0 senza ricaricare la pagina.
7. Ricerca e Missing rates aprono ancora tutti i gruppi, e il pill "without € rate" conta per gruppo con ogni opzione di Group by.
8. La sezione "Team assistant alternatives" non cambia: il suo markup e il guard "team assistant alternatives" restano verdi.
9. `npm test` è verde. Gli screenshot di `scripts/shoot.mjs` a 1400, 1200, 900 e 390px sono letti e confrontati con il board MD-Roles-Rates.
10. Il manuale, `docs/pages/config.md` e MD-16 descrivono Group by, la colonna Discipline e le icone info.

## Fuori scope (confermato dall'utente)

- Correzioni dei dati dei ruoli: `HWGDEV` con label "Senior Developer" e seniority 1, codice e label di `QUALITY ASSURANCE` scambiati.
- Qualsiasi modifica alla sezione "Team assistant alternatives".
- Gruppi annidati o su più livelli.
- Server e API: nessuna rotta, migrazione o regola cambia.

## Domande aperte per `/brainstorming`

- Che controllo usare per Group by: il segmented `md-seg` già usato per la valuta sul telefono, oppure una `<select>`? Dove metterlo nell'intestazione a desktop, tablet e telefono?
- Raggruppando per Department o per Family, la colonna dello stesso campo resta visibile o si nasconde? E la colonna Department si aggiunge alla tabella?
- Come si chiamano i gruppi con l'opzione Team? Oggi un codice vuoto produce il gruppo `—`: diventa "Not set"?
- Lo stato aperto/chiuso dei gruppi (`closedTeams`) si azzera quando cambia Group by, oppure ha come chiave il campo più il valore?
- I valori sono raggruppati senza distinguere maiuscole e spazi esterni, come fanno `valueOptions` e il server?
- Quale componente usare per il popover: uno di quelli esistenti (team-assistant-ui, planning, controls.css) o uno nuovo condiviso? E cosa dice il testo di ciascuno dei quattro campi?
- Gli hint fissi del pannello (`attrFields[].hint`, "1 = most junior…", `taHint`) restano accanto ai popover o si spostano dentro di essi?

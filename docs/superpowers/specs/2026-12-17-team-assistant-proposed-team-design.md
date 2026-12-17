# Team assistant, ciclo 3: "Proposed team" — design spec

**Date:** 2026-12-17
**Brief started:** 2026-12-15 14:23
**Brief:** `docs/superpowers/briefs/2026-12-16-team-assistant-tuning-brief.md` (ciclo 3: punti 12-13; criteri 14-18)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (forma nuova di `/rank` e del risultato di `rank_team` passato alla chat), rendering of user data (nomi e motivi nella sezione "Proposed team" del pannello e nel foglio Excel, sempre come testo)

Il ciclo 2b (merge `0402f125`) ha limitato le alternative alla stessa famiglia con seniority da s−3 a s+2. Le tre tabelle restano classifiche indipendenti per ruolo: la stessa persona può essere prima su più ruoli senza che nessuno controlli la sua capacità. Questo ciclo aggiunge sopra le tabelle una proposta congiunta: una persona per ruolo richiesto, scelta in modo greedy, con le ore libere scalate a ogni assegnazione.

## 1. Fatti verificati

- `rankTeam` (`api/src/lib/team-ranking.js`) calcola per ogni ruolo `best`, `alternative` e `available`. I candidati di Available sono le persone dello stesso ruolo con un profilo più le alternative ammesse (`alternativeAllowed`) con punteggio senza ruolo ≥ `MIN_ALT_SCORE`; il pool rispetta `excludeResources`, `requireTags`, `departments`, `families`; Available applica anche `minFreeHoursPerWeek`.
- Ore libere di una settimana = `max(0, WEEKLY_TARGET_HOURS − carico)`, con `WEEKLY_TARGET_HOURS = 32` costante in `api/src/lib/team-load.js`; le settimane della finestra di un ruolo vengono da `getCalendarWeeks(role.window.from, role.window.to, asOf)`, e contano solo quelle non passate (`availabilityForWindow`).
- Ogni ruolo del requisito ha `neededHours` (residuo, ≥ 0) e `window` (`null` senza date future).
- `/rank` restituisce `{ requirement, tables, params, notes }` (`api/src/services/planning-assistant.js`, `rank`); la chat riceve il risultato compattato da `compactRankResult` (`api/src/lib/assistant-chat.js`), con al massimo `MAX_ROWS` righe per sezione.
- Il controllo di fedeltà (`api/src/eval/assistant-faithfulness.js`) legge i punteggi ammessi per una persona dalle righe `best`/`alternative`/`available` di `rank_team` (`rankRows`) e da `explain_resource`; nomi e numeri li raccoglie da tutto il risultato.
- L'export (`taExport`, `js/pages/planning.js`) scrive Summary, poi Best, Alternative, Available con `teamSheetRows` (`js/lib/team-assistant-ui.js`), che produce solo stringhe, numeri o null.
- Sul main stack le famiglie attuali separano Medical writing da Copywriting; più ruoli richiesti della stessa famiglia (per esempio Development: Developer 3, Sr Developer 4, Architect 5) possono avere candidati in comune.

## 2. Algoritmo — `api/src/lib/team-proposal.js` (nuovo, puro)

`proposeTeam({ roles, loads }) → [entry]`

**Ingresso.** `roles`: per ogni ruolo richiesto, nell'ordine del requisito, `{ code, label, neededHours, window: { from, to } | null, weeks: [weekKey] (solo future), candidates }`. `candidates`: `[{ resourceId, name, roleCode, roleLabel, score, table: 'best' | 'alternative', rationale }]`. `loads`: la Map di `loadByResource`.

**Registro delle ore libere.** Per ogni persona, al primo uso, le ore libere di ogni settimana: `max(0, WEEKLY_TARGET_HOURS − carico)`, con la stessa formula di `availabilityForWindow` (una persona senza carico ha 32 h a settimana).

**Fattibilità.** Un candidato può coprire un ruolo quando la somma delle sue ore libere correnti sulle `weeks` del ruolo è ≥ `neededHours − 0.01`.

**Ciclo.** Finché restano ruoli da coprire con almeno una coppia fattibile: fra tutte le coppie (ruolo, candidato) fattibili si sceglie quella col punteggio più alto; a parità, più ore libere nella finestra, poi il nome (`localeCompare`), poi l'ordine dei ruoli. La coppia è assegnata e le sue ore si scalano dal registro:
1. quota = ore rimaste / settimane della finestra con libero > 0;
2. ogni settimana dà `min(quota, libero)`;
3. si ripete con le ore rimaste finché sono ≤ 0.01.

Nessuna settimana scende sotto zero. La stessa persona può essere scelta per più ruoli se le ore bastano per tutti.

**Uscita.** Una voce per ruolo, nell'ordine del requisito: `{ role, roleLabel, neededHours, window, status, person?, reason?, reasonText? }`.
- `status: 'assigned'`: `person = { resourceId, name, roleCode, roleLabel, score, table, rationale, freeBefore, freeAfter, hoursPerWeek }`. `freeBefore`/`freeAfter` sono le ore libere della persona sulla finestra del ruolo prima e dopo l'assegnazione; `hoursPerWeek = neededHours / weeks.length`. Numeri arrotondati a 0.1.
- `status: 'no-hours-left'`: `neededHours = 0`; ha precedenza sugli altri stati.
- `status: 'not-covered'`, con `reason` e `reasonText` in inglese, nel primo caso che vale:
  - `no-future-window`: nessuna settimana futura — "The role has no future dates, so availability cannot be checked.";
  - `no-candidates`: lista dei candidati vuota — "Nobody in the pool qualifies for this role.";
  - `capacity-taken`: almeno un candidato aveva abbastanza ore prima delle assegnazioni di questo calcolo — "The candidates with enough free hours were assigned to other roles: <nome> → <label>[, …]." (una voce per candidato, nell'ordine delle assegnazioni);
  - `no-capacity`: "Nobody has <N> h free between <from> and <to>; the closest, <nome>, has <M> h." (il candidato con più ore libere correnti; a parità il punteggio, poi il nome).

## 3. Integrazione nel ranking

`rankTeam` costruisce per ogni ruolo la lista dei candidati di `proposeTeam` dallo stesso insieme di Available (`sameScored` con profilo ∪ `altScored`, oppure solo i primi con `includeAlternatives === false`), filtrato da `minFreeHoursPerWeek` come Available, senza il taglio a `topN`; `table` è `best` per lo stesso ruolo, `alternative` per gli altri. Dopo il ciclo sui ruoli chiama `proposeTeam` e aggiunge `out.proposed`. `params.roles` limita la proposta come le tabelle.

`explainResource` chiama `rankTeam` per un ruolo solo e ignora `proposed`; la sua risposta non cambia. La route `/rank` restituisce `tables.proposed` senza altre modifiche.

## 4. Pannello

In `planning.html`, sopra le note e le tre tabelle, una sezione **"Proposed team"** con una riga per ruolo richiesto:

| Role | Person | Score | Needed | Free in window |
|---|---|---|---|---|
| label del ruolo | nome; sotto, il job title della persona con il segno "alternative" quando `table = 'alternative'` | punteggio | `neededHours` h | `freeBefore → freeAfter` h |

Un ruolo `not-covered` mostra "Not covered" nella colonna Person e `reasonText` sulla riga; un ruolo `no-hours-left` mostra "No hours left". Sul telefono le righe vanno in pila come quelle delle tabelle esistenti; drawer e schermo intero usano lo stesso markup. Il testo viene da funzioni pure in `js/lib/team-assistant-ui.js` (`proposalView(entry)`), con bridge `window.` e test vitest; ogni valore è interpolato come testo (`{{ }}`), mai `v-html`. Colori dai token, testi in inglese, `?v=N` aggiornati per ogni file versionato toccato. Il testo "How it works" dell'aiuto aggiunge una frase sulla proposta.

## 5. Export

`taExport` aggiunge il foglio **"Proposed team"** subito dopo Summary, con le righe di `proposalSheetRows(proposed)` (`js/lib/team-assistant-ui.js`): un'intestazione (`Role`, `Person`, `Job title`, `Source`, `Score`, `Needed h`, `Free h before`, `Free h after`, `Note`) e una riga per ruolo; solo stringhe, numeri o null, come `teamSheetRows`, così un nome che inizia con `=` resta testo.

## 6. Chat

- `compactRankResult` aggiunge `proposed`: per ogni ruolo `role`, `roleLabel`, `status`, `neededHours`, `reasonText` e, se assegnato, `name`, `roleLabel` della persona, `table`, `score`, `freeBefore`, `freeAfter`, `rationale`. Le voci non vengono tagliate.
- `SYSTEM_PROMPT` sostituisce "suggest the best combinations of people for the roles" con: suggerisci il team partendo dal proposed team, e per un ruolo non coperto riporta il suo motivo.
- `assistant-faithfulness.js`: `rankRows` legge anche le persone di `proposed`, così il loro punteggio e la loro rationale sono ammessi anche quando non sono fra le prime `MAX_ROWS` righe delle tabelle.

## 7. Misura e test

- `api/src/lib/team-proposal.test.js`: una persona prima su due ruoli con ore per uno solo va sul ruolo dove ha il punteggio più alto, l'altro al candidato successivo (criterio 14); per ogni persona e ogni settimana le ore assegnate non superano il libero di partenza (criterio 15); i quattro motivi di `not-covered`; `no-hours-left`; pareggi; la distribuzione con una settimana piena; la stessa persona su due ruoli quando le ore bastano.
- `api/src/lib/team-ranking.test.js`: `proposed` c'è, ha una voce per ruolo, prende candidati fuori dai primi `topN`, rispetta `minFreeHoursPerWeek` e `includeAlternatives: false`.
- `api/src/lib/assistant-chat.test.js`: `compactRankResult` porta `proposed`.
- `api/src/eval/`: un caso nuovo nella world sintetica con due ruoli della stessa famiglia e una persona prima su entrambi; `evaluateCase` accetta `table: 'proposed'` (la sezione ha come righe la persona assegnata, o nessuna); un fixture di fedeltà con una risposta che racconta la proposta (fedele) e una che inventa un'assegnazione (non fedele).
- `js/lib/team-assistant-ui.test.js`: `proposalView` per i tre stati; `proposalSheetRows` con un nome che inizia con `=`.
- `test-api.js`: un caso PA nuovo, `/rank` restituisce `tables.proposed` con una voce per ruolo.
- `handbook/restricted/TEST_CASES.md`: un caso manuale per la sezione nel drawer, a schermo intero e sul telefono, e per il foglio dell'export.

Documenti: `docs/api/planning-assistant.md` (proposta, forma di `/rank`, prompt), `docs/pages/planning.md`, `handbook/public/manual.md` §Team assistant, `handbook/restricted/TEST_CASES.md`.

## Criteri di accettazione

1. **Una persona, due ruoli, ore per uno** — con una fixture in cui la stessa persona è prima su due ruoli e ha ore libere solo per uno, la proposta la assegna a un solo ruolo e assegna l'altro al candidato successivo (`team-proposal.test.js`).
2. **Nessuno oltre la capacità** — per ogni persona della proposta e ogni settimana, le ore assegnate non superano le ore libere di partenza; `freeAfter ≥ 0` (`team-proposal.test.js`).
3. **Ruolo scoperto con motivo** — un ruolo senza candidati, senza finestra futura, o senza nessuno con abbastanza ore compare come `not-covered` con `reason` e `reasonText` (`team-proposal.test.js`).
4. **Sezione nel pannello** — "Proposed team" compare sopra le tre tabelle nel drawer, a schermo intero e sul telefono, con una riga per ruolo, "Not covered" e il motivo per un ruolo scoperto (caso manuale in `TEST_CASES.md`).
5. **Foglio Excel** — l'export ha il foglio "Proposed team" dopo Summary; un nome che inizia con `=` resta testo (`team-assistant-ui.test.js` e caso manuale).
6. **Testo, mai HTML** — un nome o un motivo con `<script>` compare come testo nel pannello (caso manuale, `{{ }}` senza `v-html`).
7. **Chat** — il risultato di `rank_team` passato alla chat contiene `proposed`; il controllo di fedeltà accetta una risposta che racconta la proposta e segnala una che inventa un'assegnazione (`assistant-chat.test.js`, `assistant-faithfulness.test.js`).
8. **Route** — `/rank` restituisce `tables.proposed` con una voce per ruolo richiesto (`test-api.js`).
9. **Golden set** — il caso nuovo con due ruoli della stessa famiglia passa e la metrica complessiva non scende (`team-golden.test.js`).
10. **Suite e documenti** — passano i test `node:test` di `api/`, `npm test` e `scripts/run-tests.sh`; i documenti di §7 sono aggiornati.

## Scope escluso

- Più persone sullo stesso ruolo e coperture parziali.
- `explain_resource` che spiega perché una persona è o non è nel Proposed team.
- Un'azione "assegna" che scrive la proposta nel progetto.
- Rendere configurabile `WEEKLY_TARGET_HOURS` (escluso dal Brief; voce B-574 in `docs/BACKLOG.md`).
- Le anomalie dei dati dei ruoli viste sul main stack (`HWGDEV` con label "Senior Developer" e seniority 1; `QUALITY ASSURANCE` con codice e label scambiati): sono dati, si correggono nella pagina Ruoli.

## Decisioni aperte

1. **Modulo puro nuovo `team-proposal.js` chiamato da `rankTeam`, risultato in `tables.proposed`.** Alternativa scartata: il greedy dentro `rankTeam`, o una chiave nuova accanto a `tables` nella risposta di `/rank`. Perché: il greedy si testa da solo, e la route, `explainResource` e il frontend ricevono già `tables`.
2. **Una persona per ruolo; senza nessuno con abbastanza ore il ruolo è scoperto.** Alternativa scartata: copertura parziale o più persone per ruolo. Perché: scelta dell'utente; è lo schema del criterio 14 ed è il più verificabile.
3. **A ogni passo la coppia ruolo-candidato col punteggio più alto.** Alternativa scartata: prima il ruolo più scarso, o quello con più ore. Perché: scelta dell'utente; ognuno va dove è più forte ed è facile da spiegare.
4. **Un ruolo senza settimane future è scoperto (`no-future-window`).** Alternativa scartata: assegnarlo senza controllo di capacità. Perché: scelta dell'utente; altrimenti il criterio 15 non vale.
5. **La stessa persona può coprire più ruoli se le ore bastano.** Alternativa scartata: al massimo un ruolo per persona. Perché: scelta dell'utente; con poche persone per famiglia copre di più.
6. **Fattibilità sul totale della finestra, ore distribuite settimana per settimana senza superare il libero.** Alternativa scartata: richiedere in ogni settimana la quota uniforme `neededHours / settimane`. Perché: una sola settimana piena non deve escludere chi ha il tempo nel resto della finestra, e il limite per settimana resta garantito dalla distribuzione.
7. **Candidati = l'insieme di Available, filtri compresi, senza il taglio a `topN`.** Alternativa scartata: solo le righe mostrate in Best e Alternative. Perché: chi è quarto non deve sparire dalla proposta quando i primi tre sono già occupati.
8. **Due motivi distinti per la capacità: `capacity-taken` e `no-capacity`.** Alternativa scartata: un solo motivo "no capacity". Perché: la chat deve poter dire che le ore c'erano ma sono andate a un altro ruolo, senza inventarlo.
9. **`WEEKLY_TARGET_HOURS` resta una costante; la configurabilità va in backlog (B-574).** Alternativa scartata: un'impostazione in `app_settings` in questo ciclo. Perché: il Brief esclude di cambiare l'obiettivo di 32 h.

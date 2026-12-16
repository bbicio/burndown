# Team assistant, ciclo 2a: correzioni dello scoring e della chat — design spec

**Date:** 2026-12-16
**Brief started:** 2026-12-15 14:23
**Brief:** `docs/superpowers/briefs/2026-12-16-team-assistant-tuning-brief.md` (ciclo 2, prima metà: punti 5, 6, 7, 9, 10, 11)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — route (cambia la forma dei risultati di `/rank`, `/chat` ed `explain_resource`), rendering of user data (le label dei ruoli e l'avviso compaiono nel pannello e nell'Excel, sempre come testo)

Il ciclo 2 del Brief è diviso in due (decisione dell'utente del 2026-12-16): questo ciclo, **2a**, corregge il punteggio, `explain_resource` e il prompt, e aggiunge l'avviso senza tag; il ciclo **2b** aggiunge gli attributi dei ruoli in Master Data e il filtro delle alternative per disciplina e seniority (punto 8 del Brief). Il golden set del ciclo 1 misura le due metà.

## 1. Fatti verificati

- `topicComponent` somma 1.0 per un topic "direct" e 0.4 per un topic "context", senza guardare le ore (`api/src/lib/team-scoring.js`); ruolo, tag e task usano `1 − e^(−ore/k)`.
- Il profilo v2 tiene le ore per progetto: `projects[code]` con `projectId` e `tasks[]` (ognuno con `hours` e `topicIds`), `roles[i].byProject[code].hours`, `dimensions[slug].values[i]` con `hours` e `projectCodes` (`api/src/lib/resource-profile.js`). Le ore "direct" di un topic sono invece già sommate su tutti i progetti (`topics[i].direct.hours`).
- `resolveProfileTaskTopics(profile, topicsById)` (`api/src/lib/topic-extract.js`) sostituisce `topicIds` dei task con i topic finali approvati `[{ id, name }]`; oggi lo usa solo `routes/resources.js`.
- `services/planning-assistant.js` `prepare()` risolve i topic del profilo ma non quelli dei task, e non legge le label dei ruoli (`roles.label`); il requisito porta solo i codici.
- `explainResource` restituisce `score` (con la componente ruolo) e `scoreWithoutRole`; per un'alternativa la tabella usa il secondo (`api/src/lib/team-ranking.js`).
- Il golden set del ciclo 1 oggi dà 5/5 con 3 asserzioni `known: 'cycle 2'` (G-02, G-03, G-04) (`api/src/eval/team-golden.test.js`).
- Il pannello mostra `section.role` come intestazione e `rowView(row).role` nelle righe (`planning.html` righe 455, 463, 483); l'Excel prende le righe da `js/lib/team-assistant-ui.js`.

## 2. Punteggio

**`api/src/lib/team-target.js`** (nuovo, puro): `profileWithoutProjects(profile, codes)` riceve un profilo con i topic e i topic dei task già risolti e un insieme di codici di progetto, e restituisce una copia senza quei progetti:
- `projects`: le chiavi di `codes` tolte (componente task e "similar projects" le ignorano);
- `roles[i].hours`: meno `byProject[c].hours` per ogni `c` di `codes`, mai sotto 0; `byProject[c]` tolto;
- `topics`: per ogni topic, le ore "direct" meno le ore dei task dei progetti tolti che portano quel topic (`projects[c].tasks[j].topics`), mai sotto 0; i codici tolti escono da `direct.projectCodes`, `context.projectCodes` e `projectCodes`. Un topic con ore dirette a 0 resta "context" se ha ancora un `projectCodes`, altrimenti sparisce;
- `dimensions[slug].values[i]`: ore meno quelle dei progetti tolti (ore del progetto in `projects[c].hours` quando il codice è in `projectCodes`), codice tolto; un valore a 0 ore sparisce, una dimensione senza valori sparisce.
- `profile` nullo → nullo; `codes` vuoto → il profilo invariato.

`targetCodes(profile, projectId)` (stesso modulo) restituisce i codici di `projects` il cui `projectId` è quello del target.

**`team-scoring.js`**: cambia solo `topicComponent`. Per ogni topic del ruolo: direct → `1 − e^(−ore/TOPIC_SATURATION)` con `TOPIC_SATURATION = 50`; context → `TOPIC_CONTEXT = 0.2`; assente → 0. Il valore della componente resta la media sui topic del ruolo, al massimo 1. `TOPIC_DIRECT` sparisce; le nuove costanti sono esportate come le altre. Con k = 50: 2 h → 0.04, 40 h → 0.55, 200 h → 0.98.

**`services/planning-assistant.js`**: `prepare()` risolve anche i topic dei task (`resolveProfileTaskTopics`); `rank`/`explain` passano a `rankTeam`/`explainResource` risorse il cui profilo è `profileWithoutProjects(profile, targetCodes(profile, projectId))`. `hoursOnProject` resta calcolato dagli actuals come oggi.

**`team-ranking.js`**: nessuna regola di esclusione propria. La rationale aggiunge `N h already on this project` quando `hoursOnProject > 0`.

## 3. Risultati

**`explainResource`**:
- `score` = il punteggio della tabella in cui la persona compare per quel ruolo: con lo stesso job title `usedInTable: 'best'` e il punteggio con la componente ruolo; con un altro job title `usedInTable: 'alternative'` e il punteggio senza componente ruolo.
- Un'alternativa sotto `MIN_ALT_SCORE`, o una persona fuori dal pool (`notInPool`), ha `usedInTable: null` e `reason` (`below the alternative threshold`, `inactive`, `excluded`, `does not match requireTags`, `no actuals matched`); `score` resta il punteggio che avrebbe in quella tabella.
- `components` contiene solo le componenti di quel punteggio.
- `availableRank`: il valore `rank` della riga di Available quando la persona è tra i candidati di Available, altrimenti `null`.
- `scoreWithoutRole` sparisce. `resourceRole` diventa `{ code, label }`.

**Label dei ruoli**: `prepare()` legge `code → label` da `roles`; ogni ruolo del requisito porta `label`; ogni sezione delle tabelle `roleLabel`; ogni riga `roleLabel` (del job title della persona). Un codice senza label in `roles` usa il codice come label.

**Avviso senza tag**: `rank()` restituisce `notes: ['no-project-tags']` quando il requisito non ha tag, altrimenti `notes: []`.

**Chat** (`assistant-chat.js`): `buildContextBlock` porta per ogni ruolo `code` e `label`, e la frase `"This project has no tags: therapeutic area and brand do not count in the scores."` quando `notes` contiene `no-project-tags`; `compactRankResult` porta `roleLabel` per sezione e `notes`.

## 4. Prompt

`SYSTEM_PROMPT` (in inglese) aggiunge cinque regole:
1. Ogni affermazione su esperienza, competenze o dominio di una persona cita qualcosa dei risultati dei tool (ore di ruolo, topic, tag, task); senza evidenza l'assistente dice che i dati non lo mostrano.
2. Mai nomi di parametri, di tool, pesi o percentuali delle componenti verso l'amministratore: si descrive l'effetto.
3. I ruoli si nominano con la label, mai col codice.
4. Quando l'amministratore contesta una proposta, l'assistente chiama `explain_resource` per quella persona e risponde con quei dati (tabella, punteggio, componenti, motivo), senza rovesciare il giudizio in assenza di dati.
5. Se i dati del progetto dicono che non ci sono tag, l'assistente lo ricorda quando parla di dominio o di area terapeutica.

`assistant-chat.test.js` verifica la presenza di ciascuna regola.

## 5. Fedeltà e misura

- **B-569** (`api/src/eval/assistant-faithfulness.js`): una frase che contiene una parola di negazione (`no`, `not`, `never`, `without`, `lack(s|ing)`, `neither`, `nor`, `non`, `nessuna`, `nessun`, `senza`, `manca`) non viene controllata per l'esperienza; la finestra di 25 caratteri e i connettivi spariscono. I test dei round 2-3 del ciclo 1 sono riscritti su questa regola.
- `checkReply` usa `explain_resource.score` come punteggio della persona (`scoresOf`), senza `sameRole`/`scoreWithoutRole`; `roleLabel` e `resourceRole.label` contano come evidenza.
- Le fixture del ciclo 1 si rigenerano dal mondo; `F-kestrel-2` resta segnalata per il 25.3, che nessun risultato riporta più come punteggio di Dario.
- Il mondo sintetico dà a ogni progetto del profilo il suo `projectId`; `rankInput` applica `profileWithoutProjects` come il servizio. G-02, G-03 e G-04 perdono la marca `known`. G-02 passa già qui: come nel caso reale del Brief, l'esperienza da writer del Director del mondo viene tutta dal progetto target (11.5 h e i topic su `KES-01`). Il ciclo 2b aggiunge un caso con un'esperienza di scrittura fuori dal target, che solo il filtro per disciplina esclude.
- `assistant-eval-live.js` aggiunge lo scenario `S-challenge` (proposta, poi "Why is X proposed? X is not a <label>").
- **Metrica:** golden set del ciclo 1 = 5/5, known 3; atteso dopo = 8/8, known 0. PA-M2 (casi reali) e PA-M10 (live) si eseguono a mano prima del merge e i risultati vanno nel report; non sono un cancello.

## 6. Pannello

`js/lib/team-assistant-ui.js`: una funzione restituisce l'intestazione di sezione (`roleLabel`, altrimenti `role`), il job title di una riga (`roleLabel`, altrimenti `roleCode`) e il testo dell'avviso a partire da `notes`. `planning.html` mostra l'avviso come una riga sopra le tre tabelle, nel drawer, a schermo intero e sul telefono, con colori dai token; l'Excel usa le stesse funzioni, quindi passa alle label. `?v=N` aggiornati.

## 7. Documenti e verifica

- `docs/api/planning-assistant.md` (score, target escluso, topic, `explain_resource`, label, `notes`, prompt), `docs/api/lib.md` (`team-target.js`, `team-scoring.js`, `api/src/eval/`), `docs/pages/planning.md`, `handbook/public/manual.md` §Team assistant (avviso, label, esperienza fuori dal progetto), `handbook/restricted/TEST_CASES.md` (casi PA nuovi o aggiornati, PA-M10 con lo scenario nuovo).
- Verifica: `node --test` di `api/`, `npm test`, `scripts/run-tests.sh` (PA-* aggiornati per `explain_resource` e `notes`).

## Criteri di accettazione

1. **Topic crescente con le ore** — due profili uguali tranne le ore "direct" di un topic (2 h e 200 h) hanno componenti topic diverse, crescenti; un topic solo "context" vale 0.2.
2. **Target fuori dal punteggio** — lo stesso profilo con e senza le ore del target dà gli stessi valori di ruolo, task, topic e tag; `hoursOnProject` riporta ancora le ore e la rationale le dice.
3. **Topic del target** — un topic presente solo nei task del target sparisce; uno presente anche in un altro progetto come contesto diventa "context".
4. **Un solo punteggio** — `explain_resource` per un'alternativa restituisce `score` uguale a quello della riga di Alternative, `usedInTable: 'alternative'`, componenti senza ruolo; per una persona sotto soglia `usedInTable: null` e il motivo.
5. **Label** — le sezioni, le righe, il contesto della chat e `compactRankResult` portano la label; l'intestazione del pannello e l'Excel mostrano la label.
6. **Avviso senza tag** — su un progetto senza tag `rank` restituisce `notes: ['no-project-tags']`, il pannello mostra la riga sopra le tabelle (drawer, schermo intero, telefono) e il contesto della chat contiene la frase; su un progetto con tag non compare.
7. **Prompt** — `SYSTEM_PROMPT` contiene le cinque regole di §4 (test).
8. **Golden set** — G-02, G-03 e G-04 senza marca `known` e verdi; metrica 8/8 contro 5/5 del ciclo 1.
9. **Fedeltà** — una frase con una negazione non produce `unsupported-experience`; le fixture del ciclo 1 danno ancora esattamente i problemi attesi (Kestrel segnalata, risposte fedeli pulite).
10. **Casi reali e live** — PA-M2 e PA-M10 eseguiti a mano prima del merge, con i risultati nel report; oppure registrati come non eseguiti con il motivo.
11. **Nessuna regressione** — `node --test` di `api/`, `npm test` e `scripts/run-tests.sh` verdi.
12. **Documenti** — le voci di §7 aggiornate; `doc-paths-guard` passa.

## Scope escluso

- Attributi dei ruoli e filtro delle alternative per disciplina e seniority (ciclo 2b).
- La proposta di team congiunta (ciclo 3).
- Cambiare pesi o soglie diversi da quelli del topic; ricostruire i profili; cambiare l'obiettivo di 32 h/settimana.
- I minor B-566, B-567, B-568 del ciclo 1.

## Decisioni aperte

1. **Ciclo 2 diviso in 2a (scoring, chat) e 2b (attributi dei ruoli).** Alternativa scartata: un ciclo unico. Perché: migrazione, pagina admin e ranking nello stesso merge alzano il rischio; separati, Piano e review sono più corti (decisione dell'utente).
2. **Il target si toglie dal profilo prima del punteggio (`profileWithoutProjects`).** Alternativa scartata: ogni componente di `scoreResource` salta i codici del target. Perché: un solo punto di esclusione, tabelle ed `explain_resource` usano lo stesso profilo per costruzione (decisione dell'utente).
3. **Il target esce anche dalla componente ruolo e dai tag.** Alternativa scartata: escluderlo solo da task e topic. Perché: il punteggio misura solo esperienza fuori dal progetto; la continuità resta in `hoursOnProject` e nella rationale (decisione dell'utente).
4. **Topic direct saturato con k = 50, context fisso a 0.2.** Alternativa scartata: context a 0.4 o a 0, oppure k = 100. Perché: le ore di un topic sono un sottoinsieme di quelle dei task; 0.2 tiene il contesto come indizio senza scavalcare chi ha ore vere (context: decisione dell'utente; k: valore iniziale da verificare sul golden set).
5. **`explain_resource` restituisce un solo `score` con `usedInTable`.** Alternativa scartata: tenere i due punteggi con un'etichetta. Perché: il caso Kestrel nasce proprio dalla confusione fra i due.
6. **Avviso senza tag nel pannello e nella chat, non nell'Excel.** Alternativa scartata: anche nell'Excel, o solo nella chat. Perché: l'avviso serve a chi legge le tabelle e a chi parla con l'assistente; l'Excel resta invariato (decisione dell'utente).
7. **B-569: una frase con negazione non è controllata per l'esperienza.** Alternativa scartata: correggere la finestra di 25 caratteri, o togliere la regola. Perché: la finestra ha richiesto tre round senza stabilizzarsi; le affermazioni perse le copre il giudice dello script live (decisione dell'utente).
8. **PA-M2 e PA-M10 sono misure, non cancelli del merge.** Alternativa scartata: renderli obbligatori. Perché: richiedono credenziali, un dispositivo fidato e una chiave API che l'utente fornisce a mano.
9. **G-02 perde la marca `known` già in questo ciclo.** Alternativa scartata: tenerla fino al 2b. Perché: togliendo il target il Director del mondo esce dalle Alternative, e una marca `known` che passa fa fallire il test; il 2b misura il filtro per disciplina con un caso nuovo (trovato scrivendo il Piano).

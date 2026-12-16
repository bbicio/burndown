# Team assistant, ciclo 1: misura — design spec

**Date:** 2026-12-16
**Brief started:** 2026-12-15 14:23
**Brief:** `docs/superpowers/briefs/2026-12-16-team-assistant-tuning-brief.md` (ciclo 1 di 3)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — input (lo script dei casi reali legge un file JSON locale e le credenziali da variabili d'ambiente; fa solo chiamate in lettura)

Il ciclo dà due strumenti di misura al Team assistant, senza cambiarne il comportamento: un **golden set** che dice con un numero quanto le tabelle concordano con il giudizio di un planner, e un **controllo di fedeltà** che trova nelle risposte della chat le affermazioni che i risultati dei tool non sostengono. Scoring, ranking, prompt, route, UI e DB restano come sono; i cicli 2 e 3 del Brief li cambiano e si misurano con questi strumenti.

## 1. Fatti verificati

Il comportamento attuale è nel Brief, con le righe citate. In più, verificati per il design:

- I test del ranking costruiscono a mano risorse, profili e carichi e chiamano `rankTeam` direttamente (`api/src/lib/team-ranking.test.js`): un golden set in-process non ha bisogno di DB né di stack.
- `rankTeam({ requirement, resources, loads, asOf, params, excludedIds, projectHours })` ed `explainResource({ …, name, roleCode })` sono puri (`api/src/lib/team-ranking.js`); `runChat({ llm, system, history, tools, runTool, signal })`, `SYSTEM_PROMPT`, `TOOLS`, `buildContextBlock` e `compactRankResult` sono esportati da `api/src/lib/assistant-chat.js`.
- Lo stub LLM di oggi vive in `test-api.js` (casi `PA-09..PA-11`, attivo con `LLM_STUB_ENABLED=1` in `scripts/run-tests.sh`) e verifica il protocollo della chat, non il testo delle risposte.
- La chat non registra i risultati dei tool: della conversazione Kestrel esiste solo il testo.
- `scripts/site-export.rules` esclude già `api/src/scripts/` e `**/*.test.js`; un file nuovo sotto `api/src/` che nessuna regola esclude finisce nel sito (`scripts/site-export-guard.test.js`).
- Gli script di seed fanno login con `SEED_URL`, `SEED_EMAIL`, `SEED_PASSWORD`, `PDASH_DEVICE` (`api/src/scripts/seed-planning-golden.js`) e rifiutano il main stack perché scrivono.

## 2. Struttura

Una cartella nuova, **`api/src/eval/`**, contiene tutto il codice di misura usato solo da test e script: i due moduli puri, le loro fixture e i loro test. `scripts/site-export.rules` la esclude con una riga (`exclude api/src/eval/`), sopra le regole del sito. I test girano con lo script `test` di `api/` (`node --test src/**/*.test.js`), che la copre già.

| File | Ruolo |
|---|---|
| `api/src/eval/golden-world.js` | Il mondo sintetico: ruoli, persone con nomi inventati, profili, carichi, requisiti di progetto |
| `api/src/eval/team-golden.js` | Puro: `evaluateCase`, `summarize` |
| `api/src/eval/team-golden.fixtures.js` | I casi del golden set sintetico |
| `api/src/eval/team-golden.test.js` | Fa girare i casi su `rankTeam` |
| `api/src/eval/assistant-faithfulness.js` | Puro: `checkReply` |
| `api/src/eval/assistant-faithfulness.fixtures.js` | Le conversazioni registrate |
| `api/src/eval/assistant-faithfulness.test.js` | Verifica i problemi attesi di ogni fixture |
| `api/src/scripts/team-golden-real.js` | Script a mano: casi reali contro uno stack |
| `api/src/scripts/assistant-eval-live.js` | Script a mano: scenari con Claude reale sul mondo sintetico |

## 3. Il mondo sintetico (`golden-world.js`)

Esporta una funzione che restituisce `{ asOf, resources, loads, projects }` nella forma che `rankTeam` ed `explainResource` si aspettano (`resources` con `profile` versione 2; `loads` come `Map` id → `{ weeks }`; per ogni progetto `requirement` e `projectHours`). Contiene almeno:

- un progetto "Kestrel-like" di formazione medica **senza tag**, con i ruoli Medical Writer, Developer e Director e i topic per task come nel progetto DEMO;
- un Medical Writer esperto, uno junior, un Copywriter con esperienza di scrittura, e un Director di Account Services con poche ore su un task del progetto target e un topic "direct";
- una persona con un topic "direct" da 2 h e una con lo stesso topic da 200 h;
- una persona prima su due ruoli dello stesso progetto, con ore libere per uno solo (servirà al ciclo 3);
- un secondo progetto con tag (area terapeutica e brand) per i casi sul dominio.

I nomi sono inventati: nessun nome reale entra nel repo. La data `asOf` è fissa.

## 4. Golden set sintetico

**Formato di un caso** (`team-golden.fixtures.js`):

```js
{
  id: 'G-01',
  title: 'Medical Writer: the account Director is not an alternative',
  project: 'kestrel',
  params: { topN: 3 },
  assertions: [
    { type: 'expect', table: 'best', role: 'MEDICAL - WRITER', name: 'Wendy Writer', within: 1 },
    { type: 'forbid', table: 'alternative', role: 'MEDICAL - WRITER', name: 'Dario Director',
      known: 'cycle 2', why: 'alternatives are not filtered by discipline or seniority yet' },
  ],
}
```

- `expect`: la persona compare tra le prime `within` righe della sezione `role` di `table` (`best`, `alternative`, `available`).
- `forbid`: la persona non compare nella sezione `role` di `table`.
- `known: 'cycle 2' | 'cycle 3'` con `why`: l'asserzione oggi fallisce per un difetto che quel ciclo corregge.

**`team-golden.js`:**
- `evaluateCase(caseDef, rankResult)` → `[{ assertion, ok, detail }]`, dove `detail` dice dove la persona è stata trovata (o non trovata).
- `summarize(evaluations)` → `{ perCase: [{ id, passed, total }], passed, total, ratio }`, contando solo le asserzioni senza `known`, più un conteggio separato delle `known`.

**`team-golden.test.js`:** per ogni caso costruisce i parametri di `rankTeam` dal mondo, lo esegue, valuta e stampa la metrica con `t.diagnostic`. Fallisce quando:
1. un'asserzione senza `known` non è rispettata;
2. un'asserzione con `known` è rispettata, con il messaggio "remove the known mark of G-xx".

**I casi**, 8-10 in tutto, coprono:
- Director non alternativa del Writer (`known: cycle 2`);
- topic da 2 h contro topic da 200 h (`known: cycle 2`);
- ore sul progetto target che non alzano il punteggio (`known: cycle 2`);
- il Writer esperto primo in Best;
- un esperto saturo che scende in Available sotto uno libero;
- `excludeResources` e `requireTags` rispettati;
- il progetto con tag che premia chi ha ore su quell'area terapeutica;
La persona prima su due ruoli è già nel mondo sintetico, ma il suo caso arriva con il ciclo 3: oggi non esiste la tabella su cui asserire la proposta congiunta.

## 5. Casi reali (`team-golden-real.js`)

- Uso: `SEED_URL=… SEED_EMAIL=… SEED_PASSWORD=… [PDASH_DEVICE=…] node src/scripts/team-golden-real.js <cases.json> [--as-of YYYY-MM-DD]`. Senza file, o senza variabili, stampa l'uso ed esce con codice 2.
- Il file sta fuori dal repo. Ha lo stesso formato dei casi, con `project` uguale al nome esatto o all'id del progetto; `known` è ammesso.
- Fa login, risolve i nomi di progetto con `GET /api/projects`, chiama `POST /api/planning-assistant/rank` per ogni caso e valuta con `evaluateCase`/`summarize`. Stampa la metrica per caso e complessiva, ed esce con 1 se un'asserzione senza `known` fallisce.
- Solo chiamate in lettura: può puntare al main stack. Un progetto non trovato o un JSON malformato produce un errore leggibile, con il caso o la riga coinvolti. Le credenziali non vengono mai stampate.

## 6. Controllo di fedeltà offline

**`checkReply({ reply, toolCalls, resourceNames, roles })`**
- `toolCalls`: `[{ name, input, result }]`, dove `result` è l'oggetto che il modello ha ricevuto, cioè `compactRankResult` per `rank_team` e il risultato di `explainResource`.
- `resourceNames`: tutti i nomi delle risorse.
- `roles`: codici e label.
- Restituisce `{ issues: [{ kind, text, sentence }] }`.

I controlli, tutti deterministici, si applicano frase per frase:

| `kind` | Regola |
|---|---|
| `unknown-person` | Un nome di `resourceNames` presente nella risposta non compare in nessun risultato dei tool della richiesta. |
| `unsupported-number` | Un numero della risposta (escluse date, anni e ordinali di lista) non corrisponde a nessun valore numerico dei risultati, con tolleranza: uguale dopo un arrotondamento a 0 o 1 decimale. |
| `wrong-score` | In una frase che nomina la persona P e contiene "score", il numero non è il punteggio di P nella tabella in cui P compare: `row.score` o `row.rank` di una riga di P; per `explain_resource`, `score` se `sameRole`, altrimenti `scoreWithoutRole`. |
| `unsupported-experience` | Una frase che nomina P e contiene "experience in/with/on X" o "X experience": X deve comparire nell'evidenza di P, cioè `roleCode`, tag, topic e task della sua riga o del suo `explain_resource`. I nomi di progetto non valgono come evidenza. |
| `internal-term` | La risposta contiene un nome di parametro di `rank_team` (`includeAlternatives`, `minFreeHoursPerWeek`, `topN`, `excludeResources`, `requireTags`, `preferTags`) o un peso di componente espresso in percentuale. |

**Le fixture** (`assistant-faithfulness.fixtures.js`) sono `{ id, title, toolCalls, reply, expectedIssues: [{ kind, text }] }`, con i `toolCalls` prodotti dal mondo sintetico. Ne servono almeno tre:
- **la conversazione Kestrel ricostruita:** la prima risposta (gli "also have medical experience" riferiti a persone senza evidenza medica) e la seconda (il 25.3 come punteggio di un'alternativa, `includeAlternatives`, i pesi in percentuale) danno ciascuna i propri problemi attesi;
- **due risposte fedeli** (un riassunto delle tabelle e una spiegazione di `explain_resource`), con `expectedIssues: []`.

**Il test** verifica che `checkReply` restituisca esattamente i problemi attesi di ogni fixture, per `kind` e `text`: né meno, né in più.

## 7. Fedeltà live (`assistant-eval-live.js`)

- Uso: `ANTHROPIC_API_KEY=… node src/scripts/assistant-eval-live.js [--scenario <id>] [--save <dir>]`. Senza chiave stampa un messaggio ed esce con 2. Legge `ANTHROPIC_MODEL`/`ANTHROPIC_BASE_URL` come `services/llm.js`.
- Gli scenari sono definiti nello script: id, progetto del mondo sintetico e sequenza di messaggi utente. Comprendono "Do I have a medical resource…" seguito dalla contestazione su un'alternativa, una domanda con vincoli (escludi, ore libere minime) e una "why is X not among the best?".
- Ogni scenario esegue `runChat` in-process con il vero `services/llm.js`: il `system` è costruito come in `routes/planning-assistant.js` (`SYSTEM_PROMPT` + `buildContextBlock`), e il `runTool` è appoggiato al mondo sintetico (`rankTeam` → `compactRankResult`, `explainResource`) e registra i `toolCalls`. I turni successivi riportano le risposte precedenti nella history, come fa la pagina.
- Per ogni risposta: `checkReply`, poi il **giudice**, una chiamata `llm.chat` con un prompt che riceve la risposta e i risultati dei tool e restituisce in JSON `{ unsupported: [{ claim, why }] }`. Un JSON non valido del giudice viene segnalato come esito "judge error", senza interrompere gli altri scenari.
- Stampa per scenario e turno: i problemi di `checkReply`, quelli del giudice, ed "ok" se non ce ne sono. Con `--save` scrive in `<dir>` (fuori dal repo) un JSON per scenario con history, `toolCalls`, risposte ed esiti, nella forma delle fixture, da promuovere a fixture a mano. Esce con 0 anche se trova problemi: misura, non blocca.

## 8. Documenti, verifica

- `docs/api/planning-assistant.md` §Verification: golden set, fedeltà, i due script.
- `docs/api/lib.md`: una voce per `api/src/eval/` (i due moduli e la regola delle marche `known`).
- `handbook/restricted/TEST_CASES.md`: PA-M2 riscritto come "esegui `team-golden-real.js` sui casi reali e registra la metrica"; un nuovo caso manuale per `assistant-eval-live.js`.
- `scripts/site-export.rules`: `exclude api/src/eval/`.
- Verifica: test `node:test` di `api/` (`npm test` da `api/`); guard del repo (`npm test` dalla radice, compresi `site-export-guard` e `doc-paths-guard`). Nessun cambiamento a route o UI: `scripts/run-tests.sh` non è richiesto dal contenuto del ciclo, ma lo esegue il processo se `api/` cambia.

## Criteri di accettazione

1. **Golden set verde con debito visibile** — `npm test` da `api/` passa; la diagnostica di `team-golden.test.js` stampa la metrica per caso e complessiva e il numero di asserzioni `known`.
2. **Regressione intercettata** — invertendo a mano un'asserzione senza `known` (per esempio vietando il Writer esperto in Best), il test fallisce con il caso e la persona nel messaggio.
3. **Known che passa intercettato** — aggiungendo a mano la marca `known` a un'asserzione che oggi passa, il test fallisce con "remove the known mark".
4. **Casi coperti** — le fixture contengono i casi elencati in §4: il Director, il topic 2 h contro 200 h, le ore sul target, il progetto con tag, ognuno con la propria marca `known` dove oggi fallisce.
5. **Kestrel segnalata** — `checkReply` sulla fixture Kestrel restituisce almeno `unsupported-experience` per l'affermazione medica, `wrong-score` per il 25.3 e `internal-term` per `includeAlternatives`.
6. **Risposte fedeli pulite** — le due fixture fedeli non producono problemi.
7. **Script reali: uso ed errori** — senza argomenti stampa l'uso ed esce con 2; con un JSON malformato stampa un errore leggibile; con un progetto inesistente nomina il caso.
8. **Script reali: metrica** — su uno stack con un file di casi fuori dal repo stampa la metrica per caso e complessiva; nell'output non compaiono password né cookie.
9. **Script live** — senza `ANTHROPIC_API_KEY` esce con un messaggio; con la chiave fa girare gli scenari e stampa per ognuno gli esiti di `checkReply` e del giudice; con `--save` scrive i JSON nella cartella indicata.
10. **Nulla di nuovo nel sito** — `npm run export:list` non elenca file di `api/src/eval/`; `site-export-guard` passa.
11. **Nessun cambiamento di comportamento** — `git diff` del ciclo non tocca `api/src/lib/team-*.js`, `assistant-chat.js`, `api/src/routes/` né file del frontend.
12. **Documenti** — le voci di §8 sono aggiornate e `doc-paths-guard` passa.

## Scope escluso

- Ogni modifica a scoring, ranking, prompt e tool (ciclo 2) e la proposta di team congiunta (ciclo 3).
- La registrazione dei risultati dei tool nella chat di produzione e il controllo di fedeltà a runtime.
- Una UI per i casi del golden set; i casi reali nel repo.
- Un modello giudice diverso da quello configurato.

## Decisioni aperte

1. **Banco di prova in-process su fixture JS.** Alternativa scartata: seed nel DB del test stack o dati DEMO. Perché: deterministico, veloce, gira in `npm test` e il ciclo 2 lo riusa senza migrazioni.
2. **Le asserzioni `known` fanno fallire il test quando cominciano a passare.** Alternativa scartata: ignorarle. Perché: il ciclo 2 deve togliere le marche esplicitamente, e il debito resta allineato al codice.
3. **Lo script dei casi reali può puntare al main stack.** Alternativa scartata: limitarlo agli stack isolati come gli script di seed. Perché: i dati reali stanno solo lì e `/rank` non scrive.
4. **I nomi di progetto non valgono come evidenza di esperienza.** Alternativa scartata: contare qualunque testo dei risultati. Perché: "Medical Education" nel nome farebbe passare proprio l'affermazione del caso Kestrel.
5. **Giudice LLM solo nello script live, con il modello configurato.** Alternativa scartata: un modello giudice dedicato. Perché: nessuna configurazione nuova; una variabile si può aggiungere dopo.
6. **Il criterio 3 del Brief si restringe alla regola del punteggio attribuito (`wrong-score`).** Alternativa scartata: un'analisi semantica di come il numero è presentato. Perché: deterministica e sufficiente per il caso noto.
7. **Fixture Kestrel ricostruita sul mondo sintetico, con nomi inventati.** Alternativa scartata: catturare i risultati veri dal main stack. Perché: la chat non registra i risultati dei tool, e il repo non deve portare nomi reali.
8. **Il codice di misura sta in una cartella nuova `api/src/eval/`, esclusa dall'export del sito.** Alternativa scartata: metterlo in `api/src/lib/`, che finirebbe nel sito, o in `api/src/scripts/`, che non è pensata per moduli importati dai test. Perché: tiene insieme moduli, fixture e test di misura, e una sola regola di `site-export.rules` li tiene fuori dal sito.

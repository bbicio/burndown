# Team assistant, ciclo 2b: attributi dei ruoli e filtro delle alternative — design spec

**Date:** 2026-12-16
**Brief started:** 2026-12-15 14:23
**Brief:** `docs/superpowers/briefs/2026-12-16-team-assistant-tuning-brief.md` (ciclo 2, seconda metà: punto 8; criteri 5, 9, 10, 10b)
**Scenario:** 2 (evoluzione)
**Security surface:** yes — input (cinque campi nuovi dei ruoli: validazione server, solo admin/sysadmin; la descrizione è testo libero, mostrato sempre come testo), route (`POST`/`PATCH`/`GET /api/roles`, forma di `/rank`, `/chat` ed `explain_resource`, due parametri nuovi), rendering of user data (valori dei ruoli nella pagina Ruoli e nel pannello del Team assistant)

Il ciclo 2a (merge `c2209b52`) ha tolto il progetto target dal punteggio e dato un solo punteggio a `explain_resource`. Questo ciclo dà a ogni ruolo reparto, disciplina, famiglia, seniority e descrizione in Master Data, e li usa per decidere chi può essere un'alternativa; aggiunge alla chat un filtro per reparto e famiglia ("qualcuno disponibile dello stesso team di Francesca") e corregge il flag di chi ha esperienza solo sul progetto (B-573).

## 1. Fatti verificati

- `roles` ha `label`, `code` (unico), `team`, `hourly_rate`, `rate_overrides`, `version` (`001_initial.sql`, `013`, `037`); `team` è valorizzato per 2 ruoli su 58 e `master-roles.html` compone il codice come `joinCode(team, roleCode)` (`js/pages/master-roles.js`).
- `POST /api/roles` e `PATCH /api/roles/:id` (`api/src/routes/config.js`) scrivono con `versionedWrite`, `requireAdmin`; la `PATCH` è parziale e richiede `version`; un codice duplicato dà 409.
- Il ranking riceve `roleLabels: Map` dal servizio (ciclo 2a) e decide le alternative in `rankTeam` (`api/src/lib/team-ranking.js`): altro job title, profilo, punteggio senza ruolo ≥ `MIN_ALT_SCORE`.
- Il flag `no relevant experience` nasce in `rankTeam` quando la persona ha lo stesso job title e punteggio < 10; con il target fuori dal punteggio lo riceve anche chi ha esperienza solo sul progetto (B-573).
- `role-attributes.csv` (fuori dal repo) ha per i 58 ruoli `department`, `discipline` (16 valori), `seniority`, `description`; `GREENLIGHT SHARED RESOURCE` non ha valori; `HWGDEV` non ha seniority.

## 2. Dati e API

**Migrazione `039_role_attributes.sql`** (a mano): su `roles` le colonne facoltative `department VARCHAR(100)`, `discipline VARCHAR(100)`, `family VARCHAR(100)`, `seniority SMALLINT CHECK (seniority BETWEEN 1 AND 9)`, `description TEXT`. Nessun valore.

**`api/src/lib/role-attributes.js`** (nuovo, puro):
- `roleAttributesError(input) → string | null`: `department`, `discipline`, `family` stringhe di al massimo 100 caratteri dopo il trim (vuoto → null); `description` al massimo 2000 caratteri; `seniority` intero 1-9 o null.
- `rolesToMove(roleId, discipline, family, roles) → [{ id, family }]`: gli altri ruoli con la stessa disciplina (confronto senza maiuscole e spazi ai lati) e una famiglia diversa da `family`. Una disciplina ha una sola famiglia: salvare un ruolo con disciplina D e famiglia F sposta tutta D in F.
- `SENIORITY_BELOW = 3`, `SENIORITY_ABOVE = 2`, `alternativeAllowed(candidate, required) → null | reason`: `null` quando entrambi hanno famiglia e seniority, la famiglia è la stessa e `required.seniority − 3 ≤ candidate.seniority ≤ required.seniority + 2`; altrimenti `'no family or seniority in Master Data'`, `'other family'` o `'seniority out of range'`.

**`POST`/`PATCH /api/roles`** accettano `department`, `discipline`, `family`, `seniority`, `description`; un errore di `roleAttributesError` dà `400 { error, code: 'ROLE_RULE' }`. Dentro la stessa transazione di `versionedWrite`, i ruoli di `rolesToMove` ricevono la nuova famiglia, ognuno con `versionedWrite(client, { type: 'role', unchecked: true, … })` (versione +1 e riga di `change_log`); la risposta porta `moved: [code]`. `GET /api/roles` restituisce i cinque campi. Restano invariati admin, `version`, `409 STALE`.

**`api/src/scripts/role-attributes-load.js`** (a mano, fuori dal sito): `SEED_URL=… SEED_EMAIL=… SEED_PASSWORD=… [PDASH_DEVICE=…] node src/scripts/role-attributes-load.js <file.csv> [--apply]`. Legge il CSV, abbina i ruoli per codice (`GET /api/roles`), calcola la famiglia dalla tabella di §3 e stampa per ogni ruolo i campi che cambierebbero; con `--apply` scrive con `PATCH /api/roles/:id` (con `version`). Correzioni fissate: `HWGDEV` seniority 1; `HWGINTERN - MEDICAL` disciplina `Medical science`. Un codice del CSV assente dal DB, o un ruolo del DB assente dal CSV, è elencato e non blocca. Senza file o credenziali: uso ed esce con 2.

## 3. Famiglie

| Famiglia | Discipline |
|---|---|
| Medical | Medical writing, Medical science |
| Creative | Copy, Design, Creative direction, Video, UX |
| Account | Account, Executive |
| Development | Development, QA |
| Data | Data |
| Health innovation | Health innovation |
| Project management | Project management |
| Planning | Planning |
| Media | Media |

La tabella serve solo allo script di caricamento; dopo il caricamento discipline e famiglie si gestiscono dalla pagina Ruoli.

## 4. Ranking e chat

- **`roleInfo`**: `prepare()` legge `code, label, department, discipline, family, seniority` da `roles` in una mappa con chiave il codice in minuscolo; sostituisce `roleLabels` (la label resta `label || code`).
- **Alternative**: in `rankTeam`, una persona con un altro job title entra in Alternative (e quindi in Available come alternativa) solo se `alternativeAllowed(info(candidato), info(richiesto))` è `null`, oltre alle regole di oggi. Un ruolo richiesto senza famiglia o seniority ha Alternative vuota con la nota `This role has no family or seniority in Master Data: no alternatives are proposed.`
- **`explainResource`**: con `usedInTable: null`, `reason` può essere anche `'other family'`, `'seniority out of range'`, `'no family or seniority in Master Data'` (prima delle soglie di punteggio).
- **Righe e spiegazione**: ogni riga e `explainResource.resourceRole` portano `department`, `discipline`, `family` del job title della persona; `requirement.roles[i]` porta gli stessi campi del ruolo richiesto.
- **Parametri** (`team-params.js`, `rank_team`): `departments: string[]` e `families: string[]` (al massimo 20, testi validi come le altre liste) restringono il gruppo dei candidati di tutte le tabelle al job title con quel reparto / quella famiglia (senza maiuscole); un valore che nessun ruolo usa dà `400` con l'elenco dei valori validi, come per i tag.
- **Chat**: il blocco di contesto elenca `departments` e `families` in uso; `SYSTEM_PROMPT` aggiunge: "'Someone from the same team as X' means people whose job title is in X's department: find X's department in the tool results and pass it in departments."
- **B-573**: quando la persona ha `hoursOnProject > 0`, il flag `no relevant experience` diventa `experience only on this project`.

## 5. Pagina Ruoli

`master-roles.html`, pannello di dettaglio del ruolo, sotto Team (prefisso del codice, invariato): **Department**, **Discipline**, **Family** con lo stesso controllo di Team (valori in uso + valore nuovo); scegliendo una disciplina già usata la famiglia si compila con la sua; se l'admin cambia la famiglia di una disciplina usata da altri ruoli, la pagina chiede conferma ("N other roles with this discipline will move to the <family> family") prima di salvare; **Seniority** (menu 1-9 e vuoto); **Description** (testo su più righe, mostrato come testo). Salvataggio con `apiSave`: `409 STALE` con Reload, `ROLE_RULE` mostrato accanto al campo. La tabella dei ruoli aggiunge le colonne Family e Seniority. Logica (valori suggeriti, famiglia da disciplina, validazione lato pagina) in `js/lib/`, test vitest, `?v=N` aggiornati.

## 6. Misura

- Il mondo sintetico dà attributi ai suoi ruoli: `MED - WRITER` (Medical, Medical writing, Medical, 4), `DEV - DEVELOPER` (Development, Development, Development, 3), `ACC - DIRECTOR` (Account Services, Account, Account, 6), `CRE - COPYWRITER` (Creative, Copy, Creative, 4), più un ruolo nuovo `MED - STRATEGIST` (Medical, Medical science, Medical, 4).
- **G-09**: un Account Director con ore su `Module writing` e topic di scrittura **fuori** dal target, punteggio senza ruolo ≥ 30: `forbid alternative MED - WRITER`. Passa solo con il filtro per famiglia.
- **G-10**: un Medical Strategist con ore pertinenti fuori dal target: `expect alternative MED - WRITER within 3`.
- Metrica: golden set del 2a = 8/8; atteso dopo = 10/10.
- `assistant-eval-live.js`: scenario `S-team` (una proposta, poi "Is anyone from <persona>'s team available?").

## 7. Documenti e verifica

- `docs/api/config.md` (ruoli), `docs/api/planning-assistant.md`, `docs/api/lib.md` (`role-attributes.js`, `team-ranking.js`, `team-params.js`), `docs/pages/config.md` (pagina Ruoli), `docs/db/migrations.md` (039), `handbook/restricted/ARCHITECTURE.md` §6 (colonne nuove), `handbook/public/manual.md` (Master Data, Team assistant), `docs/prd/master-data.md`, `docs/prd/notifications.md`, `handbook/restricted/TEST_CASES.md`.
- Verifica: `node --test` di `api/`, `npm test`, `scripts/run-tests.sh` (casi PA e di Master Data nuovi).
- Dopo il merge, con conferma dell'utente: migrazione 039 sul main stack, poi lo script prima senza `--apply` e poi con.

## Criteri di accettazione

1. **Campi del ruolo** — in `master-roles.html` un admin imposta reparto, disciplina, famiglia, seniority e descrizione, salva e li ritrova dopo il reload; scegliendo una disciplina già usata la famiglia si compila.
2. **Regole server** — un utente non admin riceve 403; uno stale save 409 STALE; seniority 0 o 10, o un testo oltre i limiti, 400 `ROLE_RULE`; cambiare la famiglia di una disciplina usata da altri ruoli, dopo la conferma, sposta anche quei ruoli (versione +1 e change log); una descrizione con `<script>` compare come testo.
3. **Filtro delle alternative** — un candidato di un'altra famiglia, o con seniority fuori da s−3..s+2, o con il job title senza famiglia/seniority, non entra in Alternative né in Available come alternativa, ed `explain_resource` dà il motivo; un ruolo richiesto senza famiglia o seniority ha Alternative vuota con la nota.
4. **Kestrel** — con i valori del CSV, sul DEMO Kestrel l'Account Director non compare tra le alternative del Medical Writer.
5. **Filtro della chat** — `departments`/`families` restringono le tre tabelle; un valore sconosciuto dà 400 con i valori validi; le righe portano reparto, disciplina e famiglia.
6. **B-573** — chi ha ore sul progetto e punteggio basso ha il flag `experience only on this project`, non `no relevant experience`.
7. **Valori iniziali** — lo script senza `--apply` elenca le differenze senza scrivere; con `--apply` i ruoli del CSV hanno i valori del file, `HWGDEV` seniority 1, `HWGINTERN - MEDICAL` famiglia Medical, `GREENLIGHT SHARED RESOURCE` senza valori; un codice assente è elencato.
8. **Golden set** — G-09 e G-10 verdi; 10/10.
9. **Nessuna regressione** — `node --test` di `api/`, `npm test`, `scripts/run-tests.sh` verdi.
10. **Documenti** — le voci di §7 aggiornate; i guard passano.

## Scope escluso

- La proposta di team congiunta (ciclo 3).
- Modificare il prefisso Team o la composizione del codice.
- Una tabella o pagina separata per discipline e famiglie; famiglie adiacenti; attributi sulle risorse.
- Il controllo di fedeltà a runtime; B-566, B-567, B-568, B-571, B-572.

## Decisioni aperte

1. **Disciplina del file + famiglia sopra.** Alternativa scartata: un solo campo a livello di famiglia. Perché: l'utente vuole le discipline del rate card; la famiglia raggruppa quelle intercambiabili (decisione dell'utente).
2. **Nove famiglie, Copy e Medical separate, UX in Creative, Data e Health innovation separate, Executive in Account, QA in Development.** Alternativa scartata: Copy con Medical per "Module writing". Perché: decisione dell'utente.
3. **Seniority ammessa da s−3 a s+2.** Alternativa scartata: ±1 o −1/+2. Perché: l'utente vuole essere ampio (per il Medical Writer livelli 1-6).
4. **Un ruolo senza famiglia o seniority è escluso dalle alternative e non ne riceve.** Alternativa scartata: nessun filtro. Perché: decisione dell'utente; un dato mancante non deve aprire il filtro.
5. **Valori iniziali con uno script a mano dal CSV, attraverso le API.** Alternativa scartata: nella migrazione, o a mano in pagina. Perché: le descrizioni del rate card restano fuori dal repo e dall'export (decisione dell'utente).
6. **Discipline e famiglie gestite nel pannello del ruolo, con valori in uso + valore nuovo; una disciplina ha una sola famiglia.** Alternativa scartata: elenco fisso nel codice, o una tabella separata. Perché: decisione dell'utente; vedi la decisione 11 per come resta coerente.
7. **Team (prefisso del codice) invariato, Department separato.** Alternativa scartata: Team come reparto. Perché: il prefisso non coincide con il reparto per intern e HWGHEIN; l'utente non vuole toccare i prefissi.
8. **Filtro della chat per reparto e famiglia.** Alternativa scartata: solo reparto. Perché: decisione dell'utente.
9. **B-573 corretto solo nel testo del flag.** Alternativa scartata: anche una regola del prompt sulla continuità, o rimettere il target nel ruolo. Perché: decisione dell'utente.
10. **Colonne su `roles`.** Alternativa scartata: una tabella `role_attributes`. Perché: gli attributi appartengono al ruolo, e la scrittura resta nella `PATCH` già sotto save contract.
11. **Cambiare la famiglia di un ruolo sposta tutta la sua disciplina, con conferma nella pagina.** Alternativa scartata: rifiutare una disciplina usata con un'altra famiglia. Perché: il rifiuto rende impossibile spostare una disciplina condivisa (ogni ruolo viene rifiutato per colpa degli altri); la conferma impedisce che un errore di battitura sposti ruoli in silenzio (trovato scrivendo il Piano).

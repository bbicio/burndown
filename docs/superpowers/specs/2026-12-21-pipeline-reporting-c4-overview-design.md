# Pipeline reporting, ciclo 4: shell della pagina e Overview — design spec

**Date:** 2026-12-21
**Brief started:** unknown
**Brief:** `docs/superpowers/briefs/2026-12-21-pipeline-reporting-c4-handoff.md` (riga 4 della serie); input di design: `docs/superpowers/design/Pipeline-Reporting/2026-12-18-brief-pipeline-reporting-claude-code.md` §2, §3, §5, §7, §7.1, §8, §9 e `2026-12-17-brief-claude-design-pipeline-reporting.md` §2 (normativo), §4.1
**Scenario:** 1 (nuova feature)
**Security surface:** yes — permissions (voce di menu filtrata per ruolo, rimando dei non admin dalla pagina; le rotte di dati sono già `requireAuth, requireAdmin`), input (parametri dell'URL; l'etichetta di uno snapshot mostrata solo con binding di testo)

Una pagina nuova, `pipeline-reporting.html`, riservata ad admin e sysadmin, che per un anno di pipeline e una data "as of" (Today o uno snapshot) mostra l'Overview: Compare with, cinque tessere con le variazioni, la barra per fase verso il target e i Movimenti con la riga di riconciliazione. Il grafico di evoluzione, il drawer della storia del deal, Take snapshot e gli altri tre tab sono dei cicli 5-7.

Tavole del ciclo: PR-01, PR-09, PR-10, PR-11, PR-12a, PR-12b, PR-21, PR-25a…PR-25e (più le parti di tessere e note di PR-25g e PR-25h), in `docs/superpowers/design/Pipeline-Reporting/boards/`; valori esatti in `source/PipelineReporting.dc.html`, `source/PipelineReportingNav.dc.html`, `source/PipelineReportingResponsive.dc.html`.

## 1. Fatti verificati

- **Rotte già servite** (ciclo 2, `docs/api/pipeline-snapshots.md`), tutte `requireAuth, requireAdmin`: `GET /api/pipeline-reporting/reading?year&asOf` (fasi, `total`, `weighted`, pesi, target in vigore, `coverage` già arrotondato, `toBeIdentified`), `GET /api/pipeline-reporting/deals?year&asOf` (righe per deal, Canceled incluse, con `costGridId`, `versionId`, `stage`, `currency`, `feeOriginal`, `feeEur`), `GET /api/pipeline-snapshots?year` (elenco), `GET /api/pipeline-years` (`offers`, `target`, `scheduledTarget` per un admin).
- **Gli snapshot sono globali:** ogni snapshot contiene i deal di tutti gli anni; `?year` filtra solo i totali. Uno snapshot è quindi un `asOf` valido per qualsiasi anno, e non si cancella mai.
- **Un deal è una proposta** (`costGridId`) la cui versione di riferimento non è Draft; la versione di riferimento può cambiare fra due date. Una proposta tornata in Draft, cancellata o spostata a un altro anno non compare nelle righe dell'anno.
- **Nessuna rotta né libreria calcola i movimenti.**
- **Navigazione:** in `js/nav.js` le voci di `NAV_MAIN` (Pipeline, Portfolio, Planning) non hanno `roles`; i `NAV_GROUPS` sì, filtrati con `g.roles.includes(user.role)`. Sidebar, rail e barra degli schermi piccoli usano lo stesso markup di `NAV_MAIN`.
- **Anno ricordato:** `js/lib/pipeline-year.js` (`resolvePipelineYear`, `readStoredPipelineYear`, `storePipelineYear`) gestisce `PDash_pipelineYear`, "ricordato fra le pagine", già nella `keep` Set di `js/core.js`.
- **Formato compatto:** `js/lib/money.js` non ha un formatter "€ 2,4M"; `js/lib/money-guard.test.js` vieta `Intl.NumberFormat` fuori da `money.js`.
- **Api:** `js/api.js` ha `Api.pipelineYears.{ list, targets }`; nessun metodo per le rotte di snapshot e reporting.
- **Rimando dei non admin:** le pagine admin fanno `if (!['admin', 'sysadmin'].includes(user.role)) { window.location.href = '/pipeline.html'; return; }` dopo `initNav` (es. `js/pages/profile-jobs.js`).
- **Nginx** serve ogni `^/[A-Za-z0-9_-]+\.html$`: nessuna regola nuova.
- **Dati del main:** nessuno snapshot (il primo automatico è quello del 2026-12-31); nessun anno ha un target.

## 2. Architettura e file

**Nuovi**

| File | Contenuto |
|---|---|
| `pipeline-reporting.html` | Shell `#app-shell` / `#nav-container` / `#app-main`, testata `.ph`, `v-cloak` sulla radice Vue, `js/sidebar-state.js` bloccante nell'`<head>`, `js/lib/icons.js` prima di `nav.js`, script `defer`/`module` secondo le regole di CLAUDE.md, nessuno script inline né attributo `on…=`. |
| `js/pages/pipeline-reporting.js` | App Vue (`type="module"`): `initNav('pipelinereporting')`, rimando dei non admin a `/pipeline.html`, caricamento, stato, URL. |
| `css/pipeline-reporting.css` | Stile di pagina, solo token. Le tessere riprendono il pattern KPI del Program Dashboard ma vivono qui (non in `css/portfolio.css`). |
| `js/lib/pipeline-movements.js` + `.test.js` | `classifyMovements(compareDeals, asOfDeals)`, pura (§4). |
| `js/lib/pipeline-reporting-view.js` + `.test.js` | Funzioni pure della vista: URL (§3), Compare predefinito (§3), modello delle tessere (§5), modello della barra (§5). |

**Toccati**

- `js/nav.js`: campo `roles` facoltativo sulle voci di `NAV_MAIN`, filtrato con `!it.roles || it.roles.includes(user.role)`; nuova voce `{ id: 'pipelinereporting', label: 'Pipeline reporting', href: '/pipeline-reporting.html', icon: 'reporting', roles: ['admin', 'sysadmin'] }` subito dopo Planning.
- `js/lib/icons.js`: icona `reporting`, path `M2 13.5h12M2.5 11l3.2-3.4 2.6 2L13.5 4M10.5 4h3v3` (brief §7).
- `js/lib/money.js`: `formatMoneyCompact(amount, code, currencies)` — milioni con un decimale ("€ 2,4M"), migliaia ("€ 850K") sotto il milione, nella locale della valuta; chi lo usa mette il valore esatto (`formatMoney`) nel `title`.
- `js/api.js`: `Api.pipelineReporting.{ snapshots(year), reading(year, asOf), deals(year, asOf) }`, solo `GET`.
- Bump di ogni `?v=N` di `nav.js`, `icons.js`, `money.js`, `api.js` su tutte le pagine che li caricano (CLAUDE.md "Cache-busting").

**Backend:** nessuna modifica, nessuna migrazione, nessun riavvio.

## 3. URL, stato e flusso dei dati

**Parametri.** I valori predefiniti sono omessi; ogni cambio di selezione aggiorna l'URL con `history.replaceState`.

| Parametro | Valori | Predefinito |
|---|---|---|
| `year` | quattro cifre | `resolvePipelineYear` (URL → `PDash_pipelineYear` → anno corrente → primo disponibile); sempre scritto |
| `asOf` | `today` o id di snapshot | `today` (omesso) |
| `compare` | id di snapshot | regola sotto (omesso) |
| `reading` | `total` \| `weighted` | `total` (omesso) |
| `tab` | `overview` | `overview` (omesso) |

**Valori non validi:** ripiego silenzioso sul predefinito e URL corretto. Anno non nell'elenco → la catena di risoluzione; `asOf` sconosciuto → `today`; `compare` sconosciuto o non precedente ad `asOf` → predefinito; `reading` o `tab` sconosciuti → `total` / `overview`. L'anno scelto si salva con `storePipelineYear` (chiave condivisa con `pipeline.html`, nessuna chiave nuova).

**Compare with.** Candidati: gli snapshot precedenti al punto As of, ordinati per (`asOf`, `takenAt`); con As of = Today, tutti gli snapshot. Predefinito: l'ultimo `month_end` con `asOf` precedente alla data As of; in sua assenza l'ultimo candidato di qualsiasi tipo; senza candidati il menu è disabilitato con "No earlier snapshot to compare with".

**Menu della testata.**
- **Anno (PR-12b):** righe "Pipeline Y" con "N offers" come il menu anno di `pipeline.html`; pill della tavola: `active = false` → Hidden (la parola di Master Data), anno passato → Closed, altrimenti Current; la riga dell'anno scelto è evidenziata.
- **As of (PR-12a):** Today più gli snapshot, dal più recente; quelli `on_request` con la pill "On request" e la loro etichetta, solo con binding di testo (mai `v-html`).
- **Total / Weighted:** controllo segmentato, predefinito Total; non fa richieste.
- **Take snapshot:** nascosto (§7).

**Caricamento.** In parallelo `Api.pipelineYears.list()` e `Api.pipelineReporting.snapshots(year)`; poi risoluzione dello stato; poi in parallelo `reading` e `deals` per As of e per Compare. Le risposte si tengono in una cache in memoria per (anno, asOf); un contatore di richiesta scarta le risposte arrivate dopo una selezione più recente. Il rendering è tutto o niente: se una richiesta fallisce, il banner d'errore (§6) e nessun numero.

**Sola lettura.** Con `asOf` ≠ `today`: sottotitolo "Pipeline 2027 · as of Oct 31, 2026 · read only" e banner PR-11 "Viewing the Oct 31, 2026 snapshot · read only · Back to today"; "Back to today" toglie `asOf` e ricalcola Compare. In questo ciclo nessun controllo scrive.

## 4. Movimenti — `js/lib/pipeline-movements.js`

**Contributo** di un deal a una data: `feeEur` se la sua fase è SIP, Expected, Anticipated o Committed; 0 se Canceled o assente. **Δ** = contributo(As of) − contributo(Compare). La chiave del deal è `costGridId`.

Un deal va in **una sola riga**, la prima che lo descrive in questo ordine, se ha Δ ≠ 0 oppure se passa fra due fasi aperte diverse (un avanzamento o un Won a fee invariato, Δ = 0); un deal Canceled o assente ai due lati, o invariato, non va in nessuna riga.

| Riga | Compare | As of | Δ |
|---|---|---|---|
| Lost | fase aperta | Canceled | − fee di Compare |
| Won | non Committed (fase aperta, Canceled o assente) | Committed | fee di As of − contributo di Compare |
| New | assente o Canceled | fase aperta sotto Committed | + fee di As of |
| Advanced | fase aperta | fase aperta più alta, sotto Committed | differenza dei fee |
| Moved back | fase aperta | fase aperta più bassa | differenza dei fee |
| Value changed | stessa fase aperta | stessa fase, `feeEur` diverso | differenza dei fee |
| Removed | fase aperta | assente | − fee di Compare |

Ordine delle fasi aperte: SIP < Expected < Anticipated < Committed.

- **Casi limite** (handoff, punto 1): Canceled → fase aperta = New (Won se Committed); deal spostato a un altro anno = Removed in questo anno, New o Won nell'altro, perché ogni anno legge le sue righe; Canceled alla data di confronto e ancora Canceled, o assente = nessuna riga.
- **Nota "exchange rate only"** su un deal di Value changed con stessa `currency` e stesso `feeOriginal` ai due lati.
- **Risultato:** `{ rows: [{ key, count, delta, deals: [{ costGridId, versionId, proposalName, clientName, fromStage, toStage, delta, note }] }], total }`, righe sempre tutte e sette nell'ordine della tabella, deal per |Δ| decrescente. `fromStage`/`toStage` `null` quando il deal è assente da quel lato; `versionId` quello di As of, o di Compare se assente in As of.
- **Arrotondamento:** ogni somma è arrotondata al centesimo a ogni addizione, come `aggregateDeals`; così Σ righe = total(As of) − total(Compare) al centesimo.

## 5. Overview

**Ordine sulla pagina:** Compare with · tessere · nota dei pesi · barra · Movimenti (il grafico del ciclo 5 andrà fra barra e Movimenti; in questo ciclo nessuno spazio).

**Tessere** (PR-9/10). Ognuna mostra la variazione rispetto a Compare con ▲/▼ e il segno + / − nel testo; verde se favorevole, rossa se sfavorevole, neutra per il target. Senza Compare nessuna variazione.

| Tessera | Valore | Sottotesto | Favorevole |
|---|---|---|---|
| Pipeline target | `target.amount` | "In force since <data>"; senza target "No target set" e il link "Set it in Master Data" a `/master-pipelines.html` | neutra |
| Committed | `stages.Committed.total` | "N% of target · N deals"; senza target "N deals" | ▲ |
| Total amount / Weighted amount | `total` / `weighted` secondo lo switch | "N deals in four stages" / "Weights 1 · 70 · 90 · 100 %" | ▲ |
| Coverage | `coverage` | "1,33x" con il separatore decimale della locale di EUR (`currencyInfo('EUR', currencies).locale`, `toLocaleString` con due decimali); senza target "—" | ▲ |
| To be identified · total / · weighted | `toBeIdentified[reading].gap`; sopra il target "Over target · total" + surplus in verde | senza target "—" | ▼ di (target − importo mostrato) |

- **Target diverso** fra le due date (entrambi presenti): l'ultima tessera aggiunge "Target changed € 11,0M → € 12,0M on <data effettiva del target di As of>: part of this change is the target, not the deals".
- **Target solo ad As of:** "Target set on <data>" e nessuna variazione sulle tessere che dipendono dal target. Target solo a Compare non può accadere (le revisioni sono solo in avanti e append-only); se accade, le stesse tessere senza variazione.
- **Pesi diversi** fra le due letture, in lettura Weighted: sotto le tessere "Weights differ between these dates · each date is read with its own weights", con i due insiemi.

**Barra per fase.** Segmenti Committed, Anticipated, Expected, SIP (a strisce) nei colori `--pipeline-*`; in Total il totale di fase, in Weighted totale × peso / 100. Scala `max(target, importo) × 1.04`. Sotto il target: segmento tratteggiato "To be identified" fino al target e tacca navy "Target € 12,0M". Senza target: scala sull'importo, senza tacca né tratteggio. Legenda: per fase numero di deal e importo, in Weighted con "(stage total × weight)". `role="img"` con un `aria-label` che riassume fasi e target. Nessun deal: un messaggio al posto della barra (PR-25d).

**Movimenti.** Le sette righe sempre presenti (una a 0 resta visibile), colonne deals e Total amount change. Una riga con deal si espande (pulsante con `aria-expanded`) in: nome (link a `costgrid.html?cgId=&verId=`; solo testo nella riga Removed), cliente, pill "da → a" con "—" per assente, Δ del fee con la nota. **Riconciliazione:** "Total amount <Compare> → <As of> · <Σ righe>" e "Weighted amount <Compare> → <As of> · <Δ>" dalle due `reading`, con la nota dei pesi accanto quando differiscono. Senza Compare: "Movements appear once there is an earlier snapshot to compare with." al posto della tabella.

## 6. Stati, schermi piccoli, accessibilità

| Stato | Tavola | Comportamento |
|---|---|---|
| Caricamento | PR-25a | Scheletri di tessere, barra, movimenti; nessuna animazione con `prefers-reduced-motion`; menu della testata disabilitati fino ai dati. |
| Nessuno snapshot | PR-25b | Riga tratteggiata "No snapshots yet. The first one is taken automatically at the end of the month." senza pulsante; tessere senza variazione; Compare disabilitato; Movimenti spiegati. |
| Un solo snapshot | PR-25c | As of sullo snapshot: Compare disabilitato con il motivo, nessun movimento. As of = Today: lo snapshot fa da Compare. |
| Nessun deal | PR-25d | Tessere a zero, messaggio al posto della barra; Movimenti invariati. |
| Richiesta fallita | PR-25e | Banner inline con Retry, nessun numero; Retry ripete le sole richieste fallite. Mai `alert()`. |
| Data passata | PR-11 | §3 "Sola lettura". |
| Over target | PR-9 | §5. |
| Pesi diversi | PR-25g | Solo le note di §5 (il marker "W" è del ciclo 5). |
| Target programmato | PR-25h | Nessuna resa nell'Overview (il gradino è del ciclo 5). |

**Tablet 1024×768 (PR-21):** rail; cinque tessere su una riga; barra e legenda a tutta larghezza; tabella dei movimenti con le sue colonne. **Smartphone 390×844:** anno e As of affiancati, Total / Weighted a tutta larghezza, tessere su due colonne con To be identified a tutta larghezza, Compare a tutta larghezza, deal espansi su due righe (nome e Δ; cliente e fasi), tab che scorrono in orizzontale. Target touch 44px; nessuno scroll orizzontale della pagina.

**Accessibilità:** Esc chiude i menu e riporta il focus al pulsante; tab disabilitati con `aria-disabled` e tooltip raggiungibile da tastiera; colore mai unico portatore di variazione o fase.

## 7. Parti dei cicli 5-7

| Parte | In questo ciclo |
|---|---|
| Grafico di evoluzione | assente, nessuno spazio |
| Take snapshot (testata) e "Take first snapshot" (PR-25b) | nascosti |
| Tab Clients · Phasing · Snapshots | visibili, disabilitati, tooltip "Coming soon"; `?tab=` diverso da `overview` → Overview |
| Drawer della storia del deal | il nome del deal apre la proposta nella stessa scheda |
| Banner dello snapshot fallito (PR-25f) | assente |

## 8. Test, verifica visiva, documenti

**Vitest**
- `js/lib/pipeline-movements.test.js`: ogni riga; i casi limite di §4; Won da assente e da Canceled; Removed; versione di riferimento cambiata fra le due date; nota "exchange rate only"; su insiemi di deal generati, Σ righe = total(As of) − total(Compare) calcolati come `aggregateDeals`, al centesimo.
- `js/lib/pipeline-reporting-view.test.js`: lettura/scrittura dell'URL e ogni ripiego; Compare predefinito (fine mese, solo su richiesta, nessuno, As of su uno snapshot); tessere (senza target, target cambiato, target impostato dopo, Over target, versi, pesi diversi); barra (scala, tratteggio, senza target, nessun deal).
- `js/lib/money.test.js` (o il test esistente di `money.js`): `formatMoneyCompact`.
- `js/lib/nav-model.test.js`: un `user` non vede la voce; admin e sysadmin la vedono subito dopo Planning; lista degli id invariata.
- Test di sorgente della pagina: `v-cloak`, nessun `v-html`, tab con `aria-disabled`, rimando dei non admin, nessuno script inline.
- Guardie da tenere verdi: `nav-shell-guard`, `page-head-guard`, `nav-layout-guard`, `nav-tooltip`, `money-guard`, `foundations-guard`, `security-headers-guard`, `nginx-serve`, `doc-paths-guard`, `claude-md-guard`, `handbook-guard`.

**Verifica visiva** (PROCESS.md §6.6, `scripts/shoot.mjs`), sullo stack di branch, a 1440, 1024 e 390, confrontata con le tavole:
1. PR-25b prima di qualunque snapshot.
2. Target 2027 da Master Data con data di oggi; uno snapshot su richiesta; PR-25c con As of sullo snapshot.
3. Modifica di proposte DEMO 2027 (avanzamento, Won, Canceled, cambio di valore, una nuova); PR-09 (Total), PR-10 (Weighted, riga espansa), PR-11 (As of sullo snapshot).
4. Anno 2028 vuoto con target: PR-25d.
5. Fetch fallito simulato con `--eval`: PR-25e.

**Documenti:** nuovo `docs/pages/pipeline-reporting.md`; riga della tabella Pages di `CLAUDE.md`; `docs/js/nav.md` (campo `roles`); `docs/js/lib.md` (i due moduli, `formatMoneyCompact`); `docs/css/stylesheets.md`; `docs/js/shared-libs.md` (`Api.pipelineReporting`); riga del menu in `handbook/public/manual.md`; casi manuali in `handbook/restricted/TEST_CASES.md`; `handbook/restricted/ARCHITECTURE.md` se le sue sezioni guardate elencano le pagine.

## Criteri di accettazione

1. **Voce di menu** — Un admin e un sysadmin vedono "Pipeline reporting" subito dopo Planning in sidebar aperta, rail (con tooltip) e barra degli schermi piccoli; un `user` vede la navigazione di prima.
2. **Accesso** — Un `user` che apre `/pipeline-reporting.html` viene rimandato a `/pipeline.html`.
3. **Testata** — Sottotitolo con anno e data as of ("· read only" su uno snapshot), menu anno con pill e "N offers", menu As of con Today e gli snapshot (pill "On request" ed etichetta), Total / Weighted predefinito Total.
4. **URL condivisibile** — Anno, As of, Compare e lettura sono nell'URL; aprire l'URL riproduce la vista; un valore non valido ripiega sul predefinito e l'URL viene corretto.
5. **Anno ricordato** — L'anno scelto qui è quello che `pipeline.html` apre alla visita successiva, e viceversa.
6. **Compare with** — Predefinito l'ultimo snapshot di fine mese prima della data As of (altrimenti l'ultimo precedente); disabilitato con "No earlier snapshot to compare with" senza candidati.
7. **Tessere** — Target, Committed, Total o Weighted, Coverage ("1,33x"), To be identified / Over target con il suffisso della lettura; variazione rispetto a Compare con verso e colore; note "Target changed", "Target set on" e "Weights differ" nei loro casi.
8. **Anno senza target** — Tessere senza target, "No target set" con il link a Master Data, Coverage e To be identified "—", barra senza tacca né tratteggio.
9. **Barra** — Fasi nei colori di fase (SIP a strisce), tratteggio fino al target, tacca del target, scala `max(target, importo) × 1.04`, legenda per fase.
10. **Movimenti** — Sette righe esclusive con la priorità di §4; righe espandibili nei deal; riconciliazione Total (= somma delle righe) e Weighted.
11. **Sola lettura** — Su uno snapshot, banner "Viewing the … snapshot · read only · Back to today"; Back to today torna a Today.
12. **Stati** — Caricamento, nessuno snapshot, un solo snapshot, nessun deal, richiesta fallita con Retry e nessun numero parziale, come le tavole PR-25a…e.
13. **Parti future** — Nessun grafico, nessun Take snapshot, tab Clients / Phasing / Snapshots visibili e disabilitati con "Coming soon".
14. **Schermi piccoli** — Tablet e smartphone come PR-21, senza scroll orizzontale della pagina.
15. **Verifica visiva** — PNG a 1440, 1024 e 390 degli stati di §8 confrontati con le tavole, con il confronto riportato.

## Scope escluso

Grafico di evoluzione e scelta della data dal grafico; drawer della storia del deal; modale Take snapshot; tab Clients, Phasing, Snapshots; banner dello snapshot fallito con Retry; qualunque modifica al backend; i residui di copia del ciclo 1 su Master Data (sottotitolo della card Pipelines, maiuscole delle tessere dei pesi); l'irrobustimento facoltativo del ciclo 2 (testo fisso dei fallimenti, limite di frequenza su `POST /api/pipeline-snapshots`).

## Decisioni aperte

1. **Movimenti calcolati nel browser da una funzione pura in `js/lib/`, sulle due liste di `deals`.** Alternativa scartata: libreria in `api/src/lib/` con una rotta nuova, o entrambe in gemello. Perché: le rotte servono già i dati, niente rotta né riavvio; nessun consumatore lato server oggi.
2. **Won alla lettera: ogni deal Committed ad As of e non Committed a Compare, anche se assente o Canceled a Compare.** Alternativa scartata: Won solo per i deal già nei totali a Compare, gli ingressi in New. Perché: la priorità del brief mette Won prima di New; Won conta tutti gli ordini acquisiti nel periodo.
3. **Canceled → fase aperta sotto Committed = New.** Alternativa scartata: una riga a sé o Advanced. Perché: il deal rientra nei totali, come un deal che esce da Draft.
4. **Nessuna riga per un deal Canceled o assente ai due lati, o invariato; una riga per un cambio fra fasi aperte anche a Δ = 0.** Alternativa scartata: Lost anche per i deal già Canceled a Compare; escludere ogni deal a Δ = 0. Perché: le righe devono sommare alla variazione del Total amount, e un avanzamento o un Won a fee invariato è un movimento.
5. **Removed comprende anche il ritorno in Draft; il nome nella riga Removed non è un link.** Alternativa scartata: una riga per il ritorno in Draft; link anche su Removed. Perché: per il Total un deal tornato in Draft esce come uno cancellato; la proposta può non esistere più.
6. **Anno senza target: tessere senza target e rimando "Set it in Master Data".** Alternativa scartata: un banner sopra le tessere, o nessun rimando. Perché: il brief tiene l'avviso "Set a target" nelle pagine di Master Data.
7. **Tab futuri visibili e disabilitati con "Coming soon"; grafico assente senza spazio; Take snapshot nascosto.** Alternativa scartata: tab nascosti; segnaposto del grafico. Perché: la testata resta quella delle tavole; nessuno spazio vuoto sulla pagina.
8. **Il nome di un deal nei Movimenti apre la proposta (`costgrid.html`) nella stessa scheda.** Alternativa scartata: testo senza link. Perché: dà un'azione utile finché il drawer del ciclo 5 non esiste.
9. **Compare: candidati anche gli snapshot su richiesta; predefinito l'ultimo fine mese, altrimenti l'ultimo candidato di qualsiasi tipo.** Alternativa scartata: solo fine mese. Perché: sul main i primi snapshot potranno essere su richiesta, e un confronto è meglio di nessuno.
10. **URL con `replaceState`, predefiniti omessi, ripiego silenzioso sui valori non validi.** Alternativa scartata: `pushState` per ogni selezione; un avviso sul valore non valido. Perché: la cronologia non si riempie; gli snapshot non si cancellano, quindi un link condiviso resta valido.
11. **Anno condiviso con `pipeline.html` tramite `PDash_pipelineYear`.** Alternativa scartata: una chiave propria. Perché: è lo stesso concetto, e la libreria lo dichiara "ricordato fra le pagine".
12. **Campo `roles` facoltativo sulle voci di `NAV_MAIN`.** Alternativa scartata: mettere la voce in un gruppo o una lista separata. Perché: la tavola PR-01 la vuole nel gruppo principale dopo Planning; il filtro è quello già usato per i gruppi.
13. **`formatMoneyCompact` in `js/lib/money.js`.** Alternativa scartata: solo importi pieni. Perché: le tavole usano il compatto in tacca, legenda e note; la guardia vieta `Intl.NumberFormat` altrove.
14. **Nota sui pesi diversi sotto le tessere solo in lettura Weighted; nella riconciliazione sempre accanto al Weighted.** Alternativa scartata: sempre sotto le tessere. Perché: il Total non dipende dai pesi.
15. **Stile delle tessere nel CSS di pagina, non in `css/portfolio.css`.** Alternativa scartata: caricare `portfolio.css`. Perché: quel foglio è di portfolio e program; caricarlo porterebbe regole estranee.

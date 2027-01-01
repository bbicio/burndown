# Backlog — gruppi di lavoro

**Origine:** `docs/superpowers/audits/2027-01-01-backlog-reverification-audit.md`, gruppi confermati dall'utente il 2027-01-01. Sostituisce `docs/superpowers/briefs/2026-11-10-backlog-cycles-index.md` e i brief dei suoi cicli 4 e 6–14, dichiarati superati.

Le righe di un gruppo non sono elencate qui: stanno nella colonna `Group` di `docs/BACKLOG.md`, che fa fede; le liste del report dell'audit sono la fotografia del 2027-01-01. Per elencare le righe aperte di un gruppo (sostituire `S1` con il codice):

```bash
grep -E '^\| B-[0-9]+ \|.*\| open \| S1 \| ' docs/BACKLOG.md
```

La priorità di una riga è quella del suo gruppo. Un gruppo diventa un ciclo con un brief scritto quando tocca a lui, non prima: la colonna `Brief` resta vuota finché non esiste.

| Codice | Nome | Priorità | Tema | Ordine | Brief |
|---|---|---|---|---|---|
| S1 | Security and privacy | P1 | Reset e attivazione, limiter del cambio password, sanitizer dei T&C, dati restituiti a chi non è admin, durata degli stream SSE, permessi sull'upload degli actuals | 1 | |
| S2 | Double submit, races and data integrity | P1 | Invii doppi, risposte in ritardo che sovrascrivono, scritture in più richieste, ripristino del focus dopo un invio | 1 | |
| N1 | Reforecast engine | P2 | Motore di reforecast e distribuzione del phasing, dopo la decisione su B-319 e B-320 | 2 | |
| N2 | Reporting and pipeline numbers | P2 | Totali di programma in valute miste, numeri del pipeline board e della pagina POT | 3 | |
| A1 | Team assistant correctness | P2 | Punteggio, risposta a una contestazione, suite di valutazione | 3 | |
| P1 | Planning follow-ups | P3 | Righe figlie per ruolo, Clear nei filtri, etichette e stato su smartphone | 3 | |
| U1 | Accessibility and focus | P4 | Focus, trap, ruoli e annunci degli schermi | 4 | |
| U2 | CSS, tokens and badges | P4 | z-index, valori letterali al posto dei token, regole duplicate | 4 | |
| U3 | Master Data pages | P4 | Clienti, gruppi, pipeline e POT, ruoli, valute | 4 | |
| U4 | Admin, team, profile and auth pages | P4 | Pagine admin, team, profilo, attribute lists e le loro route | 4 | |
| U5 | Portfolio, program and project-config | P4 | Breakdown, calcoli di report, form di progetto | 4 | |
| U6 | Cost grid, pipeline board and save services | P4 | Editor, board, servizi di salvataggio | 4 | |
| U7 | Shared libraries | P4 | Navigazione, `js/api.js`, `js/core.js`, controlli, money, date, handbook | 4 | |
| H1 | Process, documents and guards | P4 | Comandi e skill di processo, documenti, guardie e script | 4 | |
| H2 | Test hygiene | P4 | `test-api.js` e test vitest | 4 | |
| D | Decisions | — | Una scelta dell'utente per riga, una alla volta in `/brainstorming`; nessun ciclo | — | |

## Ordine

1. S1 e S2.
2. La decisione su B-319 e B-320, poi N1.
3. N2, A1, P1.
4. U1–U7, H1, H2, quando c'è capacità.

Le decisioni D non hanno posizione. Vanno in testa B-024 (lo script `migrate`), B-496 (il rate limit di nginx) e B-319/B-320.

Il ciclo privacy del Team assistant, in coda prima dell'audit, non è una riga del backlog e tiene il suo posto accanto a S1.

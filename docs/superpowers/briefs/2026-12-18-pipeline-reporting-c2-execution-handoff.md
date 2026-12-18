# Handoff — Pipeline reporting, ciclo 2: avvio dell'esecuzione (motore degli snapshot)

**Scritto:** 2026-12-18, a fine brainstorming/Spec/Piano.
**Per:** la sessione che esegue il ciclo 2 e lo chiude con `/finish-cycle`.

## Dove siamo

| Artefatto | Path | Commit |
|---|---|---|
| Spec | `docs/superpowers/specs/2026-12-18-pipeline-reporting-c2-snapshot-engine-design.md` | `758e1f8b` |
| Piano | `docs/superpowers/plans/2026-12-18-pipeline-reporting-c2-snapshot-engine.md` | `696a1de5` |
| Serie (contesto) | `docs/superpowers/briefs/2026-12-18-pipeline-reporting-series-handoff.md` | — |

- Spec e Piano sono su `main` locale, **non pushati**. Il design e il ledger sono stati approvati dall'utente; la Spec non si ri-ratifica (PROCESS.md §6b). Nessun codice scritto.
- **Dichiarazioni già fatte e accettate:** modalità **nativa** (task dipendenti, PROCESS.md §6.1), **Risk class: high-risk** (migrazione 042, permessi admin-only), `/code-review` a effort high.
- **Scelte dell'utente da non riaprire:** il phasing degli snapshot è progettato nella Spec (§7) ma costruito dal ciclo 3 (flag `phasing_recorded`); la storia della fase si deriva da `change_log`, senza tabella di eventi.

## Come partire

1. Modello: l'utente passa a **Sonnet** (`/model sonnet`) prima di implementare; torna su Opus per `/finish-cycle`.
2. Dal checkout principale, su `main`:
   ```bash
   git worktree add .claude/worktrees/pipeline-reporting-c2-snapshot-engine -b pipeline-reporting-c2-snapshot-engine
   git -C .claude/worktrees/pipeline-reporting-c2-snapshot-engine branch --show-current
   ```
   Se il secondo comando non stampa il nome, fermarsi. Mai `EnterWorktree`: entrare con `cd` e usare i path del worktree anche negli strumenti di file.
3. Nel worktree: copiare `.env` dal checkout principale (mai committarlo), `npm ci` nella radice e in `api/`.
4. Eseguire il Piano con `superpowers:executing-plans`, task 1 → 4, nell'ordine. Ogni task aggiorna i documenti della sua riga `**Docs:**` nello stesso commit.
5. Al commit dell'ultimo task: lanciare in background la revisione finale (`/code-review` high su `main...HEAD`, agente Opus, con la Review Focus del Piano) e, se `node scripts/security-scope.mjs` non stampa `skip`, `/security-review`; poi invocare subito **`/finish-cycle`** (PROCESS.md §6.4). Mai `superpowers:finishing-a-development-branch`, mai merge o push a mano.

## Trappole note

- **Test durante i task:** solo i file toccati (`cd api && node --test src/…`, `npx vitest run <file>`). `scripts/run-tests.sh` una sola volta, al passo 5 del Task 3, preceduto da `cd api && npm test && node --check test-api.js` concatenati con `&&`; nel log cercare anche `Unexpected error`.
- **Task 1, migrazione:** si prova due volte in un Postgres usa-e-getta, non sul main stack. Nessun `docker compose down/up/restart` sul main stack, mai `-v`; la 042 la applica il Gate 4.
- **Task 3, `CLAUDE.md`:** la riga nuova nel blocco File structure obbliga a rimisurare i pin esatti di `scripts/claude-md-guard.test.js` (byte e voci) nello stesso commit; i casi nuovi di `TEST_CASES.md` obbligano a bumpare il pin del conteggio in `js/lib/test-cases-parse.test.js`.
- **Le date** si calcolano solo in `api/src/lib/dates.js` (`js/lib/dates-guard.test.js`).
- **Modifiche via script:** un solo script scritto con Write, con le coppie ancora→testo in un file; mai `node -e` né heredoc con barre rovesciate (PROCESS.md §6.2).
- **Vitest su questo host** a volte fallisce sotto carico (`reading 'config'`, timeout di 5 s in `scripts/decision-ledger-guard.test.js`): rieseguire il file da solo prima di diagnosticare.
- **Tempi:** il primo snapshot automatico è quello del 31 dicembre 2026; se il merge arriva entro il 7 gennaio il job lo prende comunque (finestra di 7 giorni), dopo solo con Retry.
- **Dati DEMO sul main:** ogni snapshot li fotografa per sempre (gli snapshot non entrano in `_db-reset`). È una decisione presa (Spec, ledger 8), non un difetto.

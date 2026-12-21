# Handoff — Pipeline reporting ciclo 3 (phasing negli snapshot): esecuzione

**Scritto:** 2026-12-21, dopo Spec e Piano approvati dall'utente (tutte le decisioni confermate, nessuna aperta).
**Per:** la sessione che esegue il Piano.

## Stato

| Artefatto | Path | Commit |
|---|---|---|
| Spec | `docs/superpowers/specs/2026-12-21-pipeline-reporting-c3-snapshot-phasing-design.md` | `e8369b8f` |
| Piano | `docs/superpowers/plans/2026-12-21-pipeline-reporting-c3-snapshot-phasing.md` | `92e85bd6` |

Nessun codice scritto, nessun worktree creato. Ciclo 2 chiuso (`721f5c6f`, migrazione 042 applicata al main).

## Decisioni già prese (non riaprirle)

- **Esecuzione nativa** (`superpowers:executing-plans`), PROCESS.md §6.1: i cinque task dipendono l'uno dall'altro. Implementazione su Sonnet (`/model sonnet`), ritorno su Opus per `/finish-cycle`.
- **Risk class `high-risk`** (migrazione 043, rotta con permessi): `/code-review` a effort high, Gate 3 mai saltato.
- Le otto decisioni della Spec e le cinque del Piano sono confermate.

## Primo passo

1. Dal checkout principale, su `main`: `git worktree add .claude/worktrees/pipeline-reporting-c3-snapshot-phasing -b pipeline-reporting-c3-snapshot-phasing`, poi `git -C .claude/worktrees/pipeline-reporting-c3-snapshot-phasing branch --show-current` (deve stampare il nome; altrimenti fermarsi). Mai `EnterWorktree`.
2. Copiare `.env` dal checkout principale; `npm ci` nella radice e in `api/` del worktree.
3. Leggere Spec e Piano, poi Task 1 → Task 5 nell'ordine. Il Task 1 (caratterizzazione `PHS-01…05`) deve essere verde in `scripts/run-tests.sh` **prima** di toccare il codice di produzione.
4. Al commit dell'ultimo task: revisione finale in background (PROCESS.md §6.4) e subito `/finish-cycle`.

## Trappole note

- **vitest** va lanciato dal tool PowerShell (`Set-Location C:\…`) o da un path `C:/…`: dal cwd `c:/…` di Git Bash ogni suite fallisce con `reading 'config'`.
- Anni dei test già occupati in `test-api.js`: la fixture usa **2086** (liberi anche 2087, 2088, 2095). `SNP-18` usa 2087 come anno senza deal.
- Prima di `scripts/run-tests.sh`: `cd api && npm test`, `node --check test-api.js`, concatenati con `&&`; nel log cercare `Unexpected error`.
- Infrastruttura: la 043 si applica al main solo al Gate 4; mai `docker compose down/up/restart` né `-v` sullo stack `burndown`.

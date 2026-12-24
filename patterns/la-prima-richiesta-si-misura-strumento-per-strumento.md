# La prima richiesta si misura strumento per strumento

[← Tutti i pattern](../PATTERNS.md)

La prima richiesta di una sessione è il prezzo d'ingresso di ogni turno: si
rilegge dalla cache a ogni chiamata. Quando cresce, prima di potare i testi del
repo si misura da dove viene, perché la parte più grossa non la scriviamo noi:
le definizioni degli strumenti e l'elenco delle skill li porta la piattaforma, e
cambiano senza un commit.

## Come si misura

```bash
node scripts/prima-richiesta.mjs [--transcript <file.jsonl>] [--json]
```

Senza `--transcript` misura la sessione di chi lo lancia. Il transcript porta
quasi tutto: `prompt_snapshot` ha il prompt di sistema e le definizioni degli
strumenti per intero, gli altri allegati CLAUDE.md, le skill, gli agenti. Ogni
voce si pesa con una sessione annidata su Haiku (una trentina, mezzo minuto,
pochi centesimi), perché il rapporto fra caratteri e token cambia da una voce
all'altra; Haiku 5.5 e Opus 5.6 contano gli stessi token sullo stesso testo.
Gli strumenti passano da un server MCP finto che ne offre le definizioni.

Lo **scarto** in testa alla tabella confronta la somma delle voci con la «prima
richiesta» del rapporto di fine sessione. Oltre il 2% manca una voce: di solito
una frase fissa di Claude Code che il transcript non porta
(`scripts/lib/prima-richiesta-cornici.mjs`).

Il transcript muore col contenitore: per confrontare due giorni la tabella va
salvata quel giorno. Il peso di una regola di deny o di `skillOverrides` si
prova con due lanci di `claude -p … --settings '{…}'`, con e senza.

## Cosa pesa (#3441, 24/12, Claude Code 2.1.358)

Sessioni nel contenitore delle routine. La prima è un worker vero, le altre
sessioni di prova degli stessi agenti, lanciate da lui.

| Sessione | Prima richiesta | Somma delle voci | Scarto | Seconda richiesta |
|---|---|---|---|---|
| new-work, lavoro vero | 39.696 | 39.742 | 0,1% | 43.042 |
| new-work, prova | 39.751 | 39.852 | 0,3% | 42.772 |
| fixer e verifier (`routine-worker`), prova | 39.749 | 39.847 | 0,2% | 42.770 |
| secaudit, prova | 39.683 | 39.788 | 0,3% | 42.704 |
| manutentore, prova | 39.642 | 39.746 | 0,3% | 42.663 |
| chi guida il giro (Haiku), giro vero | 56.416 | 56.109 | -0,5% | 63.504 |

Fra i ruoli cambiano solo la definizione dell'agente (da 887 a 996 token) e il
compito. Le voci del worker vero:

| Voce | Token |
|---|---|
| **CLAUDE.md e i suoi import** | **13.588** |
| CLAUDE.md 7.574, `filo_design.txt` 4.743, `filo_filosofia.txt` 1.188, intestazione 83 | |
| **Strumenti nativi** | **8.410** |
| Agent 1.592, Bash 1.409, Grep 1.333, Read 750, ListAgents 652, Skill 628, ToolSearch 532, Edit 354, SubagentHandback 295, Glob 288, Write 242, preambolo comune 335 | |
| **Strumenti dei server MCP** (li porta l'ambiente cloud) | **7.417** |
| claude-artifacts 6.274: publish_files 1.720, publish_version 1.362, edit_version 1.159, read_artifact 750, list_artifacts 606, guide 440, get_artifact 237 | |
| claude-code-remote: add_repo 1.143 | |
| **Elenco delle skill** | **6.528** |
| dell'account Claude (`anthropic-skills`) 3.841, di Claude Code 2.385, del repo 269, intestazione 33 | |
| **Promemoria iniettati** (ambiente, regole della modalità auto, firme, data) | **1.689** |
| **Istruzioni di sistema** (definizione del ruolo e note di Claude Code) | **996** |
| **Nomi degli strumenti differiti** | **891** |
| **Compito di chi lancia** | **223** |

L'elenco degli agenti e le istruzioni dei server MCP arrivano con la seconda
richiesta e restano: agenti di Claude Code 1.034, agenti del repo 702,
istruzioni di claude-artifacts 1.155, modalità auto 84. Il confronto della sola
prima richiesta non li vede.

## Cosa si è visto

- **#3246, 16/12.** Lo strumento nativo Artifact pesava da solo 13 mila token;
  con le notifiche, le revisioni e le PR che nessun ruolo usa si arrivava a 16
  mila.
- **#3441, dal 17 al 19/12.** La crescita non viene dal repo né dalla versione
  di Claude Code: i testi comuni sono rimasti pari (CLAUDE.md -635 caratteri,
  `filo_design.txt` +680, le definizioni degli agenti +378), e lo stesso lancio
  con le versioni 2.1.348, 351, 352, 353, 355 e 358 dà a un sotto-agente fra 27.753
  e 27.799 token. Resta quello che aggiunge l'ambiente cloud (server MCP,
  strumenti accesi da remoto), e quale voce non si sa: i transcript di quei
  giorni non ci sono più.
- Una regola di deny senza argomento toglie lo strumento dalla prima richiesta,
  anche scritta a sessione avviata: vale per i sotto-agenti lanciati dopo, non
  per la sessione che l'ha scritta. `mcp__<server>` toglie tutti gli strumenti
  di un server, ma non le sue istruzioni: quelle vanno via solo staccandolo
  dall'ambiente.
- Una regola con argomento (`Skill(nome)`) non accorcia l'elenco delle skill;
  `skillOverrides: { "<nome>": "off" }` sì, anche per quelle dell'account.
- `workflow-authoring` non si spegne: senza, Claude Code mette il suo contenuto
  nello strumento Workflow e la richiesta cresce di 6.370 token.

## La regola

- Nel giro gli strumenti che nessun ruolo usa si spengono con le impostazioni
  dell'utente che il preflight scrive solo in cloud (`STRUMENTI_SPENTI` in
  `scripts/lib/orchestratore-cieco.mjs`): sulla macchina dell'owner restano.
- CLAUDE.md e i suoi import hanno un tetto in caratteri
  (`tests/unit/primaRichiestaComune.test.mjs`): chi aggiunge una regola ne
  sposta fuori il racconto.
- Uno strumento nuovo della piattaforma che pesa e non serve ai ruoli entra in
  `STRUMENTI_SPENTI`; la sentinella in `tests/unit/orchestratoreCieco.test.mjs`
  rifiuta uno strumento che un ruolo nomina.

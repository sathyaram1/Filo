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

Lo stesso giorno, con la stessa versione, nel contenitore delle routine escono
due forme di sessione. La **leggera** ha del server che comanda le sessioni cloud
un solo strumento, e il server si chiama `claude-code-remote`; la **pesante** ne
ha 33, e si chiama `Claude_Code_Remote`. La forma la decide l'ambiente, non un
commit. I 63 mila token del rapporto del 19/12 sono vicini alla pesante. Quante
sessioni al giorno siano dell'una e dell'altra non è misurato.

| Sessione | Forma | Prima richiesta | Somma delle voci | Scarto | Seconda richiesta |
|---|---|---|---|---|---|
| verifier, lavoro vero | pesante | 66.200 | 66.017 | -0,3% | 70.136 |
| fixer e verifier (`routine-worker`), prova | pesante | 66.073 | 65.878 | -0,3% | 69.680 |
| chi guida il giro (Haiku), giro vero | pesante | 83.423 | 82.542 | -1,1% | 90.505 |
| new-work, lavoro vero | leggera | 39.696 | 39.742 | 0,1% | 43.042 |
| new-work, prova | leggera | 39.751 | 39.852 | 0,3% | 42.772 |
| fixer e verifier (`routine-worker`), prova | leggera | 39.749 | 39.847 | 0,2% | 42.770 |
| secaudit, prova | leggera | 39.683 | 39.788 | 0,3% | 42.704 |
| manutentore, prova | leggera | 39.642 | 39.746 | 0,3% | 42.663 |
| chi guida il giro (Haiku), giro vero | leggera | 56.416 | 56.109 | -0,5% | 63.504 |

Fra i ruoli cambiano solo la definizione dell'agente (da 887 a 996 token) e il
compito. Le voci dei due worker veri:

| Voce | Pesante | Leggera |
|---|---|---|
| **Strumenti dei server MCP** (li porta l'ambiente cloud) | **33.559** | **7.417** |
| server delle sessioni cloud | 27.285 | 1.143 |
| claude-artifacts: publish_files 1.720, publish_version 1.362, edit_version 1.159, read_artifact 750, list_artifacts 606, guide 440, get_artifact 237 | 6.274 | 6.274 |
| **CLAUDE.md e i suoi import** | **13.588** | **13.588** |
| CLAUDE.md 7.574, `filo_design.txt` 4.743, `filo_filosofia.txt` 1.188, intestazione 83 | | |
| **Strumenti nativi** | **8.274** | **8.410** |
| Bash 1.409, Grep 1.333, Read 750, ListAgents 652, Skill 628, ToolSearch 532, Edit 354, SubagentHandback 295, Glob 288, Write 242, preambolo comune 335; Agent 1.456 nella pesante, 1.592 nella leggera | | |
| **Elenco delle skill** | **6.528** | **6.528** |
| dell'account Claude (`anthropic-skills`) 3.841, di Claude Code 2.385, del repo 269, intestazione 33 | | |
| **Promemoria iniettati** (ambiente, regole della modalità auto, firme, data) | **1.919** | **1.689** |
| **Istruzioni di sistema** (definizione del ruolo e note di Claude Code) | **996** | **996** |
| **Nomi degli strumenti differiti** | **927** | **891** |
| **Compito di chi lancia** | **226** | **223** |

I 27.285 token della pesante, strumento per strumento: create_environment 3.701,
update_environment 2.961, create_trigger 2.377, update_trigger 1.867,
create_session 1.732, request_credential 1.618, get_environment 1.214, add_repo
1.143, list_triggers 1.029, send_later 854, request_computer_folder 747,
read_documentation 746, switch_environment 743, list_sessions 711,
audience_information 603, list_computer_folders 565, confirm_repository_trust
549, delete_trigger 465, fire_trigger 438, get_session 399,
subscribe_pr_activity 389, get_trigger 332, watch_url 288, set_session_tags 259,
unsubscribe_pr_activity 230, register_repo_root 191, list_repos 180,
archive_session 171, interrupt_session 166, set_session_title 163,
unarchive_session 161, unwatch_url 152, list_environments 141.

L'elenco degli agenti e le istruzioni dei server MCP arrivano con la seconda
richiesta e restano: agenti di Claude Code 1.034, agenti del repo 702,
istruzioni di claude-artifacts fra 1.119 e 1.155, quelle di `Claude_Code_Remote`
623 (solo nella pesante), modalità auto 84. Il confronto della sola prima
richiesta non li vede.

## Quanto si risparmia

I dollari sono per mille turni di un worker su Opus: la sola rilettura dalla
cache a 0,50 $ per milione di token, la tariffa che il rapporto di fine sessione
applica a Opus 5.6. Per il conto al giorno si moltiplica per i turni dei rapporti
di quel giorno.

| Taglio | Token per turno | Per mille turni | Come si toglie |
|---|---|---|---|
| Server delle sessioni cloud, tutto tranne add_repo (solo pesante) | 26.142 | 13,07 $ | ambiente cloud, o regole di deny col nome giusto |
| Strumenti di claude-artifacts | 6.274 | 3,14 $ | ambiente cloud, o regola di deny |
| Skill dell'account | 3.841 | 1,92 $ | account, o `skillOverrides` |
| Dodici skill di Claude Code | 1.759 | 0,88 $ | `skillOverrides` |
| Istruzioni dei due server MCP | 1.742 | 0,87 $ | solo dall'ambiente cloud |
| ListAgents | 646 | 0,32 $ | regola di deny |

Il peso dei due server è quello delle loro definizioni; gli altri tagli, tranne
le istruzioni dei server, sono provati con due lanci, con e senza.

## Cosa si è visto

- **#3246, 16/12.** Lo strumento nativo Artifact pesava da solo 13 mila token;
  con le notifiche, le revisioni e le PR che nessun ruolo usa si arrivava a 16
  mila.
- **#3441, dal 17 al 19/12.** La crescita non viene dal repo né dalla versione
  di Claude Code: i testi comuni sono rimasti pari (CLAUDE.md -635 caratteri,
  `filo_design.txt` +680, le definizioni degli agenti +378), e lo stesso lancio
  con le versioni 2.1.348, 351, 352, 353, 355 e 358 dà a un sotto-agente fra 27.753
  e 27.799 token. Resta l'ambiente cloud, e la voce che da sola basta a
  spiegarla è il server delle sessioni cloud: fra le due forme ballano 26 mila
  token, quindi la media sale di 2-8 mila appena la pesante passa a un 10-30% di
  sessioni in più. È la spiegazione più probabile, non una misura: i transcript
  di quei giorni non ci sono più.
- Una regola di deny vale per il nome esatto del server: `mcp__claude-code-remote__…`
  non tocca gli stessi strumenti quando il server si presenta come
  `Claude_Code_Remote`. Nella forma pesante i due strumenti sulle PR, spenti sulla
  carta, c'erano ancora (#3441.1).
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
- Uno strumento MCP si nega col nome esatto del suo server, maiuscole comprese, e
  lo stesso server può presentarsi con grafie diverse da una sessione all'altra:
  si negano tutte (#3441.1, 27 mila token passati da una regola con una sola).

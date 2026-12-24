# La prima richiesta si misura strumento per strumento

[← Tutti i pattern](../PATTERNS.md)

La prima richiesta di una sessione è il prezzo d'ingresso di ogni turno: si
rilegge dalla cache a ogni chiamata. Quando cresce, prima di potare i testi del
repo si misura da dove viene, perché la parte più grossa non la scriviamo noi:
le definizioni degli strumenti e l'elenco delle skill li porta la piattaforma, e
cambiano senza un commit.

## Come si misura

Una sessione annidata, senza progetto, che risponde «ok», dice i token della
prima richiesta nel campo `usage` (somma di input, scrittura e lettura della
cache):

```bash
claude -p "Rispondi solo: ok" --model haiku --output-format json --max-turns 1 \
  --settings '{"permissions":{"deny":["Artifact"]}}'
```

Un lancio senza `--settings` e uno con la regola danno il peso dello strumento.
Con `--add-dir <repo>` e `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` si
pesa anche CLAUDE.md coi suoi import. Per un sotto-agente: lo stesso lancio che
chiede di usare Agent, poi la prima riga con `usage` del suo transcript in
`<progetti>/<sessione>/subagents/`.

## Cosa si è visto (#3246, 16/12)

- In due giorni la prima richiesta di tutti i ruoli è cresciuta senza che
  CLAUDE.md, i suoi import o le definizioni degli agenti cambiassero.
- Lo strumento Artifact pesava da solo 13 mila token; con le notifiche, le
  revisioni e le PR che nessun ruolo usa si arrivava a 16 mila. Un sotto-agente
  passava da 31.200 a 15.500 token.
- Una regola di deny senza argomento toglie lo strumento dalla prima richiesta,
  anche scritta a sessione avviata: vale per i sotto-agenti lanciati dopo, non
  per la sessione che l'ha scritta. Una regola con argomento
  (`Skill(nome)`) non accorcia l'elenco delle skill.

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

## Se è già tutto su main

Chiudi così e rilascia:

```bash
node scripts/routine-channel.mjs deliver status --status done --reason gia_risolto --fusione <sha> --notes "[cosa hai controllato]" --frase "[cosa trova adesso chi ha segnalato]"
```

Un doppione aggiunge `--doppione-di <numero>` e porta la fusione dell'originale: dev'essere la sua, e venire dopo l'ultima
riapertura di tutti e due. Se il server rifiuta, lavora la segnalazione e scrivi il motivo nel report; se rifiutando un
doppione nomina la fusione buona, riconsegna una volta con quella.

`payload.fusoRiaperto`, se c'è: il lavoro era già fuso (`fusione`) e l'ha riaperto la risposta a una `domanda`, che sta in
`payload.decisioni`. Se la risposta, parole comprese, non chiede più di quello che la fusione porta, chiudi con quella
fusione, che il server accetta anche se è la propria; se chiede altro, è quello il lavoro.

## Se è già tutto su main

Chiudi così e rilascia:

```bash
node scripts/routine-channel.mjs deliver status --status done --reason gia_risolto --fusione <sha> --notes "[cosa hai controllato]" --frase "[cosa trova adesso chi ha segnalato]"
```

Un doppione aggiunge `--doppione-di <numero>` e porta la fusione dell'originale: dev'essere la sua, e venire dopo l'ultima
riapertura di tutti e due. Se il server rifiuta, lavora la segnalazione e scrivi il motivo nel report; se rifiutando un
doppione nomina la fusione buona, riconsegna una volta con quella.

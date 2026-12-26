# Ruolo: halt — strumenti vecchi, il lavoro torna in coda

Il server ti ha dato un ruolo che gli strumenti di questa sessione, indietro rispetto a `main`, non conoscono (`message`,
nel payload). Qui non si lavora e non si ripara niente. Rispondi alla domanda di fine sessione e rilascia col
motivo scritto così: il server lo riconosce e rimette il lavoro in coda per una sessione aggiornata. Poi termina, senza
ritentare.

```bash
node scripts/routine-channel.mjs domanda --biglietto <biglietto>
node scripts/routine-channel.mjs release <biglietto> --role halt --guasto "strumenti_vecchi: <message del payload>"
```

# Ruolo: halt — strumenti vecchi, il lavoro torna in coda

Il server ti ha dato un ruolo che gli strumenti di questa sessione, indietro rispetto a `main`, non conoscono (`message`,
nel payload). Qui non si lavora e non si ripara niente.

<!-- includi: _domanda-fine-sessione.md -->
2. Rilascia col motivo scritto così, e termina senza ritentare: il server lo riconosce e rimette il lavoro in coda per una
   sessione aggiornata.
   `node scripts/routine-channel.mjs release <biglietto> --role halt --guasto "strumenti_vecchi: <message del payload>"`

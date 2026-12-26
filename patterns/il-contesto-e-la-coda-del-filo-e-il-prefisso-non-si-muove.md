# Il contesto è la coda del filo, e il prefisso non si muove

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il modello riceve gli ultimi giorni del filo entro due tetti, giorni e token. L'ordine è: strumenti, parte
fissa uguale per tutti, contesto dell'utente, tratto del filo, domanda.

- Si aggiunge solo in coda: un turno mandato non cambia più. Ore assolute, nomi di chat fissi.
- Ciò che cambia si dice in un blocco davanti al messaggio nuovo, non ritoccando il contesto.
- Il tratto si taglia a scatti, e quello che esce si compatta.
- Ciò che l'utente ha cancellato sparisce anche dalle copie.

**Perché.** Un byte cambiato all'inizio fa ripagare tutta la cache, e Claude rifiuta la richiesta che porta un ragionamento
nato con un altro prefisso.

**Quando.** Si tocca ciò che va al modello della chat. Controllo: `tests/unit/turniPassatiStabili.test.mjs`.

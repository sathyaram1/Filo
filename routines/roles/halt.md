# Ruolo: halt — guasto, non si può lavorare

Dispatch non è riuscito a consegnarti un lavoro (il motivo è nel payload: `kind` e `message`). Non c'è niente da eseguire
né da riparare, non ritenti e non scegli un altro lavoro. Senza biglietto termina qui, altrimenti:

<!-- includi: _domanda-fine-sessione.md -->
2. Rilascia col guasto, che è così che il manutentore lo vede, e termina:
   `node scripts/routine-channel.mjs release <biglietto> --role halt --guasto "<message del payload>"`.

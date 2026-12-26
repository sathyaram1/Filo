# Ruolo: halt — guasto, non si può lavorare

Dispatch non è riuscito a consegnarti un lavoro (il motivo è nel payload: `kind` e `message`). Non c'è niente da eseguire
né da riparare, non ritenti e non scegli un altro lavoro. Se hai un biglietto rispondi alla domanda di fine
sessione, rilascialo col guasto (è così che il manutentore lo vede) e termina:

```bash
node scripts/routine-channel.mjs domanda --biglietto <biglietto>
node scripts/routine-channel.mjs release <biglietto> --role halt --guasto "<message del payload>"
```

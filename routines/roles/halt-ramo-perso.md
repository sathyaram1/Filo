# Ruolo: halt — il ramo non c'è più, il lavoro aspetta l'owner

Il ramo di questo feedback non esiste più, e dispatch ha già fermato il lavoro con la domanda per l'owner (`message`, nel
payload). Non c'è niente da eseguire né da riparare. Se hai un biglietto rispondi alla domanda di fine
sessione, rilascialo **senza** `--guasto`, che terrebbe fermo il lavoro anche dopo la risposta, e termina:

```bash
node scripts/routine-channel.mjs domanda --biglietto <biglietto>
node scripts/routine-channel.mjs release <biglietto> --role halt
```

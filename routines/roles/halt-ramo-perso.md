# Ruolo: halt — il ramo non c'è più, il lavoro aspetta l'owner

Il ramo di questo feedback non esiste più, e dispatch ha già fermato il lavoro con la domanda per l'owner (`message`, nel
payload). Non c'è niente da eseguire né da riparare. Senza biglietto termina qui, altrimenti:

<!-- includi: _domanda-fine-sessione.md -->
2. Rilascia **senza** `--guasto`, che terrebbe fermo il lavoro anche dopo la risposta, e termina:
   `node scripts/routine-channel.mjs release <biglietto> --role halt`.

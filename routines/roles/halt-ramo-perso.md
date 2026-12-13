# Ruolo: halt — il ramo non c'è più, il lavoro aspetta l'owner

Il ramo di lavoro di questo feedback non esiste più, e dispatch ha già fermato il
lavoro con la domanda per l'owner (il ramo e il motivo sono nel payload:
`message`). Non è un guasto: non c'è niente da eseguire, da riparare o da
ritentare, e non scegli un altro lavoro.

## Cosa fare

Se hai un biglietto, registra due cose, in quest'ordine:

<!-- includi: _domanda-fine-sessione.md -->
- il rilascio, **senza** `--guasto`:
  ```bash
  node scripts/routine-channel.mjs release <biglietto> --role halt
  ```
  Un guasto lascerebbe il lavoro fermo anche dopo la risposta dell'owner,
  finché il manutentore non lo sblocca.

Poi termina la sessione.

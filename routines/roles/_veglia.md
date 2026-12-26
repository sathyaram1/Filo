**Se il gancio dice che il worker è ancora vivo** (Claude Code sposta da solo in sottofondo chi dura più di due minuti),
non rilasci il suo biglietto, non chiedi altri biglietti e non lanci altro: lo vegli, in primo piano.

```bash
node scripts/routine-channel.mjs veglia <biglietto>
```

- **5**: lavora ancora. Rilancia lo stesso comando, subito.
- **0**: ha rilasciato. Vai avanti come dopo «Worker finito».
- **3**: era fermo, morto, o un compito oltre il tetto di costo; il biglietto l'ha già rilasciato la veglia. Solo per il
  tetto di costo ferma il worker con TaskStop (ToolSearch «select:TaskStop»). Poi chiudi il giro, senza rilanciarlo.
- **altro**: ricontrolla il comando una volta, poi chiudi il giro.

Il passo dopo lo decide solo la veglia: la notifica di fine del worker non fa ripartire niente.

# La tastiera su schermo non prende il fuoco

[← Tutti i pattern](../PATTERNS.md)

La tastiera su schermo (#1982) scrive nel campo in cui l'utente stava scrivendo.
Se il clic su un tasto portasse il fuoco alla tastiera, il campo lo perderebbe e
il tasto dopo non saprebbe più dove andare.

- **Una finestra che non prende il fuoco.** È una finestra figlia per finestra
  madre, `focusable: false`, mostrata con `showInactive`: il clic arriva alla
  sua pagina ma il fuoco del sistema resta dov'era. La pagina non scrive niente
  e non fa nemmeno prendere il fuoco ai suoi bottoni (`mousedown` fermato).
- **I tasti li manda il main, per posto.** La pagina dice «riga r, tasto i»; il
  main ritrova il tasto nella disposizione, calcola Maiusc e Bloc Maiusc e
  manda gli eventi con `sendInputEvent` (src/shared/tastieraSchermo.js li
  descrive). Un evento già fatto dalla pagina non si accetta: la tastiera non
  deve poter mandare quello che un tasto non manda.
- **Dove va il tasto.** Alla vista di questa finestra che ha il fuoco, se è una
  in cui si scrive (shell, scheda, strato dei riquadri con l'Aiuto). La barra
  laterale, i menu e gli avvisi non contano: chi li ha appena usati scriveva
  altrove, e il tasto va alla scheda davanti con la stessa regola che le ridà
  la tastiera dopo la barra (`_tastieraAllaSchedaAttiva`).
- **Si sposta da sé.** Su Linux una finestra che non prende il fuoco non parla
  col gestore delle finestre: la testata «da trascinare» del sistema non la
  muoverebbe. La pagina manda i punti dello schermo, il main sposta e misura.
  Sentinella: tests/unit/linuxSupport.test.mjs.
- **Non si apre sopra il campo.** Senza una posa scelta dall'utente sta in
  basso al centro, ma se lì c'è il campo col cursore (la chat della home) gli
  va sopra. Una posa scelta dall'utente resta la sua.

Prove: tests/tastiera-schermo.spec.mjs (coi gesti veri del sistema dove ci
sono: è l'unico modo di vedere che il fuoco resta nel campo) e
tests/unit/tastieraSchermo.test.mjs.

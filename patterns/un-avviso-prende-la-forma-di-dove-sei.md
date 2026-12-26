# Un avviso prende la forma di dove sei

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni avviso passa da `NOTIFS.show`, e la forma la sceglie `SN_FORMA_AVVISO.forma()`. Con Filo non davanti è
una notifica del sistema; su una pagina sta nell'angolo in basso a destra; nella home, se la cosa ha già la sua carta, si
fa notare quella. `new Notification` si usa solo in `src/main/services/avvisoSistema.js`, che rifiuta l'incognito e le
copie.

**Perché.** Un avviso mandato da due strade arriva doppio, o dove l'utente non guarda.

**Quando.** Si aggiunge un avviso, dalla shell o dal main.

# Un tasto preso nasconde il rilascio che segue

[← Tutti i pattern](../PATTERNS.md)

Quando il main prende un tasto in `before-input-event` (`event.preventDefault()`), Chromium smette di consegnare a
QUELLA vista tutti i rilasci e i caratteri finché non arriva il tasto premuto dopo: nemmeno `before-input-event` li vede.
Per una scorciatoia secca non cambia niente; per un gesto che finisce al rilascio di un modificatore (Ctrl+Tab tenuto,
come Alt+Tab, #2376) il rilascio di Ctrl non arriva mai, e il gesto resta aperto.

- **Il rilascio si aspetta in un'altra vista.** Preso il Tab in una pagina, il main porta la tastiera sulla fila delle
  schede (`this.win.webContents.focus()`): il sistema consegna il rilascio alla vista che ha il fuoco, e lì nessun tasto
  è stato preso. I Tab seguenti, arrivati alla fila, passano senza `preventDefault` (la fila non ne fa niente, e Blink
  con Ctrl giù non sposta il fuoco); finito il gesto la tastiera torna alla scheda davanti
  (`_tastieraAllaSchedaAttiva({ ancheDallaShell: true })`). Codice: `_tastoCtrlTab` e `_passoRecenti` in
  `src/main/tabs.js`.
- **Ogni rilascio perso ha un'uscita.** Un tasto senza Ctrl, la finestra che perde il fuoco e Esc chiudono il gesto lo
  stesso: niente resta aperto sopra la pagina.
- **Nelle prove il rilascio va dove sta la tastiera.** `sendInputEvent` passa dalla stessa soppressione: uno spec che
  manda il rilascio alla vista che ha preso il tasto non lo vede arrivare. Lo si manda a
  `webContents.getFocusedWebContents()`, come farebbe il sistema (`tests/tab-ctrl-tab.spec.mjs`).

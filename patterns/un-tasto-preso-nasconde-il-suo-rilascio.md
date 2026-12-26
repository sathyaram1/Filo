# Un tasto preso nasconde il rilascio che segue

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un gesto che finisce col rilascio di un modificatore, come Ctrl+Tab tenuto, aspetta il rilascio in un'altra
vista: preso il tasto, il main porta la tastiera sulla fila delle schede. Il gesto si chiude anche con un tasto senza
Ctrl, con Esc e quando la finestra perde il fuoco.

**Perché.** Dopo un `preventDefault()` in `before-input-event`, Chromium non consegna più rilasci a quella vista fino al
tasto premuto dopo, e il gesto resta aperto.

**Quando.** Si aggiunge una scorciatoia da tenere premuta. Nelle prove il rilascio si manda a
`webContents.getFocusedWebContents()`.

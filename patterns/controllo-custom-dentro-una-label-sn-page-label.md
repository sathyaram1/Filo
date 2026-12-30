# Controllo custom dentro una `<label>`: `.sn-page label` te lo appiattisce

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un controllo costruito dentro una `<label>` si stila con `.sn-page label.<classe>`, e lì si rimettono
`display`, `margin` e colore. Anche il pezzo interno ha un `display` esplicito.

**Perché.** `pages.css` dà a ogni `.sn-page label` un `display: block` che batte una classe sola: larghezza e altezza dei
figli smettono di valere e resta a schermo mezzo controllo.

**Quando.** Un interruttore o una scelta disegnata da noi sta in una `<label>` di una pagina `filo://`.

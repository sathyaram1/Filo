# Menu contestuale proprio nelle pagine filo://: `preventDefault` e il menu di Filo si fa da parte

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un elemento di una pagina `filo://` con un menu suo chiama `preventDefault()` sul `contextmenu`;
`stopPropagation` non serve. Chi vuole aggiungere voci al menu di Filo le dà a `SN_VOCI_PAGINA`. Il menu si apre anche
con Maiusc+F10 e col tasto Menu. Se si chiude allo scorrimento, chiede prima a `SN_MENU.fotoDelloScorrimento` se
qualcosa si è mosso davvero.

**Perché.** Sulle pagine interne il menu generale ascolta dopo quelli degli elementi, e cede solo a un evento annullato.

**Quando.** Si aggiunge un menu del tasto destro a una pagina di Filo.

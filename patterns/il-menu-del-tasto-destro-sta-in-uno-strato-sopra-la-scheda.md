# Il menu del tasto destro sta in uno strato sopra la scheda

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il menu si disegna in una vista di Filo sopra la scheda (`filo://menu/`), sui siti e sulle pagine di Filo.
Nel documento non entra niente, nemmeno se lo strato non risponde.

- Il content script manda le voci come dati (`src/shared/menuDescritto.js`); la scelta torna come numero.
- Su un sito si apre solo dopo un tasto destro visto dal main, nel punto del `context-menu`; una pagina di Filo può
  aprirlo da sé (un clic su «Altro»). Una voce vale solo dopo un gesto vero sullo strato.
- Appunti e cronologia li legge il main dopo il clic; al campo arriva solo il testo scelto.

**Perché.** Un menu nella pagina il sito lo legge e lo preme: un «Incolla» travestito consegna la password copiata.

**Quando.** Si aggiunge una voce o si tocca l'apertura del menu.

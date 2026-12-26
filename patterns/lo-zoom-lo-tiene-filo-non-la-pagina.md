# Lo zoom lo tiene Filo, non la pagina

[← Tutti i pattern](../PATTERNS.md)

**Regola.** I tasti dello zoom e la rotella premuta li prende il main prima del documento (`src/main/tabs/tabZoom.js`) e
li passa al frame principale. Ctrl+rotella e pizzico vanno prima al sito, come in Chrome: zooma Filo solo se nessuno li
ha annullati. Un riquadro incorporato non zooma, gira il gesto al main. La memoria per sito è di Filo
(`zoomPerSito.js`), non di Chromium.

**Perché.** Un sito che annulla gli eventi toglierebbe lo zoom all'utente; una mappa invece ha diritto alla sua rotella.

**Quando.** Si tocca lo zoom o un gesto di rotella, dita o tasto centrale.

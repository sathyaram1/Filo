# Un avviso su una pagina non sta dentro la pagina

[← Tutti i pattern](../PATTERNS.md)

**Regola.** L'avviso che protegge l'utente da un sito si disegna in una vista che copre tutta la scheda
(`src/main/avvisoSito.js`).

- Lo stato sta nel main, per scheda. Il content script manda solo indizi, e le scelte le valida il main.
- La tastiera passa all'avviso. «Continua» si arma dopo un secondo: l'Invio in corso non era per lui.
- Un `blob:` si giudica dalla pagina che l'ha creato, una finestrella dall'origine del suo documento.
- Il nome mostrato è l'host del frame, mai il titolo.
- L'avviso dello schermo pieno (`avvisoSchermoPieno.js`) è il contrario: copre solo sé stesso e non tiene la tastiera,
  perché l'Esc deve arrivare alla scheda.

**Perché.** Nel documento lo script del sito sente i tasti, copre l'avviso o lo cancella.

**Quando.** Si tocca l'avviso del sito pericoloso o quello dello schermo pieno.

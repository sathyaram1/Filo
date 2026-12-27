# Una pagina dei più recenti non è «tutto»

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Chi vuole tutte le righe le legge tutte, con un cursore sul nome del documento (`listAll()` e
`listAllPublic()` in `src/shared/feedback.js`). Alzare il tetto non basta. Se il freno sulle pagine scatta, la risposta
porta `complete: false`. Cambiando ordinamento si ricontrolla chi dava per scontato quello di prima.

**Perché.** «I primi 500 per data» risponde solo a «cosa è arrivato per ultimo»: ogni altra domanda sbaglia sulla coda, in
silenzio.

**Quando.** Su una lista caricata con un limite si cerca una riga, si conta o si decide cosa manca. La prova costruisce più
righe del tetto.

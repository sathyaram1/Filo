# La home è la coda del filo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il centro della home mostra la coda della linea del tempo: gli scambi di tutte le schede, i cambi, le pagine
visitate raggruppate, i giorni. Aprire una scheda non apre e non chiude una chat, e non chiama il modello.

- Filo scrive per primo solo quando è successo qualcosa (`src/main/services/filoParla.js`).
- Una conferma ha un nome e vale una volta sola, anche se è a schermo in più home; dopo il sì il modello continua.
- Chiudere la home non chiude il lavoro: il turno in corso, l'azione confermata e il comando scritto con «/» li prende la
  home davanti che mostra quella conversazione (`turniVivi.js`, `confermeDate.js`, `comandiAMano.js`). Se non c'è,
  l'esito lo scrive il main nella conversazione.
- Una conversazione cancellata se ne va intera.

**Perché.** Un messaggio a ogni scheda costava una chiamata ogni volta e spezzava la conversazione.

**Quando.** Si tocca il centro della home o ciò che Filo dice da sé.

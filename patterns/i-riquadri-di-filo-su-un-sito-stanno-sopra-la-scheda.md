# I riquadri di Filo su un sito stanno sopra la scheda

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Risposte, Modifica, feedback e Aiuto aperti su un sito si disegnano nello strato dei riquadri
(`src/main/stratoDeiRiquadri.js`), una vista sopra la scheda. Nel documento stanno solo sulle pagine `filo://`, o se lo
strato non si può fare: meglio lì che spariti.

- Lo strato ha gli stessi poteri del content script della pagina sotto, non uno in più.
- Fuori dai riquadri clic, rotella e trascinamenti tornano alla pagina, solo se veri.
- Quello che tocca la pagina lo fa il suo frame principale (`src/content/aiutoPagina.js`).
- Nasce al primo gesto vero, così il riquadro non fa aspettare, e se ne va con la pagina.
- Chiuso dal main non riceve `pagehide`: ciò che non si deve perdere si salva in `onAddio` (`riquadri-preload.js`).

**Perché.** Anche in uno shadow root chiuso il sito legge ciò che l'utente scrive o seleziona.

**Quando.** Si aggiunge un riquadro che compare sui siti.

# Riquadri incorporati (iframe): Filo gira anche lì, ma un riquadro non è la pagina

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ciò che riguarda l'elemento cliccato funziona anche nel riquadro. Ciò che riguarda la pagina (colore, avvisi,
azioni globali) lo fa solo il frame principale, ma un'azione sul testo deve entrare nei riquadri.

- I frame si coordinano passando dal main.
- Nel riquadro non si carica niente prima di un'interazione vera, tranne il modulo che rifiuta i cookie.
- Un riquadro della stessa origine non si tocca prima del suo `load`: perderebbe il preload.
- Nelle pagine `filo://` i preload non girano mai nei riquadri.

**Perché.** Senza, dentro un video o un commento incorporato il tasto destro non risponde.

**Quando.** Si tocca un content script o un'azione sulla pagina.

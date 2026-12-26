# Un riquadro che si riempie dopo si ancora dal lato che non si muove

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il lato, sopra o sotto il punto, si sceglie una volta sull'altezza massima che il riquadro potrà avere, e non
cambia più. Il tetto d'altezza si stringe allo spazio di quel lato e il corpo scorre. Il punto si riporta dentro la
finestra a ogni misura, non solo all'apertura. Un `ResizeObserver` e il `resize` della finestra rifanno la posa finché è
aperto.

**Perché.** Misurato vuoto, il riquadro cresce e il fondo esce dallo schermo, proprio dove stanno i bottoni e la riga per
scrivere.

**Quando.** Un menu, un popup o una tendina riceve contenuto dopo l'apertura.

# In una lista le frecce cambiano l'elemento visto

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Freccia su e Freccia giù passano all'elemento prima e dopo e lo mostrano come farebbe il clic. L'ordine è
quello a schermo adesso: i gruppi chiusi si saltano, e una lista cambiata si rilegge. La riga scelta prende il fuoco e
viene in vista senza saltare. In un campo di testo o in un menu aperto le frecce restano a lui.

**Perché.** Chi scorre con la tastiera vuole vedere la cosa successiva, non spostare il riquadro di qualche pixel
(principio dell'owner).

**Quando.** Si costruisce una lista che apre o mostra un elemento.

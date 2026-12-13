# In una lista le frecce cambiano l'elemento visto

[← Tutti i pattern](../PATTERNS.md)

L'owner l'ha detto come principio di Filo intero (#1603): in una lista, Freccia
su e Freccia giù passano all'elemento prima e dopo e lo mostrano come farebbe
il clic. Chi scorre un mazzo, una cronologia o dei risultati con la tastiera
vuole vedere la cosa successiva, non far scorrere il riquadro di qualche pixel.

**La regola.**

- Le frecce valgono con il fuoco nella lista o con un suo elemento selezionato
  o in anteprima; dentro un campo di testo o un menu aperto restano a lui.
- L'ordine è quello che si vede adesso: le righe dei gruppi chiusi si saltano,
  e una lista che cambia sotto (una riga aggiunta o tolta) si rilegge, non si
  usa la fotografia presa al primo clic. Se l'elemento mostrato è uscito dalla
  lista, si prosegue dal suo posto di prima.
- La riga scelta prende il fuoco e viene in vista senza saltare (`block:
  'nearest'`); al bordo della lista le frecce non fanno niente, senza ricominciare
  dall'altra parte.
- Invio, Spazio ed Esc restano quelli che la lista aveva già.

**Dove vale oggi.** Solo nella lista del mazzo (`src/pages/decks/decks.js`,
`nextDeckRow` e il gestore dei tasti di `wireDetailPanel`), prova in
`tests/decks-lista-scroll-frecce.spec.mjs`. Le altre liste lo prendono quando
qualcuno ci lavora: è una proposta di regola, non un obbligo già verificato
altrove.

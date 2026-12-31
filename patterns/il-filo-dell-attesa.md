# Il filo dell'attesa: un nodo è un pensiero e le azioni che ne sono nate

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Mentre Filo lavora la chat mostra un filo che si muove e si annoda (`src/pages/dashboard/filo-attesa.js`),
senza scritte di stato.

- Un nodo sono il pensiero e le azioni chieste insieme. Il titolo si calcola dalla tabella `TITOLI`: un tipo d'azione
  nuovo ci va aggiunto.
- Il blocco è uno per messaggio, con passi veri e mai frasi inventate, e a lavoro finito si avvolge.
- Il disegno non mente: un'azione fallita o in attesa di conferma si vede tale.
- Il quadrato ferma subito.

**Perché.** Una riga di ragionamento che cresce a strappi si legge male e nasconde le azioni.

**Quando.** Si aggiunge uno strumento alla chat, o una chat che fa aspettare (i Mazzi usano lo stesso blocco).

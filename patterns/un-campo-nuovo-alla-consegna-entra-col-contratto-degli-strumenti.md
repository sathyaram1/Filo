# Un campo nuovo alla consegna entra col contratto degli strumenti

[← Tutti i pattern](../PATTERNS.md)

Un worker lavora con una copia degli strumenti fissata quando la sua sessione è
partita, anche ore prima. Il server invece cambia a ogni pubblicazione. Il 6
dicembre il lato server di #2505 ha cominciato a rifiutare ogni messa in
revisione senza `--consegna` più di un'ora prima che il canale capace di
mandarla arrivasse su main: un worker partito prima (#2903) non poteva
consegnare e ha dichiarato un guasto, fermo ad aspettare il manutentore (#2905).

## La regola

- Ogni campo che il canale attacca da sé alla consegna sta in
  `CAMPI_DEGLI_STRUMENTI` di `src/shared/consegna.js`, con la versione del
  contratto da cui lo manda. Un campo nuovo alza `CONTRATTO` di uno e prende
  quel numero.
- Il canale dichiara il suo `CONTRATTO` in ogni consegna (`data.contratto`),
  leggendolo dalla sua copia, non dal ramo.
- Il server chiede un campo che manca con `campoMancante` (in
  `functions/src/routine/consegna.js`): `null` se la copia di main che ha
  incorporato al deploy non lo conosce ancora, `strumenti_vecchi` se chi
  consegna dichiara un contratto di prima, `consegna_incompleta` altrimenti.
  Il primo caso lega i due lati: finché l'app non è su main, il server non
  pretende il campo.
- Il no per strumenti vecchi segna il biglietto. Il rilascio di quel biglietto,
  con qualunque guasto o senza, rimette il lavoro in coda dal ramo senza fermo
  (lo stesso cammino delle sessioni vecchie di #1796, col suo tetto di tre di
  fila), e la sessione non prende altri biglietti.

Prove: `tests/unit/contrattoStrumenti.test.mjs` qui,
`functions/test/strumenti-vecchi-consegna-2905.test.js` nel server.

# Un campo nuovo alla consegna entra col contratto degli strumenti

[← Tutti i pattern](../PATTERNS.md)

- Un campo che il canale attacca da sé sta in `CAMPI_DEGLI_STRUMENTI` di `src/shared/consegna.js`: alza `CONTRATTO` di
  uno e prende quel numero.
- Il canale dichiara il suo `CONTRATTO` nella consegna, tranne nella perizia, che rifiuta ogni campo in più.
- Il server chiede un campo che manca con `campoMancante`: tace se la copia di main che ha incorporato non lo conosce,
  `strumenti_vecchi` a chi dichiara un contratto di prima, `consegna_incompleta` agli altri.
- Dopo `strumenti_vecchi` il rilascio, con qualunque guasto, rimette il lavoro in coda dal ramo.

**Perché**: una sessione tiene gli strumenti con cui è partita, e il server che pretendeva un campo prima di main ha
fermato un lavoro in un guasto (#2905).

**Quando**: ogni volta che la consegna acquista un campo o un requisito.

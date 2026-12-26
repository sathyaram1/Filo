# Un interruttore che promette una garanzia non ha ripieghi silenziosi

[← Tutti i pattern](../PATTERNS.md)

**Regola.** «Solo pesi aperti», e ogni interruttore che promette «questo non succederà», vale su ogni cammino che chiama
davvero, pulsanti «Prova» compresi.

- Sostituisce con un equivalente che sa fare quel mestiere, invece di spegnere mezza app.
- Ciò che non si sa classificare è vietato.
- I tentativi vietati si tolgono dalla catena prima di partire (`applyOpenWeightsPolicy`).
- L'effetto si dichiara prima di accenderlo, e dopo si controlla chi ha servito la risposta.

**Perché.** Una garanzia che cede quando qualcosa va male non è una garanzia.

**Quando.** Si aggiunge un interruttore così, o un cammino nuovo che chiama un modello.

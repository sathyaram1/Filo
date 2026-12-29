# Il ricordo si stacca dal rumore, non supera una soglia fissa

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un ricordo automatico entra solo con un sì della corsia veloce, ed è uno solo.

- Soglia 0,7: cercano 55 messaggi su 310 (121 a 0,3), e passano 18 domande su 22 che vogliono un ricordo (20 a 0,3).
- Corsia spenta, caduta o muta: nessun ricordo, il modello cerca da sé.
- La ricerca parte con la corsia (vettore 423 ms, corsia 368); con un no si butta.
- I vettori vecchi nascono in sottofondo: nessuna domanda li aspetta.
- Oltre 500 caratteri resta la sola domanda sui ricordi.
- Il vettore della bozza vale solo a testo identico: senza l'ultima parola, stessi ricordi 37 volte su 54.

**Perché.** Di 16 ricordi giudicati alla cieca ne serviva 1. Con la domanda prima, quelli inutili passano da 11 su 22 a 0.

**Quando.** Si toccano ricordi, soglie o modello di decisione: si rimisura con `scripts/banco-corsia.mjs`.

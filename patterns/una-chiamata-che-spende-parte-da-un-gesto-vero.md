# Una chiamata che spende parte da un gesto vero

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Una chiamata a pagamento che parte da sola chiede prima a `SN_GESTO`. Un gesto è un input fisico recente
(tasto, mouse, dito, incolla) e paga una chiamata sola, di quel tipo, sulla cosa toccata.

- `isTrusted` non basta: `selectionchange`, `input` da `execCommand` e `focus` li causa anche uno script.
- Con la scheda nascosta la chiamata si rimanda.
- Il main ha un tetto per scheda (`src/main/services/tettoAutomatiche.js`), e i passi che il modello fa da solo hanno un
  tetto di fila.

**Perché.** Uno script che cambiava la selezione di continuo finiva i crediti del mese in un'ora.

**Quando.** Una funzione chiama un modello senza che l'utente l'abbia chiesto.

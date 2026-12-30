# Si copia tutto, e la forma la sceglie chi incolla

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Copiare mette negli appunti tutte le forme insieme (testo semplice, formattato, pixel); la forma la sceglie
l'incolla guardando il campo.

- Si scrive con `copiaUnica.js`, nelle pagine con `SN_ACTIONS`: un `navigator.clipboard.writeText` ne porta una sola.
- L'HTML che entra passa da `SN_FORME.pulisci`, anche quello scritto da Filo.
- Una casella che accetta immagini chiede a `SN_FORME.immaginiIncollate` cosa allegare: le celle di un foglio portano
  anche la loro foto, e lì vince il testo.
- Alla pagina arriva solo la forma che incolla: le altre e la cronologia un sito non le vede.
- Di chi è una copia si decide quando si lascia la scheda o la finestra, non quando la si vede: un'incognito appena
  chiusa finirebbe sul disco (`guardiaAppunti.js`).
- Rimettere una voce passa dalla voce (`RIMETTI_APPUNTO`), non dal suo testo.

**Perché.** Copiando non si sa ancora dove si incollerà.

**Quando.** Si aggiunge un «copia», un incolla o un campo che riceve appunti.

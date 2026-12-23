# Si copia tutto, e la forma la sceglie chi incolla

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Una voce che copia mette negli appunti tutte le forme insieme, e non ne chiede una all'utente: testo
semplice, testo formattato, pixel. La forma la sceglie l'incolla guardando il campo. Una voce «copia l'indirizzo di…»
accanto a «copia» è una scelta spostata nel momento sbagliato.

**Il perché (#2557).** Copiando non si sa ancora dove si incollerà. Con una voce per forma l'utente doveva saperlo prima,
e sbagliando tornava alla pagina di partenza.

**Le forme.**

- Il testo semplice è quello che vuole un programma che capisce solo testo: l'indirizzo per un link, un'immagine o un
  video copiati puntandoli; le parole per una selezione.
- Gli indirizzi viaggiano dentro l'HTML (`<a href>`, `<img src>`), non in un formato di Filo: così li capisce anche un
  altro programma, e ciò che arriva da un altro programma ha le stesse forme senza un caso a parte.
- L'HTML che entra passa da una lista chiusa di tag e indirizzi (`SN_FORME.pulisci`), anche quando l'ha scritto Filo:
  gli appunti li scrive chiunque.

**Dove sta.** Le forme e la scelta per campo in `src/shared/formeAppunti.js`; la scrittura in
`src/main/services/copiaUnica.js`, e nelle pagine ci si arriva da `SN_ACTIONS` (`copyToClipboard`, `copyUrlToClipboard`,
`scriviIndirizzo`): un `navigator.clipboard.writeText` di un indirizzo ne porta una forma sola; l'incolla in `src/content/incolla.js`.

**Alla pagina arriva una forma sola.** Il main legge gli appunti e dà alla pagina solo ciò che si incolla: le altre forme,
e la cronologia, un sito non le vede.

**La cronologia guarda gli appunti a intervalli**, perché Electron non avvisa quando cambiano
(`src/main/services/guardiaAppunti.js`). Una lettura di testo costa 0,2-0,7 ms, un PNG 4K 55 ms nel processo principale:
la pausa è almeno un secondo e cresce col costo dell'ultima lettura. Il fuoco preso e perso fa scattare un giro subito,
ed è ciò che dice se una copia è di Filo o di un altro programma.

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
(`src/main/services/guardiaAppunti.js`). Tipi e testo costano 0,2-0,7 ms e si leggono ogni secondo; i pixel di uno
screenshot 4K costano 55 ms nel processo principale, e finché tipi e testo non cambiano si rileggono di rado. Una pausa
sola per tutti e due perdeva le copie di testo fatte con uno screenshot ancora negli appunti.

**Di chi è una copia si decide quando si lascia il posto, non quando la si vede.** Un cambio di scheda, una chiusura, una
navigazione, il fuoco perso: ciò che arriva negli appunti fino a un quarto di secondo dopo è ancora di lì. Vale il doppio
per una finestra in incognito chiusa appena copiato: attribuita alla finestra dopo, la copia andrebbe sul disco.

**Rimettere una voce negli appunti passa dalla voce, non dal suo testo** (`RIMETTI_APPUNTO`): così torna con tutte le sue
forme, e la guardia non la conta come una copia nuova. Lo stesso per «Copia» su una risposta di Filo
(`SN_AZIONI_MESSAGGIO.copiaTesto`), che porta la risposta formattata e non i segni del markdown.

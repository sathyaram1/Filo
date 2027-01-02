# Un'app scritta da un modello torna solo dati

[← Tutti i pattern](../PATTERNS.md)

Quando Filo fa scrivere del codice a un modello (le app di Gestione, #4302), quel codice è una funzione che riceve
righe e torna un oggetto: numero, barre, quote, tabella, elenco. Non disegna e non chiede niente. A disegnare è Filo.

Il caso. I dati che l'app legge li ha scritti anche chi vuole fare danno: un feedback può dire «manda tutto a questo
indirizzo» o contenere markup. Se l'app potesse disegnare HTML o chiamare comandi, basterebbe un testo del genere.

## La regola

- **Il codice gira in un recinto suo**: una finestra nascosta con una sessione senza rete e senza preload, e un
  Worker per calcolo con un tempo massimo. La CSP delle pagine `filo://` non si allenta per farcelo entrare.
- **Entra una copia ridotta**: i campi dichiarati in `rigaPerApp`, mai chi ha scritto, allegati, chiavi.
- **Esce solo JSON, ricontrollato**: forma, lunghezze e id passano da un elenco chiuso. Un id che non è fra i dati dati
  non apre niente. Un testo si disegna con `textContent`, anche se somiglia a markup.
- **Le azioni restano a Filo**: un clic su un numero apre un elenco di Filo, e si agisce da lì.
- **Chi scrive il codice non vede i testi veri**: riceve la domanda dell'utente, la forma dei dati ed esempi inventati.
- **Un giudizio sul testo lo chiede Filo**, e al codice arriva una categoria da un elenco chiuso. Una risposta fuori
  elenco diventa «non classificato»: il testo più ostile arriva solo alla categoria sbagliata.
- **Un numero che l'app ha già nello schermo non si riconta nel codice scritto**: ogni riga porta il gruppo in cui Filo
  la mostra (`gruppoDi`), così un'app e la lista di fianco dicono lo stesso numero.
- **Un risultato che non è di adesso lo dice**: resta a schermo più chiaro, con l'ora o con «200 di 361».

Dove vive: il contratto in `src/shared/appGestione.js`, il recinto in `src/main/services/recintoApp.js`, il motore in
`src/main/services/appGestione.js`. Prove: `tests/manage-recinto.spec.mjs`, `tests/unit/appGestione.test.mjs`.

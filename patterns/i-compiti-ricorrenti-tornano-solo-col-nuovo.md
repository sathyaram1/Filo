# I compiti ricorrenti tornano solo col nuovo

[← Tutti i pattern](../PATTERNS.md)

Un compito (#3452) è un argomento della riflessione scritto a parole dall'utente:
gira dopo gli altri, nei giorni della sua cadenza, con un tetto di spesa suo.

- **Il modello sceglie, il codice garantisce.** Una novità vale solo con una fonte
  letta in quel giro. Un giro senza novità non lascia righe. Quello che di giorno
  chiederebbe conferma non si fa.
- **Se è nuova lo dice il modello**, che ha il già detto numerato: `aggiorna` porta il
  numero di quella cambiata, `cambiato` cosa. Il codice ferma la copia esatta e avvisa
  una volta che di quella pagina si era già parlato: una pagina può avere tre novità.
- **Il bonus ha due fasi.** La ricerca sa solo comune e regione; il confronto ha il
  profilo ma non il web, così una pagina non può farlo uscire. «Ti spetta» lo calcola
  il codice, da tutti i requisiti, e non oltre la scadenza, letta in qualunque forma il
  modello la scriva. Una proroga prende il posto della scheda di prima. Un giudizio vale
  finché il dato che lo prova è lo stesso: a un dato cambiato si rifà subito il
  confronto, senza ricerca; se non riesce riprova, poi lo dice con «Confronta adesso».
  Un escluso dice quale requisito e quale dato.
- **Il profilo esce da un cancello solo**: `profiloBonus.js` cifrato, la pagina
  Ricorrenti, le chiamate `riservata` (ritenzione zero, senza ripiego). Un dato nuovo
  che ne deriva sta in quel file, e nella pagina sotto `data-riservato`, che le foto
  coprono: tutto l'elenco dei bonus, perché anche l'ente dice dove vive. Chi scrive un
  compito a parole manda al cerca bonus chi chiede bonus. Nel filo, nei contatori e in
  chat solo quanti sono. L'errore di una chiamata `riservata` porta solo il numero: il
  testo di un rifiuto può ripetere la richiesta.
- **Un file che c'è e non si legge non è vuoto**: non si riscrive, il giro non parte e
  la pagina lo dice. Lo toglie solo «Cancella i miei dati».
- **Niente promesse che non partono.** Prossima corsa e «riparte da solo» solo con la
  riflessione accesa; dalla chat si chiede un sì solo per ciò che riuscirebbe e
  cambierebbe qualcosa.

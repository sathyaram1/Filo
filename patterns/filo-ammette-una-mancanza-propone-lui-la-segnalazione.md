# Filo ammette una mancanza → propone lui la segnalazione, non la chiede

[← Tutti i pattern](../PATTERNS.md)

Quando l'agente risponde "non lo so fare / non ho accesso a quel dato", il buco
non deve morire lì: nella **stessa risposta** compare una segnalazione **già
scritta**, e il popup di conferma si apre **da solo** con il testo per intero
(azione `INVIA_FEEDBACK`, livello 2 → niente parte senza l'OK dell'utente).

- **Deterministico, non affidato al prompt**: il prompt lo chiede al modello, ma
  l'invariante è garantito nel main (`maybeProposeFeedbackAction` in
  `src/main/services/osservazioniPerModello.js`) analizzando la risposta con
  `SN_AUTO_FEEDBACK.analyzeReply` + `composeProposal`.
- **Solo su una richiesta** (#2348): se il messaggio dell'utente riflette o
  discute senza chiedere di fare o sapere qualcosa, niente proposta e niente
  invio. Una voce del manifesto non è mai «non disponibile», e una voce che ha
  uno strumento della chat (mappa `STRUMENTO` del manifesto) non è mai «non sa
  azionare»: lì doveva usarlo il modello. La proposta nomina la funzione.
- **Domanda, cortesia, lamentela** (#1830.1): «c'è una scorciatoia per…?» chiede
  istruzioni e le riceve, senza proposta. «Fallo, se è possibile» è una
  richiesta. «Lo zoom non funziona mai» è una lamentela, e la proposta nasce
  anche se la funzione ha il suo strumento. «È possibile che … non …?» può
  essere un desiderio («che la barra non si veda?»): decidono il verbo, il
  «mai» e una risposta che comincia con «Sì». A «non funziona sui PDF?» una
  risposta che dice «funziona» toglie il guasto. La funzione si nomina solo dalle
  parole dell'utente, mai dalla risposta; incerta, parte la sua frase e basta.
- **Di Filo o di altri** (#1830.4, `src/shared/lamentele.js`): ogni parola del
  soggetto e dei posti nominati dev'essere di Filo. «La ricerca su amazon» e «il
  timer del forno» sono di altri; una parola che esiste ovunque («schermo»,
  «finestra») da sola non nomina niente. Chi lavora sulle pagine lo fa in ogni
  sito: «lo zoom su amazon» è di Filo. Nel dubbio nessuna proposta. Una
  funzione che la gente chiama con un nome diverso dal titolo («la barra degli
  indirizzi», «la modalità scura») va in `NOMI_COMUNI`; la descrizione di una
  voce non conta, parla con parole di tutti.
- **Una foto indicata due volte** parte una volta solo se è di certo la stessa:
  stessi byte, o un formato ridisegnato con le misure che tornano su una sola
  delle immagini che per ordine possono venire da quel file. Nel dubbio partono
  tutte e due.
- **Se era una richiesta lo dice il modello** (#2371.1): davanti a una mancanza
  chiude con `[[chiesto]]` o `[[discusso]]` (nascosti come `[[rifiuto]]`,
  `src/shared/rifiutoModello.js`), e il segno vince. Le regole sulle parole
  restano per quando non lo scrive o si contraddice: una domanda conta solo se
  chiede un dato, una richiesta senza verbo solo se nomina una funzione del
  manifesto. Costa circa 140 token nella parte in cache, nessuna chiamata in più.
- **L'assistente la vede** (#2371): nel registro la proposta e l'invio
  automatico portano l'autore «segnalazione automatica», il clic di conferma
  l'autore «utente»; il testo arriva intero al turno dopo.
- **L'anonima una volta sola** per voce e per versione di Filo, con un conto su
  disco (`src/main/services/autoFeedbackInviati.js`).
- **Due canali distinti, mai insieme**: la segnalazione **proposta** cita le
  parole dell'utente (le legge prima di autorizzarla, ed è ciò che la rende
  utile); quella **anonima automatica** resta generica come prima. Se in un turno
  compare la proposta, l'anonima non parte: una sola segnalazione per lo stesso
  buco.
- **Non insistere**: una proposta per conversazione, e nessuna sui turni di
  prosecuzione automatica (il "messaggio utente" lì è un nudge interno, non una
  richiesta: il client li marca `internal: true`).

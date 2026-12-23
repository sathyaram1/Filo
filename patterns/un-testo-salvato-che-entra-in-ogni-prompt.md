# Un testo salvato che entra in ogni prompt

[← Tutti i pattern](../PATTERNS.md)

Una frase che un modello può salvare e che poi rientra in ogni conversazione
trasforma un inganno di un turno in un comando permanente. Nel #592 era lo stile
dell'agente: testo libero, nessun tetto, impostabile dal modello senza chiedere,
e accodato in fondo al messaggio di sistema come istruzione «richiesta
dall'utente», cioè dopo le regole che dicono cosa non è un ordine. Bastava che
una pagina convincesse il modello a «salvarlo come preferenza».

Le sorelle dello stile sono le lezioni che Filo si fissa (SALVA_LEZIONE) e i
moduli di memoria in cui finiscono (profilo, preferenze apprese): stessa
portata, stesse regole.

Valgono insieme queste regole:

- **Se lo propone il modello, l'utente conferma il testo esatto.** Livello 2, e
  il popup mostra il testo per intero, non «stile aggiornato». Si mostra e si
  salva quello che si legge (`testoLeggibile`): via ogni carattere che non si
  disegna (i «tag» Unicode il modello li legge come lettere) e le righe vuote
  in fila, che spingerebbero il resto oltre il bordo del popup. Vuota è la riga
  in cui niente si disegna, non quella senza caratteri: una riga di soli spazi a
  larghezza zero o giuntori a schermo è bianca. Anche toglierlo passa dal popup:
  si perde il testo dell'utente.
- **Il testo proposto sta in un riquadro suo, non fra virgolette.** Fra
  virgolette il modello le chiudeva da sé e continuava con un finto avviso di
  Filo (#592.7); cambiarle non basta, perché restano quelle che si somigliano.
  La descrizione del popup è a pezzi: stringhe per le parole di Filo e
  `{ citazione }` / `{ elenco }` per il testo del modello o salvato, che il
  popup disegna su un foglietto tinto d'accento. Vale per ogni popup che mostra
  un testo non di Filo, da costo 1 in su perché un livello prudente chiede anche
  lì (feedback a suo nome, righe da dimenticare, comando, link, ricerca, sveglie,
  timer, documento, la ricerca fra i documenti dell'Aiuto, titoli di chat e
  mazzi). Un elenco di casi non regge: al giro 4 ne mancavano dieci (cartella
  della ricerca, titolo di una finestra, nomi di reti e file, la frase del
  cambio da annullare). La sentinella non nomina più i campi: ogni campo che
  `describe` legge diventa testo del modello, e un campo che è davvero parola
  di Filo (una bandiera, un numero del main) si dichiara lì. Fuori dal registro
  vale lo stesso per i popup che mostrano un nome scelto da altri (un file
  scaricato, un backup da importare, una conversazione, una categoria): `parti`
  anche lì; e per i pannelli dove si decide senza popup (la richiesta del
  modello sopra «Elimina definitivamente» dell'archivio), un elemento suo; anche
  la barra dei permessi di un sito, col nome di un file o di una cartella.
  **Un valore che passa i controlli resta del modello** (#592.21): un id di
  OpenRouter che il listino non conosce, un font, un nome di file accettano
  virgolette, a capo e frasi. Nel riquadro anche loro, e la frase di Filo
  intorno (la riga del costo) non li ripete: dice «questo modello» o il posto
  nella catena. Fra le parole di Filo resta solo un formato che non sa dire
  frasi (un colore) o un nome che ha solo le lettere del sito. La sentinella
  prova ogni preferenza coi suoi esempi e la frase finta in coda. Il segno del riquadro non può dipendere da un colore che cambia chi
  scrive il testo: l'accento il modello lo cambia senza chiedere nello stesso
  turno. Per questo il filo a sinistra è per metà colore del testo: chi lo
  spegne spegne anche le parole. Su un sito la pagina riscriveva le variabili,
  il filtro e i caratteri del popup: lì il popup sta sopra la scheda (vedi
  [la conferma su un sito](una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md)),
  e le parti gli arrivano dal canale come dati, ripulite di nuovo dal main.
  **Fuori dal popup la domanda resta a pezzi** (#592.25): il bottone che la
  riapre, la riga del diario, la voce d'archivio e la chat riaperta prendono la
  prima riga da `SN_ESITO.rigaDellaDomanda`, che tiene il riquadro; la riga
  piatta serve al modello. Così l'avviso del sito pericoloso (le parti del
  messaggio, col nome del file) e la domanda alla chiusura di una finestra in
  incognito. Il segno ha una copia per documento (popup, home, cornice,
  avviso): `tests/unit/segnoTestoAltrui.test.mjs` le tiene uguali e vuole ogni
  copia nuova nel suo elenco.
- **Si conferma quello che si è visto.** La pulizia dei caratteri non basta da
  sola: tre giri di verifica di fila hanno spinto l'istruzione sotto il bordo
  con righe vuote, poi di spazi a larghezza zero, poi di righe innocue o di un
  simbolo che il font disegna vuoto. La regola sta sul riquadro: se il testo non
  ci sta, OK resta grigio finché non lo si fa scorrere fino in fondo, e un clic
  su OK grigio porta avanti il testo di una pagina invece di non rispondere; nelle
  Preferenze il riquadro dello stile cresce col testo.
- **Un gesto partito per altro non è un sì.** Il popup si apre anche da solo,
  in un momento che l'utente non sceglie. Vale per tutti e tre i riquadri
  (conferma, conferma da digitare, avviso): chi stava scrivendo continua a
  scrivere nel suo campo, e alla chiusura il fuoco torna lì. «Stava scrivendo»
  vuol dire un carattere battuto in un campo da poco: l'Invio che spedisce e i
  tasti dati a un popup no, perché dopo l'utente aspetta Filo e la conferma da
  digitare deve prendere le sue parole nel suo campo. Per mezzo secondo
  da quando il riquadro si vede davvero (primo fotogramma, o ritorno della
  scheda in primo piano) un clic o un invio veri su OK non contano. Annulla e
  Esc valgono subito.
- **All'OK vale quello che il popup ha mostrato.** Una conferma su un elenco
  (righe da dimenticare, sveglie da togliere) agisce su quelle voci, non su
  quelle che lo stesso riferimento trova al momento dell'OK.
- **Un tetto dichiarato, e oltre si rifiuta dicendolo.** Mai un taglio: il
  modello riceve il perché, il diario lo mostra, la pagina Preferenze tiene il
  testo nel campo, dice quanto è lungo e non lo salva finché non si accorcia.
- **Nel prompt entra imbustato e prima delle regole anti-inganno.** Busta di
  `SN_ESTERNO` (il contenuto non può chiuderla da sé), e un'intestazione che
  dice cosa può decidere: la forma delle risposte, mai cosa fa l'agente. Le
  regole anti-inganno chiudono la parte fissa del prompt, quindi il prefisso
  comune resta quasi intero (#422). L'ancora è per azione: nel messaggio di
  sistema dell'editor c'è il documento dell'utente, che può avere un titolo
  qualunque.
- **Resta visibile e cancellabile** dove l'utente lo cerca: lo stile nel suo
  riquadro, la memoria riga per riga nelle Preferenze («Memoria di Filo»),
  con canali solo per le pagine di Filo.

Le lezioni che Filo si scrive da solo dopo ogni scambio non passano dal popup
(sarebbe un popup a ogni risposta): per loro valgono il tetto, il recinto e la
pagina che le mostra. La memoria sta nella parte variabile del prompt, dopo le
regole anti-inganno, per non rompere il prefisso comune (#422): le regole la
nominano, e il recinto le toglie l'autorità di un ordine.

Dove: `describeParts` in `src/shared/actionLevels.js` e i riquadri in
`src/shared/confirmUi.js`, `stile_agente` e `lezioneDaAzione` in `src/shared/preferences.js`,
`memoriaImbustata` e `MEMORIA_FILO` accanto allo stile, `testoLeggibile`,
`injectAgentStyle` e `INIZIO_ANTI_INGANNO` in `src/shared/constants.js`,
`STILE_UTENTE` in `src/shared/contenutoEsterno.js`, `bersagliMostrati` in
`src/main/services/handlers.js`. Sentinelle in
`tests/unit/preferences.test.mjs` (ogni setter a testo libero è confermato e
con tetto, o dichiara di non finire in un prompt) e
`tests/unit/stileAgentePrompt.test.mjs` (nessuna frase anti-inganno prima dello
stile, in nessun prompt che lo riceve) e `tests/unit/actionLevels.test.mjs`
(in nessun popup il testo del modello sta fra le parole di Filo).

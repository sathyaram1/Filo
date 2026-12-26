# Il filo dell'attesa: un nodo è un pensiero e le azioni che ne sono nate

[← Tutti i pattern](../PATTERNS.md)

Quello che la chat della home mostra mentre Filo lavora (#578). Prima c'era una
rotella e una riga «Sta ragionando · …» con l'ultima frase del ragionamento
ancora incompleta: cresceva a strappi, si riaccorciava a ogni frase nuova e
troncava le parole a metà, e le azioni si vedevano solo aprendo la cronologia.
Il banco di prova con tutte le alternative (scartate comprese) sta sul ramo
`claude/attesa-filo`, in `prove/attesa.html`.

Il disegno sta in `src/pages/dashboard/filo-attesa.js` (`SN_FILO_ATTESA`: il
filo, i nodi, il gomitolo e i titoli); cosa succede lo decide il blocco
(`createActivity` in `dashboard-attivita.js`, vedi
[il blocco di attività](in-chat-il-blocco-di-attivita-della-domanda-chiuso.md)).
Lo stile sta in `filo-attesa.css`. La chat dei Mazzi usa lo stesso blocco
(#1372, `src/pages/decks/decks-attesa.js`): gli dà i verbi del riassunto dei
suoi strumenti, i titoli stanno in `TITOLI` come gli altri, e una bolla
riaperta ridisegna il blocco dal lavoro salvato, già avvolto e senza
animazioni.

- **Nessuna scritta di stato, da nessuna parte.** A sinistra del blocco corre
  un filo verticale del colore d'accento. Il movimento dice cosa succede:
  mentre il modello ragiona ondeggia pieno; mentre uno strumento lavora si
  tende e quasi si ferma (il lavoro è altrove); fermato dall'utente si taglia
  e la punta si affloscia. Ondeggia solo sotto l'ultimo nodo: quello che è già
  annodato è già successo e sta fermo. Fermo (tagliato o chiuso) non esce dal
  blocco: senza righe sotto, la lunghezza dell'attesa lo portava sopra la riga
  «Fermato prima della risposta» (#1296, prova D di `tests/secondo-gesto.spec.mjs`).
- **La trama.** Sulla riga viva scorre una riga sola di ragionamento grezzo,
  piccola, sfumata ai bordi, opacità intorno a 0.5: non si legge, si
  intravede, e ogni tanto ci si becca una parola. Un clic apre la sezione.
- **Un nodo è un pensiero e le azioni che ne sono nate.** Quando il modello
  chiama strumenti il filo si annoda su quella riga e al posto della trama
  compare l'azione mentre accade («Cerco sul web…»); con l'esito il titolo
  diventa quello definitivo. Gli strumenti chiamati insieme (lo stesso giro)
  fanno un nodo solo: sono una decisione sola. L'ultimo pensiero, quello che
  decide come rispondere, non ha azioni e non fa nodo: è la coda, e si legge
  solo srotolando il gomitolo (prima della risposta non si deve intravedere).
- **I titoli si calcolano, non si generano** (`titoloNodo`, tabella `TITOLI`;
  prove in `tests/unit/filoAttesa.test.mjs`). Un'azione: «Cercato sul web ·
  orari treni». Più azioni dello stesso tipo: il plurale dal verbo e dal
  conto, al massimo tre dettagli e poi `+N` («Aperte tre pagine · a, b, c»).
  Tipi diversi: si contano («3 azioni · sveglia, appunto, pagina»). Un'azione
  non riuscita o in attesa di conferma tiene la frase della sua riga: il
  titolo non promette il contrario. Un tipo d'azione nuovo va in `TITOLI`.
- **Il nodo**: un puntino pieno, raggio ~3.4 px, niente alone. Si forma come un
  cappio che si stringe (~450 ms) e il puntino compare nell'ultimo tratto;
  all'esito dà uno strappo (raggio +⅓ e ritorno, sotto i 200 ms). **Il filo
  non mente sull'esito**: se nessuna azione del nodo è riuscita il cappio si
  stringe e si riapre, e il puntino non si forma mai. Passando il mouse su un
  nodo compare il titolo esteso, preceduto dal tipo; i nodi stanno sulla loro
  riga e scendono con lei se una sezione sopra si apre.
- **Il segno del tipo (#1374, serie A scelta dall'owner in D-411).** All'esito
  il puntino lascia il posto a un segno: ricciolo (occhiello) se tutte le azioni
  riuscite sono letture, fiocco a due anse se ce n'è una che si annulla, un
  secondo filo legato che esce se una va verso l'esterno (vince sul fiocco). Il
  resto resta puntino. Il tipo lo dicono `SN_ACTION_LEVELS.natura` (lettura o
  esterno, dal registro: `diSolaLettura` e `uscita`) e il registro dei cambi
  (la riga ha `data-cambi`); si calcola nella pagina, così vale anche per le
  conversazioni riaperte. Il segno nasce a 2,6 volte e si stringe con la durata
  del cappio. **Il fiocco è il tasto Annulla**: tirato in giù oltre metà riga, o
  cliccato, chiama `SN_DASH_CAMBI.tiraCambi`, cioè `annulla(id)` di ogni cambio
  annullabile del nodo, conferma scritta compresa; sciolto resta una piega
  grigia, e un altro clic rifà. Non c'è un secondo cammino d'annullamento: lo
  stato del fiocco lo legge dalle righe dei cambi (evento `dash-cambi-stato`),
  così annullare dalla pastiglia lo scioglie uguale. Lezioni dei banchi: a otto
  pixel un nodo vero è una piega, il segno resta stilizzato; gli incroci si
  ridipingono con una guaina del colore della carta (`dash-segno-guaina`), mai
  spezzando il filo. Colore nel token `filo.segno.colore`. Prove:
  `tests/filo-attesa-nodi-gomitolo.spec.mjs`, `tests/unit/filoAttesaNodiGomitolo.test.mjs`.
- **Una sezione aperta alla volta**: dentro, il ragionamento per intero e,
  staccati da una riga sottile, gli esiti con la loro icona.
- **Il gomitolo.** Quando comincia la risposta il filo si avvolge e resta una
  riga sola: il riassunto (`summarizeActivity`) e la durata del lavoro. Sono
  gli stessi punti del filo mandati sulla spirale per lunghezza d'arco, non una
  figura nuova: un lavoro lungo fa un gomitolo più grosso, e srotolare è la
  stessa animazione al contrario. Il riassunto si sposta quanto serve a
  lasciare a un gomitolo grosso l'aria di uno piccolo (prova J dello spec).
  Se dopo il testo arriva un'azione, quel
  testo era una nota: il gomitolo si srotola e il lavoro continua. Non se il
  giro ha solo azioni che mettono un bottone e basta (APRI_FILE,
  EVENTO_CALENDARIO): il loro esito si sa già, quindi quel testo è la risposta e
  resta nella bolla, e quello dei giri dopo continua sotto. Resta anche se un
  giro dopo fallisce o viene fermato: la bolla e l'archivio la tengono (#1167).
  Gli esiti dicono sempre al modello dove è finito il testo del giro: «non
  ripeterlo» solo se è rimasto nella bolla; finito fra le note, con qualunque
  azione nel giro, «riscrivilo per intero se era la risposta» (una volta per
  giro, in coda all'ultimo esito). Il modello non sempre obbedisce: i pezzi
  della risposta si uniscono solo con `SN_RISPOSTA_A_PEZZI`, nel main e nella
  scheda, che toglie quello che è già scritto e la nota fra quadre con cui
  risponde all'avviso. Una nota lunga torna risposta solo se non annuncia un
  passo e il suo giro non aspettava un esito (`notaDiLavoro`, #1921.4).
- **Il gomitolo si trascina (#1394, D-410: copia ferma, senza scadenza).** Preso
  dalla sua riga, porta la conversazione intera com'è in quel momento:
  `SN_GOMITOLO.carico` (messaggi, azioni con l'esito, «non rifarle») passa dal
  canale dei riferimenti (`SN_TRASCINO_INTERNO`), quindi entra in ogni chat che
  li accetta come gettone col nome e i conti; il testo semplice è il resoconto
  (`SN_GOMITOLO.resoconto`), ed è quello che scrive l'Editor. Oltre il tetto dei
  riferimenti restano fuori i messaggi più vecchi, e titolo e testo lo dicono
  col numero. Lasciato sulla sua stessa chat non fa niente: la conversazione
  c'è già. **Porta la SUA conversazione**, non quella aperta: il gomitolo di una
  conversazione chiusa (riga del filo con `data-chat`) la legge dal main al
  clic, con le azioni dagli esiti archiviati; se il trascinamento parte prima,
  il gettone vale da quando la lettura arriva. Ogni azione, viva o archiviata,
  passa da `SN_ESITO.voceArchivio` (esito, riga, collegamento o file): una regola
  sola con la riga del filo. Tenuto sopra un'altra scheda la apre
  (`SN_SCHEDA_SOTTO`, solo eventi veri, non i collegamenti).
- **Fermare.** Mentre Filo lavora il posto dell'invio lo prende un quadrato
  (`#stopBtn`, stesso posto, colore d'accento) e Invio a casella vuota fa la
  stessa cosa: fermare è urgente, e sul telefono il passaggio del mouse non
  esiste. Il filo
  si taglia subito, senza aspettare il main; la riga in corso diventa «Fermato
  qui» col ragionamento a metà aperto, e al posto della risposta resta una riga
  che lo dice. Il blocco NON si arrotola: chi ferma ha visto qualcosa che non
  gli torna. Nel main (`MSG.FILO_CHAT_STOP`, solo la scheda che ha avviato il
  turno) la chiamata in volo si interrompe e nessuna azione nuova parte; quelle
  già partite finiscono e restano raccontate. Una risposta già finita invece
  arriva: fermare riguarda il lavoro che resta. Il turno si registra appena il
  messaggio arriva: uno stop dato mentre prepara ancora la richiesta (saldo,
  batteria, rete) lo trova già lì, uno arrivato prima ancora si tiene da parte
  e vale quando si registra. Il modello non parte (prova K).
- **Fermato vuol dire finito, per la scheda.** Al clic il turno chiude subito
  la sua parte a schermo (voce nello storico, riga «fermato», posto per le
  azioni ancora in volo) e la chat torna dell'utente: riprendi e seguito si
  possono dare subito. L'azione già partita finisce nel main e il suo esito
  arriva nel blocco, che si chiude allora; il turno dopo parte solo quando
  quell'esito è nello storico, così non la rifà (prove L, L2). L'attesa vale
  solo per la stessa conversazione: una nuova, o un'altra riaperta, risponde
  subito (#1296, prova F). Lo stato «sta lavorando» della scheda non deve mai
  sopravvivere al clic: è la regola su cui sono caduti tre giri di verifica.
- **Con qualcosa nella casella Invio manda, anche mentre Filo lavora** (#1296,
  decisione dai principi: Filo regge un uso maldestro e non butta il lavoro
  dell'utente). Il lavoro continua; il seguito compare subito in fondo, come
  foglietto tratteggiato (`.dash-bubble-attesa`), e il turno lo legge prima
  della sua chiamata dopo al modello (`MSG.FILO_CHAT_SEGUITO`), dopo gli esiti
  del passo prima: da lì è un messaggio come gli altri, nello storico,
  nell'archivio e fra le parole dell'utente per le uscite. Se il turno non ha
  un passo dopo, il seguito parte appena finisce, con la sua risposta sotto
  quella di prima. Allegati, testo incollato, comandi con la barra e
  l'accoglienza aspettano sempre la fine e partono dalla strada di sempre.
  Fermato, fallito o con l'accoglienza chiusa, il seguito non parte da solo:
  torna nella casella (il main lo ritira, se il modello non l'ha già letto).
  Dal tasto destro: «Rimetti nella casella». Il microfono fa quello di Invio:
  dettato mentre Filo lavora, parte come seguito (prove B, B2, B3, B4, B5 e
  la prova del seguito in `tests/voce-chat.spec.mjs`).
- **Riprendere non riesegue niente.** Finché l'utente non scrive altro, il
  tasto d'invio offre «riprendi»: il turno fermato sta nello storico con le
  azioni fatte (`interrotto`, `fermato`), il modello le vede come già fatte e
  riparte con un turno interno. Rimandare una mail già mandata è un danno, non
  uno spreco.
- **Finito senza risposta è come fermato.** Al tetto dei giri, o muto dopo sole
  letture (ricerche, file, impostazioni), il main scrive «Mi sono fermato dopo N
  passi senza arrivare a una risposta» e la bolla ha «Continua»: è lo stesso
  «riprendi» (tasto d'invio, tasto destro sul blocco), con un messaggio interno
  che chiede di non rifare i passi. Vale anche quando l'ultima frase di lavoro
  («cerco ancora…») sale nella bolla: resta, e la frase si aggiunge sotto. Il
  tasto sparisce quando l'offerta finisce (#557, prove E, F e G di
  `tests/dashboard-chat-strumenti.spec.mjs`).
- **Lo stop resta scritto dove si decide di riprendere.** Ogni meccanismo che
  ricostruisce il lavoro in sospeso deve sapere che è stato fermato, o lo rifà
  da solo. L'accoglienza riparte da sé quando trova in fondo un messaggio
  dell'utente senza risposta: lo stop si segna nel suo stato (`fermato`) nel
  momento del clic, anche con un'azione lenta ancora in volo o mentre il turno
  prepara la richiesta (il turno si registra appena il messaggio arriva), una
  scheda nuova o la pagina ricaricata mostrano «fermato» e «riprendi» invece di
  ripartire, e il segno cade con «riprendi» o con un messaggio nuovo (prova M;
  prove E, E2 di `tests/secondo-gesto.spec.mjs`).
- **Il secondo colpo non riprende, e non ferma.** Chi ferma insiste (doppio
  clic, Invio due volte o tenuto): per un attimo dopo lo stop il posto resta un
  quadrato spento e Invio a vuoto non riprende; la ripetizione del tasto non
  conta mai. Al contrario, il quadrato compare sotto il dito che ha appena
  mandato o ripreso: per mezzo secondo (`PAUSA_QUADRATO`) ignora clic e Invio a
  vuoto, e si accende in quel tempo (#1296, prova A); un seguito appena mandato
  riarma la stessa pausa (prova B6). «Ferma» e «Riprendi» del
  tasto destro sono scelte deliberate e valgono subito. Lo stesso per i
  riquadri di conferma: il clic fuori nel primo mezzo secondo non annulla, Esc
  e Annulla sì (prova C).
- **Preferenze.** Con `prefers-reduced-motion`, o le animazioni tolte, il filo
  ondeggia 2,5 volte più lento (dice «sto lavorando», come le rotelle: #1270),
  nodi e cappi si stringono subito e il gomitolo compare già fatto. Opacità della trama e durate del
  cappio e dell'avvolgimento sono token estetici (`filo.trama.opacity`,
  `filo.nodo.durata`, `filo.gomitolo.durata`): nelle impostazioni avanzate e
  chiedendolo a Filo.
- **La diretta si chiude sul segno di fine, non sulla risposta (#1321).** Il
  main racconta il turno con `webContents.send` e alla fine risponde
  all'invoke; nella scheda i due arrivano su code diverse, e con la scheda
  occupata la risposta passa davanti agli eventi rimasti in coda (bloccata due
  secondi, tre volte su tre). La chat chiudeva la diretta alla risposta e il
  blocco perdeva la nota a metà turno o l'ultimo pensiero, mentre la bolla
  della nota diventava la risposta e nient'altro lo tradiva. Il main manda
  `filo:action` `{ kind: 'fine' }` dietro all'ultimo evento e scrive
  `diretta: true` nella risposta (`conduci`, src/main/services/turniVivi.js); la scheda
  aspetta quel segno prima di chiudere (`direttaFinita`, `runFiloTurn`). Senza
  la promessa nella risposta non aspetta, così un turno caduto prima di
  cominciare non appende la chat. Una pagina che riceve eventi in diretta
  durante un invoke fa così, o si fa portare tutto dalla risposta (la chat dei
  mazzi rimanda il ragionamento intero). Prova: «A2» in
  `tests/dashboard-chat-strumenti.spec.mjs`, che trattiene gli eventi nel main
  finché la risposta è arrivata; senza la correzione la nota manca.
- **La home ricaricata riprende il turno dov'è (#1700.1).** Il lavoro sta nel
  main e non muore con la pagina: mentre lei non c'è gli eventi si tengono, e
  la pagina nuova li richiede (`MSG.FILO_CHAT_RIAGGANCIA`) e li rigioca
  passando da `runFiloTurn`, così quadrato, trama, errore e «Riprova» sono
  quelli di sempre. Una seconda strada che scrive solo la risposta finale
  perderebbe tutto il resto. Prove: `tests/chat-ricarica-risposta.spec.mjs`.
- **Un seguito che aspetta ha una forma sola** (`src/shared/composizioneChat.js`):
  un tipo di allegato nuovo si aggiunge a `CAMPI` e segue da sé ricarica,
  chiusura e «Rimetti nella casella». Tornato nella casella, il main non lo ha
  più: `tests/chat-seguito-ricarica.spec.mjs`.
- **L'Aiuto sui siti segue le stesse regole, in piccolo (#578.1).** Niente
  frasi inventate: una rotella finché non c'è niente di vero, l'azione in
  corso («Leggo la pagina», «Cerco sul web»), la trama del ragionamento che un
  clic apre; a risposta arrivata resta una riga «Ragionamento · N s» da
  aprire, senza ragionamento non resta niente. Il quadrato prende il posto
  dell'invio (anche Invio a casella vuota e «Ferma» dal tasto destro), con la
  stessa pausa (`SN_CONST.PAUSA_QUADRATO_MS`) e le stesse righe
  (`SN_CHAT_ERRORS.FERMATO_QUI`, `FERMATO_PRIMA`). Fermare, chiudere davvero
  e il pannello tolto dalla pagina passano da una strada sola
  (`fermaLavoro`, src/content/sidebar.js): i passi in coda non partono, la
  chiamata in volo si interrompe nel main (`MSG.AIUTO_FERMA`, valida solo
  per chi l'ha chiesta, anche se arriva prima della richiesta) e una risposta
  arrivata dopo non si usa. Il ragionamento arriva in diretta
  (`MSG.AIUTO_RAGIONAMENTO`) e intero con la risposta: i pezzi in diretta
  possono arrivare dopo di lei (#1321). Prove: `tests/aiuto-attesa.spec.mjs` e il pannello tolto in
  `tests/aiuto-passi-da-solo.spec.mjs`.
- Test: `tests/filo-attesa.spec.mjs` (filo, nodi, gomitolo, fermare e
  riprendere, con screenshot), `tests/secondo-gesto.spec.mjs` (secondi gesti,
  seguiti, stop dell'accoglienza), `tests/dashboard-chat-attivita.spec.mjs`.

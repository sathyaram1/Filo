# Un'etichetta di origine è una dichiarazione, non una prova

[← Tutti i pattern](../PATTERNS.md)

Quando Filo dice da dove viene una cosa — un'immagine generata con l'AI, uno
scatto firmato da una fotocamera — sta riportando quello che quella cosa dice di
sé. **Il silenzio non è un verdetto, e non si trasforma mai nel suo contrario.**

La regola, in tre pezzi:

- **Se non c'è etichetta, non si scrive niente.** Mai «immagine reale», mai
  «autentica», mai «nessun segno di AI». Le etichette si perdono a ogni
  ricompressione, uno screenshot le butta via, i social le cancellano e molti
  generatori non le scrivono affatto: l'assenza è il caso più comune, non
  un'informazione. Dove l'utente fa la domanda esplicita («questa foto è fatta
  con l'AI?») il silenzio non basta più, e allora si risponde che il file non
  porta etichette **e che questo non prova niente**.
- **La forza della dichiarazione si vede.** Una firma verificata («lo dichiara
  OpenAI nelle credenziali firmate») e un'etichetta scritta nel file senza firma
  («lo dichiara il file stesso») non sono la stessa frase e non hanno lo stesso
  peso a schermo. In mezzo ci sono i casi che vanno detti per nome: firma che non
  torna, firmatario fuori dall'elenco, file cambiato dopo la firma. Quando una
  firma non regge non si riferisce nemmeno cosa affermava: ripeterlo è darle voce.
- **Chi ha firmato si riconosce da un elenco pubblicato, mai dal nome.** La catena
  del certificato deve arrivare a un'autorità dell'elenco dei firmatari che
  pubblica chi gestisce lo standard, e il certificato deve essere fatto per
  firmare credenziali. Il nome scritto nel certificato non conta: un certificato
  «OpenAI» se lo fa chiunque in un minuto. L'elenco Filo lo scarica da sé e lo
  tiene su disco; **finché non l'ha mai avuto dice «firma valida, firmatario non
  verificato»**, che non è «sconosciuto»: sono due stati diversi e hanno due frasi
  diverse. Un elenco scaricato male non prende il posto di quello buono.
- **Un certificato scaduto oggi non accusa una firma di ieri.** La firma vale se
  è stata fatta quando il certificato valeva, e lo dice solo una marca temporale
  la cui firma regge e la cui autorità sta nel secondo elenco ufficiale, quello
  delle autorità di marcatura (#946). Senza una marca così, il certificato
  scaduto rende le credenziali «incomplete».
- **L'elenco provvisorio vale solo per il passato, e si nomina.** Prima del
  programma ufficiale il C2PA (col verificatore di riferimento) riconosceva un
  elenco provvisorio, congelato il 1° gennaio 2026: autorità come Truepic,
  Microsoft e Adobe G2, più singoli certificati ammessi per impronta esatta. Ci
  arrivano le immagini di ChatGPT, Firefly e Bing di prima, che altrimenti non
  direbbero mai chi le ha fatte. Filo lo scarica col resto e lo usa solo se
  l'elenco ufficiale non riconosce il firmatario, solo per le firme di prima del
  congelamento (lo dice una marca che regge; senza, il certificato deve essere
  nato prima), e la frase lo dice: «Il firmatario è riconosciuto dall'elenco
  provvisorio del C2PA» (#946.1, scelta dell'owner). Quei certificati sono quasi
  tutti già scaduti e ChatGPT non mette la marca: qui la scadenza non si segnala,
  salvo che una marca riconosciuta provi una firma fatta fuori dalla validità
  (#946.5, scelta dell'owner).
- **«Non so verificarla» non è «non è valida».** «La firma non è valida» si
  dice solo quando la verifica è stata fatta e ha fallito. Una forma che Filo non
  sa leggere (un algoritmo che non conosce, una chiave che il motore crittografico
  non decodifica) ha la sua frase. I formati più vecchi si leggono come li legge
  il lettore di riferimento, e le prove girano anche dentro Electron, il cui
  motore crittografico non è quello di Node: lì un file valido del 2023 risultava
  «non valido» (#946).
- **Quello che la firma non copre non è firmato.** In C2PA il claim elenca le
  asserzioni con la loro impronta: si legge solo quello che combacia, e il
  legame duro sui byte del file decide se le credenziali parlano ancora di
  *questa* immagine. Un'asserzione fuori dall'elenco è testo che chiunque ha
  potuto infilare nel file dopo. Le impronte si calcolano come le calcola lo
  standard (sul contenuto del box, senza intestazione), e **le prove usano anche
  file scritti dall'SDK di riferimento** (`tests/fixtures/provenienza/`): un
  lettore e un generatore di prova scritti dalla stessa mano sbagliano insieme e
  passano insieme, ed è così che al primo giro #711 taceva su ogni file vero.
- **La storia del file conta.** Un'immagine generata e poi ritagliata in un
  programma che tiene le credenziali dice «generata» nel manifesto del passo
  prima: si segue l'ingrediente, se la sua impronta è quella firmata dal passo
  dopo e se la sua firma regge, e a dichiarare è chi ha firmato quel manifesto.
  Un componente generato rende l'immagine «modificata», salvo quando è tutta
  l'immagine: unico ingrediente, stesso certificato, nessuna lavorazione
  dichiarata dal passo dopo. ChatGPT firma così ogni sua immagine (#946.1).
- **Dai pixel non si stima niente.** Niente classificatori a percentuale, e il
  modello che descrive l'immagine non parla della sua origine. Un marchio
  invisibile aperto invece è un messaggio fisso che il generatore scrive nei
  pixel, e si legge come un'etichetta senza firma: «porta il marchio che
  Stable Diffusion XL mette nelle sue immagini» (#889). Si cerca solo se il file
  non dichiara niente, e solo coi marchi che si decodificano sul computer senza
  servizi (dwtDct di invisible-watermark: SD 1, SDXL, FLUX.1). TrustMark resta
  fuori perché da solo non dice «AI», SynthID perché lo legge solo Google.
- **Un marchio entra con una soglia scelta prima di guardare le foto vere.** La
  lettura del decodificatore di riferimento (bit a maggioranza) sbaglia anche sui
  file che il suo stesso codificatore ha appena marcato: Filo confronta invece le
  medie per posizione con un test esatto (Mann-Whitney, 1e-9 per messaggio e per
  lettura), valido perché senza marchio le posizioni sono scambiabili. Il centro
  di U conta: chi marca l'uscita del modello (diffusers, FLUX) lavora in virgola
  mobile, chi marca un file salvato (SD 1) sugli 8 bit, e letto nell'altro modo
  un marchio di SDXL sembra rumore. Le prove usano file marcati dalla libreria di
  riferimento lungo il cammino vero di ogni generatore
  (`tests/fixtures/marchi/genera.py`) e foto vere che non devono accendere niente.
- **I pixel si decodificano nel recinto, in JS puro.** PNG con lo zlib di Node,
  JPEG con jpeg-js, nel thread a tempo e memoria limitati dove già si leggono le
  etichette: un decoder nativo nel processo principale sarebbe una porta aperta a
  chiunque mandi un file, e un modulo nativo per architettura romperebbe il
  pacchetto universale per Mac. L'esito si ricorda per l'impronta dei byte, così
  menu, Aiuto e chat non decodificano tre volte la stessa immagine.

**I nomi dentro l'etichetta li scrive chi ha fatto il file.** Il soggetto di un
certificato e il generatore dichiarato sono contenuto esterno a tutti gli
effetti: a schermo si scrivono come testo e accorciati, verso un modello passano
imbustati ([Il canale fidato non trasporta testo di
fuori](il-canale-fidato-non-trasporta-testo-di-fuori.md)). La frase la compone
Filo, i nomi no.

**Il controllo vale su tutti i cammini che portano alla stessa cosa.** Il
riquadro «Spiega immagine» compare su quattro rami del menu del tasto destro
(immagine cliccata, immagine dentro un link, sotto un velo, sotto un velo dentro
un link): il controllo sta dentro il riquadro, non dentro i rami, e gira sugli
stessi byte che la descrizione ha già scaricato — mai un secondo download. Le foto
dei siti veri stanno quasi sempre su un altro dominio, che lo script della pagina
non può leggere: quei byte li scarica il main, come «Salva immagine come…»
(#946; prima descrizione e origine tacevano proprio sui siti veri, e le prove
servite dallo stesso host non se ne accorgevano). Quei byte il sito non li
poteva leggere, quindi quello che Filo ne dice nel menu (riga d'origine e
descrizione) va a schermo come glifi, non come testo: la ricerca nel testo del
sito attraversa lo shadow chiuso. Una copia negli appunti perde
le etichette (gli appunti ricodificano l'immagine): l'esito letto sull'originale
al momento di «Copia immagine» si ricorda per i pixel della copia, e la chat lo
ritrova quando l'immagine torna incollata. Nell'Aiuto della pagina si leggono le immagini che l'utente ha davanti, dalle
più grandi, a ogni sua domanda. In
chat lo stesso controllo si fa su **ogni** immagine allegata, senza provare a
indovinare se l'utente stava chiedendo proprio quello: capirlo dall'intento
sarebbe [una promessa affidata al
modello](una-promessa-fatta-allutente-non-puo-dipendere-dal-modello.md).

**I byte li sceglie chi ha fatto il file.** Un PNG di mezzo megabyte con un XMP
ripetitivo fermava Filo per minuti, uno con testi compressi da centinaia di MB lo
chiudeva, e bastava una domanda all'Aiuto con l'immagine visibile (#946). La
lettura gira in un thread a parte con un tempo e una memoria massimi
(`src/main/services/provenienzaIsolata.js`): oltre, quell'immagine resta senza
riga e Filo va avanti. Dentro, i testi compressi hanno un tetto (la chiave da sola
resta una prova) e le espressioni sull'XMP hanno quantificatori limitati, così il
costo segue la dimensione del file e non il suo quadrato. Il download per conto
della scheda, coi cookie dell'utente, restituisce solo byte che sono davvero
un'immagine.

Il codice: `src/shared/provenienzaImmagine.js` (lettura dei contenitori, JUMBF,
COSE, catena fino all'elenco, ingredienti, verdetto e frase),
`src/shared/marchiInvisibili.js` (i marchi aperti nei pixel e la loro soglia),
`src/main/services/firmatariC2pa.js`
(l'elenco: scaricarlo, tenerlo, e l'unica lettura che usano menu, chat e Aiuto),
`tests/helpers/immagineFirmata.mjs` (immagini di prova firmate davvero: autorità,
certificato, firma e legame duro, così la prova diventa rossa se il lettore
smette di verificare).

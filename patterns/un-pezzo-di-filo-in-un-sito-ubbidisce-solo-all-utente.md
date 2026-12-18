# Un pezzo di Filo dentro un sito ubbidisce solo all'utente

[← Tutti i pattern](../PATTERNS.md)

Il mondo isolato tiene separati gli oggetti JavaScript, **non il DOM**: lo script della pagina raggiunge i nodi che
Filo mette nel suo documento come raggiunge i suoi, ci fabbrica sopra clic, passaggi e tasti, legge il testo che ci
scriviamo, li copre con un velo e li ridisegna col suo CSS.

Il caso (#589.8): copiata una password, l'utente apre un sito e clicca un suo pulsante. Il sito manda alla sua casella
un tasto destro creato da script, preme da script la freccia di Incolla e legge la cronologia degli appunti dal
sottomenu. Poi (#589.11) un velo che il mouse attraversa portava i clic veri dell'utente sulle voci del menu, e il CSS
del sito sulle nostre classi restava una porta aperta. Ogni guardia nel documento chiudeva una porta e ne lasciava
un'altra (#586 giro 16, #589.11, #592.13).

## La cura: fuori dal documento

Quello che vale (appunti, password, il microfono, un invio che spende) non si disegna nel documento del sito: sta in una
vista di Filo sopra la scheda, dove lo script del sito non arriva.

- **Il menu del tasto destro** sta nello strato del menu, e nel documento del sito non entra niente di lui, nemmeno
  quando lo strato non risponde (#1056): [Il menu del tasto destro sta in uno strato sopra la scheda](il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md).
  Le difese che aveva nella pagina (cancello sui gesti finti in ogni nodo, sonde che dicevano se l'utente vedeva la voce,
  filtro della pagina sospeso a menu aperto, cronologia in un'ombra chiusa) se ne sono andate con lui.
- **Spiegazione, Modifica, feedback, red-team e Aiuto** stanno nello strato dei riquadri (#1509.1, qui sotto).

## Quello che resta nel documento: solo gesti veri

Un pezzo che resta nel documento (la pila degli avvisi con la conferma di «Salva per dopo», il riquadro da scegliere per
catturare o trascrivere, il QR, i riquadri nel ripiego senza strato) chiede `SN_FILO_UI.gestoVero(e)` in **ogni**
ascoltatore che fa avanzare (#592.16: `tests/pezzi-nella-pagina-solo-utente.spec.mjs`), o porta
`SN_FILO_UI.soloGestiVeri(el)` (`src/shared/filoUi.js`) su ogni nodo. Un'azione nostra che apre un pannello chiama la
funzione, non `el.click()`: il clic fabbricato da codice nostro è identico a quello del sito. Chiudere resta aperto ai
finti: non dà niente al sito.

Un dato che non è del sito non entra nel suo documento come testo: in uno shadow root `closed` coi fogli adottati
(`adoptedStyleSheets`, che la CSP non blocca) e le sole famiglie generiche di carattere (`src/shared/fontGenerico.js`,
#1342: un `@font-face` del sito diviso per `unicode-range` dice quali caratteri abbiamo disegnato), fatto da
`SN_FILO_UI.stratoChiuso`. Lo shadow chiuso ferma `innerHTML`, selezione e `getComputedStyle`, ma non `window.find`: un
testo privato lì dentro si rende come contenuto generato (`::before { content: var(--sn-gentesto) }`), col nome
accessibile in un attributo (`testoNascosto` in `src/content/menu.js`, #946).

## I riquadri: spiegazione, Modifica, feedback, attacco red-team

Il caso (#1071): la bozza del feedback iniziata su un sito tornava nella casella aperta su un altro, che la leggeva; e
lo script del sito premeva Invia, o l'invio della domanda nella spiegazione e nella Modifica, e faceva spendere una
chiamata. Lo shadow root chiuso e i cancelli sui gesti finti non bastavano: il sito leggeva comunque il testo scritto
o selezionato (#1071.1, #1509.1). Dal #1509.1 su un sito questi riquadri non stanno più nel suo documento ma nello
strato sopra la scheda: [I riquadri di Filo su un sito stanno sopra la scheda](i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md).

Restano qui, valide anche lì:

- **L'azione che spende o manda guarda da sé `e.isTrusted`**: Invia del feedback e dell'attacco red-team, la domanda
  della spiegazione, la riscrittura e Sostituisci della Modifica, Allega.
- **Una bozza resta al sito dove è nata, e lo decide il main**: la chiave porta l'origine
  (`sn_feedback_draft_text@<origine>`, `BOZZE_PER_SITO` in `impostazioniPerOrigine.js`), concessa solo a chi ha davvero
  quell'origine (`frame.origin`; lo strato parla col frame principale della pagina sotto), mai a un documento senza
  origine. Le pagine di Filo tengono la loro, che a un sito non arriva.
- **Il riquadro chiuso nel documento è il ripiego**: se lo strato non si può fare, `SN_POPUP.riquadro(contenuto)`
  (`src/content/popup.js`) lo mette in uno shadow root chiuso coi fogli adottati e le sole famiglie generiche, e le
  regole di prima tornano tutte: `SN_FILO_UI.bersaglio(e)` per il nodo vero, `SN_FILO_UI.eventoNelRiquadro` per tasti e inserimenti,
  `SN_FILO_UI.nostro(ev)` per gli eventi che fabbrica Filo.

**Le caselle e i bottoni dell'Aiuto non hanno una guardia loro** (#1340). Nel documento il sito spostava la selezione
nelle caselle un attimo prima del tasto dell'utente (al clic, all'incolla dal menu dell'app, all'inizio di una
composizione, con un timer), e un velo che lascia passare il mouse copriva il microfono e il documento trovato
dall'Aiuto. Una guardia per ogni momento non si chiudeva mai: ogni giro di verifica ne trovava uno nuovo. L'owner ha
scelto lo strato (D-205): microfono, documento e caselle di Aiuto, feedback e spiegazione stanno lì, sopra il velo e
fuori dalla portata dello script. Nel ripiego senza strato tornano scoperti, come il testo nel limite noto qui sotto.

## I segni del correttore

Il caso (#2299): un segno che manca è un'informazione. Lo script del sito scriveva da sé una lista di parole nel suo
campo e guardava quali restavano senza onda: erano nel dizionario personale, fra i nomi noti o fra le parole imparate.
Il dizionario è uguale su tutti i siti, quindi faceva anche da impronta. Le regole:

- su un sito **gli strati del correttore** (specchio dei segni, valori dei segnaposti, lampi) stanno in un'ombra chiusa
  sola per documento (`casaDegliStrati` in `src/content/spellcheck.js`), fatta come quelle dei riquadri da
  `SN_FILO_UI.stratoChiuso` e `fogliChiusi`; sulle pagine `filo://` e nello strato dei riquadri restano nel documento,
  dove non c'è uno script del sito. Il suo host non porta `data-sn-riquadro` (`{ riquadro: false }`): non ha campi, e
  gli spec dei riquadri leggono quell'attributo nel documento del sito come un riquadro rimasto fuori dallo strato (#2460);
- **si controlla solo il testo dell'utente**, non a tempo ma per provenienza (`diSito`, `soloDellUtente`): quello che
  batte (un `insertText` vale solo col carattere del tasto vero appena premuto lì: `execCommand` del sito è
  `isTrusted` anche lui), che incolla o trascina, che fa scrivere a Filo (`scriveFilo`, o un evento `nostro`), e
  quello che c'era quando è entrato nella casella con un gesto vero, una volta per ingresso. Ogni altro cambio è del
  sito: le sue parole non arrivano al dizionario né alla correzione da sé, e il modello non le segna. Il giro 2 ha
  mostrato perché non basta una finestra di tempo dopo il gesto: il sito riscrive la casella dentro l'evento del tasto
  stesso, prima di Filo, e misura;
- **un gesto vero spiega solo il testo che porta, mai un cambio intero** (giro 3): un incolla o un trascinamento
  senza testo (un'immagine) non spiega niente, e AltGr (Ctrl+Alt su Windows) è un carattere, non un comando.
  L'annulla e il rifai non scrivono testo nuovo: riportano un testo già visto coi proprietari che aveva
  (`proprietariDi`), chiunque li lanci. Prima un annulla con Ctrl premuto valeva tutto dell'utente, e il sito ci
  faceva passare la pila che aveva preparato, anche con un Ctrl rimasto «premuto» dopo un Ctrl+clic fuori;
- **fra le parole trovate entrando una ripetuta conta una volta per il dizionario**, contata come la conta lui
  (`parole` di `correttoreRegole`): mille copie della stessa parola moltiplicavano la differenza di costo fino a
  renderla misurabile, e «1_zanzottera», «2_zanzottera» erano copie diverse per chi contava e uguali per il dizionario
  (giro 4);
- **il testo trovato entrando è fragile** (giro 4). Si adotta solo quello che c'era prima del gesto, fotografato da un
  ascolto in cattura su `window` messo prima di quelli della pagina (`primaDelGesto`): il sito non ce lo mette al clic.
  Al primo cambio che né l'utente né Filo spiegano torna del sito, anche nei testi ricordati per l'annulla
  (`revocaVisti`): prima, un clic bastava al sito per cancellare, misurare e annullare quante volte voleva. Una
  cancellatura del sito (non un Backspace, un Canc o un taglia veri) fa sua la parola che ricompone con lettere
  dell'utente («le zanzare di otto terra» → «le zanzottera»). La correzione da sé tocca solo parole battute;
- **un editor che ferma il tasto e lo scrive da sé** (Lexical: la prima lettera di un paragrafo, l'incolla) non manda
  `input`: il cambio subito dopo un `beforeinput` o un `paste` veri vale quanto il loro testo (`siAspettaDallUtente`);
- resta una misura per ingresso sulla somma delle parole diverse trovate entrando, troppo piccola per leggerla.

Gli spec li leggono con `segniDi` (`tests/helpers/segniDelCorrettore.mjs`), che si usa come un Locator anche dentro
`expect`; l'attacco sta in `tests/correttore-segni-fuori-dalla-pagina.spec.mjs`.

## Provarlo

Il sito che osserva il suo documento dopo un tasto destro e non trova niente del menu, e il content script che chiede
appunti o microfono senza un clic sullo strato: `tests/menu-fuori-dalla-pagina.spec.mjs`. Il sito ostile di #586
giro 16 contro il menu nello strato: `tests/menu-nello-strato.spec.mjs`.

I riquadri si guardano con `tests/helpers/riquadri.mjs` (lo stesso hook, `SN_FILO_UI._test.trova`, nella scheda o
nello strato sopra di lei); la prova dell'attacco sta in `tests/riquadri-solo-utente.spec.mjs`, quella del testo che il
sito non legge in `tests/riquadri-fuori-dal-sito.spec.mjs`. Il sito che seleziona, scrive e cancella di continuo
mentre l'utente scrive, e il velo sopra microfono e documento dell'Aiuto spostato, stanno in
`tests/sito-ostile-sotto-aiuto-e-caselle.spec.mjs` (il velo coi gesti veri del sistema, `tests/helpers/gestiVeri.mjs`).

## Limite noto

Lo shadow chiuso non nasconde il **testo**: `window.find` trova anche quello scritto in una casella dentro un riquadro
chiuso, e la selezione allargata da `getSelection().modify()` lo restituisce (#1071, #1071.1). Per i riquadri la porta
l'ha chiusa lo strato sopra la scheda (#1509.1); resta aperta solo nel ripiego, quando lo strato non si può fare. Nel
ripiego gli eventi della casella (tasti, inserimenti, composizione, incolla, trascinamento) non escono più dallo shadow:
li ferma il ponte a document_start, `SN_FILO_UI.eventoNelRiquadro`, e al campo arriva una copia `nostro` (#1509); chi
ascolta quei tipi in un riquadro accetta la copia con `veroONostro`.

## Il permesso del sito non è di Filo (#586)

Lo stesso vale per i permessi di Chromium: sono della pagina, non del mondo che chiede. Un «lasciapassare» di cinque
secondi sulla scheda per Detta e Incolla valeva anche per gli script del sito, e passava sopra il no che l'utente gli
aveva dato. Quindi Filo non prende in prestito il permesso del sito: il microfono di Detta lo apre la cornice e alla
pagina arrivano solo i campioni, nel mondo del preload (`services/microfonoDiFilo.js`); gli appunti di Incolla li
legge il main. Così funzionano proprio dove il sito ha avuto un no.

**La pagina non li chiede** (#1056). Gli appunti di sistema e la loro cronologia li legge il main solo per lo strato
del menu, dopo il clic su Incolla che ha visto lui (`leggiAppuntiDiSistema` in `services/appuntiDaiSiti.js`): al
content script di una pagina il main dice no, nemmeno col menu appena aperto lì. Fuori da Filo li chiede solo lo strato
dei riquadri, che disegna il suo menu e dove il sito non arriva (`strato` lo mette `senderInfo`, non chi chiede). Il microfono si apre per la
scheda in vista solo dopo un gesto che il main ha visto su una superficie di Filo sopra di lei (Detta nello strato del
menu, il microfono dell'Aiuto nello strato dei riquadri, la barra, una scorciatoia: `gestoSuFilo` in
`services/permessiPagine.js`), mai dopo un clic dato alla pagina o il segno che il preload manda per l'interfaccia di
Filo nella pagina, che il sito può pilotare.

Lo schermo segue la stessa idea dall'altro lato: si sceglie nella cornice prima del sì, perché Chromium chiama il
gestore dello schermo dentro il sì a `getDisplayMedia` e lì si consegna la fonte scelta. La strada vecchia
(`chromeMediaSource: 'desktop'`) arriva con gli stessi dati ma senza gestore e prenderebbe schermo e audio senza
scelta: nella pagina la gira su `getDisplayMedia` e avvisa il main, che dopo la scelta dice no
(`preload/schermo-vecchio.js`); chi la aggira si ferma prima di riceverli. Le stesse regole valgono nei **riquadri
vuoti** che la pagina si crea (#1057): un `about:blank` non ha preload, e la sua funzione di fabbrica, presa anche per
indice (`window[i]`), con una combinazione come «solo l'audio del computer» per Chromium è un messaggio guasto, che
chiude la scheda prima di chiedere a Filo. Quindi ciò che Filo mette nel mondo della pagina si applica a ogni riquadro
vuoto appena nasce (`preload/riquadri-vuoti.js`; le vie e la regola del riquadro in volo stanno in
`preload/vie-dei-riquadri.js`, le stesse della guardia anti-fingerprint): dopo ogni via che inserisce nodi, al load (che per un riquadro vuoto
arriva dentro l'inserimento), dai getter `contentWindow`/`contentDocument` (un riquadro in una radice ombra non sta fra
quelli per indice) e da `window.open`; e lì dentro si legge e si chiede come nella pagina. Resta fuori solo il codice
della pagina che gira **dentro** un inserimento prima che finisca (uno `<script>` o un elemento personalizzato inseriti
insieme a un riquadro con un indirizzo, ancora sul suo `about:blank`, o scritti nello stesso `document.write`): è un
sito che chiude la propria scheda apposta, come potrebbe fare con un ciclo infinito. Resta fuori anche un riquadro
**in volo verso un indirizzo dello stesso sito** (o con `srcdoc`): toccato prima del suo load tiene la finestra
all'arrivo e perde il preload (niente accesso, cookie, menu lì dentro), quindi non si tocca, né lui né, finché c'è,
nessun riquadro alla cieca per indice. Il riquadro inserito vuoto che riceve l'indirizzo dello stesso sito solo dopo
Filo l'ha già toccato all'inserimento, e lì il preload si perde ancora. Quelli di un altro sito in volo si sistemano:
all'arrivo hanno una finestra nuova. I vincoli si guardano su una
copia di soli dati, ed è la copia che va a Chromium: un getter o un Proxy che alla seconda lettura dice desktop
chiuderebbe la scheda anche dalla pagina. La finestra vuota aperta con `window.open` ha `about:blank` come indirizzo:
il sito che chiede lo dice l'origine del suo frame, non l'indirizzo. Prova:
`tests/permessi-riquadro-vuoto.spec.mjs`. Il clic dentro il riquadro di un altro
sito non passa da `input-event`: lo riferisce il preload del frame, e vale per quel riquadro e i suoi antenati. A richiesta in corso, su Linux, `desktopCapturer` con schermi e finestre
insieme torna vuoto: si chiedono a parte. Sentinelle in `tests/unit/permessiPagine.test.mjs`.

# Lo zoom lo tiene Filo, non la pagina

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Lo zoom di una scheda è dell'utente, e quello che lo muove sta
dove il sito non arriva, o ci arriva solo per chiedere:

- **I tasti** (Ctrl/Cmd + / - / 0) li prende il main in `before-input-event`
  (`src/main/tabs/tabZoom.js`), prima del documento e di qualunque riquadro, e
  li consegna al preload del frame principale su `filo:zoom-key`. Il preload
  ha una porta sola (`eseguiZoom`) per tasti, barra dei menu, chat e tasto
  destro, e lì sta l'eccezione dell'editor, che scala il foglio.
- **La rotella premuta la vede il main** (`before-mouse-event`, Electron 44: arriva
  anche dai clic di Playwright, mentre la rotella non ci passa), prima della
  pagina, e la gira al preload (`filo:zoom-medio`): un sito che annulla le
  pressioni (`pointerdown`, e con lui `mousedown`) o che in un riquadro riempito
  da lui ascolta prima di Filo non la spegne più (#686.5, #686.8). Se cade su un
  link o un campo lo sa solo il documento, che la vede anche lui: le due
  segnalazioni si appaiano (chi arriva prima decide, l'altra è la stessa
  pressione), e quella del main da sola aspetta 150 ms e guarda cosa c'è sotto il
  punto, anche dentro i riquadri. Un gesto `medio` con `lascia` è una pressione
  vista e lasciata al sito: conta per l'appaiamento.
- **Ctrl+rotella e pizzico vanno prima al sito, come in Chrome** (decisione
  dell'owner D65). Filo non li annulla: finita la consegna, se nessuno l'ha
  annullato (`defaultPrevented`) zooma lui; una mappa o una lavagna che lo
  annulla se lo tiene. Ctrl +/−/0 e la chat restano sempre all'utente. Uno
  scatto della rotella (`wheelDeltaY` multiplo di 120) è un passo dei tasti,
  i delta continui del pizzico si misurano sullo schermo e non in px CSS, che
  cambiano col livello (`scattoRotella`; prima in giù ogni scatto valeva di più,
  #686.7). La rotella nella modalità e gli ascoltatori restano nel preload: solo
  eventi `isTrusted`, sulla finestra in cattura (prima degli script della
  pagina), e **rimessi** quando il documento cambia radice, perché
  `document.open` cancella gli ascoltatori della finestra insieme ai suoi (la
  stessa regola, per tutto Filo:
  [Un documento riscritto non spegne Filo](un-documento-riscritto-non-spegne-filo.md)).
  Il Ctrl+rotella che Filo non ha visto e il sito non ha annullato esce da
  `zoom-changed`, e il main lo gira al preload su un canale suo
  (`filo:zoom-rotella`). Chromium lo segnala anche quando il preload l'ha già
  preso, e a volte due volte nello stesso istante: il preload lo scarta se ha
  visto una rotella nell'ultimo secondo, e ne tiene uno per scatto (uno scatto
  valeva due passi, #686.1 giro 2).
- **Nei riquadri incorporati** il preload non zooma e non disegna: passa il
  gesto al main (`filo:zoom-gesto`), che accetta solo gesti di forma nota e
  solo da un sottoframe della stessa scheda, e li gira al frame principale. Lo
  stato della modalità rotella fa il giro inverso (`filo:zoom-modalita` →
  `framesInSubtree`), perché il riquadro deve fermare la rotella e i clic.
  Un riquadro che la pagina riempie da sé (about:blank scritto, come gli
  editor di testo ricco) un preload suo non ce l'ha: i suoi gesti li ascolta
  il frame che lo contiene, agganciandolo appena nasce (un osservatore sul
  documento) e quando il puntatore passa sul suo elemento: un puntatore che
  c'era già sopra non ci entra mai, e prima lì Ctrl+rotella e pizzico non
  facevano niente (#686.8). Chi ha un preload suo lo dice con `__filoZoomQui` nel mondo
  isolato, e l'aggancio lo salta: un gesto vale una volta sola. Dentro un
  componente della pagina (shadow DOM) il puntatore arriva col suo ospite: se
  il componente è aperto il riquadro sta nel percorso dell'evento, se è chiuso
  lo si chiede all'albero dei frame (`webFrame`), e ogni figlio si presenta dal
  mondo isolato di Filo (999, dove il sito non arriva) al primo frame che veglia
  (#686.1 giro 3). Agganciato, passa gesti come ogni altro riquadro
  (`gestiDiUnRiquadro`), mai eventi al frame principale: un suo punto misurato
  contro il riquadro con la percentuale cadeva sul numero (#686.1 giro 9).
- **Il clic centrale fuori da Mac e Windows incolla** la selezione del sistema:
  in un campo in cui si scrive (anche un editor in un riquadro) resta al
  sistema, come sui link (`SN_ZOOM.centraleIncolla`). Quando lo prende lo zoom,
  si ferma anche il rilascio, che incollerebbe nel campo col fuoco (#686.1 giro 8).
  Link e campi si leggono da tutto il percorso dell'evento: dentro un componente
  della pagina il bersaglio è solo il guscio (#686.1 giro 9). Il clic che chiude
  la modalità su un campo ci mette anche il cursore.
- **La memoria per sito la tiene Filo** (`src/main/tabs/zoomPerSito.js`):
  `webFrame.setZoomLevel` in Electron è uno zoom temporaneo della sola scheda,
  e la memoria per host di Chromium non si accende (#2767). Ogni livello che la
  porta unica scrive va al main (`filo:zoom-livello`), che lo ricorda per l'host
  della scheda, anche il 100%; a ogni documento nuovo (`did-navigate`) il main
  rimanda al preload il livello del sito (`filo:zoom-ricordato`), che lo applica
  senza contarlo come un cambio dell'utente. Le altre schede già aperte sul sito,
  con la stessa memoria, lo ricevono subito per la stessa strada, come in Chrome
  (#2815.2): rimaste indietro, ci saltavano al primo collegamento. Quali pagine
  hanno la memoria (solo http e https) lo decide `ospiteDelSito`, per chi annota
  e per chi rimette. L'annullo dal filo con le schede del sito chiuse rimette la
  memoria. Le finestre normali ne condividono una, ogni incognito ha la sua.
  Quella normale resta sul disco (`ZOOM_SITI`, decisione dell'owner D-353), solo
  coi siti lontani dal 100%: uno che non c'è si apre già alla dimensione reale.
  Lo zoom di un sito vive finché la cronologia ha una sua pagina: la
  cancellazione che toglie l'ultima, da qualunque strada (passano tutte da
  `cancella` in `ilFilo.js`), toglie la voce e riporta al 100% le sue schede
  aperte, come Chrome; un backup non la riporta se la cronologia non ha pagine
  del sito (`rileggi`). Non si scrive lo zoom dal main con `wc.setZoomLevel`, nemmeno per la scheda
  duplicata o riaperta (anche lei passa da `filo:zoom-ricordato`): su un
  documento senza zoom temporaneo cambia la memoria di Chromium e muove tutte
  le schede del sito. Il livello salvato con una scheda riaperta o duplicata
  vale solo per un sito che la memoria non conosce, per esempio dopo aver
  riaperto Filo (`livelloDaRimettere`): se no la scheda resta diversa dalle
  sorelle e ci salta al primo collegamento (#2815.3). Lo stesso sito in due
  finestre normali segue lo zoom in tutte e due (prova in
  `tests/zoom-per-sito.spec.mjs`).
- **Il campo della percentuale** vale i tasti battuti dopo un clic vero nel
  campo, mai il `value` che ha nel documento: il sito lo scrive anche col
  comando di inserimento testo del browser, che conta come battuto. Si applica
  su Invio, Tab o un clic fuori; un'uscita dal campo (blur) non applica niente,
  perché la può fare anche il sito a metà numero. Mentre il campo è aperto i
  tasti li prende il main prima di qualunque frame (`filo:zoom-campo`), e uno che
  arriva comunque a un riquadro incorporato viene girato al campo: il sito può
  portare il fuoco anche dentro un suo riquadro (#686.1 giro 7). Mentre è aperto
  il campo segue lo zoom vero: uno zoom fatto dopo il clic (rotella, tasti) lo
  riscrive, e alla chiusura vale l'ultima azione, non il numero di prima (#686.6).
- **Il riquadro compare con ogni gesto** (#1284): nella modalità resta finché
  non si esce, con Ctrl +/−, Ctrl+rotella, pizzico, chat o tasto destro si
  mostra di passaggio, senza «rotella per zoomare», e se ne va dopo
  `zoomPagina.riquadroMs` (Preferenze → Avanzate, o a parole). Un clic sul
  numero lo apre per scriverci e ferma il conto finché si scrive. Sull'editor
  mostra il numero del foglio, e anche la modalità rotella passa dalla porta
  unica: scala il foglio, non la finestra (#686.2).
- **Il riquadro con la percentuale** sta nello strato superiore del documento
  (popover), non nel corpo: sopra i frame di un frameset, un dialogo modale e il
  tutto schermo. Col dialogo modale aperto sta dentro il dialogo, perché il
  resto della pagina diventa intoccabile, e a ogni scatto ricontrolla il posto.
  È fatto di elementi HTML anche dove il documento non lo è (un'immagine SVG
  aperta da sola): prima lì la modalità si apriva senza riquadro (#686.1 giro 5).
  Dove sta non decide se si tocca: un clic vero che cade dove si vede il
  riquadro vale per il riquadro, qualunque cosa la pagina gli abbia messo
  sopra o reso intoccabile (un dialogo modale dentro un componente chiuso, uno
  aperto dopo il riquadro); le cifre le prende comunque la finestra. Lo sfondo
  che il sito dà a ogni livello in primo piano (`::backdrop`) lo spegne una
  regola dell'utente con `!important`, che vince su quelle del sito (#686.1 giro 6).
  Lo stile del testo del sito non lo raggiunge: `all: initial` in testa ai suoi
  stili, anche dentro il dialogo. Nello strato superiore vince l'ultimo arrivato,
  quindi mentre è aperto una guardia ogni 250 ms controlla che al suo posto si
  veda lui, e lo rimette in cima se una notifica del sito gli è arrivata sopra
  (#686.1 giro 7). Conta l'arrivo, non solo il punto: una notifica che non
  prende i clic copre lo stesso, e `elementFromPoint` non la vede.
  Sullo schermo ha sempre la stessa misura e lo stesso posto, come i riquadri di
  Filo nella pagina (`src/content/popup.js`): `zoom` CSS a 1/fattore, rimesso
  dalla stessa guardia quando lo zoom cambia altrove. Prima al 300% copriva il
  titolo e al 33% non si leggeva (#686.1 giro 10).

**Il caso.** #686 aveva chiuso tre porte una dopo l'altra (eventi finti, il
marcatore «mi zoomo da solo» scritto dal sito, ascoltatori zittiti dal sito
che si registrava prima). Al quarto giro ne sono uscite altre tre, tutte dalla
stessa causa, gesti e campo che vivevano solo dentro la pagina (#686.1): il
campo riempito con `execCommand('insertText')` e lasciato col blur portava la
pagina dal 200% al 25%; un `document.open` spegneva Ctrl +/-/0, Ctrl+rotella e
clic centrale; un clic dentro un riquadro incorporato portava i tasti dove il
preload dello zoom non c'era, mentre dalla chat lo zoom lì funzionava.

**Cosa resta.** Un sito che riscrive il proprio documento e ci mette dentro,
nello stesso script, un suo ascoltatore sulla finestra arriva prima che gli
ascoltatori di Filo siano rimessi (l'osservatore è un microtask): da lì si
prende la rotella nella modalità; il clic centrale lo vede il main
(`before-mouse-event`), il colpo di rotella con Ctrl non annullato lo recupera
`zoom-changed`, i tasti restano all'utente comunque. Un sito che annulla
Ctrl+rotella o il pizzico se li prende per scelta (D65): lì la pagina si zooma
coi tasti o a parole. Lo stesso vale, di fatto, per chi ne ferma la
propagazione prima di Filo (`stopImmediatePropagation` sulla finestra di un
suo riquadro): la rotella nel main non c'è (`before-mouse-event` non la porta),
e `zoom-changed` non arriva per il pizzico, che non ha scatti. Nelle prove,
Playwright manda tasti e rotella dritti alla pagina: `before-input-event` e
`zoom-changed` non li vedono, e i tasti li prende il preload. Il riquadro con la percentuale sta ancora nel documento:
un sito che lo cerca apposta può nasconderlo o toglierlo, non cambiare il numero
che viene applicato né prenderne i tasti. Toglierlo del tutto dalla pagina vuol
dire una vista di Filo sopra la scheda: l'owner, interpellato su #686.1, l'ha
lasciato nella pagina. Si riapre solo se lo chiede lui. Dentro un componente
chiuso il percorso dell'evento si ferma al guscio: un link lì apre anche la
modalità, e su Linux un campo lì non incolla. Limite accettato dall'owner
(#686.1, ottobre 2026): sono rari, e la modalità si chiude con un clic.

Prove: `tests/zoom-fuori-dalla-pagina.spec.mjs` (con i riquadri riempiti dalla pagina, il frameset, l'SVG, il dialogo modale anche dentro un componente, lo sfondo dei livelli in primo piano, il fuoco portato in un riquadro, la notifica arrivata dopo, lo stile del testo, i link dentro un componente e il clic nell'editor all'altezza del riquadro), `tests/zoom-per-sito.spec.mjs`, `tests/zoom-gesti.spec.mjs` (riquadro di passaggio, campo che segue, passo unico, editor, D65, pressioni spente, Indietro), `tests/unit/zoomPagina.test.mjs`, `tests/unit/zoomGesti.test.mjs`, `tests/unit/zoomPerSito.test.mjs`.

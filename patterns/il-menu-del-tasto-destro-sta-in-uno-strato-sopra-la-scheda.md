# Il menu del tasto destro sta in uno strato sopra la scheda

[← Tutti i pattern](../PATTERNS.md), dove sta sotto [I riquadri di Filo su un sito stanno sopra la scheda](i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md)

Il menu del tasto destro esce dal documento del sito e si disegna in uno **strato di Filo**: una
WebContentsView trasparente per finestra, posata sopra la scheda attiva, con la sua pagina
`filo://menu/`. Il sito non la vede e non la tocca, perché non sta nel suo documento.

- **Perché:** disegnato nella pagina, il menu lo legge e lo preme il sito: la cronologia degli appunti
  letta, un «Incolla» travestito (#586, #589.11, #592.13). L'owner ha deciso di portarlo tutto fuori
  (29/09/2026) con un piano in cinque passi: 1 le prove che lo trovano ovunque sia
  (`tests/helpers/menuContestuale.mjs`), 2 lo strato, 3 il menu nello strato, 4 l'accensione, 5 via la riserva e le
  vecchie difese nella pagina (#1056, fatto: il menu nella pagina e il suo interruttore non ci sono più).
- **L'unico posto del menu**, sui siti e sulle pagine di Filo (#1055.1). Su una pagina di Filo va nello
  strato ogni `SN_MENU.open`: quello di Filo, quello di un elemento con le voci sue (carte della home, titolo
  dell'Editor: il loro `preventDefault` toglie al main il `context-menu`) e quello di un clic su «Altro». Il main lo apre
  subito, al punto che la pagina dice per lo zoom della scheda, solo dal documento principale di una scheda filo://
  (`puntoDiUnaPaginaDiFilo`): un sito resta legato al tasto destro visto dal main. Un menu che la pagina disegna da sé
  (`.sn-select-pop`, col `preventDefault`) vince e resta suo.
- **Nessuna riserva nella pagina (#1056).** APRI ha risposta «mostrato» solo quando la pagina dello strato dice di aver
  disegnato quel menu (`strato:disegnato`); ogni no chiude il menu nel content script e nel documento non entra niente.
  Lo strato che non risponde (non finisce di caricare entro `PRONTA_MS`, o non disegna entro `DISEGNO_MS`, 3 s, in
  `src/main/stratoDelMenu.js`) è guasto: il main scrive l'errore nel registro (`console.error`, che finisce nella
  diagnosi dei feedback), butta la vista e la ricrea, e la cornice dice all'utente che può riprovare
  (`menu_strato_guasto`). Chiuso dall'utente prima di comparire (Esc, altra scheda anche mentre lo strato carica:
  `posa`), la risposta è «chiuso» e niente avviso. Misura del 09/12/2026 (mousedown del tasto destro → menu nel DOM,
  9 aperture): strato mediana 15 ms, massimo 54; il tetto sta molto sopra, così un menu lento non passa per guasto.
  Prove in `tests/menu-strato-di-serie.spec.mjs` («lo strato che non risponde») e `tests/menu-fuori-dalla-pagina.spec.mjs`.
- **Da tastiera** (Maiusc+F10, il tasto Menu: #1295) il content script lo dice ad APRI (`tastiera`): lo strato prende
  la tastiera e il fuoco parte dalla prima voce che riguarda l'elemento; chiuso, la tastiera torna alla scheda e il fuoco
  resta dov'era. Nelle prove i tasti del menu si danno a `menuDi(pagina).tastiera` (`tests/chat-nascoste.spec.mjs`,
  `tests/home-menu-scheda.spec.mjs`).
- **Una vista per finestra, pronta e nascosta.** Nasce dopo la shell e carica fuori dalla finestra (dentro
  si prenderebbe la tastiera di chi scrive); ci entra alla prima apertura. Niente finestra nuova a ogni
  clic, come invece fa `src/main/popup-menu.js` (fuoco a un'altra finestra, trasparenza che su Linux
  dipende dal compositore).
- **Grande quanto la scheda, in cima a tutto tranne la barra laterale**, che resta raggiungibile a menu aperto
  (#871): un'icona si porta dalla barra alla fila del menu e indietro (#1434). Un clic fuori dal menu cade sullo strato: lo chiude e basta, alla pagina sotto
  non arriva. Diversa dalle viste grandi quanto il contenuto
  (`patterns/la-shell-non-disegna-sopra-la-pagina.md`), che rigirano i gesti del vuoto alla pagina.
- **Il punto viene dal `context-menu` della scheda**, `params.x/y`: px della vista, già fuori da zoom e
  riquadri incorporati (Chromium li riporta alla vista principale), uguali con lo schermo al 125%. Mai
  dalla posizione del cursore sullo schermo: su Linux con Wayland non è affidabile. La pagina dello strato
  ha zoom 1, così i suoi px sono quelli del punto.
- **Si chiude da solo** quando cambia la scheda davanti, quando la scheda naviga a un
  documento nuovo, si chiude o il suo renderer muore, entrando o uscendo dallo schermo intero, quando la
  finestra perde il fuoco, con Esc
  (dalla scheda, dallo strato o dalla barra: prima di ogni altro uso del tasto) e con un clic fuori, anche
  sulla barra. Se aveva la tastiera, la restituisce alla scheda.
- **Aperto, per la scheda il puntatore è uscito** (`mouseLeave` dato dal main in `mostra`): senza, la pagina teneva il
  passaggio sul pezzo cliccato finché lo strato restava aperto, il fumetto si teneva il title e un trascinamento
  subito dopo non arrivava (#1055.1; prove `tests/home-tastiera.spec.mjs` «dal tasto destro di un tasto…» e
  `tests/newtab-barra-siti.spec.mjs` «#1657…»).
- **Segue la scheda sotto come il menu nella pagina.** La stessa scheda con l'area cambiata (finestra accorciata,
  barra compatta) non lo chiude: lo strato prende la nuova area e il menu rientra da sé (#500). La pagina che scorre
  chiude il menu normale e lascia quello di una selezione: lo strato non scorre con lei.
- **Anche la finestrella di accesso aperta da un sito ha il suo strato**, grande quanto la finestra: è lì che si
  incollano le password.
- **Il menu ci entra come dati (#1054).** Il content script capisce il contesto come sempre e
  `src/content/menuNelloStrato.js` manda al main una descrizione delle voci (`src/shared/menuDescritto.js`): le
  funzioni restano lì, tenute per numero, e il clic torna come numero. Lo strato disegna con `src/content/menu.js`,
  `src/styles/menu.css` e `src/styles/popup.css` per la spiegazione: lì non c'è un sito, e `menu.js` non ha più difese contro la pagina. Le sezioni che crescono dopo
  (spiegazioni) nascono in un documento senza finestra e arrivano allo strato come HTML ripulito, e un suo collegamento lo apre il content script dalla porta delle uscite; le righe che cambiano
  (correttore, spiegazioni) come aggiornamenti dello stesso menu.
- **Il menu si apre solo dal riquadro del tasto destro appena visto dal main**, entro pochi secondi: un sito non apre lo
  strato. Una voce vale solo dopo un gesto sullo strato che il main ha visto (`input-event`), non per quello che la
  pagina dichiara.
- **Incolla e la cronologia degli appunti non passano dalla scheda.** Lo strato riceve la cronologia dal main; Incolla
  e la voce scelta li legge il main dopo il clic nello strato, e alla scheda arriva solo il testo da scrivere nel campo
  catturato al tasto destro, col fuoco rimesso lì. Il sito vede quello che si incolla, come in ogni browser. Il
  content script della pagina non può chiedere al main né gli appunti né la cronologia (#1056).
- **Alla pagina non si regala il gesto** (`patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md`): la voce
  scelta parte col fuoco tornato alla scheda.
- **Un tasto destro fuori dal menu** chiude e il main lo rigioca sulla scheda: il menu nuovo si apre lì, come oggi. Sul
  Mac vale anche Ctrl+clic, che Chromium consegna come clic sinistro con Ctrl (#1054.3): lo decide `riapreIlMenu` col
  sistema del main, Cmd+clic resta un clic. **Un giro di rotella fuori** passa alla scheda nei due casi, con lo stesso
  `_rigiocaRotella`: il menu di una selezione resta, quello normale si chiude dopo averlo passato (#1054.2).
- **Su un testo selezionato il menu sta accanto, non sopra** (#1450): il content script manda il contorno della
  selezione e l'altezza di riga, lo strato li porta nei suoi px col punto della pagina (`origine`) e `place` usa
  `SN_PLACE.accantoAllaSelezione`: sotto, sopra se sotto non ci sta, al punto se il lato libero è oltre le righe di
  `menuNelloStrato.righeSelezione` (Preferenze → Tasto destro). Il lato si sceglie alla prima posa; un menu che cresce
  oltre scorre dentro.
- **Test:** `tests/strato-del-menu.spec.mjs` (lo strato), `tests/menu-nello-strato.spec.mjs` (il menu, e il sito
  ostile di #586 giro 16), `tests/menu-strato-di-serie.spec.mjs` (riquadro piccolo, strato che non risponde, pagine di
  Filo, chiuso prima di comparire, tempi) e `tests/menu-fuori-dalla-pagina.spec.mjs` (il documento del sito resta
  senza menu, la pagina non chiede appunti né microfono). Gli spec che trovano il menu da `menuDi` lo trovano nello strato da soli; il
  tasto destro si dà alla scheda davanti (`davanti`), e con più finestre lo strato giusto lo dà `stratoConMenu`. Il tasto destro passa da `page.mouse` (lo smistamento di
  Chromium lo porta dentro un riquadro di un altro sito; un `sendInputEvent` andrebbe sempre al documento
  principale). La pagina dello strato e il suo stato si chiedono a `paginaDelloStrato` e
  `statoDelloStrato` in `tests/helpers/menuContestuale.mjs`. Nessuno l'ha provato su un Mac o su un Linux
  desktop vero.

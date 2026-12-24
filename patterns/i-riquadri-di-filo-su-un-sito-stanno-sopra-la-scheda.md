# I riquadri di Filo su un sito stanno sopra la scheda

[← Tutti i pattern](../PATTERNS.md), dove tiene anche [Un avviso su una pagina non sta dentro la pagina](un-avviso-su-una-pagina-non-sta-dentro-la-pagina.md), [Una conferma su un sito sta fuori dal suo documento](una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md) e [Il menu del tasto destro sta in uno strato sopra la scheda](il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md)

Spiegazione e traduzione (la risposta in streaming), Modifica, feedback, attacco red-team e il pannello Aiuto aperti su
un sito non entrano nel documento del sito: si disegnano nello **strato dei riquadri**, una WebContentsView trasparente grande
quanto la scheda, una per pagina, con la sua pagina `filo://riquadri/`. Sulle pagine `filo://` restano nel documento:
lì non c'è codice di altri.

- **Perché:** nel documento, anche dentro uno shadow root chiuso, il sito leggeva quello che l'utente scrive o seleziona
  (`getSelection()` dopo Ctrl+A o una copia, `window.find`, gli `input` che escono dallo shadow), e la ricerca nella
  pagina trovava il testo dei riquadri (#1071, #1509.1) e la domanda e le risposte dell'Aiuto (#1509.3). Nessuna pezza dentro il documento chiude queste strade: il
  testo non deve stare dove il sito lo raggiunge. Stessa cura del menu
  ([Il menu del tasto destro sta in uno strato sopra la scheda](il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md)).
- **Chi apre:** i moduli dei riquadri (`SN_FEEDBACK_UI.open`, `SN_EDITBOX.openEditBox`, `SN_REDTEAM_ATTACK_UI.open`,
  `SN_POPUP.openStreaming`) su un sito chiedono `RIQUADRO_APRI` (`src/content/riquadriSopraLaScheda.js`); il main
  (`src/main/stratoDeiRiquadri.js`) crea o riusa lo strato della pagina e gli consegna la richiesta. Se lo strato non si
  può fare, il riquadro si apre nel documento come prima, non sparisce. Nel documento (anche sulle pagine `filo://`)
  feedback e QR della pagina si montano con `SN_FILO_UI.inPrimoPiano` (`src/shared/filoUi.js`), sulla regola
  `ospite()` di menu e avvisi: dentro la finestra modale aperta o l'elemento a schermo intero, e tornano alla radice
  col loro contenuto quando quel primo piano se ne va (#586.2, `tests/riquadri-strato-in-primo-piano.spec.mjs`).
- **L'Aiuto lavora sulla pagina sotto** (#1509.3): conversazione e pannello stanno nello strato; quello che tocca la
  pagina (la foto, lo schema, le immagini a vista, l'attesa dopo un passo, le azioni del menu, la cornice sul passo
  indicato) lo fa il suo frame principale, `src/content/aiutoPagina.js`. Lo strato chiede `AIUTO_ALLA_PAGINA`, il main
  lo gira alla pagina (`AIUTO_DALLO_STRATO`) e aspetta `AIUTO_ESITO`, con un tetto di tempo per operazione
  (`OP_PAGINA`): chiede solo lo strato, risponde solo il frame principale. Nota, valore proposto e «Accetta» del passo
  stanno nello strato: la pagina gli manda dove sta il bersaglio (`posa`, anche per scostare il pannello) e il clic
  dell'utente sul passo (`azione`), con `AIUTO_ALLO_STRATO`; il valore entra nel campo solo all'Accetta. Nel documento del sito resta la facciata di `SN_SIDEBAR`: apre
  lo strato e tiene lo stato che il pannello le manda, per la barra laterale e il menu. L'uscita di un'azione di pagina
  (cercare, aprire un link) torna allo strato e passa da `runFiloAction`, con la sua conferma. Quello che la facciata
  riceve per il pannello lo gira allo strato con l'apertura: «Valuta» porta il testo del campo e un numero con cui lo
  strato lo rilegge e ci scrive le correzioni (`campo`), le immagini lasciate o arrivate da fuori viaggiano già lette,
  a pezzi sotto il tetto dello strato. Lo strato carica gli stessi script delle pagine interne
  (`tests/unit/contentScriptPreload.test.mjs`), e la sua chiusura per gli allegati non è quella di un riquadro.
- **Lo strato parla come la pagina sotto**, col suo frame principale (`senderInfo` in `src/main/ipc.js`): bozze per
  sito, settings ritagliati, porte aperte ai siti. Non ha un potere in più del content script della pagina, e le spinte
  che vanno alla pagina gli arrivano ritagliate per lei (`spingiAllaScheda`), tranne gli avvisi, che mostra la pagina.
  Non descrive la scheda: per colore, attività, Aiuto e avvisi vale come un riquadro incorporato (`IS_SUBFRAME`).
- **Dentro lo strato gira Filo intero** (menu, correttore, Detta, Modifica sul testo di un riquadro), nel mondo isolato e
  in sandbox come sui siti: `src/preload/riquadri-preload.js`, impacchettato da `src/main/preloadPacchetto.js`.
- **Si posa prima di aprire:** lo strato prende le misure della pagina e il riquadro le aspetta, o una risposta nata in
  una vista larga zero sceglierebbe il lato sbagliato. L'ancora di una risposta arriva in px della pagina e il main la
  porta in px della vista (zoom); da un riquadro incorporato vale l'ultimo punto del puntatore sulla scheda, seguito da
  quando la scheda nasce (non da quando nasce lo strato: la prima risposta finirebbe in alto a sinistra).
- **Subito sopra la sua scheda:** avvisi della barra, conferme, barra laterale e menu restano sopra, come sopra la
  pagina. Si vede solo con la sua scheda davanti, senza l'avviso del sito pericoloso, e solo se ha qualcosa aperto.
- **La cornice:** la vista è grande quanto la scheda, così i riquadri si posano come nella pagina, ma una `View` la
  ritaglia alla zona dei pezzi a schermo (con un margine per l'ombra), che lo strato ridice a ogni cambio. Fuori dalla
  cornice la pagina riceve i suoi gesti veri: trascinamenti, file dal computer, dita, che il vuoto non sa rigirare (con
  l'Aiuto aperto, che resta, era la pagina intera a non riceverli). Chromium ritaglia anche i trascinamenti solo se la
  vista è stata attaccata già tagliata: la si riattacca alla prima volta che la cornice la taglia (`_riattacca`). Un
  pezzo senza una scatola sua (il menu, nell'ombra) o un modale fanno la cornice grande quanto la scheda.
- **Il vuoto è della pagina:** dentro la cornice, fuori dai riquadri, clic, rotella e trascinamenti tornano alla scheda
  (`src/main/vuotoDellaVista.js`, `src/renderer/vuoto.js`), solo se veri, perché lì arrivano come gesti dell'utente;
  il dito che scorre passa come rotella, e un trascinamento che entra nel vuoto (un file, un pezzo di pagina) toglie lo
  strato finché il mouse non torna sulla pagina, perché un rilascio non si può rigirare; torna prima se il puntatore
  arriva sopra un riquadro (lo strato manda al main le scatole dei pezzi), così un pezzo di pagina si trascina nella
  casella dell'Aiuto passando dal margine dell'ombra;
  un riquadro che copre la pagina (feedback, Modifica, red-team) è tutto suo. Per la barra laterale lo strato non copre
  la pagina (`paginaScoperta`): le sue azioni di pagina e l'icona Aiuto restano, e un input sullo strato vale come sulla
  pagina. Un gesto sullo strato è dell'interfaccia di Filo (`gestoNelloStrato`): vale per gli appunti e
  il menu di Filo, mai per finestre e permessi del sito.
- **Tastiera ed Esc:** chi apre un riquadro ci scrive, quindi lo strato prende la tastiera; mentre nasce (uno strato
  freddo tarda qualche decimo) i tasti che scrivono battuti sulla pagina si trattengono e gli arrivano dopo, o tornano
  alla pagina se la tastiera resta a lei o l'utente ci clicca; le scorciatoie no, agirebbero due volte (`scrive`,
  sentinella in `tests/unit/riquadriSopraLaScheda.test.mjs`), tranne quelle di modifica: alla pagina l'incolla darebbe gli
  appunti (#1623.3) e Ctrl+A la selezione del sito (#1509.5), quindi si trattengono e tornano come comandi (`modifica`); se
  lo strato non arriva si perdono. Un tasto lasciato si trattiene solo se era stato premuto mentre si tratteneva. La
  scorciatoia dell'Aiuto trattiene già dal suo tasto (`prenota`, #1509.10), prima che la pagina chieda il riquadro; se in
  un secondo la richiesta non arriva i tasti tornano alla pagina. Lo strato riferisce il suo stato dopo ogni apertura,
  anche se non è cambiato (l'Aiuto già aperto chiesto di nuovo): è quel messaggio a passargli la tastiera trattenuta,
  e senza i tasti aspetterebbero secondi e poi andrebbero al sito (#1879). Quando non ha più niente la rende alla pagina; un riquadro che copre la pagina e torna a vedersi (cambio di scheda, lo scatto del feedback) se la
  riprende, e così lo strato dove l'utente scriveva l'ultima volta (`scriveQui`: la casella dell'Aiuto, tornando da
  un'altra scheda o dalla barra), o i tasti andrebbero al sito. Esc premuto sulla pagina chiude il riquadro più in alto prima di ogni modalità (l'Aiuto non si
  chiude con Esc, come nella pagina, e con solo lui aperto il tasto resta della pagina); la scorciatoia che
  lavora sulla selezione va nello strato se la tastiera è lì. I tasti che la scheda prende prima della pagina (chiudi,
  apri, indietro, salto di scheda, barra laterale) valgono anche scrivendo nello strato, per la scheda sotto
  (`tastoDellaScheda`). Così lo zoom: Ctrl +/-/0 e Ctrl+rotella sopra un riquadro vanno alla pagina
  (`zoomDaTasto`, `rotellaZoom` in `src/main/tabs/tabZoom.js`), lo strato resta a zoom 1.
- **Sostituisci torna alla pagina:** il campo e la selezione della Modifica restano nel content script che l'ha chiesta;
  dallo strato torna solo il testo scelto (`RIQUADRO_SOSTITUISCI`), col fuoco già rimesso alla scheda.
- **La foto della scheda vede i riquadri** (#1509.4): feedback, Screenshot, ritaglio, contagocce, Aiuto e modello hanno
  uno scatto solo, `fotoDellaScheda` in `src/main/services/fotoDellaPagina.js`, che posa lo strato a schermo
  (`stratoDaFotografare`) sopra la pagina, dove lo vede l'utente; le coperture dei campi segreti vanno sopra tutti e
  due. Il feedback si nasconde prima dello scatto, come nella pagina. Prova: `tests/riquadri-sopra-il-sito-come-nella-pagina.spec.mjs`.
- **Vita:** lo strato se ne va con la pagina (navigazione, chiusura, renderer morto), e con lui l'Aiuto, che lo dice alla
  pagina; vuoto resta pronto un minuto, poi libera il suo processo, e il suo vuoto smette di seguire il puntatore della
  pagina: un ascoltatore rimasto a cercare la vista buttata era un errore del processo principale, cioè Filo bloccato.
  Un Aiuto chiuso mentre Filo risponde lo tiene vivo: la risposta resta da aprire. L'Aiuto sale sopra la pila degli
  avvisi della barra come nella pagina: il main scrive `--filo-avvisi-barra` anche nello strato; e dice alla pagina
  quando sta nel suo angolo, perché gli avvisi di lei gli si mettano a sinistra. Anche la finestrella di accesso ha il
  suo, grande quanto la finestra.
- **Nasce prima del riquadro** (#1509.2): un tasto destro o una selezione veri sulla pagina (`RIQUADRI_PREPARA`, da
  `src/content/riquadriSopraLaScheda.js`) lo fanno nascere, così il primo riquadro non aspetta i decimi di secondo della sua nascita; uno
  preparato e mai usato se ne va dopo lo stesso minuto (`prepara`). Misure e scelta: domanda D-456;
  prova `tests/strato-dei-riquadri-pronto.spec.mjs`.
- **Test:** `tests/riquadri-fuori-dal-sito.spec.mjs` e `tests/aiuto-fuori-dal-sito.spec.mjs` (la lamentela: il sito non
  legge niente, nemmeno cercando, né riceve la foto lasciata o incollata nel feedback (#1623.3); l'Aiuto lavora sulla pagina; con lui aperto un trascinamento vero arriva alla pagina,
  coi gesti del sistema di `tests/helpers/gestiVeri.mjs`, solo su Linux con X), e gli
  spec che guardano i riquadri con `tests/helpers/riquadri.mjs`, che li trova nella scheda o nello strato
  (`nelloStrato`, `paginaDelloStrato`) e ci clicca col mouse dello strato. Nessuno l'ha provato su un Mac o su un Linux
  desktop vero.

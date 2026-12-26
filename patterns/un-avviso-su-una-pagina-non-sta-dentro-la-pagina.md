# Un avviso su una pagina non sta dentro la pagina

[← Tutti i pattern](../PATTERNS.md), dove sta sotto [I riquadri di Filo su un sito stanno sopra la scheda](i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md)

Un avviso che protegge l'utente **da** una pagina (il sito pericoloso, il sito
sospetto) si disegna in una **vista sopra la scheda**, mai nel documento della
pagina: lì dentro lo script del sito sente quello che ci si scrive, lo copre e
lo cancella.

## Il caso (#813.5)

L'avviso del sito pericoloso era una modale in uno shadow root dentro la pagina
segnalata. Tre strade portavano allo stesso stato, «la password arriva a chi la
vuole rubare»:

- **sentire**: il mondo isolato separa gli oggetti JavaScript, non gli eventi.
  `keydown` e `input` sono *composed*, attraversano lo shadow e arrivano agli
  ascolti della pagina su `window`: chi scriveva la password nella casella del
  «confermo» la consegnava carattere per carattere;
- **coprire**: un `popover` della pagina, aperto dopo, entra nello strato in
  cima sopra la modale e la nasconde, mentre i tasti continuano ad andare nella
  casella invisibile;
- **cancellare**: `document.write` a caricamento finito, o la sostituzione dei
  figli di `<html>`, butta via anche il nostro nodo. Il kit di phishing che
  mostra «Caricamento…» e poi riscrive la pagina toglieva l'avviso per sempre.

Ogni pezza dentro la pagina (riaprire la modale, rimettere l'host in fondo,
osservare lo strato in cima) chiudeva una porta e ne lasciava altre: la pagina
ha sempre l'ultima parola sul proprio documento. E dentro la pagina il menu del
tasto destro di Filo restava sotto la modale, inerte.

## La regola

- **La vista**: `src/main/avvisoSito.js`, una per finestra, nata al primo avviso
  e tenuta (nascosta) per i successivi, così il prossimo copre subito. Pagina
  `filo://shell/avviso-sito.html`, preload minimo (lo stato entra; scelta e
  punto del tasto destro escono, con l'id della scheda che si vedeva).
- **Copre la scheda intera**, con i suoi bordi, in cima alle schede e sotto gli
  avvisi della barra (`layout()` posa prima lei, poi `avvisi`). Il fondo scuro
  lo disegna la **pagina dell'avviso**: quello della vista (`setBackgroundColor`)
  non si vede sopra un'altra vista, quindi al primo avviso di una finestra, nei
  millisecondi in cui la sua pagina si carica, la scheda si vede ma clic e tasti
  sono già della vista. Il `backdrop-filter` non attraversa le viste: il fondo è
  quasi opaco.
- **Il sito vale anche fuori dalla sua pagina web**: un documento `blob:` si
  giudica come la pagina che l'ha creato (nella scheda o in una scheda aperta da
  lei), e una finestrella di accesso con un sito da avviso torna in una scheda,
  dove l'avviso c'è. Una pagina sotto l'avviso non apre finestrelle.
- **Una finestrella segue la scheda che l'ha aperta.** Il suo sito è l'origine
  del documento, non l'indirizzo: una pagina vuota scritta dall'apritore è sua.
  Quando la scheda riceve l'avviso, ogni sua finestrella dello stesso sito torna
  in una scheda; un verdetto in ritardo vale finché il sito è lo stesso, anche
  con l'indirizzo cambiato sul posto. Giudicarla solo dal proprio indirizzo nel
  momento del verdetto ha lasciato aperte due porte (#813.5, giro 2).
- **Lo stato sta nel main, per scheda** (`tab.sbAvviso`, `_sbMostra` in
  `src/main/tabs/tabSafebrowse.js`). Il content script manda solo indirizzo e
  indizi; un verdetto in ritardo per un sito da cui la scheda è andata via non
  vale; una pagina che non è un sito (filo://, about:blank) toglie l'avviso.
- **La tastiera è dell'avviso**, al contrario degli avvisi della barra. Quando
  compare la prende a chi scriveva nella pagina (la barra che scrive la tiene);
  `_tastieraAllaSchedaAttiva` la dà all'avviso se la scheda è coperta; se il
  fuoco torna alla pagina (finestra che torna in primo piano, menu che si
  chiude, `focus()` della pagina) torna all'avviso al giro dopo; e un tasto che
  arrivasse comunque alla scheda coperta viene fermato (`before-input-event`).
  Il mouse non si può fermare così: lo ferma la vista sopra.
- **I tasti del browser** (Ctrl+T/W, Alt+cifra, indietro) premuti nell'avviso li
  decide la scheda: la vista li rigira al suo `before-input-event`, marcati
  `daAvvisoSito` perché la guardia qui sopra li lasci passare.
- **Le scelte le valida il main**: «Procedi» solo con «confermo» scritto e solo
  sul pericoloso; i messaggi che una pagina raggiunge non portano più né
  conferma né chiusura.
- **Il tasto destro** apre il menu di Filo (finestra figlia, sopra tutto).
  Quello che si fa *sul* sito sotto l'avviso — chiedere a Filo, segnalare il
  falso allarme — si fa in una scheda di Filo che se lo prende all'apertura
  (`CASA_RICHIESTA`, una volta sola): un pannello nella pagina starebbe sotto
  l'avviso, e se fosse sopra la pagina sentirebbe quello che ci si scrive.
- **Un link da avviso si ferma prima di aprirsi** (#965). I link della pagina
  passano dai soli controlli locali appena compaiono (`SAFEBROWSE_LINKS`, a
  lotti e a fette; il verdetto resta nel main, per scheda), e al clic lo stesso
  avviso copre la pagina da cui il link parte, con `prima` nello stato. Tutte le
  porte di un clic passano da `_sbPrimaDelClic`: stessa scheda (`will-navigate`),
  scheda nuova o Ctrl+clic (`setWindowOpenHandler`), menu di riserva; un link
  mai esaminato si giudica lì. «Non aprire» lo toglie e basta; la conferma fa
  l'apertura chiesta e segna la scelta sulla scheda dove il sito si apre, così
  non si ripete a pagina aperta. Il verdetto della pagina che risulta pulita non
  lo toglie, un documento nuovo sì; l'avviso della pagina stessa ha la
  precedenza. Prima del clic nessuna rete.
- **Un file travestito si giudica dal nome, non da dove viene** (#965): uno
  scaricamento passa da `_sbPrimaDelClic` col nome del file anche quando la
  pagina lo costruisce da sé (blob:, data:: vale il sito della pagina, e
  confermato la pagina lo riscarica col suo nome) e anche su un sito
  dell'elenco dei fidati, che certifica chi è il sito, non i suoi file.
- **Il «Continua» del sospetto si arma dopo un secondo**: l'avviso compare
  mentre l'utente scrive o clicca nella pagina, e quell'Invio non è per lui
  ([Una conferma non è un avviso sopra un fatto già compiuto](una-conferma-non-e-un-avviso-sopra-un-fatto-gia-compiuto.md)).

## Lo schermo pieno chiesto da una pagina (#1526)

Una pagina che a un clic si prende lo schermo pieno copre schede e barra delle
applicazioni, e può disegnarci una finta finestra di Filo o un finto dialogo del
sistema. L'avviso è una pillola in alto al centro, «<sito> è a schermo intero ·
Esc per uscire», in `src/main/avvisoSchermoPieno.js`: stessa regola della vista
sopra la scheda, con tre differenze, perché qui la pagina non è da fermare ma
da nominare.

- **Copre solo sé stessa** (più il margine dell'ombra, che rigira i gesti alla
  pagina): il video sotto resta della pagina.
- **Non tiene la tastiera**: l'Esc deve arrivare alla guardia della scheda
  (#514, #648). Un clic le dà il fuoco e lei lo rende al giro dopo; un Esc
  premuto in quel momento vale quello della barra ed esce.
- **Il nome è l'host del frame che ha chiesto**, letto nel main dal gestore dei
  permessi (`requestingUrl`), mai il titolo: un riquadro di un altro sito si
  nomina accanto alla pagina, e un indirizzo senza host dice il tipo di pagina.
  Compare solo per lo schermo pieno chiesto dalla pagina, non per quello di
  Filo; va via dopo la durata delle Preferenze, all'uscita e cambiando scheda,
  torna tornando sulla scheda o col puntatore sul bordo alto. Non si spegne: è
  l'unico segno che quello che si vede non è più Filo.

`tests/avviso-schermo-pieno.spec.mjs`.

Vicini: [La shell non disegna sopra la pagina](la-shell-non-disegna-sopra-la-pagina.md)
(la vista in cima), [Un pezzo di Filo dentro un sito ubbidisce solo
all'utente](un-pezzo-di-filo-in-un-sito-ubbidisce-solo-all-utente.md) (quello
che resta nel documento del sito, e il suo limite: il sito può coprirlo).

## Provarlo

`tests/safebrowse.spec.mjs`. I locator e la tastiera di Playwright vanno
diritti al renderer che indichi, scavalcando sia la pila delle viste sia il
fuoco: non dicono cosa vede e dove scrive l'utente. Quindi si guarda la
copertura dal main (la vista è quella dell'avviso, in cima, con i bordi della
scheda, e il fuoco è suo) e si scrive come la tastiera vera, nel webContents
che ha il fuoco (`getFocusedWebContents().sendInputEvent`); la pagina tiene il
conto dei tasti che sente e deve restare a zero.

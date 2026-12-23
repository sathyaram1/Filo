# Esc chiude prima il riquadro aperto, poi la modalità

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Un Esc che il main intercetta per uscire da una modalità (oggi lo
schermo intero) non è suo finché la pagina non ha finito col tasto. Il main
mette l'uscita **in attesa** e la fa partire solo se nessuno se l'è preso. Chi
se l'è preso non deve dirlo a nessuno: lo si vede da fuori, perché il riquadro
che si chiude sparisce. Nessun riquadro si iscrive da nessuna parte e nessuno
deve ricordarsi di dichiarare niente.

**Il caso.** #514 chiedeva che Esc facesse uscire dallo schermo intero. La prima
soluzione lo intercettava in `before-input-event`, cioè prima che il documento
lo vedesse: da lì lo schermo intero si spegneva sempre, ma i riquadri di Filo
restavano aperti sopra la pagina. La seconda insegnava al main tre riquadri —
il menu del tasto destro, la risposta, l'immagine della gestione feedback — che
gli annunciavano apertura e chiusura. Un giro dopo si sono trovate cinque
porte identiche che quell'elenco non conosceva: l'immagine ingrandita nella
home, quella nella pagina dei feedback, la domanda di conferma, il QR code,
la selezione di una parte dello schermo. Una lista scritta a mano invecchia
male: chi scrive il riquadro numero sette non sa che esiste.

La terza soluzione tolse la lista e chiese invece una riga a ogni riquadro
(`preventDefault()` più `stopPropagation()` nel proprio gestore). Un giro dopo
saltarono fuori altre quattro porte, tutte dentro le pagine di Filo: il menu di
ordinamento e la barra di ricerca della gestione, il menu del tasto destro sul
titolo nell'editor, il menu del tasto destro nella cronologia. Nessuno di loro
sapeva di doverla scrivere, quella riga. **Una regola che chiede qualcosa a chi
scrive il riquadro nuovo è una lista travestita**: non serve tenerla
aggiornata, ma si scopre incompleta esattamente allo stesso modo, un giro per
porta.

**Come si decide, oggi.** Il main (`handleFullscreenEscape` in
`src/main/tabs.js`) distingue tre casi:

- tasto dalla barra di Filo, o da una scheda che non è quella davanti: la
  pagina non lo vedrà mai, si esce subito;
- tasto dalla pagina che è entrata a schermo pieno col suo pulsante (player
  video): è suo, come prima;
- tasto dalla pagina davanti: l'uscita va **in attesa** (`ESC_ATTESA_MS`) e non
  si fa nessun `preventDefault`, così il tasto arriva al documento.

Nel documento, `src/content/content.js` guarda tre cose a giro finito (un
`setTimeout(0)` dopo il keydown) e, se nessuno l'ha usato, chiede l'uscita:

- **i pezzi di UI che abbiamo disegnato noi e che c'erano un istante prima.**
  L'elenco lo tiene `SN_FILO_UI.aperti()`, e ci finisce solo chi passa da
  `mark()`. Chi si chiude si stacca dal documento: se uno di quelli è sparito,
  il tasto era suo. Si guardano uno a uno e non quanti sono, perché nello stesso
  istante ne può nascere un altro (chiudendo la selezione di un'area compare
  l'avvisino che dice com'è andata).
- **su una pagina di Filo**, in più, che la pagina si sia **alleggerita** nel
  giro del tasto: un elemento in meno nel documento, o uno in più nascosto. I
  riquadri che disegnano le pagine interne (i menu del tasto destro della
  cronologia e dell'editor, il menu di ordinamento e la barra di ricerca della
  gestione) non passano da `mark()` e non dichiarano niente; sparire è l'unica
  cosa che fanno tutti. Conta solo quella direzione: una pagina che sta
  **aggiungendo** roba, come una risposta che arriva a pezzi, non deve poter
  rivendicare il tasto.
- **su una pagina di Filo**, sempre in più, che qualcuno abbia consumato il
  tasto: lì tutto quello che c'è sullo schermo è roba nostra, comprese le
  immagini a tutta pagina, che non si staccano dal documento ma si accendono
  con una classe. Sui siti no: un sito che si mangia i tasti non deve poterci
  chiudere dentro allo schermo intero.

**L'attributo dice «saltami», l'elenco dice «l'ho disegnato io».** Sono due
domande diverse e una sola non basta per entrambe. `data-sn-ui` sta nel
documento, e il documento è del sito: a chi cammina sulla pagina per tradurla
l'attributo basta (un sito che se lo mette addosso si esclude dalla traduzione, e
peggio per lui), ma a chi decide di chi era un tasto no. Un sito che si marcava
un elemento invisibile e se lo toglieva a ogni Esc si teneva l'utente dentro
allo schermo intero a tempo indeterminato. L'elenco vive nel mondo isolato dei
content script e la pagina non può scriverci: da lì passa la decisione.

La stessa regola è tornata sullo zoom (#686, primo giro di verifica), e vale la
pena rileggerla lì perché la forma era diversa. Il menu del tasto destro
chiedeva «a quanto sta lo zoom?» e «riportalo al 100%» con due eventi sul
documento, e la pagina dell'editor si tirava fuori dallo zoom della finestra con
un attributo. Nessuna delle due cose è un attributo di stile: sono un canale e
una dichiarazione di competenza, cioè proprio le domande a cui il documento non
può rispondere. Un sito rimetteva la pagina alla dimensione reale quando voleva,
o si dichiarava padrone del proprio zoom e si rendeva impossibile da ingrandire,
con Filo che rispondeva «fatto» a una pagina ferma. La cura è la stessa di qui:
il canale è una funzione nel mondo isolato, dove il menu già vive, e
l'attributo lo si guarda solo sulle pagine di Filo.

**Non si resta mai chiusi dentro.** È la parte che conta più della regola, e
nessuna prova vale all'infinito. Se la pagina non risponde affatto (nessun
content script, renderer bloccato) il main esce da solo allo scadere
dell'attesa. Se qualcuno rivendica ogni Esc, il conteggio delle rivendicazioni
di fila lo ferma.

**I tetti si contano separati, per FORZA della prova, non per pagina.** È il
difetto del giro 7: contando insieme prove che non valgono uguale, due riquadri
aperti insieme sopra una pagina di Filo costavano la modalità — il primo Esc
chiudeva quello sopra, il secondo chiudeva quello sotto **e** spegneva lo
schermo intero, che nessuno aveva chiesto di lasciare (la ricerca della gestione
sotto l'immagine a tutta pagina; la domanda di conferma sopra l'immagine
ingrandita della home). Il taglio giusto è quello che si è visto succedere:

- **prova forte** — qualcosa è sparito davvero: un pezzo nostro staccato dal
  documento, o (solo su una pagina di Filo) la pagina che si è alleggerita.
  Tetto **dieci**, e il numero ha una storia: era tre, «più di quanti riquadri
  se ne possano impilare». Non era vero — una risposta ne apre un'altra, e
  sopra ci sta ancora un menu del tasto destro — e il quarto Esc di quattro
  riquadri impilati portava via la modalità (#648). Il tetto è la rete contro
  una pagina che mente, non il budget di chi usa Filo: dimensionarlo sulla pila
  vera, con margine, costa solo qualche Esc in più a chi resta chiuso dentro da
  un sito ostile, e quello è il verso giusto dell'errore.
- **prova debole** — nessuno si è visto sparire, ma su una pagina di Filo
  qualcuno il tasto se l'è preso. Tetto **uno**: chi si prendesse ogni Esc
  senza chiudere niente si ferma al secondo.

Una prova forte riazzera il conto delle deboli: la pagina sta dimostrando di
fare qualcosa, non di mangiare tasti. Entrambi i conteggi tornano a zero appena
l'utente fa qualcos'altro, così riaprire un'immagine le ridà il suo tasto. Il
caso peggiore è un'uscita in ritardo, mai una modalità senza uscite.

**Il tetto che vale sta nel main, non nella pagina.** Il conteggio tenuto dal
content script è il primo filtro, non la garanzia: sta nel mondo isolato, ma
vive dentro la pagina, e il documento arriva a farlo ripartire da zero. Un sito
scritto apposta se ne serviva così: teneva da parte un riquadro di Filo vero
(il menu del tasto destro appena chiuso resta un nodo del suo documento), se lo
riattaccava invisibile e se lo ristaccava a ogni Esc per far credere che il
tasto fosse servito a chiudere qualcosa di nostro, e intanto azzerava il conto
con un `mousedown` finto fabbricato dal documento. Sei Esc, dentro. Per questo
lo stesso tetto (`ESC_RIVENDICAZIONI_MAX` in `src/main/tabs.js`) è contato
anche dal main, che conta le rivendicazioni arrivate mentre un'uscita era in
attesa e, superato il tetto, smette di credere alla pagina ed esce. Riparte
da zero solo su cose che la pagina non può fabbricare: l'input vero
(`input-event` della WebContents, tutto tranne l'Esc stesso) e il cambio di
modalità. **Regola generale: un limite contro l'abuso di una pagina non può
essere contato dentro quella pagina**, per isolato che sia il mondo in cui
gira. La prova sta in `tests/verifica/514/verify-514-g6.spec.mjs` («sito ladro»), con la
controprova della stessa pagina senza gli eventi finti.

**Al tetto si esce, ma il tasto non si ruba.** Arrivato al tetto il main faceva
`preventDefault`, cioè si riprendeva l'Esc prima che il documento lo vedesse: il
riquadro in cima restava aperto **e** la modalità se ne andava. È esattamente il
danno che questo pattern esiste per evitare, fatto da noi nel punto in cui
smettiamo di credere alla pagina (#648). Non crederle vuol dire uscire lo
stesso, non scavalcarla: l'uscita parte subito e il tasto prosegue verso il
documento, così il riquadro si chiude comunque. La regola generale: **un limite
dice quando smetti di aspettare, non ti autorizza a prenderti quello che stavi
aspettando.** La prova sta in `tests/esc-riquadri-schermo-intero.spec.mjs` (una
pila più alta del tetto: quando la modalità si spegne, sullo schermo non resta
un riquadro in più di quelli che l'utente non ha ancora chiuso). Che i due
tetti non si scollino — quello del main sotto quello della pagina rifà il danno
da solo, perché il main esce mentre la pagina rivendica ancora — lo tiene
`tests/unit/escTetti.test.mjs`.

**Un tasto che serve a USCIRE non vale come gesto per ENTRARE.** Dal momento in
cui l'Esc arriva al documento — e ci deve arrivare, è il tasto che chiude i
riquadri — il browser lo conta come gesto dell'utente, esattamente come un clic.
Una pagina che chiede lo schermo pieno dentro il proprio gestore dell'Esc lo
otteneva quindi senza che nessuno avesse cliccato niente, e da lì il tasto di
#514 diventava un testa o croce: un Esc esce, il successivo rientra, perché la
modalità tornava «della pagina» e l'Esc dopo era suo (deroga del player video).
Lo stesso valeva fuori dallo schermo intero, dove un solo Esc regalava tutto lo
schermo al sito, barra di Filo compresa, senza avviso. Il rifiuto sta nel
gestore dei permessi della sessione (`installaPermessi` in `src/main/tabs.js`):
il permesso `fullscreen` si nega quando l'ultimo input vero di quella scheda era
un Esc, e si concede tutto il resto — senza gestore Electron concede, quindi il
`callback(true)` finale tiene il comportamento di prima su ogni altro permesso.
Rifiutare **lì** e non a cose fatte è l'unico posto che funziona: quando arriva
`enter-html-full-screen` la finestra è già passata a tutto schermo (l'evento
della finestra arriva prima) e la modalità è già stata adottata. Lo stato
«l'ultimo tasto era l'Esc» si scrive in `before-input-event`, che arriva prima che
il documento veda il tasto, e si cancella al primo input che Esc non è — un
clic, un'altra lettera. La prova sta in `tests/verifica/514/verify-514-g7.spec.mjs` e
`tests/verifica/514/verify-514-g7b.spec.mjs`, con la controprova della stessa pagina senza
quella riga.

**«Sparito» vuol dire anche dentro una nostra radice, non solo la radice.** Il
giro 8 ha trovato l'ultima porta di questa famiglia: su un SITO, l'immagine
ingrandita dello screenshot allegato al box «Invia feedback» si apre DENTRO il
box, che resta attaccato al documento. A chiudersi era un pezzo interno, quindi
nessuna radice nostra si staccava da niente, e su un sito le altre due prove non
valgono: il primo Esc chiudeva l'immagine e portava via anche lo schermo intero.
Guardare solo `isConnected` della radice è di nuovo una lista travestita, che
copre i riquadri di primo livello e non quelli annidati. Quindi di ogni radice
nostra si guarda anche il **sottoalbero**, con lo stesso metro della pagina di
Filo (un elemento in meno lì dentro, o uno in più nascosto), e su un sito vale
lo stesso perché quel sottoalbero l'abbiamo disegnato noi. Il prezzo è un falso
positivo possibile: un pezzo dentro una nostra radice che sparisce da solo nel
millisecondo dell'Esc (un avviso che scade nel contenitore degli avvisi) fa
credere che il tasto fosse suo. Costa un Esc in più, ed è la direzione giusta
dell'errore. La prova sta in `tests/verifica/514/verify-514-g8.spec.mjs`, con la controprova
dello stesso box sulla home di Filo.

**Chi apre un riquadro nuovo non deve fare niente.** Un riquadro disegnato sopra
un sito passa già da `SN_FILO_UI.mark()`, perché il marchio serve anche a chi
traduce la pagina; uno disegnato da una pagina di Filo non deve nemmeno quello,
gli basta chiudersi. Un riquadro aperto dentro un altro riquadro nostro non
deve marcarsi: basta che sparisca. Le prove stanno in
`tests/esc-riquadri-schermo-intero.spec.mjs` (cinque famiglie di riquadri sopra
i siti) e in `tests/verifica/514/verify-514-g5.spec.mjs` (quattro riquadri delle pagine di
Filo, più il sito che si traveste da riquadro nostro).

**Chi disegna la UI di Filo sono TUTTI i frame, quindi l'annuncio va a tutti.**
Dentro i riquadri incorporati di un sito (un video, una mappa, un blocco
commenti) girano gli stessi pezzi di Filo della pagina che li ospita: lì si apre
il menu del tasto destro, e lì si decide di chi era l'Esc. L'annuncio del cambio
di modalità partiva verso il solo frame principale (`webContents.send`), così un
riquadro incorporato che c'era già quando la modalità è cambiata non lo sapeva
mai più: la sua voce del menu diceva «Schermo intero» a chi ci era già dentro e
«Esci da schermo intero» a chi ne era già uscito — e cliccarla ci rimetteva —
mentre il suo Esc chiudeva il menu portandosi via anche la modalità, perché
quel frame credeva di non essere a schermo intero e non rivendicava niente. Ora
`_broadcastToViews` percorre `mainFrame.framesInSubtree`. La regola generale:
**uno stato che ogni frame usa per decidere va annunciato a ogni frame**; il
frame nato dopo se lo chiede da solo (`MSG.FULLSCREEN_STATE`), ma quello nato
prima può saperlo solo se glielo si dice. La prova sta in
`tests/verifica/514/verify-514-g9.spec.mjs`, con la controprova del riquadro incorporato nato
mentre la modalità era già accesa.

**Un tasto che il browser si prende va CHIESTO, non aspettato.** Il giro 10 ha
trovato l'ultima famiglia, ed è quella che l'utente incontra più spesso: lo
schermo pieno che si è preso il SITO col pulsante del suo lettore video. Lì
l'Esc il browser se lo mangia per uscire, e il documento non lo vede mai: la
traccia dei tasti della pagina resta vuota, nessun riquadro di Filo può
reagire, e il primo Esc portava via la modalità lasciando aperto quello che
stava sopra la pagina (il menu del tasto destro, il QR, e per costruzione ogni
altro). Nemmeno il main lo vedeva, perché in quella modalità
`before-input-event` non arriva affatto: non c'era niente da intercettare.
Il tasto però si può chiedere. `navigator.keyboard.lock(['Escape'])` dice al
browser «l'Esc lo gestisco io», e da lì il tasto ricomincia a passare da dove
si decide: main, poi documento, poi la regola di sempre. Filo lo chiede solo
mentre ha qualcosa di suo aperto sopra la pagina (l'avviso arriva da
`SN_FILO_UI.onMark`, l'unico punto da cui passa ogni riquadro disegnato sopra
un sito) e lo restituisce appena non gli resta niente aperto. Il menu del tasto
destro nasce in uno strato sopra la scheda e la pagina non lo sa aperto: per lui
glielo dice il main appena lo mostra (`chiediEscSopraLoSchermoPieno`, #3421).
Chiederlo sempre
avrebbe portato via i tasti a chi se li era presi lui — un gioco, un desktop
remoto — per un tasto che in quel momento non serviva a nessuno. Dove il
browser non lo presta (una pagina non sicura, dove l'API non esiste) resta il
comportamento di prima. La regola generale: **prima di aspettare un tasto,
chiediti se qualcun altro se lo prende prima di te**; quando è il browser, non
c'è ordine di intercettazione che tenga, si chiede.
La stessa famiglia porta con sé il nome della voce: quello guarda anche lo
schermo pieno della PAGINA, quindi si ridisegna anche sul `fullscreenchange`
del documento e non solo sull'annuncio del main, che arriva mentre il documento
sta ancora uscendo. Le prove stanno in `tests/verifica/514/verify-514-g10.spec.mjs`, con le
controprove della stessa pagina senza niente aperto sopra e della modalità di
Filo.

**Aspettare di vedere chi ha usato il tasto vale solo se i nostri lo vedono
per primi.** La regola guarda il tasto a giro finito, e
presuppone che i riquadri di Filo l'abbiano ricevuto. Un sito che ascolta l'Esc
in cattura sulla FINESTRA (molti lo fanno per chiudere le proprie finestre) e lo
ferma arriva prima di ogni riquadro, che ascolta sul documento: il menu restava
aperto, non spariva niente, e la modalità se ne andava (#859). È lo stesso danno
di #514 da una porta che nessuna attesa può chiudere, perché il tasto ai nostri
non arriva proprio. Il primo ascolto della pagina è nostro (il ponte di
`src/preload/page-preload.js`, a document_start, prima di qualunque script del
sito), e da lì l'Esc va subito a TUTTI gli ascolti in cattura che Filo tiene su
finestra e documento, nell'ordine in cui li vedrebbe (`anticipa` in
`src/preload/riscrittura.js`, che quegli ascolti se li segna già): vedono una
copia con le regole della propagazione, e il giro vero li salta. Se uno lo
ferma — il menu, la risposta, il QR, la conferma, e per costruzione ogni altro —
il sito il tasto non lo vede; se nessuno lo ferma, il tasto prosegue verso il
sito com'era. Nessuno si iscrive e nessuno deve sapere niente: la decisione
resta quella di sempre, a giro finito, e i tetti non cambiano. Vale anche fuori
dallo schermo intero (lì il menu non si chiudeva affatto) e per l'Esc che il
main consegna sopra lo schermo pieno del sito, che `consegnaEsc` marca come
nostro con `SN_FILO_UI.nostro()`; uno fabbricato dal sito fa il giro di sempre.
Un Esc chiude UN piano: con un riquadro di Filo aperto sopra una finestra del
sito, il primo chiude il nostro e il secondo arriva al sito. La regola generale:
**prima di aspettare di vedere chi ha usato un tasto, assicurati che i tuoi lo
ricevano.** Prove in `tests/esc-sito-che-si-tiene-il-tasto.spec.mjs`, col
sito che ferma l'Esc con `stopPropagation` e con `stopImmediatePropagation`; le
regole della copia in `tests/unit/escAnticipato.test.mjs`. Resta fuori l'ascolto di un riquadro su un suo elemento (non su finestra o
documento): non viene anticipato. Oggi chiude l'Esc solo così il pannello del
canale red-team, che ascolta sulla sua radice; chi scrive un riquadro nuovo
ascolti l'Esc in cattura sul documento, come tutti gli altri.

**L'attesa non è una scadenza per chi risponde.** Una pagina che ha i pezzi di
Filo dentro risponde sempre, in tutti e due i versi: se il tasto era suo lo
rivendica, se non lo era chiede lei l'uscita. Per lei l'attesa del main non è un
ritardo — l'uscita parte con la sua risposta — ed è solo la rete di sicurezza
per il caso in cui quella risposta non arrivi mai. Tenerla stretta come per chi
non risponde affatto ha rifatto il danno da un'altra porta: una pagina impegnata
mezzo secondo quando l'utente preme Esc rispondeva fuori tempo massimo, e la
modalità se n'era già andata insieme al riquadro che si chiudeva. Quindi i tempi
sono due (`ESC_ATTESA_MS` per chi non risponde, `ESC_ATTESA_PAGINA_CHE_RISPONDE_MS`
per chi si è presentato), e la pagina si presenta da sola appena montata. La
regola generale: **un'attesa messa lì per chi non risponderà mai non va usata
come tetto per chi risponde**, o si finisce a scommettere su quanto è veloce il
computer di chi sta davanti.

**Il nome della voce cambia con lo stato, anche a menu aperto.** Se la modalità
si spegne per un'altra strada mentre il menu è sotto gli occhi, la voce va
ridisegnata sul posto (`SN_MENU_ICONS.redrawIconRows`): «Esci da schermo
intero» su uno schermo che intero non è più promette il contrario di quello che
fa.

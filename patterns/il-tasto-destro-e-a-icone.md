# Il tasto destro è a icone, e ogni sua azione sta nell'elenco unico

[← Tutti i pattern](../PATTERNS.md)

Il menu del tasto destro di Filo mostra solo icone, per ogni utente, sopra le schede e nei menu propri delle pagine
filo:// (#2555). Restano testo solo le spiegazioni, le proposte (le correzioni del correttore) e le voci il cui
contenuto è un dato (la cronologia degli appunti, i gruppi di «Sposta in…», i valori di un'icona, l'ordine della
Gestione).

## La regola

- **Una voce nuova entra nell'elenco unico**, `VERBI` in `src/shared/disposizioneIcone.js`: nome breve (1-3 parole,
  quello della riga del nome), icona, verbo, tasto singolo, e le parole con cui un'etichetta scritta lo nomina. Per un
  contesto del tasto destro va anche in `CONTESTI` (griglia o «+», e gli oggetti in ordine). La sentinella
  `tests/unit/azioniDelMenu.test.mjs` vuole icona e nome, icone e tasti diversi nello stesso menu, e le etichette delle
  pagine riconosciute.
- **Un verbo, un'icona.** Lo stesso verbo su più oggetti (la selezione, l'immagine, il suo indirizzo, il collegamento)
  è un'icona sola: il clic agisce sul primo oggetto dell'elenco che l'elemento ha (con una selezione «Copia» copia
  lei), gli altri stanno nel menu dell'icona (tasto destro sull'icona, tasto Menu o Maiusc+F10). Nessun segno
  sull'icona (#3069.6): nove volte su dieci si vuole la prima azione, e il punto non lo capiva nessuno. Il menu
  dell'icona non ha un livello sotto.
- **Copia è la cosa stessa, Condividi è il suo indirizzo** (#3069.5): i due fogli solo quando negli appunti va la cosa
  (un testo, un'immagine); prendere l'indirizzo di un filmato, un audio, una pagina, un collegamento o di un'immagine è
  l'aeroplanino (`share`), anche quando una pagina lo scrive «Copia link» (le parole sono di `VERBI.share`). L'apostrofo
  tipografico di un'etichetta vale quello dritto. Un'azione ritirata con un'erede sta in `SOSTITUITE`: nella
  disposizione salvata l'erede prende il suo posto.
- **Il clic fa quello che dice il nome** (#3069.2, scelta dell'owner): una voce che dice «Copia» copia sempre, su ogni
  sistema (`copyUrlToClipboard` in `src/content/actions.js`; dal main `copia` in `src/main/services/condividi.js`). Il
  riquadro del sistema, che c'è solo su Mac, lo apre solo una voce che si chiama Condividi (`condividiIndirizzo`);
  dove non c'è, anche lei mette l'indirizzo negli appunti con l'avviso. Un'icona che riunisce due voci porta il nome di
  quella che riceve il clic. Prove: `tests/unit/condividi.test.mjs`, `tests/home-coda-del-filo.spec.mjs`.
- **«Chiedi a Filo» ha la f del logo** (#3069.7): il fumetto è solo dei feedback, e nessun menu ne ha due
  (`tests/unit/tastoDestroRigaDelNome.test.mjs`). Su un'immagine è un'icona sola: il clic allega l'immagine.
- **Il nome sta in una riga del menu** («nome · oggetto · tasto»), senza ritardo: dentro il menu niente fumetto vicino
  al puntatore, coprirebbe le icone accanto (`filo_design.txt` § hover). Passando su un'icona l'oggetto su cui agirebbe
  si contorna nella pagina: è ciò che rende sicura l'icona unica.
- **Largo quanto le icone** (#3069.1): niente minimo dei menu scritti. La larghezza la danno le icone, e con poche
  icone il nome nudo più lungo (senza oggetto né tasto: `.sn-menu-nome-misura`, fino a 320 px; nella finestra la stima
  di `misuraGriglia`), mai la riga a riposo né la spiegazione, che vanno a capo o si accorciano; le icone stanno in
  mezzo quando altro è più largo. Un nome che non ci sta perde prima l'oggetto, poi il tasto, poi si accorcia coi
  puntini e si legge intero al passaggio (`formeDelNome`, una regola per pagine e finestra). Passare da un'icona
  all'altra non cambia la larghezza.
- **La riga del nome sta sopra le icone e non si muove** (#2782): una riga sola, con la combinazione di tasti a menu
  chiuso accanto al nome, mai sotto; passare su un'icona non sposta le icone né quello che segue. A riposo dice la cosa
  cliccata, più tenue (#3069.2): filmato o audio titolo e durata, collegamento sito e percorso, immagine testo
  alternativo e dimensioni, selezione prime parole e quante sono (mai quella di un campo coperto), campo il suo nome,
  pagina il titolo (senza, il suo indirizzo); nella finestra il nome dell'elemento (`di` sulla voce
  `{ type: 'griglia' }`; con `url` è il titolo di una pagina e passa dallo stesso `dettoARiposo`, così la linguetta e
  la pagina dicono la stessa cosa). La forma sta in `dettoARiposo`, la lettura della pagina in
  `src/content/rigaARiposo.js`; il testo arriva dalla pagina e si scrive come testo. Lungo, si accorcia il titolo e la
  coda (durata, dimensioni, quante parole) resta (`partiDelRiposo`); l'intero si legge all'hover.
- **Riga del nome «sempre» o «solo al passaggio»** (`menuIcone.nome`, Preferenze → Avanzate → Tasto destro, e a
  parole; #3069.3, una prova dell'owner). Al passaggio il menu a riposo non ha la riga: sopra un'icona il riquadro
  cresce verso l'alto di quanto è alta, le icone restano ferme, e si richiude poco dopo che il puntatore esce dalle
  icone. Il posto sopra lo tiene chi posa il menu (`place` in `src/content/menu.js`, la finestra in `posizione`):
  se manca, il menu nasce più in basso. Prove: `tests/menu-riga-a-riposo.spec.mjs`.
- **Dopo il clic il menu «si chiude subito» o «resta per la conferma»** (`menuIcone.chiusura`, Preferenze → Avanzate →
  Tasto destro, e a parole; #3136, una prova dell'owner). Con la conferma il menu è chiuso a tutti gli effetti (azione,
  tastiera e fuoco non aspettano) e ne resta per `RESTA_MS` la sola immagine: un clic sopra la toglie. Restano solo le
  icone con un movimento «al clic»: le altre, e tutte a movimento spento, chiudono subito perché non c'è niente da
  mostrare. Prove: `tests/icone-moto.spec.mjs`.
- **Accanto al nome solo la combinazione di tasti** (`tasti` sulla voce, #2782.1). Una nota che è una frase (un
  avvertimento prima di scegliere, `nota`) si legge intera e a capo in un riquadro attaccato sotto il menu, o sopra se
  sotto non ci sta: fuori dal flusso, così il menu non cresce e non scivola sotto il puntatore.
  Prove: `tests/menu-riga-del-nome-ferma.spec.mjs`.
- **Una proposta porta il suo perché sotto, nella stessa voce** (il correttore, #2782): la parola, e sotto, più tenue,
  il motivo; un perché senza proposta è la stessa voce senza la parola. Un'icona non ripete il disegno di un'altra dello
  stesso menu, il «+» compreso.
- Prova: `tests/menu-proposta-col-motivo.spec.mjs`.
- **Valori e stati.** Un'azione con un valore (velocità, dimensione della pagina) ha il valore come icona: il clic apre
  i valori, la rotella lo cambia. Acceso o spento (l'audio, ripeti) si vede sull'icona.
- **Le voci scritte delle pagine di Filo** (`SN_VOCI_PAGINA`, i menu propri) passano da `SN_MENU_ICONS.apriVoci` o
  dal menu generale: il verbo lo prende la prima parola dell'etichetta, il resto è l'oggetto. Una voce che nessun
  verbo riconosce avrebbe l'icona generica: si aggiunge il verbo, non si lascia (la sentinella legge le etichette nei
  sorgenti delle pagine, e una tabella tiene il verbo giusto per quelle la cui prima parola ne porterebbe un altro:
  «Riprendi» non è «Riproduci», «Regala» non è «Invito»). Nel frattempo la voce tiene l'icona che la pagina le dà,
  mai quella generica uguale per tutte. Se il verbo c'è già nella griglia
  (il collegamento di una pagina del filo, «Riapri la pagina» contro «Apri in nuova tab») la voce della pagina prende
  il clic, e l'azione generica passa nel menu dell'icona; con una selezione il clic resta alla selezione.
- **Un disegno, un'azione, in tutto l'elenco** (#2555.2): le voci scritte finiscono insieme in menu che nessuna tabella
  elenca, quindi due verbi non condividono mai l'icona (lo stato di un verbo, Sblocca o l'audio già muto, la cambia
  con `icon`). La riga del nome usa le parole della voce («Pausa», «Spegni · tema scuro»), non il nome di un altro
  verbo; icona e tasto vengono dal verbo (`voceScritta` e `tastiUnici`, una funzione sola per pagine e main).
- **Un'etichetta che nomina due azioni porta il suo verbo** (`verbo: 'cancel'` su «Annulla» di uno scaricamento;
  da solo «Annulla» è l'ultima azione): `AMBIGUE` le elenca, la sentinella vuole il verbo scritto accanto. Le voci che
  il main compone (linguetta, barra laterale, avvisi) dicono sempre il loro `verbo`; un pulsante di un avviso lo
  dichiara con `verbo` e arriva fino al tasto destro della carta, nell'angolo e nella home.
- **Un'icona della barra è un nome, non un'etichetta da leggere** (#2555.3): «Salva per dopo» non è Salva, «Nuova
  scheda» non è Aggiungi. Nel tasto destro (barra laterale, griglia delle pagine) tiene il nome intero e il tasto del
  verbo che fa, se ne fa uno (`voceDellIcona`, il `verbo` scritto nel catalogo `ICONE`). Una voce con una parte
  variabile («Solo ${nome}») ha il verbo nella parte scritta davanti, e la sentinella la legge.
- **Una forma sola per i due menu a icone** (pagine e finestra): cella, righe pareggiate e riga del nome stanno in
  `cellaDelMenu`, `colonneDelMenu` e `rigaDelNome`; né `popup-menu.js` né `menu.js` né il CSS ne tengono una copia.
  Anche nel menu della finestra due voci con lo stesso disegno sono un'icona sola, e le altre stanno nel suo menu
  («Sblocca e chiudi» e «Chiudi» dell'avviso). La regola è una per i due menu (#2555.5, `unDisegnoUnIcona`): si
  raccoglie per il disegno che la voce avrà (un'icona di stato è un disegno suo), le spente comprese; il clic va a
  un'accesa, poi all'oggetto più stretto, poi alla prima; il disegno generico raccoglie solo la stessa etichetta. Chi
  chiama dice solo come disegna. Prove: `tests/tasto-destro-verbi-dichiarati.spec.mjs`,
  `tests/unit/menuFinestraComeLePagine.test.mjs`.
- **Scelte alla pari non si nascondono fra le varianti** (#2097): se due voci cambiano solo nel numero, nel nome o in
  «solo questa volta» contro «sempre», quella raccolta sotto l'altra non si vede e niente lo dice. Il numero va nel
  disegno (`posponi5`, `posponi10`); un nome o una parola resta scritto (`dato: true`: «Ferma «Pasta»», i due sì di un
  permesso). Prova: `tests/unit/menuFila2097.test.mjs`.
- **Ciò che un'icona diventa in uno stato si dichiara nel catalogo** (#2555.6): a schermo intero l'icona della barra
  fa uscire (`ICONE.fullscreen.uscita`), e la pillola dello schermo intero prende lo stesso verbo da lì. Il «+» aperto
  si chiama «Meno» (#3069.4, `labelAperto`).

## Ordine, tasti e anteprima (#2556)

- **L'ordine lo fa l'uso, piano.** I conti sono per (contesto, azione), solo sul computer, mai dall'incognito. Si
  ricalcola al primo uso di un giorno nuovo, mai a menu aperto; due icone si scambiano solo con una differenza netta.
  Griglia e «+» sono una fila sola col confine fermo. Soglie e funzioni: `src/shared/ordineIcone.js`; scrive solo il
  main (`src/main/services/layoutIcone.js`).
- **Ciò che una mano ha messo non si muove.** Lasciare un'icona su un'altra le scambia; sul «+» la mette fra le rare;
  nel vuoto la inserisce. Trascinata, anche a parole dalla chat, resta bloccata (`bloccate` nella disposizione).
  Annullare lo scambio rimette tutte e due, e il blocco com'era (`spostate`).
- **Il menu dell'icona è l'ultimo livello**: varianti, spiegazione (`src/shared/spiegazioniAzioni.js`, una per verbo),
  combinazione, blocca o sblocca, «Altro». Un verbo nuovo vuole la sua spiegazione: la sentinella la chiede. La frase di
  un verbo è vera in tutti i suoi menu; una voce che fa altro ha la sua in `PER_VOCE`. L'icona di un menu proprio di una
  pagina di Filo non si sposta e non si conta: il suo menu lo dice.
- **I tasti si ascoltano in un modo solo** (`src/shared/ascoltoTasti.js`): nel menu e in Preferenze ciò che è scritto
  sulla riga è già scelto, e chi chiude subito non lo perde.
- **Una combinazione vale quanto un tasto destro lì e il clic sull'icona**: passa dalla stessa descrizione del menu, non
  da una strada sua (`src/content/combinazioni.js`, `src/main/combinazioni.js`). Regole, rifiuti e nomi dei tasti in
  `src/shared/combinazioni.js`, per Preferenze, menu dell'icona e chat. Sui siti vince Filo; una sequenza senza
  Ctrl, Alt o Cmd vale solo fuori dai campi.
- **L'anteprima disegna sopra, non tocca la pagina** (`src/content/anteprimaIcona.js`): l'effetto, se no il posto, se no
  niente. Un verbo che leva qualcosa dalla vista entra in `SBIADISCONO`. Il colore sotto lo dà una funzione sola
  (`coloreSotto` in `src/content/pageColor.js`). Chi chiama `apriVoci` passa l'`elemento` di cui parla il menu, sennò
  non c'è niente da sbiadire: la sentinella è `tests/unit/menuPaginaFiloBersaglio.test.mjs`. Si spegne (`menuIcone.anteprima`).
- **Ciò che non si annulla chiede prima**, anche per una cosa sola (una pagina del filo, una voce della Cronologia AI,
  una segnalazione mai partita, i cookie di un sito, «Togli per sempre»). Dove si può, meglio la via del ritorno:
  l'appunto tolto si rimette dalla stessa riga; il timer, lo scaricamento, la riga della memoria e la carta di un mazzo
  dall'avviso.
- Prove: `tests/unit/ordineIcone.test.mjs`, `tests/unit/combinazioni.test.mjs`, `tests/combinazioni.spec.mjs`,
  `tests/menu-dell-icona.spec.mjs`, `tests/menu-icone-pagine-di-filo.spec.mjs`.

## Dove sta

- Elenco e disposizione: `src/shared/disposizioneIcone.js`. Chi costruisce la griglia: `src/content/menuIcons.js`
  (`fila`, `apriVoci`, e il passaggio che porta nella griglia ogni voce scritta rimasta fuori). Chi la disegna:
  `src/content/menu.js` (`costruisciGriglia`), anche nello strato (`src/pages/menu/menu.js` porta i contorni nei suoi
  px e fa Incolla dal main).
- Le azioni di ogni contesto e chi le esegue: `azioniDelContesto` in `src/content/content.js`.
- Grandezza delle icone e colonne: `menuIcone` nelle impostazioni (Preferenze → Avanzate → Tasto destro, e a parole).
- Il tasto destro della barra delle schede (linguetta e «+»), della barra laterale e degli avvisi sta nella finestra
  del menu della shell (`src/main/popup-menu.js`): `{ type: 'griglia' }` in testa alle voci lo fa a icone dall'elenco
  unico, con la riga del nome, le frecce, il tasto singolo e la grandezza e le colonne delle Preferenze (`segui`);
  `info: true` tiene testo una riga di stato, `dato: true` una riga che è un dato (le pagine di Indietro); `subAction`
  è il menu dell'icona. `oggetto` in testa (una chiave di `OGGETTI`, con `di` per il nome dell'elemento) è la riga del
  nome a riposo, come nelle pagine (#2555.7): la sentinella la vuole in ogni chiamante.
- Ogni menu che il main compone sopra una vista è a icone, coi verbi dichiarati (#2555.4): l'avviso del sito
  pericoloso, la pillola dello schermo intero, la proposta dell'email, e dalla shell il file del pannello degli
  scaricamenti. La sentinella vuole la griglia in ogni chiamante di `showPopupMenu`; fuori solo il menu di riserva,
  che dà le azioni del browser quando quello di Filo non parte. Un menu della shell non si disegna nel pannello: la
  finestra del menu sta sopra la pagina. Lì il tasto destro risponde in ogni stato del file, con le azioni dei pulsanti
  della riga (una lista sola, `azioniRiga`) e il nome sensato a file arrivato (#2555.7).
- I valori della dimensione della pagina sono gli scatti di Ctrl +/− (`scatti` in `src/shared/zoomPagina.js`).
- Prove: `tests/menu-a-icone.spec.mjs`, `tests/menu-linguetta-icone.spec.mjs`, `tests/menu-voci-scritte.spec.mjs`.

## Fuori

Il riquadro di sistema della home (ora, rete, volume) non è un menu ma un riquadro con i suoi comandi: resta com'è.
I menu a icone della finestra (linguette, barra laterale, avvisi) non hanno ordine dall'uso, blocco, combinazioni né
anteprima (#2556): sono un altro elenco, composto dal main per una cosa sola alla volta.

// Novità mostrate a chi aggiorna Filo (recap all'avvio): solo ciò che un utente qualunque vede, in italiano semplice.
// Una riga non va mai sotto una versione già uscita: chi la leggerebbe ha già quella versione.
// Regole e guardia: tests/unit/patchNotes.test.mjs.

(function (global) {
  'use strict';

  const NOTES = [
    // In cima il blocco della prossima versione (package.json + 1 patch, o il suo `prossimaVersione`); uscito quel
    // numero, sopra se ne apre uno nuovo. Una riga nata da una segnalazione ne porta il numero: CLAUDE.md § Consegna.
    {
      version: '0.3.82', date: '2027-01-02',
      features: [
        { testo: 'Su Windows scrivi a Filo «stanotte non riavviare», o «fino a venerdì», e il PC non si riavvia da solo fino ad allora. Se invece dici «riavvia stanotte», Filo tiene sveglio il PC fino a quell\'ora e ti avvisa subito se una sveglia lo impedirebbe.', segnalazione: 4308, apri: 'filo://preferences/preferences.html#sec-aggiornamenti' },
        { testo: 'Se il Wi-Fi va male, Filo passa da solo a una rete che conosci e che va meglio, e torna indietro se non lo è. Mai all\'hotspot del telefono, a una rete aperta o nuova; in chiamata solo se non risponde più niente. Col tasto destro su una rete, «Come va» ti dice quanto è veloce di solito e quando cade. Su Mac resta solo «Come va».', segnalazione: 4309, apri: 'filo://preferences/preferences.html#sec-rete' },
        { testo: 'Ogni pagina di Filo e ogni file ha nella barra la sua icona e un colore, e la Home porta il titolo della conversazione aperta. Le icone dei siti che si confondevano con la loro scheda ora risaltano, e un sito senza icona mostra la sua iniziale. Colori e interruttori sono in Preferenze.', segnalazione: 4472, apri: 'filo://preferences/preferences.html#sec-schede-aspetto' },
        { testo: 'La barra a sinistra è una colonna sola: ogni voce si sposta e si toglie, anche l\'ora e le Impostazioni, e c\'è la batteria. Il «+» apre tutte le voci, app comprese: un clic le usa, trascinarle le mette nella barra; nella home il «+» apre lo stesso elenco. Se avevi già spostato le icone ritrovi la tua disposizione. Vicino al bordo sinistro esce un pezzo di carta, con la f rossa quando Filo ti ha risposto.', segnalazione: 4318, apri: 'filo://newtab/' },
        { testo: 'In Preferenze, sotto il livello di autonomia, trovi in un solo elenco quello che aspetta il tuo sì e quello che Filo ha fermato negli ultimi 30 giorni, col perché. Approvi, scarti o scegli «Fallo lo stesso» da lì, oppure chiedi in chat «cosa hai bloccato oggi?». Se non c\'è niente l\'elenco non compare.', segnalazione: 4505, apri: 'filo://preferences/preferences.html#aspettano' },
      ],
      fixes: [
        { testo: 'Metti un prodotto nel carrello e apri il carrello subito dopo: lo trovi aggiornato. Prima Filo poteva mostrarti la pagina preparata un attimo prima, ancora vuota.', segnalazione: 349 },
        { testo: '«Disposizione di partenza» rimette in vista anche l\'ora, la batteria e il volume messi nel «+», e «Annulla» ridà tutto com\'era.', segnalazione: 349, apri: 'filo://newtab/' },
        { testo: 'Se Filo ti chiede il permesso di premere un pulsante dal nome lunghissimo, ne vedi l\'inizio e la fine coi puntini in mezzo, e lo leggi intero passandoci sopra.', segnalazione: 349 },
        { testo: 'Dove il tuo livello di privacy chiede prima, aprire il tasto destro su una parola che hai scritto non manda più niente: la correzione arriva quando premi «Controlla». E il messaggio della home, delle pagine salvate e dei file scaricati da lì, conosce solo il nome del sito.', segnalazione: 1589, apri: 'filo://security/security.html' },
        { testo: 'I feedback e i dati del tuo posto sul server di Filo ora stanno in Belgio, non più negli Stati Uniti. Lì restano gli allegati dei feedback, già cifrati, e gli account: le pagine sulla privacy dicono dove sta ogni cosa.', segnalazione: 4404, apri: 'filo://transparency/transparency.html?doc=privacy-completa' },
        { testo: 'Su Windows, quando altri programmi occupano tutto il processore, le lettere che scrivi in Filo compaiono subito: nella chat, nell\'Editor e nei siti. Prima potevano tardare anche qualche secondo.', segnalazione: 4469, apri: 'filo://newtab/' },
      ],
    },
    {
      version: '0.3.81', date: '2027-01-02',
      features: [
        { testo: 'Un download interrotto riparte da solo dal punto in cui era, se cade la rete, spegni il computer o chiudi Filo. Dove il sito non permette di riprendere, ricomincia da capo senza chiederti niente. Ti avvisa solo se serve qualcosa da te, come liberare spazio o rientrare nel tuo account.', segnalazione: 4307, apri: 'filo://downloads/downloads.html' },
      ],
      fixes: [
        { testo: 'Installazioni e copie lunghe lanciate da Filo arrivano in fondo: prima si fermavano dopo un minuto. Mentre un comando lavora vedi da quanto va e l\'ultima riga che ha scritto, anche se chiudi la home e ne apri un\'altra, e il quadrato lo ferma davvero. Se qualcosa va storto, Filo legge l\'errore anche in fondo a un testo lungo.', segnalazione: 4313, apri: 'filo://newtab/' },
        { testo: '«Detta» non si chiude più dopo cinque minuti: ascolta finché parli, anche con pause per pensare. Dopo un minuto di silenzio smette e te lo dice, con un suono. Il tempo e il suono li cambi in Preferenze.', segnalazione: 4313, apri: 'filo://preferences/preferences.html#sec-microfono' },
        { testo: 'Filo trova una frase anche in fondo a un contratto lungo, con la pagina se è un PDF, e ti dice quando un documento l\'ha letto solo in parte.', segnalazione: 4313, apri: 'filo://newtab/' },
        { testo: 'I documenti eliminati nell\'Editor restano nel cestino, tutti e con le loro foto, finché non li elimini per sempre tu. Una segnalazione scritta senza rete parte appena la rete torna, anche dopo giorni.', segnalazione: 4313, apri: 'filo://editor/editor.html' },
      ],
    },
    {
      version: '0.3.80', date: '2027-01-02',
      features: [
        { testo: 'Le app della home riempiono la colonna, e quelle che hanno altro da dire si ingrandiscono dall\'angolo: l\'ora, i documenti, il volume. Il «+» le mostra tutte: un clic le usa, trascinarle le tiene. Se avevi già sistemato la griglia la ritrovi com\'era. Dal lucchetto in fondo le app si nascondono e la chat si allarga: tornano portando il mouse sul bordo destro.', segnalazione: 4310, apri: 'filo://newtab/' },
        { testo: 'Su Windows, quando un aggiornamento chiede un riavvio, Filo lo fa mentre non usi il PC e poi riapre le tue schede. Se hai programmi aperti non riavvia: te lo dice nella home, e con «Riavvia adesso» li chiude senza farti perdere niente e dopo li riapre. Un tasto o il mouse annullano sempre.', segnalazione: 4308, apri: 'filo://preferences/preferences.html#sec-aggiornamenti' },
        { testo: 'La prima volta che apri una foto o un documento dell\'Editor, un cartellino di carta ti mostra dove stanno gli strumenti: toccalo ed escono. Poi basta portare il mouse verso destra: sporge un bordo di carta, ti ci fermi sopra e si aprono. Quanto sporge lo scegli nelle Preferenze o lo chiedi a Filo.', segnalazione: 4300, apri: 'filo://editor/editor.html' },
      ],
      fixes: [
        { testo: 'Quando un sito ha un pulsante che Filo non conosce, per esempio in un\'altra lingua, la domanda ti spiega che cosa succede se lo preme. Se il pulsante paga vedi l\'importo, e il tuo tetto di spesa vale anche lì.', segnalazione: 4502, apri: 'filo://security/security.html' },
      ],
    },
    {
      version: '0.3.79', date: '2027-01-01',
      features: [
        { testo: 'Filo guarda come sta il computer e, se il disco è quasi pieno o troppi programmi partono all\'accensione, te lo dice in due frasi: premi «Sistema tutto» e ci pensa lui. Foto e documenti non li tocca, i file che toglie dagli scaricati di solito li tiene da parte 30 giorni, e «Annulla» li rimette. Se li elimina subito per farti spazio, te lo dice prima. Puoi anche chiederglielo: «fammi spazio».', segnalazione: 4268, apri: 'filo://preferences/preferences.html#sec-salute' },
        { testo: 'Mentre il computer è fermo e in carica, Filo legge tutto il disco e cerca file doppi e resti di programmi tolti. Poi, ogni pochi giorni, controlla chi si è preso spazio, gli aggiornamenti che falliscono, i programmi nuovi che partono da soli e i file con password lasciati in giro. Ti scrive solo se c\'è qualcosa, una cosa al giorno, e ciò che gli dici di lasciare non lo richiede più. Puoi anche chiedere: «chi si è preso lo spazio?».', segnalazione: 4270, apri: 'filo://preferences/preferences.html#sec-salute' },
        { testo: 'Gli strumenti della foto stanno in una griglia sul bordo destro: ferma lì il mouse ed esce, con i cursori della luce e i filtri provati sulla tua foto. Li trascini dove vuoi, il «+» mostra tutti gli altri, e col lucchetto la barra resta ferma senza coprire la foto.', segnalazione: 4298 },
        { testo: 'Su Windows «Sistema tutto» aggiorna anche Windows e i driver, compreso quello della scheda video, e toglie i programmi mai aperti che arrivano con la pubblicità. Windows ti chiede il permesso una volta sola. Un BIOS più nuovo Filo te lo propone a parte. Puoi anche chiederglielo: «il gioco va a scatti», «togli Opera».', segnalazione: 4269, apri: 'filo://preferences/preferences.html#sec-salute' },
        { testo: 'La batteria che cala, le cuffie che si collegano, la rete che cade: un simbolo te lo dice al centro dello schermo, sopra qualunque programma, e sparisce da solo mentre continui a scrivere. Su Windows prende il posto dell\'avviso del 10% da chiudere a mano. Ogni voce si spegne in Preferenze.', segnalazione: 4306, apri: 'filo://preferences/preferences.html#sec-avvisi-centro' },
        { testo: 'Su qualunque sito comincia a scrivere senza cliccare niente: in basso compare la barra per chiedere a Filo con quello che scrivi. Invio manda, Esc chiude. I tasti che il sito usa restano suoi. Col tasto destro sulla barra la togli da un sito.', segnalazione: 4303, apri: 'filo://preferences/preferences.html#sec-scrivi-ovunque' },
        { testo: 'Filo si aggiorna quando il computer è fermo da 10 minuti e si riapre com\'era, con le stesse schede: niente più avviso da cliccare. Se hai un video, un testo non mandato, un modulo a metà o uno scaricamento in corso aspetta. Nelle Preferenze scegli dopo quanti minuti. La versione che hai si legge accanto a «Novità», nel menu Impostazioni.', segnalazione: 4296, apri: 'filo://preferences/preferences.html#sec-aggiornamenti' },
        { testo: 'Filo fa da solo più cose che gli chiedi, anche dopo aver letto una pagina: cestina un file o installa un programma conosciuto senza una conferma. Il secondo modello ferma quello che non hai chiesto, e in chat leggi perché. «Automatico» ora manda e pubblica da solo. A ogni livello prima di pagare, cancellare per sempre o far uscire una password te lo chiede. Tolte la sezione «Cosa poteva fare Filo» e le regole per singola azione.', segnalazione: 4501, apri: 'filo://preferences/preferences.html#autonomia' },
      ],
      fixes: [
        { testo: 'Su Mac e Linux Filo legge più file di fila, o passa in rassegna una cartella con un comando di più righe, senza chiederti conferma. Se una delle righe cambia qualcosa te lo chiede ancora.', segnalazione: 2401 },
        { testo: 'Un pulsante che Filo non riconosce non fa più comparire sempre una domanda: il secondo modello guarda cosa fa, e Filo chiede solo se resta il dubbio o se il pulsante paga, cancella o dà un accesso.', segnalazione: 4501 },
        { testo: 'Selezioni un testo straniero lungo e apri il tasto destro: se la traduzione non ci sta, Filo comincia con «In breve:», mette prima divieti e avvertenze e ti dice se ne mancano. Il testo intero lo dà «Traduci», nello stesso menu. E nella chat dei mazzi cerca le carte prima di consigliartele.', segnalazione: 4316 },
      ],
    },
    {
      version: '0.3.78', date: '2027-01-01',
      features: [
        { testo: 'Filo ricorda le cose di te e apre i siti che conosce senza chiederti il permesso: un secondo modello controlla prima, senza vedere le pagine lette. Sotto la risposta leggi cosa ha imparato, con «Annulla».', segnalazione: 4500, apri: 'filo://newtab/' },
        { testo: 'Filo porta qui le password di Chrome, Edge, Brave, Vivaldi e Chromium. Dici sì una volta e confermi chi sei: su Windows il resto lo fa Filo, su Mac, Linux e con Edge premi tu un tasto nel browser e lui prende il file e lo elimina. Te lo propone al primo clic su un campo di accesso, o lo trovi nella pagina Password.', segnalazione: 4261, apri: 'filo://password/password.html' },
      ],
      fixes: [
        { testo: 'Quando Filo lavora in un sito e trova un pulsante che non riconosce, ti chiede prima di premerlo. Il tuo sì vale solo per ciò che hai letto: se la pagina o la cartella di un comando sono cambiate, Filo si ferma e te lo dice.', segnalazione: 3783 },
        { testo: 'I suggerimenti della home che aprono un sito dicono quale. L\'indirizzo intero lo leggi passandoci sopra o col tasto destro.', segnalazione: 3783, apri: 'filo://newtab/' },
      ],
    },
    {
      version: '0.3.77', date: '2027-01-01',
      features: [
        { testo: 'Porta il mouse sul «+» o nello spazio vuoto alla sua destra e scrivi: il testo compare lì e Invio apre una scheda nuova. Bastano le prime lettere di un sito, anche sbagliate, e accanto vedi dove porta; una domanda va a Filo.', segnalazione: 4023, apri: 'filo://newtab/' },
      ],
    },
    {
      version: '0.3.76', date: '2026-12-31',
      features: [
        { testo: 'Filo legge da solo le mail che arrivano nella tua Gmail e ti avvisa nella home quando una chiede qualcosa a te. Di ogni mail tiene un riassunto sul tuo computer, così a «quando ho l\'esame di fisica?» risponde subito. La tua scheda non si muove e le mail restano da leggere. Nelle Preferenze vedi quello che ha letto, lo cancelli e lo spegni.', segnalazione: 535, apri: 'filo://preferences/preferences.html#sec-posta' },
      ],
      fixes: [
        { testo: 'Se un sito rifiuta un file, i Download lo dicono subito col motivo, invece di restare «in corso» venti secondi. «Riprova» e «Ri-scarica» tengono il nome che il file aveva la prima volta, e «Salva file» quello che gli dà la pagina, come il clic.', segnalazione: 2294 },
        { testo: 'Su Mac puoi copiare solo l\'indirizzo di una pagina, di un link, di un\'immagine o di un filmato: tasto destro sull\'aeroplanino di Condividi, «Copia l\'indirizzo».', segnalazione: 2294 },
        { testo: 'Con la traduzione «Solo quando le apro», due sezioni aperte una dopo l\'altra si traducono tutte e due.', segnalazione: 2294 },
        { testo: 'Quando Filo conta i file di una cartella su Mac e Linux non ti chiede più conferma: contare non cambia niente.', segnalazione: 2294 },
        { testo: 'Se torni dopo una pausa e Filo non riesce subito a ridarti il posto, te lo dice e «Riprova» funziona appena può. Prima diceva che la tua chiave era sbagliata, anche se non ne avevi messa una.', segnalazione: 3460 },
      ],
    },
    {
      version: '0.3.75', date: '2026-12-31',
      fixes: [
        { testo: 'GitHub e altri siti che restavano bloccati appena caricati ora si aprono e rispondono.', segnalazione: 4485 },
      ],
    },
    {
      version: '0.3.74', date: '2026-12-31',
      fixes: [
        { testo: 'Se riporti le carte della home alla disposizione di partenza, le tue non si perdono: «Annulla» le rimette subito, e «Rimetti le mie carte», nel tasto destro del «+», anche nei giorni dopo. E quando dai una combinazione di tasti a un\'icona, una già presa te la dice appena la premi.', segnalazione: 2556, apri: 'filo://newtab/' },
      ],
    },
    {
      version: '0.3.73', date: '2026-12-31',
      features: [
        { testo: 'Gli archivi .zip, .7z e .rar si aprono in Filo: vedi subito i file, ne apri o trascini fuori uno senza estrarre il resto, cerchi anche nei testi e chiedi a Filo cosa c\'è dentro. «Estrai» mette tutto in una cartella lì accanto, e si annulla.', segnalazione: 3496 },
        { testo: 'Un file scaricato senza estensione o col nome sbagliato si apre lo stesso: Filo guarda cosa contiene. Un documento firmato .p7m mostra il documento, e di un file che non sa mostrare Filo ti dice cos\'è e con cosa si apre.', segnalazione: 3496 },
        { testo: 'Filo legge la tua posta dalla scheda di Gmail dove hai già fatto l\'accesso, senza password né permessi. Chiedigli «quando ho l\'esame di fisica?» o «cerca la mail della banca di marzo»; con «rispondi a Marco che va bene giovedì» ti lascia la bozza pronta in Gmail, e Invia lo premi tu. Nelle Preferenze vedi di quali mittenti e siti si fida, e lì lo spegni se non lo vuoi.', segnalazione: 534 },
        { testo: 'Se un feedback non riesce a partire, Filo te lo dice invece di perderlo, e in «Le tue segnalazioni» puoi ritirare quelli non ancora risolti.', segnalazione: [1400, 1440] },
      ],
      fixes: [
        { testo: 'Nell\'Editor Ctrl+Z (Cmd+Z su Mac) annulla l\'ultima modifica anche dopo aver cliccato uno strumento, e non ti porta più alla pagina di prima. Commenta funziona tutto da tastiera, e se dai a uno strumento una combinazione che scrive un carattere, come «€», Filo te lo dice prima.', segnalazione: 1264, apri: 'filo://editor/editor.html' },
        'Se un sito ti chiede il consenso per una firma, una chiamata registrata o una visita, la risposta resta a te: prima Filo poteva scambiarlo per un banner dei cookie e premere «Rifiuta».',
        { testo: '«Annulla» su un cambio di volume dato in chat rimette tutto com\'era: il volume, il muto e da dove usciva l\'audio. Nell\'app Volume il tasto destro su una scheda che suona ha «Vai alla scheda», e in chat «audio sul bluetooth» trova le cuffie collegate.', segnalazione: 2406 },
        { testo: 'Se spegni le cuffie su cui avevi portato una scheda, il suono torna in pochi secondi all\'uscita del computer, o subito se premi di nuovo play. Prima restava legato alle cuffie finché non riaprivi la home.', segnalazione: 2406 },
      ],
    },
    {
      version: '0.3.72', date: '2026-12-31',
      features: [
        { testo: 'I video del computer e i link a un file video si aprono nel lettore di Filo. Riparte da dove eri, ripete un pezzo quante volte vuoi, rallenta, copia un fotogramma, salva solo la parte che ti serve, e apre anche .mkv e .avi. Le stesse cose le chiedi a parole da «Chiedi a Filo», sotto il video.', segnalazione: 3491 },
        { testo: 'Puoi scegliere quali versioni di Filo ricevere. «Veloce» le prende appena escono, di solito una al giorno. «Stabile» ne prende una a settimana, il lunedì, e quella settimana la salta se c\'è un problema di sicurezza ancora aperto. Lo trovi in Preferenze, sotto Aggiornamenti, oppure chiedilo a Filo. Le novità delle versioni saltate le leggi tutte insieme quando arriva quella del lunedì.', segnalazione: 1160 },
      ],
      fixes: [
        { testo: 'Il sì che dai a un programma scaricato da internet vale per chi l\'ha scritto: uno che arriva da un altro sito ti chiede di nuovo la parola «conferma».', segnalazione: [1908, 3782] },
        { testo: 'Nella chat della home, se Filo non può ancora rispondere, il motivo si legge una volta sola: prima compariva nella risposta e di nuovo sopra la casella.', segnalazione: 1908 },
      ],
    },
    {
      version: '0.3.70', date: '2026-12-31',
      features: [
        { testo: 'Un audio aperto in Filo ora ha un lettore suo. La musica mostra l\'onda: la rallenti, ne ripeti un pezzo, e la cartella continua da sola. Un vocale lo trascrivi con un clic e tocchi una frase per risentirla. Riparte da dove eri, e lo fermi dalla linguetta della scheda o dalla home.', segnalazione: 3492 },
      ],
    },
    {
      version: '0.3.69', date: '2026-12-31',
      fixes: [
        { testo: 'Una riga che togli dal quaderno delle memorie non torna più quando Filo riassume la conversazione da cui era nata. Prima a volte la riscriveva da solo.', segnalazione: 1563, apri: 'filo://quaderno/quaderno.html' },
        { testo: 'Se cancelli una pagina visitata, dal diario escono solo le righe nate da lei. Prima poteva sparire anche una riga su un\'altra pagina.', segnalazione: 1563, apri: 'filo://quaderno/quaderno.html' },
      ],
    },
    {
      version: '0.3.68', date: '2026-12-30',
      features: [
        { testo: 'Nella chat dei Mazzi chiedi a parole ciò che facevi col mouse: «togli quella col ragno», «raggruppa per costo», «chiamalo il mazzo della mamma», «esportalo». Sotto la risposta c\'è «Annulla», che vale anche dopo aver riavviato, e Ctrl+Z (Cmd+Z su Mac) disfa l\'ultima modifica.', segnalazione: 977, apri: 'filo://decks/decks.html' },
      ],
    },
    {
      version: '0.3.67', date: '2026-12-30',
      features: [
        { testo: 'Filo arriva fino al passo dopo: scrivi solo il titolo di un film e ti dice dove vederlo, chiedi di spendere meno e ti dice cosa cambiare. Se riceve un no, sotto la risposta leggi se il limite è di Filo o del modello, e con «Segnala» puoi dire che è sbagliato.', segnalazione: 2187 },
      ],
      fixes: [
        { testo: 'Se in chat chiedi una cosa che Filo non sa fare, come «si potrebbero mettere le schede in basso?» o «mi apri una finestra anonima?», trovi sotto la risposta la segnalazione già scritta, da mandare con un OK. Prima mancava quando Filo ti diceva di no con parole insolite.', segnalazione: 2371 },
        { testo: 'Nell\'Editor, se incolli un testo lungo a metà di una riga e lo annulli, il cursore torna dov\'era e puoi continuare a scrivere: prima la prima lettera cancellava il resto della riga. Incollato in una tabella, un testo lungo non tocca più la cella accanto.', segnalazione: 3380, apri: 'filo://editor/editor.html' },
        { testo: 'Se hai «Invia feedback» aperto in due schede e mandi il testo da una, l\'altra si svuota da sola: prima lo ritrovavi lì e rischiavi di mandarlo due volte. Se nell\'altra scheda l\'avevi cambiato, resta.', segnalazione: 1681 },
      ],
    },
    {
      version: '0.3.66', date: '2026-12-30',
      fixes: [
        { testo: 'In «Invia feedback» puoi lasciare le foto e premere subito «Invia»: Filo finisce di prepararle, ti dice a quale è arrivato e poi le manda. Prima partiva solo il testo. Se una GIF animata pesa troppo e parte ferma, ora lo leggi prima dell\'OK anche nella chat e nell\'Aiuto.', segnalazione: 1664 },
        { testo: 'Filo riconosce come siti di sanità anche i fascicoli sanitari delle altre regioni, le ASL, gli ospedali e i portali MyChart: lì, di serie, chiede prima di mandare un\'immagine o un testo a un modello. Se per un sito preferisci che faccia tutto da solo, scrivigli «su questo sito manda tutto».', segnalazione: 1589 },
        { testo: 'Se nella home clicchi un suggerimento e poi un altro, nel campo resta solo il secondo. Quello che avevi scritto tu non si tocca.', segnalazione: 1705 },
        { testo: 'Quando chiedi a Filo di cambiare una password in una nuova, come in «cambia la password di Netflix in …» o «vorrei impostare la password a …», la password nuova non arriva ai modelli, con qualunque tempo del verbo. In «come cambio la password su YouTube?» il nome del sito arriva.', segnalazione: 2678 },
        { testo: 'Se affianchi la finestra di Filo a mezzo schermo mentre scrivi nell\'Aiuto, in una traduzione o in «Invia feedback», il riquadro resta in vista e continui a scriverci. Prima finiva fuori dalla finestra.', segnalazione: 1509 },
        { testo: 'Se in chat fai una domanda, come «cos\'è il tema scuro?», e Filo cambia un\'impostazione o apre una pagina, la risposta arriva lo stesso. Prima a volte vedevi solo l\'azione.', segnalazione: 2593 },
        { testo: 'Col testo ingrandito, i riquadri della home (volume, Bluetooth, indirizzo di un sito, spiegazioni) si aprono accanto a ciò che clicchi. Se le app in vista sono al completo, una voce nuova del computer la trovi nel «+», e in chat Filo ti dice quali app sono finite lì.', segnalazione: [2786, 3102], apri: 'filo://newtab/' },
      ],
    },
    {
      version: '0.3.65', date: '2026-12-30',
      features: [
        { testo: 'Nel tasto destro le icone che usi di più si avvicinano al clic, e quelle che trascini restano dove le metti. Col tasto destro su un\'icona leggi cosa fa e le dai una combinazione di tasti, che vale sulla cosa sotto il puntatore. Passandoci sopra vedi prima cosa farebbe, e in Preferenze puoi spegnerlo.', segnalazione: 2556 },
      ],
      fixes: [
        { testo: 'Nel quaderno delle memorie, se togli una riga proprio mentre Filo la sposta in un altro argomento, la riga se ne va davvero. Prima leggevi «Non c\'era più» e la ritrovavi nell\'altro argomento.', segnalazione: 3202 },
        { testo: 'Se in chat chiedi di togliere una pagina da «Aperti per dopo», come in «togli dalle pagine salvate quella del campeggio», Filo la toglie subito. Prima a volte ti chiedeva un OK in più. Lo stesso quando chiedi di aprirla o di rimetterla.', segnalazione: 3204 },
        { testo: 'Nel tema scuro la parte vuota dei cursori (volume, voce, suonerie, ritocco delle foto) non è più bianca: segue i colori del tema. Nel tasto destro sul volume «Metti muto» ha l\'altoparlante barrato, e i volumi pronti si distinguono dal disegno.', segnalazione: 2406 },
        { testo: 'Mentre Filo trascrive un audio in chat vedi a che minuto è, leggi il testo già scritto aprendo la riga del lavoro e lo fermi con Stop: da lì non spendi più. Se la richiedi riparte da dove era. Ora si trascrivono anche i video pesanti, fino a 3 ore.', segnalazione: 1815 },
        { testo: 'Le celle copiate da un foglio di calcolo si incollano come testo anche con Ctrl+V nella chat, nell\'Aiuto e nelle segnalazioni. Un indirizzo email copiato da un collegamento entra pulito nel campo email, e «Incolla» del tasto destro scrive anche nei campi di solo testo.', segnalazione: 2557 },
        { testo: 'Se in chat chiedi di segnare un evento che finisce a mezzanotte, come «la festa sabato dalle 20 a mezzanotte», il bottone «Aggiungi al calendario» compare sempre. Prima a volte mancava.', segnalazione: 567 },
        { testo: 'Nell\'editor, un solo Annulla dopo «# », «- », «1. » o «> » ti ridà i caratteri scritti, col cursore subito dopo. E queste scorciatoie funzionano anche dopo aver cancellato l\'ultima riga del foglio, e sotto una tabella.', segnalazione: 2279 },
        { testo: 'Una pagina HTML del tuo computer che salva quello che ci scrivi, come un blocco di note o una lista, lo ritrova quando la riapri, anche dopo aver chiuso Filo. Prima ripartiva vuota a ogni scheda.', segnalazione: 1905 },
        'Se in un messaggio o in una pagina il numero di una carta ha accanto la scadenza («… 1111 12/27»), Filo lo copre prima di mandare il testo a un modello, come quando il numero è scritto da solo.',
        { testo: 'Quando Filo legge dal terminale una cartella diversa e accorcia o filtra il risultato, per esempio gli ultimi 20 cambiamenti di un tuo progetto, lo fa subito. Prima dovevi scrivere «conferma» anche se non cambiava niente.', segnalazione: 1994 },
        { testo: 'Togliere una pagina dal filo o una voce dalla Cronologia AI ora chiede conferma, come togliere una segnalazione dal tuo elenco o dimenticare un sito. Un testo tolto dagli appunti si rimette dalla stessa riga; un timer, uno scaricamento o una riga della memoria dall\'avviso che compare.', segnalazione: 2556 },
        { testo: 'Se in chat rispondi a un pezzo della risposta di Filo che ha un link o una fonte in mezzo, la citazione riporta tutte le parole che avevi selezionato: prima si fermava al link. E il clic su una citazione presa da una conversazione dell\'Editor, dei Mazzi o dell\'Aiuto seleziona il testo citato.', segnalazione: 2346 },
        { testo: 'La risposta lasciata a metà su un sito torna solo sotto il suo messaggio o nella sua chat, anche quando i messaggi sono di una parola sola. Se l\'hai riscritta, torna l\'ultima versione.', segnalazione: [3377, 3727] },
        { testo: 'Se in chat chiedi a Filo come si fa una cosa, con qualunque verbo («sapresti farmi il QR code?», «vorrei sapere come catturare lo schermo»), Filo ti risponde e basta. Prima a volte ti proponeva anche una segnalazione.', segnalazione: 1830 },
      ],
    },
    {
      version: '0.3.64', date: '2026-12-30',
      features: [
        { testo: 'I documenti Word (.docx) e LibreOffice (.odt) si aprono in una scheda di Filo: li leggi con le loro pagine, li correggi, compili i moduli passando da un campo all\'altro con Tab, li firmi. Il file resta com\'era, e la copia con le modifiche la trascini nella mail, la salvi o ne fai un PDF. Si aprono anche lasciandoli sulla fila delle schede, come gli altri file del computer. Si spegne in Preferenze, alla voce «Documenti Word e LibreOffice».', segnalazione: 3494 },
      ],
      fixes: [
        { testo: 'In chat, «trascrivi il vocale della scheda 3» funziona anche con WhatsApp Web: Filo prende il vocale che hai ascoltato per ultimo o, se non ne hai ascoltati, l\'ultimo in basso, che WhatsApp segna come ascoltato. Puoi chiederne un altro, per esempio il penultimo.', segnalazione: 3199 },
      ],
    },
    {
      version: '0.3.62', date: '2026-12-29',
      features: [
        { testo: 'La chat della home risponde prima: capisce i comandi mentre li scrivi e non aspetta più i dati che non servono al tuo messaggio. A «quanta batteria ho?» rilegge il computer in quel momento. La preparazione mentre scrivi si spegne nelle Preferenze avanzate, o chiedendolo a Filo.', segnalazione: 3271 },
      ],
    },
    {
      version: '0.3.61', date: '2026-12-29',
      features: [
        { testo: 'I file di testo e di codice si aprono nella forma in cui si leggono: Markdown impaginato, JSON a voci, log dall\'ultima riga; un CSV aperto dall\'Editor è una tabella che si modifica. In fondo chiedi al file cosa dice o cosa cambiare, «Cosa è cambiato» elenca ogni modifica e «Torna com\'era» rimette l\'originale. Ci arrivi anche dai Download e trascinando il file sulle schede.', segnalazione: 3493 },
        { testo: 'Le righe copiate da una tabella e incollate nell\'Editor restano una tabella, con le sue colonne.', segnalazione: 3493 },
      ],
    },
    {
      version: '0.3.60', date: '2026-12-29',
      features: [
        { testo: 'Fermi il mouse su un link e la sua pagina si apre già di nascosto: al clic è lì, senza attesa. Col portatile lo fa quando la spina è attaccata; nelle Preferenze, sotto «Prepara i link prima del clic», «Niente attesa» lo fa sempre e «Mai» lo spegne.', segnalazione: 1986 },
      ],
    },
    {
      version: '0.3.55', date: '2026-12-28',
      fixes: [
        { testo: 'Se in chat chiedi due comandi insieme, come «metti il tema scuro e chiudi la scheda», Filo li fa tutti e due o ti dice cosa non ha fatto. «Svegliami alle 7 e un quarto» finisce appena la sveglia è messa, senza secondi di attesa in più.', segnalazione: 2371 },
      ],
    },
    {
      version: '0.3.54', date: '2026-12-28',
      features: [
        { testo: 'Apri una foto e hai accanto gli strumenti per mandarla: copri i dati, metti una freccia con due parole, ritaglia, ruota. Filo propone da sé di raddrizzarla, schiarirla, coprire email e IBAN o stare nel limite del sito, e nella casella sotto la foto glielo chiedi a parole. L\'originale non cambia.', segnalazione: 3489 },
        { testo: 'Ora puoi chiedere a Filo uno sfondo a parole: lo cerca, lo crea o lo prende dalle tue foto.', segnalazione: 3498 },
      ],
      fixes: [
        { testo: 'Un messaggio o un commento già inviato non ricompare più nella casella del sito. Uno mai arrivato lo ritrovi, anche se il sito ti manda alla pagina di accesso o se chiudi il riquadro e lo riapri. Negli editor col testo formattato torna solo nella conversazione in cui l\'hai scritto.', segnalazione: 2378 },
        { testo: '«Cancella tutto quello che sai di me» svuota anche il diario delle tue giornate. Se correggi una cosa di un giorno il resto rimane, e l\'errore non torna quando cancelli o nascondi una conversazione di quel giorno.', segnalazione: 1563 },
      ],
    },
    {
      version: '0.3.53', date: '2026-12-28',
      features: [
        { testo: 'I fogli di calcolo e i CSV si aprono in Filo come tabella: clic su un titolo per ordinare, filtro per valore, ricerca in tutti i fogli del file, e di quello che scegli vedi subito somma e media. Il file originale non cambia. Si spegne in Preferenze, Impostazioni avanzate, Funzioni.', segnalazione: 3495 },
        { testo: 'Un clic sulla batteria nella home apre la sua app: fino a che ora dura con quello che stai facendo, cosa la consuma adesso (con un tasto per chiudere un programma che non usi più, sospendere una scheda o abbassare lo schermo), la modalità e la salute. Puoi anche chiederlo a Filo: «quanto mi dura?», «metti il risparmio».', segnalazione: 2407 },
      ],
    },
    {
      version: '0.3.51', date: '2026-12-27',
      features: [
        { testo: 'Nella pagina nuova «Ricorrenti» Filo tiene d\'occhio per te quello che gli scrivi («ogni settimana guarda se escono concerti a Torino») e ti dice solo le novità, col link. C\'è già un cerca bonus: trova bonus e agevolazioni di stato, regione e comune e ti dice quali ti spettano o cosa manca da verificare. I tuoi dati sono cifrati sul computer e li cancelli con un tasto.', segnalazione: 3452 },
      ],
    },
    {
      version: '0.3.50', date: '2026-12-27',
      fixes: [
        'Nel filo che racconta il lavoro di Filo in chat, «Verso l\'esterno» compare solo sui comandi che si collegano fuori dal computer. Prima compariva su tutti i comandi riusciti.',
        { testo: 'Nella chat di Filo e in quella dei Mazzi le azioni che Filo fa mentre risponde hanno le icone disegnate di Filo: prima erano emoji del sistema, diverse fra Windows, Mac e Linux.', segnalazione: 1103 },
      ],
    },
    {
      version: '0.3.49', date: '2026-12-27',
      features: [
        { testo: 'Ctrl+L (Cmd+L su Mac) fa comparire in alto, sopra la pagina, la barra con l\'indirizzo già selezionato: con Ctrl+C lo copi, oppure ne scrivi un altro e premi Invio. Esc o un clic nella pagina la chiudono.', segnalazione: 1476 },
        { testo: 'Se chiedi a Filo una cosa che c\'è già in una versione più nuova, te lo dice («Arriva con l\'aggiornamento») e ti dà il pulsante per aggiornare, invece di preparare una segnalazione.', segnalazione: 3487 },
        { testo: 'Quando una tua segnalazione è risolta, il riquadro all\'avvio ti dice cosa puoi fare adesso, con «Provalo» e «Non mi convince» per rispondere subito.', segnalazione: 3487 },
        { testo: 'Il riquadro delle novità dice al massimo cinque cose, quelle che puoi usare subito. Tutte le altre restano nella pagina Novità.', segnalazione: 3487 },
        { testo: 'Le schede pubblicitarie che un sito apre quando clicchi, per esempio su «Play», non compaiono più: Filo le riconosce e le chiude, con un avviso da cui le apri se le volevi. Pagamenti, documenti e link che clicchi si aprono come prima. Si spegne in Preferenze, Impostazioni avanzate.', segnalazione: 3254 },
        { testo: 'Se una versione di Filo si rivela difettosa e viene ritirata, Filo non la installa più, anche se l\'aveva già scaricata. Se è quella che hai, ti avvisa e prende la versione che la sostituisce appena c\'è.', segnalazione: 2120 },
        { testo: 'Nelle Preferenze, col tasto destro su una voce, «Torna alla partenza» la riporta al valore che ha chi non l\'ha mai toccata. In chat: «riporta il tema alla partenza».', segnalazione: 3072 },
        { testo: 'Filo salva password, indirizzi e carte e te li propone sotto il campo quando ci clicchi. Restano cifrati sul tuo computer, e il sito li riceve solo se li scegli. Li gestisci in Impostazioni, Password, dove importi anche quelli di Chrome.', segnalazione: 1762 },
      ],
      fixes: [
        { testo: 'Se chiedi a Filo che versione è, risponde con quella che stai usando.', segnalazione: 3487 },
        { testo: 'Se chiedi a Filo di trascrivere un audio da un indirizzo e il sito non lo manda, o lo manda pianissimo, Ferma chiude subito la richiesta. Se non premi niente, dopo mezzo minuto di silenzio Filo smette da solo e ti dice perché.', segnalazione: [1528, 3784] },
      ],
    },
    {
      version: '0.3.48', date: '2026-12-27',
      features: [
        { testo: 'La sera, mentre non usi il computer, Filo rilegge le ricerche della home che non hanno trovato niente e impara cosa volevi dire: il giorno dopo la stessa ricerca lo trova. Nella home una riga dice cosa ha imparato, e ogni cosa si annulla. Si spegne in Preferenze, alla voce Riflessione.', segnalazione: 3450 },
        { testo: 'Copi una volta e Filo incolla la forma giusta per il campo: le parole col loro collegamento in una mail o nell\'Editor, solo l\'indirizzo dove serve un indirizzo. Le altre forme sono col tasto destro sull\'icona Incolla.', segnalazione: 2557 },
        { testo: 'La cronologia degli appunti ora tiene 200 copie, anche quelle fatte negli altri programmi mentre Filo è aperto, e dice da dove vengono. Le password segnate dal tuo gestore di password restano fuori, e da Sicurezza la limiti a Filo o la spegni.', segnalazione: 2557 },
        { testo: 'Un clic sul volume, nella home, apre l\'app Volume nella colonna destra: un cursore per ogni programma e ogni scheda che suona, da dove esce l\'audio e quale microfono è in uso. Vale anche in chat: «abbassa Spotify», «metti YouTube sulle cuffie».', segnalazione: 2406 },
      ],
      fixes: [
        { testo: 'Se il motore di ricerca rifiuta una ricerca di Filo, Filo riprova da solo, e se non basta ti dice che la ricerca non è riuscita. Prima poteva risponderti che sul web non c\'era niente.', segnalazione: 3130 },
        { testo: 'Un comando che cancella, se lo scrivi tu nella home, chiede di nuovo solo un OK. Se lo incolli vuole ancora la parola «conferma».', segnalazione: 1909 },
        { testo: 'Se chiedi a Filo «quanto mi resta questa settimana?» risponde con la percentuale e il giorno in cui si azzera. Nelle Opzioni il costo di ogni modello è scritto in dollari: i crediti non ci sono più.', segnalazione: 3239 },
      ],
    },
    {
      version: '0.3.47', date: '2026-12-26',
      features: [
        { testo: 'Col tasto destro sul filmatino muto che parte passando su un video di un elenco, le prime icone aprono, salvano e condividono quel video; i comandi del filmato vengono dopo.', segnalazione: 501 },
        { testo: 'Sicurezza: puoi spegnere la cronologia degli appunti o chiedere a Filo di togliere una voce, le conferme dicono cosa succede davvero e il backup regge anche un filo molto grande.', segnalazione: [1710, 872, 835, 1257, 1525] },
        { testo: 'Se chiedi a Filo cosa dicono tutti i commenti di un video, di uno Short o di una pagina, va a prendere anche quelli che il sito mostra solo scorrendo, poi ti riassume le opinioni, le obiezioni e i più votati. In Preferenze, «Pagine che Filo legge», scegli se fare il riassunto, leggere solo i più votati o spegnerlo.', segnalazione: 3063 },
      ],
      fixes: [
        { testo: 'Se chiedi a Filo un dato che sta in fondo a una scheda molto lunga, ora lo trova: quando non riesce a leggerla tutta prende il seguito da una copia della pagina, e te lo dice.', segnalazione: 1307 },
        { testo: 'Nello screenshot di un feedback ora si vedono anche i video, le mappe e i moduli di altri siti incorporati nella pagina: prima uscivano grigi. Password e numeri di carta restano coperti anche lì dentro.', segnalazione: 2116 },
        { testo: 'In una pagina tradotta si traducono da soli anche il testo che «Leggi tutto» allunga sul posto, i menu che si aprono appena premi e i commenti dentro il riquadro di un altro sito. Se apri un\'altra schermata, come un messaggio di posta o un altro video, la traduci tu con «Traduci il testo nuovo».', segnalazione: 1290 },
      ],
    },
    {
      version: '0.3.46', date: '2026-12-26',
      features: [
        { testo: 'A schermo intero le schede scendono sopra la pagina senza spostarla. Quando un timer suona, il tasto destro sul suo avviso lo pospone di 5 o 10 minuti o lo fa ripartire con la stessa durata, e il tasto destro funziona anche sul resto della fila delle schede. A Filo puoi chiedere anche di ingrandire o chiudere la finestra, di uscire, e di fermare uno scaricamento o copiarne il link.', segnalazione: 2097 },
        { testo: 'Nella chat dei Mazzi puoi parlare col microfono. Le carte trovate arrivano man mano, vedi quante ne sono state scartate e puoi aprirle, e Filo sa dirti e aprirti su Scryfall la ricerca che ha usato.', segnalazione: [1863, 948, 1269] },
        { testo: 'In Opzioni, «Host dei modelli» su «Più veloce» segue i tempi misurati sul tuo computer: Filo chiede prima l\'host che finisce prima la risposta, e sotto ogni modello leggi l\'ordine e i secondi.', segnalazione: 1371 },
        { testo: 'Quando porti una scheda fuori dalla fila, una piccola copia con icona e titolo segue il puntatore finché non la lasci: vedi sempre cosa stai portando.', segnalazione: 2091 },
      ],
      fixes: [
        { testo: 'Nell\'Editor, se il titolo, il riassunto o una risposta sul documento non riescono, leggi il motivo vero e il tasto per rimediare; un documento troppo lungo per il modello scelto si rilegge più corto e la risposta arriva.', segnalazione: 3420 },
        { testo: 'Nel menu del Profilo «Uso di Filo» ha di nuovo la sua icona. Su Linux, quando condividi lo schermo, «Schermo o finestra…» si legge intero.', segnalazione: 3420 },
        { testo: 'Su Windows un dispositivo Bluetooth che il computer non riesce a raggiungere non ferma più la ricerca degli altri: cuffie e casse appena accese tornano fra quelle in vista.', segnalazione: [2395, 2396] },
        { testo: 'Nell\'app Bluetooth della home, a Bluetooth spento «Cerca altri dispositivi» non compare più a vuoto: quando lo riaccendi, la ricerca dei nuovi parte da sola.', segnalazione: [2395, 2396] },
        { testo: 'Se chiedi a Filo di estrarre un archivio direttamente nella tua cartella personale, ora ti chiede di scrivere «conferma» prima di farlo.', segnalazione: 3461 },
        { testo: 'In chat, se nella stessa frase chiedi un comando e un\'altra cosa a parole, come «metti il tema scuro e consigliami un film», Filo fa tutte e due. Prima cambiava il tema e si fermava lì.', segnalazione: 2371 },
        { testo: 'La nuova scheda, le Impostazioni, i Download e la Cronologia si aprono più in fretta, e ogni sito aperto occupa circa 8 MB di memoria in meno.', segnalazione: 3183 },
        { testo: 'Nell\'Editor scrivere «# », «- » o «1. » davanti a un\'immagine non la cancella più. E se sotto un elenco cambi idea fra punti e numeri, il testo nuovo resta nella sua voce invece di attaccarsi a quella di sopra.', segnalazione: 2604 },
        { testo: 'Se non usi Filo per due settimane il tuo posto passa a chi aspetta. Quando torni Filo lo richiede da solo e risponde subito, oppure ti dice che sei in lista e ti avvisa appena c\'è posto.', segnalazione: 3460 },
        { testo: 'Se in chat dici che non funziona una cosa che non è di Filo («la ricerca su Amazon non funziona»), non si apre più la segnalazione a chi fa Filo. Quando è una funzione di Filo si apre anche se lo dici in altri modi: «non va lo zoom», «i download non partono», «lo zoom non funziona, puoi sistemarlo?».', segnalazione: 1830 },
      ],
    },
    {
      version: '0.3.45', date: '2026-12-25',
      fixes: [
        { testo: 'Con la finestra massimizzata o a schermo intero apri una scheda nuova anche cliccando sul bordo alto dello schermo sopra il «+». Su Windows la X di una scheda, il «+», il tasto destro e la rotellina rispondono anche quando prima il clic andava alla finestra.', segnalazione: [3059, 2382] },
        { testo: 'Se il Wi-Fi è lento puoi chiedere a Filo di controllare le reti: ti dice quanto è forte il segnale e quali vanno a 5 GHz. Prima, dopo il tuo OK, l\'elenco andava perso.', segnalazione: 3234 },
        { testo: 'Se scrivi «nel 14xx» e il correttore ti propone la data sopra le x, il tasto destro su quella data offre anche «Incolla» e «Detta», che scrivono dove stava il cursore.', segnalazione: 3436 },
        { testo: 'Aprire l\'Editor senza documenti, o cancellarli tutti, non lascia più nella home un «Documento senza titolo» vuoto: il foglio bianco diventa un documento quando ci scrivi o gli dai un nome.', segnalazione: 3436 },
        { testo: 'In chat Filo legge dalle pagine i codici che non aprono niente anche quando l\'etichetta è in maiuscolo, in inglese o di più parole, come «Codice Abbonamento», «Event code» o «codice abbonamento annuale», e te li sa dire. I codici d\'accesso, come quello di Telegram o quello per firmare, restano nascosti ai modelli.', segnalazione: 1834 },
        { testo: 'Un comando del terminale ti chiede l\'OK anche quando Filo non riesce a leggere a quale sito si collega, o quando manda al sito un testo oltre all\'indirizzo. Numeri e nomi di file dentro un comando non sono più scambiati per siti.', segnalazione: 2293 },
        { testo: 'Se una tua segnalazione è stata unita ad altre, ora ne vedi sempre l’esito: risolta quando il lavoro comune è uscito, chiusa se è stato archiviato.', segnalazione: 2270 },
        { testo: 'Se ci ripensi e scrivi «anzi sì, mettilo» o «ho cambiato idea, …», la richiesta di conferma arriva subito e Filo non ripete più la risposta due volte.', segnalazione: 3964 },
        { testo: 'Con «Solo modelli a pesi aperti» acceso, anche i comandi veloci della chat si fermano: per il tema, il timer o il volume risponde sempre il modello della chat, e a Perplexity non arriva più niente.', segnalazione: 3273 },
      ],
    },
    {
      version: '0.3.44', date: '2026-12-25',
      fixes: [
        { testo: 'Con la finestra massimizzata il quadrato in alto a destra si chiama «Ripristina» e ha i due quadrati sovrapposti: prima diceva «Massimizza» anche se il clic la rimpiccioliva.', segnalazione: 2608 },
        { testo: 'Nell\'Editor un testo lungo incollato in un titolo o in una citazione prende il loro stile dalla prima riga, e non lascia più una riga vuota in più quando finisce con un a capo.', segnalazione: 1697 },
        { testo: 'Se dai l\'OK a un\'azione di Filo e l\'azione non riesce, quando poi chiedi «fatto?» Filo sa che l\'OK gliel\'avevi dato e ti dice cosa non è andato.', segnalazione: 1783 },
        { testo: 'Quando Filo risponde e intanto fa qualcosa, la chat non ripete più due volte la stessa frase o gli stessi paragrafi, e in fondo alla risposta non compaiono più messaggi fra parentesi quadre che non erano per te.', segnalazione: [1167, 1921] },
        { testo: 'Se ricarichi la home mentre Filo sta rispondendo, la risposta continua da dov\'era: la vedi arrivare e puoi ancora fermarla. Un messaggio in attesa che torna nella casella riporta anche le schede e i riferimenti che ci avevi trascinato.', segnalazione: 1700 },
        { testo: 'Quando Filo riassume una conversazione durante la quale hai aperto pagine o scaricato file, le memorie che ne ricava aspettano il tuo sì nel quaderno delle memorie.', segnalazione: 3462 },
        { testo: '«Valuta», nel tasto destro di un campo, negli editor a blocchi come WordPress e Notion legge tutto il testo e non solo il paragrafo sotto il mouse. Se lo chiedi su due campi di seguito, ogni correzione va nel suo. La spunta di una correzione segue il testo: se la annulli con la tastiera o correggi a mano si aggiorna, e puoi riapplicarla.', segnalazione: 1449 },
        { testo: 'Con un video a schermo pieno e il menu del tasto destro aperto, Esc chiude solo il menu e il video resta a schermo pieno.', segnalazione: 3421 },
        { testo: 'Traducendo una pagina, la sezione che apri dentro un post o un altro riquadro incorporato si traduce da sola come le altre. L\'icona Traduci non offre più testo nuovo quando è tutto già tradotto.', segnalazione: [1290, 3463] },
      ],
    },
    {
      version: '0.3.43', date: '2026-12-25',
      fixes: [
        { testo: 'Se dopo una password dimentichi lo spazio, come in «la password è gattonero.ma non dirlo», il correttore non ne manda più nemmeno un pezzo ai suoi modelli.', segnalazione: 1690 },
      ],
    },
    {
      version: '0.3.42', date: '2026-12-24',
      features: [
        { testo: 'Filo disegna le immagini che gli chiedi in chat («disegnami un gatto astronauta»), senza una tua chiave: arrivano in pochi secondi e contano nel limite settimanale come una risposta. Il modello si cambia in Opzioni, e si spegne dalle Preferenze o chiedendolo a Filo.', segnalazione: 3497 },
      ],
      fixes: [
        { testo: 'Quando il blocco delle pubblicità di YouTube smette di funzionare, dalla terza scheda in poi i video partono subito col solo «Salta», senza restare fermi, ricaricarsi e ripetere l\'avviso. Il blocco torna da solo appena arrivano le regole nuove.', segnalazione: 1974 },
        { testo: 'Se scrivi in chat quando Filo non è ancora pronto, il nome del tasto «Apri Uso di Filo» dice che lì metti la tua chiave OpenRouter, e non parla più di un codice d\'invito che non serve.', segnalazione: 3332 },
        { testo: 'Se il servizio AI rifiuta una GIF per il suo formato, la chat ti dice di rimandarla come PNG o JPEG. Se il modello scelto accetta solo testo ti dice di cambiarlo, invece di farti rimandare la foto.', segnalazione: 1682 },
        { testo: 'Con la stessa conversazione aperta in due schede della home, un\'azione che confermi in una non parte più una seconda volta dall\'altra, dove il bottone dice com\'è andata. Se rispondi no e ci ripensi, il bottone c\'è ancora anche riaprendo la conversazione.', segnalazione: 1685 },
      ],
    },
    {
      version: '0.3.41', date: '2026-12-24',
      features: [
        { testo: 'Le icone si muovono quando serve: Ricarica gira finché la pagina carica, la freccia di un download scende finché scarica, Copia diventa una spunta. Le spegni o ne cambi la velocità in Preferenze, Impostazioni avanzate, «Movimento delle icone», oppure chiedendolo a Filo.', segnalazione: 3136 },
      ],
      fixes: [
        { testo: 'Filo può di nuovo provare dal terminale un indirizzo pubblico prima di usarlo: ti chiede l\'OK e scarica, invece di fermarsi dicendo che il comando tocca i suoi file interni.', segnalazione: 3599 },
      ],
    },
    {
      version: '0.3.40', date: '2026-12-24',
      features: [
        { testo: 'Nel quaderno delle memorie c\'è il diario: le righe che Filo si scrive quando riassume le vostre conversazioni, ora per ora e giorno per giorno. Se una è sbagliata la correggi o la togli, anche chiedendolo in chat, e dal messaggio dopo Filo ne tiene conto.', segnalazione: 1563 },
      ],
      fixes: [
        { testo: 'Se OpenRouter rifiuta la tua chiave e Filo risponde con la sua, dopo «Spiega» e nel menu del tasto destro lo leggi una volta sola, sotto la risposta: prima arrivava anche un avviso con la stessa frase.', segnalazione: 3423 },
        { testo: 'Nell\'editor, «- » e «1. » scritti in un titolo o in una citazione vuoti aprono un elenco che resta tale quando salvi, e «# » o «> » in una voce di elenco vuota la trasformano in titolo o citazione.', segnalazione: 2604 },
        { testo: 'In una pagina tradotta, il testo che compare quando premi «Mostra altro», apri i commenti o un pannello si traduce da solo in un paio di secondi, senza premere di nuovo Traduci.', segnalazione: 1290 },
        { testo: 'Quando lasci una scheda in un campo o in una chat puoi continuare a scrivere e premere Invio, senza cliccare prima il campo. Passando il mouse sulla scheda lasciata in chat, l\'anteprima si vede intera anche in fondo alla finestra.', segnalazione: 2697 },
        { testo: '«Rimettimi la musica» fa ripartire la musica anche se intanto è suonato un avviso della posta o di una chat, e funziona anche coi siti in cui prima non ripartiva.', segnalazione: 1686 },
        { testo: 'Filo rifiuta da solo anche i banner dei cookie che un sito si è costruito da sé, come quello di edhplay.com: prima restavano in fondo alla pagina.', segnalazione: 2800 },
      ],
    },
    {
      version: '0.3.39', date: '2026-12-23',
      features: [
        { testo: 'Un file che Filo ha spostato nel cestino torna al suo posto con «Rimetti», accanto alla risposta, o chiedendo in chat «rimettilo dov\'era».', segnalazione: 1909 },
      ],
      fixes: [
        { testo: 'Le segnalazioni che Filo scrive per te in chat non riportano più il tuo nome nemmeno quando sta attaccato in un percorso o in un nome di file, come «giuliaferraris» o «cv-giulia-ferraris.pdf». Il nome della tua cartella personale diventa «utente».', segnalazione: 1669 },
        { testo: 'Sulle schede dietro la X compare sopra la fine del nome, non più sopra i segni di microfono, fotocamera e notifiche: un clic su un segno apre la scheda invece di chiuderla.', segnalazione: 1688 },
        { testo: 'Col tasto destro su un\'immagine fatta con ChatGPT prima del 2026, o chiedendolo in chat, Filo dice che la dichiara OpenAI, senza più aggiungere che le sue credenziali sono incomplete.', segnalazione: 946 },
        { testo: 'Se il servizio AI non riesce a leggere proprio la foto che hai mandato (formato, dimensioni, file rovinato), la chat te lo dice e ti consiglia come rimandarla, invece di farti cambiare modello.', segnalazione: 1682 },
        { testo: 'Se dimentichi lo spazio dopo il punto, come in «sono stnaco.no grazie» o «ho fnito.ma poi», il correttore segna subito la parola sbagliata: prima prendeva «stnaco.no» per l\'indirizzo di un sito.', segnalazione: 1690 },
      ],
    },
    {
      version: '0.3.38', date: '2026-12-23',
      fixes: [
        { testo: 'Se torni a scrivere a Filo dopo qualche giorno, cancellare dalla Cronologia una pagina che lui non aveva visto non toglie più una riga dal suo diario.', segnalazione: 1563 },
        { testo: 'Nella pagina Download un file che finisce di scaricarsi subito dopo «Scarica» o «Riprova» non resta più «In corso»: la riga dice «Completato» e offre «Apri file».', segnalazione: 2307 },
        { testo: 'Nella chat di un mazzo, «Continua» sotto una risposta interrotta la riprende e basta: non compare più un messaggio tuo che non hai scritto, nemmeno nelle chat già salvate.', segnalazione: 1302 },
        { testo: 'In chat, se dopo un comando aggiungi una frase («metti il tema scuro. Quel messaggio non si capisce»), Filo esegue il comando e risponde anche al resto. Se chiedi una cosa che non sa fare propone la segnalazione anche quando la nomini soltanto («una finestra in incognito»), e non la propone più se ne stai solo parlando.', segnalazione: 2371 },
        { testo: '«Salva per dopo» su un file del computer aperto in una scheda ti avvisa e lascia la scheda aperta. Prima la chiudeva, e dalla lista il file non si riapriva.', segnalazione: 2371 },
        { testo: 'Se in chat nomini un\'impostazione in modo generico, come «modello» o «applicazioni», l\'elenco di quelle possibili le mostra tutte col loro nome. Prima al posto di alcune c\'era un pezzo di codice.', segnalazione: 1921 },
        { testo: 'Se la password del tuo proxy è corta e somiglia a parole comuni, Filo non nasconde più all\'assistente le stesse lettere separate da spazi, come «sun shine» con la password «sunshine». Scritta attaccata resta protetta.', segnalazione: 2134 },
        { testo: 'Su Windows gli script di un progetto lanciati da Filo trovano gli altri script della loro cartella, e in un Prompt dei comandi aperto da Filo i programmi della cartella partono col solo nome.', segnalazione: 2312 },
      ],
    },
    {
      version: '0.3.37', date: '2026-12-23',
      features: [
        { testo: 'Se chiedi a Filo un parere su una sua pagina, come la home, ora vede la foto della pagina e non solo la descrizione. Vale con i modelli che accettano immagini.', segnalazione: 2363 },
        { testo: 'Lo zoom che dai a un sito resta anche dopo aver chiuso Filo: lo imposti una volta e lo ritrovi a ogni avvio. In incognito non si salva, e se cancelli la cronologia di un sito se ne va anche il suo zoom.', segnalazione: 2815 },
      ],
      fixes: [
        { testo: 'Se in chat dici che una funzione di Filo non funziona («lo zoom non funziona mai») e Filo ti risponde solo a parole, ti propone una segnalazione già scritta. Fra gli allegati di una segnalazione la stessa foto non compare più due volte.', segnalazione: 1830 },
        { testo: 'Nel menu Impostazioni la voce Altro ha l\'icona dei cursori: prima aveva lo stesso ingranaggio di Preferenze.', segnalazione: 3131 },
        { testo: 'Nell\'Editor l\'elenco dei font resta aperto anche se arrivi in fondo e continui a girare la rotella: prima scorreva il documento sotto e l\'elenco si chiudeva.', segnalazione: 2586 },
        { testo: 'Un file ripartito con «Riprova» nei Download si mette di nuovo in pausa e riprende da solo dopo un calo di rete. Se l\'avevi scaricato da una scheda aperta da un altro paese, «Riprova» e «Ri-scarica» lo riprendono da quel paese anche dopo aver chiuso la scheda o Filo, invece che dalla tua connessione.', segnalazione: [1886, 2301] },
        { testo: 'Il correttore controlla anche le parole scritte vicino a «password», come in «la password arriva per sms» o «uso Bitwarden come password manager»: prima le saltava come se fossero la password. Una password scritta dopo «è», dopo i due punti o in fondo alla frase resta nascosta.', segnalazione: [2673, 2678, 2691, 2692, 2695, 2696, 2714, 1403] },
        { testo: 'In chat «timer 10 minuti» parte subito, senza ripescare conversazioni che non c\'entrano. Timer, sveglie e tema che chiedi tu partono senza conferma anche se poco prima Filo aveva letto una pagina web.', segnalazione: 3269 },
      ],
    },
    {
      version: '0.3.36', date: '2026-12-23',
      features: [
        { testo: 'Anche un messaggio o un commento scritto negli editor dei siti, quelli col testo formattato, torna dopo una ricarica o una scheda riaperta, come testo semplice. Se il sito ha già salvato la sua bozza, vince la sua.', segnalazione: 2378 },
      ],
      fixes: [
        { testo: 'Una riga della memoria cancellata per sempre sparisce anche da quello che Filo aveva appena riletto o usato in chat: dal messaggio dopo non la vede più. I messaggi in cui gliel\'avevi detta tu restano nella chat.', segnalazione: 3267 },
      ],
    },
    {
      version: '0.3.35', date: '2026-12-22',
      fixes: [
        { testo: 'Il blocco delle pubblicità di YouTube ne ferma di più: una delle sue regole non partiva. E se una pubblicità arriva lo stesso e non ha «Salta», passa in un paio di secondi e senza audio.', segnalazione: 2537 },
        { testo: 'Su Windows accendere e spegnere Bluetooth e Wi-Fi, collegare o scollegare un dispositivo o una rete e cambiare il volume dalla home o in chat risponde molto prima, soprattutto sui computer lenti.', segnalazione: 2394 },
        { testo: 'Quando rifai l\'intervista di benvenuto, Filo non ti attribuisce più quello che avevi detto in un\'altra chat: parte da quello che gli dici lì. Se gli chiedi di una conversazione di prima, la cerca.', segnalazione: 2536 },
        { testo: 'Su Mac «Copia l\'indirizzo» e «Copia link» copiano l\'indirizzo negli appunti, come su Windows e Linux. Il riquadro di condivisione del sistema si apre solo da Condividi.', segnalazione: 3069 },
        { testo: 'In una pagina aperta dal tuo computer i tasti «copia» copiano negli appunti e i video vanno a schermo intero, come nei siti.', segnalazione: 3128 },
      ],
    },
    {
      version: '0.3.34', date: '2026-12-22',
      features: [
        { testo: 'In Preferenze → Il testo che scrivi nei siti, il conto dei campi apre l\'elenco dei testi conservati con la loro pagina: li leggi interi, li copi o li togli uno per uno, anche quando la pagina non ha più il suo campo.', segnalazione: 2378 },
      ],
      fixes: [
        { testo: 'Nella chat della home una richiesta che comincia con «cerca nel filo» ma chiede altro («cerca nel filo le orche e fammi un riassunto») riceve la risposta di Filo. Con le sole parole da cercare si apre la ricerca, come prima.', segnalazione: 2372 },
        { testo: 'Il testo che ricompare dopo una ricarica torna nella casella giusta anche fra tante uguali, come la risposta a ogni messaggio di una discussione, e il sito lo riceve anche se invii con Invio da un altro campo; se intanto hai aperto un menu del sito, il menu resta aperto.', segnalazione: [2052, 2378] },
      ],
    },
    {
      version: '0.3.33', date: '2026-12-21',
      fixes: [
        { testo: 'Nella chat della home una foto già mostrata torna quando la chiedi al messaggio dopo («rimettimi la seconda»), e trascinata nel campo dove scrivi diventa un allegato che Filo vede. Una foto sola alta e stretta non ha più le bande grigie ai lati.', segnalazione: 2272 },
      ],
    },
    {
      version: '0.3.32', date: '2026-12-21',
      fixes: [
        { testo: 'Traduci, Cerca, Spiega e Leggi del tasto destro su un testo che va a capo (un indirizzo, un elenco) ricevono le parole separate, non attaccate fra una riga e l\'altra.', segnalazione: 2633 },
      ],
    },
    {
      version: '0.3.31', date: '2026-12-20',
      features: [
        { testo: 'La home può avere una tua foto come sfondo: sceglila in Preferenze → Sfondo della home, trascinala lì, oppure incollala in chat e chiedi a Filo di metterla come sfondo. Quanto si vede si regola, e la togli con un clic.', segnalazione: 2649 },
      ],
      fixes: [
        { testo: 'Fra le app della home un sito scritto con o senza «www.», o in http invece che in https, è lo stesso: rimetterlo, a parole o trascinandone la scheda, ti mostra quello che c\'è già invece di aggiungerne un secondo uguale.', segnalazione: 1803 },
      ],
    },
    {
      version: '0.3.30', date: '2026-12-20',
      fixes: [
        { testo: 'Nelle righe dei cambi della home e nei titoli dei passi in chat, un valore lungo si legge per primo: quando la riga non ci sta si accorcia prima quello che lo segue, coi puntini, e passandoci sopra leggi la riga intera.', segnalazione: 2662 },
        { testo: 'Scrivere in fondo a un documento molto lungo nelle pagine (un wiki, una mail con tutto lo storico) non va più a scatti: le lettere compaiono subito, e il correttore riconosce la lingua di ogni paragrafo.', segnalazione: 810 },
      ],
    },
    {
      version: '0.3.29', date: '2026-12-20',
      features: [
        { testo: 'Il contagocce prende il colore da tutto lo schermo: da un\'altra applicazione, dal desktop o dalla barra delle schede, anche su più schermi. Su Mac la prima volta va concesso il permesso di registrare lo schermo.', segnalazione: 2651 },
      ],
      fixes: [
        { testo: 'Se chiedi aiuto per il tuo pacco, Filo ora vede il numero, comunque lo scrivi («Il codice del mio pacco Amazon è il 482913», «My parcel\'s code is 482913»), come i codici con una sigla («codice ISTAT», «NAICS code»). Il codice del tuo conto, della tua banca, di casa, dell\'ufficio, della valigia o per ritirare il pacco resta nascosto.', segnalazione: 1403 },
      ],
    },
    {
      version: '0.3.28', date: '2026-12-20',
      fixes: [
        { testo: 'Una nota come «password da cambiare» non nasconde più ai modelli il numero d\'ordine o il codice cliente scritto sotto. La password resta nascosta anche dopo una «è» incollata da un Mac e, nelle pagine, dopo nomi come «mdp» o «Wlanpasswort». Un collegamento dopo «reset your password here» non ferma più un\'azione su un sito.', segnalazione: [3389, 1403] },
        { testo: 'Un codice di sblocco con le lettere («Mela77», «MelaVerde») non arriva più ai modelli, con qualunque apparecchio e anche se è il secondo di un elenco. Arrivano invece interi il modello del computer per cui cerchi un pezzo, il codice della carta d\'identità o fedeltà, i numeri di un\'altra frase dopo il PIN e, in chat, la risposta a una domanda arrivata dopo quella sul PIN. Un testo lungo pieno di codici non fa più aspettare.', segnalazione: [3346, 1403, 2678, 2714, 2692] },
        { testo: 'In una tabella o in un CSV non arrivano ai modelli nemmeno i valori delle colonne CVV, PIN e OTP o di colonne come «login_password» e «password_db», anche quando sono la prima colonna, e un file di configurazione arriva intero con le impostazioni che descrivono la password, come «password_encryption» o «password_sync: yes».', segnalazione: [3336, 2695] },
      ],
    },
    {
      version: '0.3.27', date: '2026-12-19',
      fixes: [
        { testo: 'Quando una risposta di Filo non arriva (connessione, crediti, chiave), sotto l\'errore c\'è «Riprova» anche nell\'Aiuto, nel riquadro delle risposte e in «Modifica». Nelle chat di Filo lo trovi anche col tasto destro sul messaggio d\'errore. Rifà la stessa domanda senza fartela riscrivere.', segnalazione: 2750 },
        { testo: 'Selezionando del testo, o aprendo il tasto destro su un link o un\'immagine, non compare più un errore rosso quando la spiegazione preparata da sola non arriva: al suo posto c\'è il tasto per chiederla, e l\'errore si vede solo se la chiedi tu, con «Riprova» accanto e il motivo vero quando Filo lo conosce, come i crediti finiti.', segnalazione: 3444 },
        { testo: 'Con «Continua con Google» e simili l\'accesso va a buon fine anche sui siti che ci mettono qualche secondo ad aprire la sessione: Filo aspetta che la pagina finisca invece di ricaricarla a metà. Se nella finestrella premi «Annulla», la scheda resta com\'è e non ti dice che hai fatto l\'accesso.', segnalazione: 1725 },
        { testo: 'Un testo pieno di spazi o di righe vuote, o una pagina piena di collegamenti, non fanno più aspettare le risposte dei modelli, e un file di codice lungo rallenta solo il primo messaggio: il controllo che toglie password e codici prima dell\'invio è molto più rapido.', segnalazione: [1403, 3337, 3334, 2678, 2735, 2739, 3335, 2731, 2732] },
        { testo: 'Le frasi che parlano di una password («è scaduta!», «è nel cassetto», «la sa Marco») arrivano intere ai modelli e il correttore le sistema come le altre. La password resta nascosta anche scritta prima del suo nome («Gatto2024 is my wifi password»), e il nome utente, l\'email o il sito accanto non spariscono più.', segnalazione: [3342, 2695, 2716, 3345, 2678] },
        { testo: 'Filo torna a leggere quello che scrivi sotto «Password:» quando non è la password, come i passi per cambiarla o «Te la mando dopo», e dopo «Password:» legge gli avvisi del modulo, come «il campo è obbligatorio», e dove trovarla, come «il codice sul retro della scheda». La password resta fuori anche con un pallino «·» davanti o dopo il bottone «Mostra».', segnalazione: [2673, 2678] },
      ],
    },
    {
      version: '0.3.26', date: '2026-12-19',
      features: [
        { testo: 'Su Windows le pagine HTML, i PDF e le immagini si aprono in Filo col doppio clic: Filo compare in «Apri con» e nelle App predefinite, e il file si apre in una scheda nuova anche con Filo già acceso. Chiedi «apri gli html con Filo» e Filo ti porta alla pagina di Windows dove sceglierlo.', segnalazione: 2871 },
      ],
      fixes: [
        { testo: 'Se scrivi a Filo prima di avere i crediti, appena arrivano Filo risponde da solo alla domanda che avevi lasciato, senza fartela riscrivere.', segnalazione: 1692 },
      ],
    },
    {
      version: '0.3.25', date: '2026-12-19',
      features: [
        { testo: 'Chiedi a Filo di portarti a una conversazione passata, anche una fatta nell\'Aiuto o nell\'Editor: la home scorre fino a quel punto del filo e te la apre.', segnalazione: 3031 },
        { testo: 'Se il modello della chat si rifiuta di aprire un sito per una regola sua, sotto la risposta trovi scritto che il limite è del modello e non di Filo, e un bottone per cercare su Google quello che hai scritto, o aprire l\'indirizzo che hai dato.', segnalazione: 2923 },
      ],
      fixes: [
        { testo: 'Nella home e in chat i siti che non hai mai salvato mostrano la loro icona anche quando la tengono in un posto insolito, invece del globo.', segnalazione: 2950 },
      ],
    },
    {
      version: '0.3.24', date: '2026-12-19',
      fixes: [
        { testo: 'Il tasto destro su un riquadro che copre un video non mostra più i comandi del video nascosto sotto: il menu parla di quello che vedi.', segnalazione: 3052 },
        { testo: 'Quello che detti entra sempre: se la ripulitura della dettatura risponde alla frase invece di sistemarla («ok», «sì»), la frase entra come l\'hai detta.', segnalazione: 3087 },
        { testo: '«Copia immagine» dal tasto destro mette davvero l\'immagine negli appunti, pronta da incollare in un altro programma; se non ci riesce te lo dice.', segnalazione: [2220, 3082] },
        { testo: 'Sulle pagine che aprono una pubblicità a ogni clic, il tasto destro apre il menu di Filo e non la pubblicità: il menu resta lì e «Apri in nuova tab» apre il collegamento che volevi.', segnalazione: [3086, 3303, 3127, 3156] },
      ],
    },
    {
      version: '0.3.23', date: '2026-12-18',
      features: [
        { testo: 'Nel filo che corre a sinistra mentre Filo lavora ogni nodo mostra che tipo di azione è: un ricciolo per una lettura, un fiocco per un cambio che si può annullare (tiralo, o cliccalo, e torna com\'era), due fili annodati per ciò che esce verso l\'esterno. Il gomitolo di fine risposta si trascina in un\'altra chat, e Filo riparte da lì con tutta la conversazione e le azioni già fatte, o nell\'Editor, dove diventa l\'elenco di cosa ha fatto; tenuto un attimo sopra un\'altra scheda, la apre.', segnalazione: [1374, 1394] },
      ],
      fixes: [
        { testo: 'Nella spiegazione del tasto destro le parole in corsivo si aprono di nuovo: col tasto destro sulla parola la copi o chiedi di più, e il primo Esc chiude solo lei. Le spiegazioni copiate finiscono anche nella cronologia degli appunti, e la ricerca nel filo, i titoli delle conversazioni e «Copia» non mostrano più le parentesi graffe delle spiegazioni.', segnalazione: [3232, 2388] },
        { testo: 'Un avviso in basso a destra coperto dal menu del tasto destro aspetta: non scade mentre il menu è aperto, e lo ritrovi quando lo chiudi.', segnalazione: 3215 },
        { testo: 'La prima richiesta a un modello dopo l\'avvio parte subito, senza il secondo di attesa che c\'era prima. Nella Cronologia AI le voci più vecchie della memoria di Filo hanno di nuovo il loro nome, anche nel filtro per tipo, invece di un codice.', segnalazione: [3078, 3306, 3097, 3109] },
        { testo: '«Svuota cronologia» nel menu di Incolla cancella davvero quello che hai copiato: prima, dopo la conferma, il menu si chiudeva e la cronologia restava com\'era.', segnalazione: 3094 },
      ],
    },
    {
      version: '0.3.22', date: '2026-12-18',
      fixes: [
        { testo: 'I siti che si rivolgono di continuo alla propria finestra non rallentano più, nemmeno le pagine grandi.', segnalazione: 1883 },
        { testo: 'Nel tasto destro su un link, l\'avviso di un indirizzo solo dubbio torna di un colore suo: il rosso resta alle imitazioni sicure, così le distingui a colpo d\'occhio.', segnalazione: [3171, 3264, 3301, 3228, 3258] },
      ],
    },
    {
      version: '0.3.21', date: '2026-12-18',
      fixes: [
        { testo: 'Nella Bacheca i Risolti restano al loro posto finché qualcuno non scrive davvero che un fix è ancora rotto: «Ancora rotto?» toglie la scheda solo insieme alla sua segnalazione. Votare e riaprire chiedono il tuo posto in Filo, e ogni voto pesa uguale.', segnalazione: 1076 },
      ],
    },
    {
      version: '0.3.20', date: '2026-12-17',
      features: [
        { testo: 'Se all\'avvio la connessione non c\'è, Filo usa l\'ultimo elenco dei modelli che aveva scaricato e risponde lo stesso. Se non ne ha mai scaricato uno, lo dice, e appena torna la rete riparte da solo, anche con «Riprova».', segnalazione: 3305 },
        { testo: 'I link si aprono prima: a pagina ferma Filo prepara i link dello stesso sito che hai sullo schermo e quelli su cui fermi il mouse, lasciando stare quelli che fanno un\'azione come uscire dall\'account. Lo spegni in Preferenze, Impostazioni avanzate.', segnalazione: 1985 },
        { testo: 'Una foto aperta ha i suoi strumenti sul bordo destro, come la barra a sinistra: ruoti, ritagli, regoli luce e colori, metti un filtro, e ne copi o salvi una copia. Vale per le foto ingrandite nella chat, per quelle dell\'Editor (con un clic) e per qualunque immagine col tasto destro, «Modifica la foto».', segnalazione: 2347 },
      ],
      fixes: [
        { testo: 'Il terminale chiede meno conferme inutili: leggere una variabile in PowerShell, cercare con Select-String in un file indicato col percorso intero e controllare se una cartella esiste su Mac e Linux partono da soli, e comprimere una cartella che ha «del» nel nome non passa più per una cancellazione. Quando Filo non riconosce un pezzo di un comando, il riquadro ti dice quale.', segnalazione: [2873, 2986, 1909, 2621, 2392, 3310, 3359] },
      ],
    },
    {
      version: '0.3.19', date: '2026-12-17',
      features: [
        { testo: 'La spiegazione estesa e l\'Aiuto sono ora la chat di Filo, aperta accanto alla pagina con la selezione già dentro: da lì gli chiedi qualsiasi cosa, anche di aprirti l\'articolo citato o di cercare, come nella home.', segnalazione: 2259 },
        { testo: 'In cima alle Preferenze, «In prova» mostra le scelte di aspetto che stiamo ancora decidendo, per ora la riga del nome nel tasto destro: puoi provarle da lì, e il tasto destro su una riga te la spiega o ti porta all\'impostazione.', segnalazione: 3073 },
      ],
    },
    {
      version: '0.3.18', date: '2026-12-17',
      fixes: [
        { testo: 'Gli avvisi di Filo su crediti, modelli e fornitori esclusi compaiono nella barra della finestra, dove i siti aperti non li leggono. Il primo riquadro su una pagina, come una traduzione dopo un doppio clic, arriva subito invece di dopo mezzo secondo.', segnalazione: 1509 },
      ],
    },
    {
      version: '0.3.17', date: '2026-12-17',
      fixes: [
        { testo: 'Se Filo sta per scrivere o incollare in un\'altra applicazione un testo letto altrove o qualcosa che sa di te, ti mostra il testo intero e da dove viene, e lo fa solo dopo che hai digitato «conferma».', segnalazione: 783 },
      ],
    },
    {
      version: '0.3.16', date: '2026-12-16',
      features: [
        'Nella Bacheca, sotto il titolo di ogni miglioramento c\'è il testo della segnalazione, senza dati personali e con gli errori corretti. Così capisci cosa provare prima di votare. Se è lungo, passaci sopra col puntatore e lo leggi intero.',
        { testo: 'Mentre Filo lavora in un\'altra applicazione, una striscia sopra le finestre ti dice cosa sta facendo e a che passo è, e la fermi subito col suo quadrato o con una scorciatoia, anche dall\'altra applicazione. Finito, «Cosa ho fatto» sotto la risposta elenca i passi. Dopo 40 passi Filo ti chiede se andare avanti.', segnalazione: 782 },
      ],
    },
    {
      version: '0.3.15', date: '2026-12-16',
      features: [
        { testo: 'Scegli tu quali applicazioni del computer Filo può usare, solo guardare o mai toccare, in Preferenze o dicendoglielo («non toccare mai il programma della banca»). Una mai vista te la chiede la prima volta.', segnalazione: 1007 },
        { testo: 'Cronologia AI: un clic su una voce apre la conversazione intera, con la frase da cui era partita e tutte le domande fatte dopo nel riquadro. Cancellare una chat non blocca più Filo, anche con una cronologia molto lunga.', segnalazione: [1259, 847] },
        { testo: 'Per usare Filo non serve più un invito: al primo avvio chiede da solo un posto e funziona subito. Se è al completo ti mette in lista, ti dice a che posizione sei e ti avvisa quando tocca a te. Vicino al limite della settimana Filo non si ferma: risponde con un modello più leggero e te lo dice. Quando raggiungi il limite della settimana Filo ti dice il giorno in cui si riparte, e intanto puoi usare una tua chiave OpenRouter. Al posto dei crediti c’è la pagina Uso di Filo: quanto hai usato della settimana in percentuale e quando si azzera. Quando una tua segnalazione viene risolta Filo ti ringrazia, senza punti da contare.', segnalazione: 3148 },
        { testo: 'Nel terminale Filo chiede quanto vale il rischio di ogni comando. Un pacchetto molto usato vuole un OK, uno dal nome simile a uno famoso te lo fa notare, e la prima volta che lanci il codice di un autore sconosciuto ti chiede se ti fidi. Un file che il comando sostituirebbe va prima nel cestino, e se un comando spedisce un file vedi quale.', segnalazione: [1313, 538, 539, 540] },
      ],
      fixes: [
        { testo: 'Aperto l\'Aiuto con la scorciatoia su un sito, puoi incollare o selezionare subito: il testo va nella sua casella, non al sito.', segnalazione: [1509, 1879] },
        { testo: 'Quando Filo compra o compila per te in un sito, ti chiede sempre il sì prima che parta qualcosa, anche con «Concludi l\'acquisto», «Order now» o un «Avanti» fatto da link, e lo scontrino mostra il totale da pagare. Il tetto per acquisto e i siti dove hai già comprato li trovi in Sicurezza.', segnalazione: 1817 },
        { testo: 'La chat non apre più i file interni di Filo, dove stanno le tue chiavi, nemmeno col tuo OK: le impostazioni le cambia con le sue azioni.', segnalazione: [1843, 810, 1319] },
        { testo: 'Mentre la risposta scorre, un conto come «40 litri a 1.879» resta in attesa finché Filo non sa come leggere il prezzo, invece di mostrare un trattino e poi il numero.', segnalazione: 1801 },
        { testo: 'Un codice di verifica che il messaggio ti chiede di non condividere, o una chiave SSH letta da un file, non esce più in un collegamento che Filo apre per te.', segnalazione: [810, 1505, 1507, 1512] },
        { testo: 'Negli elenchi di siti puoi incollare più siti per riga, liste di blocco intere o solo «facebook»: Filo li legge tutti e ti dice subito, mentre scrivi, quello che non riconosce. Le impostazioni cambiate chiedendo a Filo non tornano più indietro, e quelle scelte in incognito restano.', segnalazione: [1275, 718, 1448] },
        { testo: 'I video di YouTube dentro gli altri siti partono direttamente senza cookie di tracciamento, anche quelli che il sito comanda coi suoi pulsanti.', segnalazione: [1807, 755] },
      ],
    },
    {
      version: '0.3.14', date: '2026-12-15',
      features: [
        { testo: 'Nel quaderno delle memorie puoi correggere più righe di fila senza che la seconda si richiuda da sola, e «Cancellare per sempre?» mostra la riga in un riquadro suo, separata dalle parole di Filo.', segnalazione: [872, 592] },
        { testo: 'La chat dei Mazzi lavora un passo alla volta e ti mostra cosa sta facendo, col filo della home: puoi dirle «aggiungi le prime tre di prima».', segnalazione: [976, 1372] },
        { testo: 'Il correttore corregge da solo quando finisci una parola, come sul telefono: «perchè» diventa «perché» e «marco» diventa «Marco». Un lampo caldo ti mostra cosa ha cambiato. Se non ti va bene, annulla subito dopo o usa il tasto destro sulla parola, e torna com\'era. Filo impara dai tuoi rifiuti: una correzione annullata due volte non torna, e una parola che il correttore non conosce, scritta tre volte uguale, smette di essere segnata. Le parole imparate le vedi, le cambi e le togli in Gestisci correttore.', segnalazione: 1447 },
        { testo: 'Se non ricordi un dato, scrivi delle x al suo posto: «l\'America l\'hanno scoperta nel 14xx», «Google ha un p/e di soli xx». Il correttore lo trova e te lo mostra in piccolo sopra le x, e un clic lo mette. Un dato che cambia nel tempo, come un prezzo, lo cerca su Wikipedia o sul web, e col tasto destro vedi da dove viene e di quando è. Si spegne in Opzioni → Altro, alla voce «Segnaposto».', segnalazione: 1448 },
      ],
      fixes: [
        { testo: 'Il menu del tasto destro sta sempre sopra la pagina, dove il sito non può leggerlo né premerlo. Se una volta non si apre, Filo te lo dice e lo sistema: il tasto destro dopo funziona.', segnalazione: 1056 },
        { testo: 'Nell\'Editor il pannello degli strumenti resta aperto quando salvi o annulli le impostazioni di uno strumento, e il valore nuovo si vede subito. Con l\'Aiuto ridotto alla casella, il pannello si apre contro il bordo della finestra.', segnalazione: 1433 },
      ],
    },
    {
      version: '0.3.13', date: '2026-12-14',
      features: [
        { testo: 'I comandi semplici in chat partono subito più spesso, anche «muto» o «vol 50», e non scattano più su frasi come «non mettere il tema scuro» o «ricordami alle 18 di chiamare Marco». Capisce anche «set a timer for 15 minutes». Quanto Filo deve essere sicuro prima di agire da solo lo scegli in Preferenze, nelle avanzate.', segnalazione: 3178 },
        { testo: 'Filo usa le altre applicazioni del computer: con «Filo può usare le altre applicazioni» accesa, chiedigli in chat di scrivere nel Blocco note o di cliccare un pulsante di Word. Fa un gesto alla volta e ti chiede l\'OK per ognuno che cambia qualcosa, e la parola «conferma» per pagare, inviare o eliminare; password, dati della carta e impostazioni del sistema li lascia a te.', segnalazione: 781 },
      ],
      fixes: [
        { testo: 'Col tasto destro su un testo selezionato il menu si apre sotto la selezione, o sopra, senza coprirla; quanto può allontanarsi dal puntatore lo scegli in Preferenze, nelle avanzate. Un giro di rotella fuori dal menu lo chiude e fa già scorrere la pagina, e su Mac un Ctrl+clic altrove apre subito il menu nuovo.', segnalazione: [1054, 1450] },
        { testo: 'Riordinare le schede non chiude più un questionario a metà, una bozza lasciata per seguire un collegamento o un testo che il sito ha ricevuto ma non salvato, come un commento in anteprima.', segnalazione: 824 },
        { testo: 'Il correttore corregge anche l\'ultima parola di un messaggio mandato con Invio, e il valore di un segnaposto come 14xx si legge subito anche nei messaggi su più righe.', segnalazione: 1831 },
        { testo: 'Nelle caselle dei siti fatti a componenti, come i commenti di Reddit, restano sottolineate solo le parole che il correttore di Filo sa correggere col tasto destro.', segnalazione: 3123 },
        { testo: 'In chat Filo dice il vero su sé stesso: non propone di aprire un sito da un altro paese quando non può farlo, spiega che un sito appena nato col nome di un marchio dentro è bloccato come pericoloso, scrive i comandi per il terminale che usi davvero e ti dà il link del suo codice se lo chiedi.', segnalazione: [771, 815, 1658, 719] },
        { testo: 'Col tema scuro una scheda nuova non si accende più di bianco mentre la pagina arriva: nasce già del colore di Filo, anche quello che hai scelto tu.', segnalazione: 3179 },
        { testo: 'Le segnalazioni che Filo scrive per te in chat non riportano più il tuo nome né la tua email: lo vedi già nell\'anteprima, prima di inviarle.', segnalazione: 1669 },
        { testo: 'Su Windows, dopo il passaggio a una cartella di rete, i comandi di Filo ripartono da lì. Nei dischi di rete che hai collegato tu, come H: dell\'ufficio, Filo non chiede più l\'OK per guardare dentro una cartella.', segnalazione: 1316 },
        { testo: 'Se Copia o Taglia del tasto destro non riescono a scrivere negli appunti, adesso te lo dicono. «Salva link per dopo» non mette più in lista un collegamento che non porta da nessuna parte, e l\'indirizzo di un\'immagine scritta dentro la pagina si copia intero, con un avviso che dice cos\'è e quanto è lunga.', segnalazione: [1341, 1054, 589] },
        { testo: 'Col tema scuro l\'icona di Scacchissimi sulla scheda si vede: il pedone diventa chiaro.', segnalazione: 3152 },
        { testo: 'Gli avvisi in più nelle pagine e nell\'Editor non spariscono: aspettano dietro un «+N» che li mostra tutti. Il codice QR della pagina si apre e si usa anche sopra una finestra del sito o a schermo intero.', segnalazione: [586, 1453, 1477] },
        { testo: 'La pagina Trasparenza elenca per nome tutti i laboratori di cui Filo non usa mai i servizi.', segnalazione: [1105, 1676, 1354, 1421] },
        { testo: 'Rimettere tutte le impostazioni di serie non toglie più i proxy e la chiave del controllo dei siti pericolosi, «rimetti i colori di serie» vale anche per il colore delle schede, e il pulsante per annullare un cambio chiesto a parole dice cosa rimette.', segnalazione: [1619, 1881] },
      ],
    },
    {
      version: '0.3.12', date: '2026-12-13',
      features: [
        { testo: 'Una tastiera su schermo, dalla barra laterale, per scrivere col solo mouse.', segnalazione: 1982 },
        { testo: 'L\'Editor apre i file di codice del computer: «Apri un file dal computer…» nel menu dei documenti, o trascina il file sul foglio. Colori, numeri di riga e rientri, si salva da solo sul file e Ctrl+Z torna indietro anche lì. A destra la riga in cui sei, il linguaggio e Esegui, che lancia il file. In Preferenze → Funzioni puoi far aprire a Filo i file di codice col doppio clic.', segnalazione: 1435 },
        { testo: 'Puoi chiedere a Filo di farti più o meno domande: abbassa subito il livello di autonomia, lo alza dopo che hai scritto «conferma» e ti dice su che livello sei. Se confermi tutto al volo, una volta te lo fa notare e ti consiglia il livello adatto.', segnalazione: [1591, 1117, 811] },
        { testo: 'Un PIN non arriva ai modelli e non esce da un\'azione anche quando lo scrivi in modo meno comune: al plurale o in un elenco, a coppie di cifre («48 29»), con barre o virgole fra le cifre («4/8/2/1»), dopo un trattino, dopo una domanda («Il pin nuovo? 4829») o un «prova 4821», o con verbi come «wynosi» e «beträgt».', segnalazione: [1403, 2692, 2722, 2737] },
        { testo: 'Quando cancelli per sempre una chat o chiedi a Filo di dimenticare qualcosa di te, a parole o dal quaderno delle memorie, il testo sparisce anche dalla Cronologia AI e dalle copie delle risposte salvate sul computer. Il fumetto di «Togli dalla memoria» dice che la riga resta fra le nascoste e come cancellarla del tutto.', segnalazione: [1541, 1620] },
        { testo: 'Puoi trascrivere o salvare un vocale di WhatsApp Web anche se non l\'hai mai ascoltato: tasto destro sul vocale, «Trascrivi». Filo lo fa partire senza audio e lo riporta all\'inizio; WhatsApp lo segna come ascoltato.', segnalazione: 1815 },
        { testo: 'Le clip si fanno anche da un video del computer: chiedile di quello appena salvato con «Salva video come…», dai il percorso o aprilo in una scheda, e Filo lo taglia senza scaricare niente.', segnalazione: 3076 },
      ],
      fixes: [
        'Nel tasto destro di linguette, barra laterale e avvisi il nome dell\'icona va via quando il puntatore lascia le icone, come nei menu delle pagine. Su Mac Condividi apre il riquadro di condivisione del sistema anche dalle pagine.',
        { testo: 'Nei comandi scritti nella home un file trascinato scrive il suo percorso fra virgolette invece di diventare un allegato, e un comando giusto non resta rosso mentre Filo lo controlla: se il controllo tarda diventa grigio.', segnalazione: [968, 1176] },
        { testo: 'Quando Filo legge una pagina per risponderti la apre come la vedresti tu: chiude i banner dei cookie e gli avvisi sopra il contenuto, aspetta il testo che arriva dopo e ignora quello nascosto. Se vede solo l\'avviso sui cookie te lo dice.', segnalazione: 757 },
        { testo: 'Se passi a un\'altra scheda subito dopo il tasto destro, il menu non ricompare più dentro la pagina un attimo dopo. Anche sulle pagine di Filo il menu si apre sopra la pagina, come sui siti.', segnalazione: 1055 },
        { testo: 'Se dici «Non consentire» alle notifiche chieste da un riquadro di una pagina, il sito lo sa e smette di invitarti ad attivarle.', segnalazione: 1726 },
        { testo: 'L\'«Annulla» in chat di una pagina tolta da «Aperti per dopo» resta premibile anche dopo aver detto che la pagina non c\'è più: se la salvi di nuovo e la togli, la rimette, anche dopo aver riaperto la chat.', segnalazione: 1282 },
        { testo: 'Un momento scritto «1:20-2:05: il titolo», coi due punti o una virgola dopo la fine, diventa una clip come gli altri. «Riprova» su una clip non riuscita esce dalla stessa connessione della prima volta, anche se la scheda passava da un altro paese.', segnalazione: 3076 },
        { testo: 'Con poco credito rimasto, tuo o di Filo, ricevi ancora risposta finché il credito basta per una risposta normale, invece del messaggio che i crediti sono finiti. Se usi la tua chiave OpenRouter, risponde ancora lei invece di passare ai crediti di Filo.', segnalazione: 1302 },
        { testo: 'Nell\'Aiuto e nella chat dei mazzi una risposta con una frase sulla stessa riga, come «Certo!», si legge di nuovo: si vede il testo, l\'Aiuto indica il pulsante e la ricerca dei mazzi parte.', segnalazione: 1302 },
        { testo: 'L\'Aiuto legge le risposte e i commenti già caricati anche su X, Facebook, Instagram, i forum e il Reddit vecchio, pure quelli sotto lo schermo, così sa dirti cosa risponde la gente.', segnalazione: 3018 },
        { testo: 'Se il server dei crediti non riconosce la tua installazione, la pagina Crediti te lo dice invece di chiederti un invito, e con Riprova gli chiedi di nuovo i tuoi crediti.', segnalazione: 1970 },
      ],
    },
    {
      version: '0.3.11', date: '2026-12-12',
      features: [
        { testo: 'I comandi semplici in chat, come «tema scuro», «zoom al 150%», «timer 10 minuti» o «apri wikipedia.org», partono subito, senza aspettare che il modello finisca di pensare; a un saluto o a una domanda da una frase Filo risponde prima. Se non è sicuro di cosa vuoi, risponde come sempre. Si regola in Opzioni → Modelli, alla voce «Corsia veloce della chat».', segnalazione: 1376 },
        { testo: 'Icone più chiare: Leggi è una A che parla, Trascrivi sono barre del suono che diventano righe, Riapri, Ispeziona, Archivia, i crediti, il contagocce, l\'aspetto e la finestra incognito hanno un disegno loro, e due azioni diverse non si somigliano più. Le Preferenze hanno l\'ingranaggio.', segnalazione: 3131 },
      ],
      fixes: [
        { testo: 'Nei mazzi ogni carta che aggiungi o togli entra, anche se clicchi più carte di fila senza aspettare, e una modifica fatta dalla chat o da un\'altra scheda non si perde.', segnalazione: 1859 },
        { testo: 'In Bacheca i pulsanti del voto stanno sempre nello stesso posto, accanto al titolo. Se ritirare un voto non riesce, la scheda dice che il voto è rimasto. E quando viene risolta una segnalazione che hai mandato dalla chat o con «Ancora rotto?», la trovi «risolta» fra le tue e Filo te lo dice all\'avvio, come per le altre.', segnalazione: [678, 987, 1338] },
        { testo: 'Prezzi, dimensioni e tempi si leggono all\'italiana ovunque: 1.234,50 € nei mazzi, 12,3 MB nei download e negli allegati, 0,0012 € e 1,5 s nella Cronologia.', segnalazione: [1261, 256, 1119] },
        { testo: 'Un numero scritto col punto dopo lo zero, come 0.500, vale mezzo: nel budget di un mazzo diventa 0,50 € e non più 500 €, e lo stesso vale per le impostazioni chieste a Filo.', segnalazione: 1261 },
        { testo: 'Su un sito, le risposte di Filo aperte compaiono negli screenshot, anche in quello del feedback, come le vedi. Nella casella del feedback una parola si sposta trascinandola.', segnalazione: [1509, 1340] },
        { testo: 'Nelle chat di Filo un prezzo scritto col punto, come «1.879 € al litro» o «$3.459 a gallon», non dà più un conto mille volte più grande: se Filo non può sapere quale dei due intendi, al posto del numero mette un trattino.', segnalazione: 1801 },
      ],
    },
    {
      version: '0.3.10', date: '2026-12-12',
      features: [
        { testo: 'Anche il Wi-Fi della home è un\'app: un clic sulla voce della rete mostra solo le reti che vedi adesso, con in cima quelle che usi di più a quell\'ora e in quel posto, ognuna con un\'icona e un nome che capisci («Casa» al posto di TIM-12345678). Ti colleghi con un clic anche a una rete nuova: la password la scrivi lì, e la pagina d\'accesso di un albergo o di un treno si apre in una scheda. Ogni rete si rinomina e si dimentica dal suo menu, o chiedendolo a Filo.', segnalazione: 2400 },
      ],
      fixes: [
        { testo: 'Nei mazzi, aggiungendo o togliendo carte la lista resta dove eri, le frecce su e giù passano alla carta prima o dopo e la mostrano, e un mazzo grande non rallenta più la pagina a ogni modifica.', segnalazione: [1603, 1604] },
        { testo: 'Quando le pagine lette sono troppe per il modello, Filo le accorcia e risponde anche se il servizio del modello lo dice a modo suo, invece di mostrarti un errore. Se legge a pezzi una sola pagina lunga, sotto la risposta dice che ne ha tenuta una parte, invece di contare i pezzi come pagine.', segnalazione: [1874, 1596] },
      ],
    },
    {
      version: '0.3.9', date: '2026-12-11',
      features: [
        { testo: 'Quando legge una pagina, un documento o una ricerca, Filo fa da solo solo quello che gli avevi chiesto: se il testo letto gli dice di salvare qualcosa in memoria o di aprire un sito, prima te lo chiede. In Sicurezza, sotto «Cosa poteva fare Filo», vedi per ogni richiesta cosa poteva fare e cosa ha letto.', segnalazione: 533 },
        { testo: 'Puoi chiedere a Filo le clip dei momenti migliori di un video, anche di YouTube, per Shorts, Reels o TikTok: le taglia in verticale, o come l\'originale se lo chiedi, e le salva nella cartella Download, una riga per clip, da aprire o rifare con «Riprova».', segnalazione: 3076 },
        { testo: 'Accendi le cuffie e Filo le collega e ci porta l\'audio; se sta suonando la cassa, prima ti chiede se passare alle cuffie. Puoi scegliere che chieda sempre o che non faccia niente, per tutti i dispositivi o per uno solo dal suo menu.', segnalazione: 2398 },
      ],
      fixes: [
        { testo: 'Quando il programma che salva i video non arriva, l\'avviso dice la causa vera, per esempio l\'antivirus che lo ferma, invece di chiederti di controllare la connessione. Una rete che cade a metà si riprova da sola, e trascrivere un video non aspetta più il programma che unisce video e audio.', segnalazione: 3076 },
        { testo: 'Filo legge subito una pagina che ha appena aperto dietro, senza dirti che quella scheda non c\'è.', segnalazione: 3076 },
      ],
    },
    {
      version: '0.3.8', date: '2026-12-10',
      features: [
        { testo: 'Nella Chat pura «Rifai la risposta» tiene anche quella di prima: le frecce sotto la risposta passano dall\'una all\'altra, e il modello ricorda quella che vedi. «Ferma» dal tasto destro ferma solo quel modello. Una conversazione trascinata nel campo di un\'altra le porta domande e risposte, e l\'icona accanto al campo le dà la memoria di Filo, anche prima della prima domanda. La Chat pura adesso sta anche nel menu App.', segnalazione: 1381 },
        { testo: 'Un feedback porta con sé la versione di Filo e gli ultimi errori dell\'app, cifrati come il testo, così chi lo corregge non deve chiederteli. Nel riquadro una riga ripiegata ti mostra cosa parte.', segnalazione: 2117 },
      ],
      fixes: [
        { testo: 'L\'«Annulla» sotto una risposta di Filo che ha tolto una pagina da «Aperti per dopo» la rimette anche se intanto l\'avevi tolta per sempre, salvata di nuovo e tolta ancora: basta che sia fra le «Tolte di recente».', segnalazione: 1282 },
      ],
    },
    {
      version: '0.3.7', date: '2026-12-09',
      features: [
        { testo: 'Su WhatsApp Web e app simili Filo può osservare più chat insieme: nel menu della scheda, il tasto destro su «Osserva» ti fa scegliere solo questa chat, alcune o tutte. Se apri un\'altra chat continua a seguire quelle scelte, e nella home ogni messaggio dice chi l\'ha scritto e in quale chat.', segnalazione: 2984 },
        { testo: 'Il Bluetooth della home è un\'app: un clic sulla sua voce le dà la colonna destra, coi dispositivi vicini, quelli nuovi pronti ad abbinarsi e quelli lontani. Un clic su uno nuovo lo abbina e lo collega, e se chiede un codice lo confermi lì. Ogni dispositivo si rinomina, si dimentica o va fra i preferiti dal suo menu. Puoi anche chiedere a Filo di cercare dispositivi nuovi.', segnalazione: 2396 },
        { testo: 'Filo ricorda di più senza appesantire le risposte: chi sei e le tue preferenze restano sempre davanti, i dettagli vanno in memorie per argomento che legge quando servono, e nel quaderno delle memorie le ritrovi tutte, argomento per argomento, da correggere o togliere.', segnalazione: 1565 },
        { testo: 'Il tasto destro a icone ti dice cosa hai cliccato: il titolo e la durata di un video, dove porta un link, le prime parole che hai selezionato. L\'aeroplanino condivide l\'indirizzo di video e link, e i due fogli copiano solo la cosa stessa. «Aiuto» ora si chiama «Chiedi a Filo» e ha la f del logo. Se preferisci un menu di sole icone, in Preferenze alla voce Tasto destro la riga del nome può comparire solo quando passi su un\'icona.', segnalazione: 3069 },
      ],
      fixes: [
        { testo: 'Col testo grande delle Preferenze, nella home un avviso vola dall\'angolo dritto sulla sua carta nella colonna di sinistra, della stessa misura, senza partire fuori dalla finestra né scattare all\'arrivo. Anche i crediti guadagnati volano giusti sul tasto del profilo.', segnalazione: 1551 },
        { testo: 'In Scacchissimi il video del tutorial si porta avanti e indietro. Se lasci una partita a metà, la carta della home dice contro chi stavi giocando, e «Riprendi» la riapre dov\'eri.', segnalazione: 1378 },
        { testo: 'Dopo che Filo ha elencato i file della tua cartella, le azioni che chiedono un OK tornano a chiederlo con un clic, senza farti scrivere «conferma». Il contenuto di un file e i nomi nella cartella Download contano ancora come testo scritto da altri, e il riquadro dice cosa ha letto.', segnalazione: 2987 },
        { testo: 'Una pagina di documentazione riaperta a metà lettura torna al punto giusto anche quando il resto del testo arriva dopo il caricamento.', segnalazione: 2944 },
        { testo: 'Il tasto destro aperto sulle x di un dato da trovare si aggiorna da solo quando Filo inizia a cercarlo: mostra il valore trovato con la sua fonte, oppure «Cerca di nuovo», senza doverlo chiudere e riaprire.', segnalazione: 3008 },
        { testo: 'Il riquadro Bluetooth della home mostra in cima i dispositivi vicini che probabilmente vuoi adesso, ognuno con un\'icona che dice cos\'è e un nome che si capisce: un clic lo collega o lo scollega. Quelli lontani stanno sotto «Non in vista», e col tasto destro li rinomini come vuoi. Anche le reti Wi-Fi che il computer adesso non vede stanno lì, chiuse.', segnalazione: 2395 },
        { testo: 'Con gli strumenti per sviluppatori accesi, F12, la scorciatoia dei browser e «Ispeziona» funzionano anche nella finestrella di accesso che un sito apre.', segnalazione: 981 },
        { testo: 'Un PIN detto come «Mój PIN to 4829», «numero segreto 4829» o «Geheimzahl 4829» non esce più da un\'azione di Filo verso un sito se non l\'hai scritto tu, come già non arrivava a nessun modello.', segnalazione: 1403 },
        { testo: 'Quando registri lo schermo, o un sito ti chiede di condividerlo, l\'elenco mostra anche le finestre delle altre app quando il sistema non le dà al primo tentativo, come già faceva Filo quando gli chiedi di guardare una finestra.', segnalazione: 778 },
        { testo: 'Premendo di nuovo «paga» torni al pagamento anche nei negozi che lo aprono un attimo dopo il clic. Un clic sul totale o sul margine del riepilogo dell\'ordine, o sulla piccola «i» delle commissioni dentro il pulsante, ti lascia sul negozio.', segnalazione: 737 },
        { testo: 'Nella dettatura i nomi del tuo dizionario escono scritti giusti anche quando la trascrizione li sente diversi («shivon» diventa «Siobhan»), anche se il dizionario è lungo. Una frase fatta solo di «ehm, cioè, tipo» non scrive più niente, e nelle caselle di ricerca dei siti la frase dettata esce senza punto finale.', segnalazione: 1369 },
        { testo: 'Filo apre anche i percorsi scritti in grassetto coi trattini bassi o in corsivo, e legge un movimento per riga le esportazioni dei vecchi gestionali che finiscono con un a capo. Quando chiede conferma per un comando del terminale, la cartella di lavoro non va mai a capo: se è lunga si accorcia coi puntini, e passandoci sopra la leggi intera.', segnalazione: 1317 },
      ],
    },
    {
      version: '0.3.6', date: '2026-12-09',
      features: [
        { testo: 'Quello che detti entra già pulito: senza «ehm» e ripetizioni, con la sola versione giusta quando ti correggi, coi nomi che Filo conosce scritti bene e corto nelle ricerche. Si spegne in Preferenze, nella sezione del microfono.', segnalazione: 1369 },
        { testo: 'Se sviluppi siti, accendi «Strumenti per sviluppatori sui siti» in Preferenze, nelle Impostazioni avanzate: F12, la scorciatoia dei browser e «Ispeziona» nel tasto destro aprono gli strumenti sui siti, mai sulle pagine di Filo.', segnalazione: 981 },
        { testo: 'Sotto un video di YouTube, uno Short, un post o un articolo puoi chiedere all\'Aiuto cosa dicono i commenti o cosa obiettano i critici: legge anche quelli già caricati fuori schermo e le risposte aperte. Sugli Shorts coi sottotitoli sa anche cosa dice il video, pure se lo chiedi alla chat col solo indirizzo, e quando un video non ha trascrizione ti ricorda che «Trascrivi» dal tasto destro ne scrive l\'audio.', segnalazione: 3018 },
        { testo: 'In Filo c\'è un gioco: Scacchissimi, scacchi con insetti e robot. Lo apri dalla carta della home o dal menu App, e giochi in due, contro l\'AI del gioco anche senza rete, oppure contro un modello coi tuoi crediti.', segnalazione: 1378 },
      ],
      fixes: [
        { testo: 'Filo legge i file di testo con qualche carattere rovinato, i testi in cinese, giapponese o coreano salvati come «Unicode» dal Blocco note e le esportazioni dei vecchi gestionali, invece di dire che sono in una codifica sconosciuta o di leggerci ideogrammi. Se ha dovuto togliere dei caratteri guasti, te lo dice.', segnalazione: 551 },
        { testo: 'Puoi chiedere a Filo un documento col nome che vedi in Esplora file, senza estensione: se nella cartella ce n\'è uno solo che si chiama così, lo apre. Funzionano anche i nomi coi puntini di sospensione e i percorsi incollati come file:// o in grassetto.', segnalazione: 551 },
        { testo: 'Quando Filo chiede conferma per un comando del terminale, il nome della cartella di lavoro sta fra virgolette e su una riga sola: si vede dove finisce.', segnalazione: 551 },
        { testo: 'Filo ti chiede meno spesso di confermare i comandi del terminale: una ricerca con «a|b» fra virgolette, rg e find valgono come le altre letture. Quando chiede, il riquadro ti dice perché.', segnalazione: 2986 },
        { testo: 'Nuova app Chat pura, fra le carte della home: conversazioni dirette coi modelli, senza la memoria di Filo, e più modelli affiancati che rispondono alla stessa domanda, ognuno nella sua colonna. Il modello lo scegli per ogni conversazione, anche fra quelli appena usciti.', segnalazione: 1381 },
        { testo: 'In chat la spiegazione di un comando del terminale e il comando stesso si leggono interi: sul pulsante che chiede l\'OK, nella riga «Conferma chiesta» e nella chat riaperta. Un titolo del lavoro tagliato coi puntini si legge intero passandoci sopra, o con un clic.', segnalazione: 2935 },
        { testo: 'L\'avviso d\'imitazione non accusa più i siti veri: i siti nazionali dei marchi, link come apple.co ed ebay.us e i siti più visitati del web si aprono senza avviso. Riconosce invece le imitazioni di Poste, banche ed enti italiani, anche dietro un rinvio. Col tasto destro su un link il rosso resta per i casi sicuri, i dubbi sono in giallo.', segnalazione: [725, 732, 965, 1304, 1307] },
        { testo: 'Filo ora agisce dentro le pagine: clicca, compila i campi e arriva al contenuto giusto per te, anche in una scheda dietro che ti mostra quando ha finito, come l\'episodio che hai chiesto già partito. Prima di inviare un modulo, accedere o comprare ti chiede conferma, e per un acquisto ti mostra lo scontrino. Le password non le scrive mai.', segnalazione: [575, 1656] },
        { testo: 'Sui siti il menu del tasto destro compare sopra la pagina: dentro un riquadro piccolo si vede intero, e il sito non può leggerlo né premerne le voci. Se preferisci quello di prima, lo rimetti in Preferenze → Avanzate → «Tasto destro».', segnalazione: 1055 },
        { testo: 'Su Windows le schede rispondono al clic anche subito dopo l\'avvio, senza dover passare a un\'altra finestra e tornare.', segnalazione: 3059 },
      ],
    },
    {
      version: '0.3.5', date: '2026-12-08',
      features: [
        { testo: 'Se non vuoi che la chat abbia davanti le pagine che hai visitato negli ultimi giorni, spegni «Manda al modello le pagine visitate» in Preferenze, nella sezione Memoria di Filo, o chiediglielo a parole. Le pagine aperte in incognito non gli arrivano mai.', segnalazione: [1299, 973, 592] },
      ],
      fixes: [
        { testo: 'Un annuncio nascosto con «Nascondi questo riquadro» resta nascosto anche quando alla visita dopo pubblicizza un\'altra cosa, se porta una scritta come «Sponsorizzato». «Blocca questo sito» sulla scheda compare solo dove il blocco funziona, e su un sito già in elenco col blocco spento ti propone di riaccenderlo.', segnalazione: 1813 },
        { testo: 'Col Wi-Fi collegato ma Internet che non arriva, la home e le schede dicono che manca la connessione invece di suggerire un errore di battitura, e aprono il sito appena Internet torna.', segnalazione: 2988 },
        { testo: 'Se chiedi a Filo di far suonare la suoneria per meno di un minuto, la mette a un minuto e te lo dice, invece di rifiutare.', segnalazione: 1877 },
        { testo: 'Una registrazione dello schermo che per un attimo non si lascia leggere, per esempio perché l\'antivirus la sta controllando, non si perde più: Filo dice che non è riuscito a salvarla e puoi riprovare.', segnalazione: 2972 },
        { testo: 'Quando chiedi a Filo di aprire localhost:3000, un file o una mail, fa la cosa giusta invece di cercarlo su Google: la pagina si apre come dalla barra, la mail si apre nel tuo programma di posta, e di un file senza cartella, come index.html, ti dice che non sa dove sta. Se un sito apre un file del computer da un pulsante, Filo ti dice che l\'ha fermato.', segnalazione: 1318 },
        { testo: 'Nelle chat di Filo «40 litri a 1,879 € al litro» dà il conto, 75,16 €, invece di un trattino, e lo stesso vale per miglia nautiche, calorie e gli altri numeri con tre decimali. Quando i cambi del giorno non arrivano, una valuta convertita col cambio di oggi trovato sul web non viene più chiamata stima.', segnalazione: 1801 },
        { testo: 'Filo trova le versioni nuove anche se lo tieni aperto per giorni: controlla ogni 3 ore e quando il computer si risveglia. L\'intervallo si cambia in Preferenze, alla voce Aggiornamenti.', segnalazione: 3013 },
      ],
    },
    {
      version: '0.3.4', date: '2026-12-08',
      fixes: [
        { testo: 'Una data scritta senza anno, lontana da oggi, col giorno della settimana sbagliato nell\'anno che hai scritto vicino («nel 2025, giovedì 9 luglio») o nel titolo della pagina («Diario 2026») ora si segna, anche se in un altro anno il giorno tornerebbe.', segnalazione: 2925 },
        { testo: 'Quando chiedi a Filo di cambiare il modello dei Mazzi coi Modelli predefiniti, la conferma ti dice su quale modello ripiega ogni funzione. Se chiedi un modello più veloce per una funzione, Filo te ne propone uno fra quelli che puoi usare.', segnalazione: 1804 },
        { testo: 'Quando le conversazioni di giorni fa sono poche, Filo ritrova quella giusta anche su un computer lento, invece di rispondere senza.', segnalazione: 3005 },
        { testo: 'Scrivendo «/google.com» nella home senza connessione, Filo dice che manca Internet invece di «Non trovo» e apre il sito da solo appena la connessione torna. «Annulla» lo ferma.', segnalazione: 2988 },
        { testo: 'Dopo aver trascinato fuori dalla finestra la pedina di un gioco, la foto che porti sul sito da un altro programma apre l\'Aiuto al primo tentativo.', segnalazione: 2890 },
        { testo: 'Mentre un file scende, il tasto destro sulla sua riga, nella pagina Download e nel pannello, copia di nuovo il percorso. «Ri-scarica» funziona anche coi siti che danno collegamenti a tempo o che vogliono sapere da quale pagina arrivi, come già «Riprova».', segnalazione: 2817 },
        { testo: 'Le schede in incognito restano fuori dalla chat delle finestre normali: Filo non ne legge i titoli e non le guarda. Lo stesso vale al contrario, dalla chat in incognito.', segnalazione: 2363 },
        { testo: 'Una scheda che chiudi prima che il sito risponda porta il nome del sito, nella barra e fra le chiuse di recente, invece di «Nuova scheda». Nella finestrella con cui ti colleghi a un sito Alt+H apre l\'Aiuto anche mentre scrivi nome e password, e da lì le scorciatoie e la barra dei menu scelgono sempre la stessa finestra.', segnalazione: 2934 },
        { testo: 'L\'accesso con Google funziona anche con un account di lavoro che passa dal login della tua azienda: alla fine la scheda si chiude da sola. Se nella scheda dell\'accesso scrivi un indirizzo, cerchi qualcosa o apri la home di Filo, diventa una scheda tua: chiuderla non annulla l\'accesso e non si chiude da sola.', segnalazione: 1806 },
        { testo: 'Se durante l\'accesso con Google ricarichi la pagina, premi «Riprova» o torni indietro di un passo, la scheda resta dell\'accesso: l\'icona del profilo la riporta davanti e chiuderla annulla l\'accesso.', segnalazione: 1806 },
        { testo: '«Nascondi questo riquadro» ritrova l\'annuncio anche quando, in una lista di notizie o prodotti, cambia posto, e toglie anche un annuncio dentro un riquadro incorporato. «Blocca questo sito» dal tasto destro sulla scheda ti avvisa se il blocco dei siti è spento e lo riaccende con un clic.', segnalazione: 1813 },
        { testo: 'Un collegamento di Zoom, Teams o di un\'altra app nota aperto da Filo, per esempio dalla chat, non è più bloccato: Filo ti chiede se aprire l\'app. Il «Partecipa» nel riquadro di un altro sito chiede col nome di quel sito, e la scelta la togli dal tasto destro sulla scheda.', segnalazione: 1824 },
        { testo: 'In «Aperti per dopo» una pagina tolta più volte compare una volta sola fra le «Tolte di recente», e quando la salvi di nuovo esce da lì. Se una pagina tolta dalla chat non si può più rimettere, l\'«Annulla» sotto la risposta lo dice invece di chiederti di riprovare. Salvare per dopo un link che Filo ha scritto da sé chiede il tuo OK, come aprirlo.', segnalazione: 1282 },
        { testo: 'Chiedendo a Filo di mettere una carta della home «nella prima posizione», «in fondo alla lista» o «prima delle altre», la sposta. «Metti il timer prima» lo fa salire di un posto, «dopo» lo fa scendere, come nella griglia delle app.', segnalazione: 2914 },
        { testo: 'Quando l\'accesso con Google scade e va rifatto, le pagine di Filo già aperte lo mostrano subito, senza ricaricarle.', segnalazione: 991 },
        { testo: '«Rimetti» sotto «Ho imparato» dice il vero anche se nel frattempo hai già rimesso o cancellato una parte di quella cosa dal quaderno delle memorie: se Filo la ricorda, la riga torna «Ho imparato» con la sua ×.', segnalazione: 1835 },
        { testo: 'Se in Sicurezza spegni «Riconosci anche i siti che nessun elenco conosce», i siti che il modello aveva bloccato si riaprono subito, senza riavviare Filo.', segnalazione: 1811 },
        { testo: 'La protezione fingerprinting resta accesa anche in un riquadro che il sito sposta dentro un suo componente dopo averlo caricato.', segnalazione: 798 },
        { testo: 'Cancellando pagine visitate dopo aver riaperto Filo, dal disco se ne vanno anche le immagini e gli altri file che quei siti avevano preso da altri indirizzi, come succedeva già senza riavvio.', segnalazione: 1810 },
        { testo: '«Dati in chiaro» più preciso: avvisa anche quando la pagina chiede la cifratura in un punto che il browser ignora, e non compare più per sbaglio nei siti che passano all\'accesso senza ricaricare. Dopo «Continua» su un link, la rotella resta finché Filo aspetta davvero.', segnalazione: 1809 },
        { testo: 'Il Campanello, la suoneria nuova di timer e sveglie, arriva anche a chi usava già Filo, se non ne aveva scelta una. Ogni «Copiato» e ogni avviso con «Annulla» restano il tempo che le Preferenze dicono accanto alla durata degli avvisi, in qualunque pagina.', segnalazione: 1877 },
        { testo: 'Su un sito, con l\'Aiuto aperto, il secondo clic sulla sua icona nella barra laterale torna ad accendere il microfono per dettare.', segnalazione: [2938, 2989] },
        { testo: 'Duplicando una scheda dal tasto destro, la copia si apre subito accanto all\'originale invece che in fondo alla fila.', segnalazione: 2975 },
        { testo: 'In una pagina aperta dal computer, un collegamento a un Word o a una sottocartella non dice più «bloccato per sicurezza»: l\'avviso spiega perché non si apre in una scheda, e il Word lo apri col suo programma da lì. Un file della stessa cartella trascinato sul + o su una scheda si apre come col Ctrl+clic (Cmd+clic su Mac).', segnalazione: 1905 },
        { testo: 'Il correttore conferma gli errori anche se continui a scrivere mentre li controlla: nelle caselle con la formattazione, come quelle delle email, una parola sbagliata non resta più sbiadita.', segnalazione: 2993 },
        { testo: 'Se in una scheda riaperta a metà lettura vai subito su un\'altra pagina, quella nuova parte dall\'inizio anche quando il computer è sotto sforzo, invece di saltare al punto della pagina di prima.', segnalazione: 2944 },
        { testo: 'Filo ha il suo logo: una f cucita col filo rosso su un bottone. Lo vedi nell\'icona dell\'app e in quella delle sue pagine.', segnalazione: 2966 },
        { testo: 'Su Linux con Wayland, quando un sito chiede di vedere lo schermo, accanto alle schede di Filo trovi «Schermo o finestra…»: apre il selettore del sistema una volta sola e quello che scegli arriva al sito.', segnalazione: 2968 },
        { testo: 'Una registrazione dello schermo interrotta all\'improvviso finisce nei Download anche quando una delle tracce non aveva ancora registrato niente: prima, in quel caso, non si salvava nessun file.', segnalazione: 2972 },
        { testo: 'Nella home, se lanci un comando mentre un altro gira ancora, la casella per scrivergli compare quando parte davvero, e quello che ci scrivi arriva a lui. Lo Stop sotto un comando in coda lo toglie dalla coda senza fermare quello che gira. Le Preferenze dicono con precisione quando Filo chiede un OK e quando la parola «conferma».', segnalazione: 892 },
        { testo: 'Un riquadro che un sito si scrive da sé ti chiede le notifiche anche se nella pagina c\'è una pubblicità che fa lo stesso. Prima il sito riceveva un rifiuto senza che tu vedessi la domanda.', segnalazione: 1726 },
        { testo: 'Quando salvi dal tasto destro un video in streaming, un avviso solo in alto dice che Filo lo prepara, che sta scendendo e che è arrivato, al posto di due messaggi in due angoli.', segnalazione: 2971 },
        { testo: 'L\'Aiuto sa da quando hai davanti la pagina anche se ci torni coi pulsanti «indietro» e «avanti» del sito, o se è una pagina che avevi già aperto prima nella stessa scheda.', segnalazione: 1717 },
        { testo: 'Nella scheda osservata le ore scritte corte come sui social, «Adesso», «1 min», «1 h», non fanno più rispondere Filo quando scorrono, e un messaggio che arriva un attimo dopo che Filo ha guardato la pagina arriva lo stesso.', segnalazione: 2876 },
        { testo: 'Quando un contenuto è bloccato in Italia e Filo ti propone di aprirlo da un altro paese, il tuo sì apre davvero la pagina da lì.', segnalazione: 2958 },
      ],
    },
    {
      version: '0.3.3', date: '2026-12-07',
      fixes: [
        { testo: 'Anche una durata vaga come «qualche mezz\'ora» o «un paio di quarti d\'ora» fa chiedere a Filo un numero, invece di diventare mezz\'ora o un quarto d\'ora.', segnalazione: 1689 },
        { testo: 'Su Windows, un\'immagine che porti da una pagina a un riquadro dentro la stessa pagina, come un editor o un gioco, resta al sito e non apre più l\'Aiuto, anche al contrario.', segnalazione: 2890 },
        { testo: 'In Preferenze, mentre una scorciatoia aspetta i tasti, il ↺ accanto resta fermo e lo prendi al primo clic. Su Mac le voci della barra dei menu cliccate col mouse fanno la loro cosa anche in quel momento: «Esci da Filo» chiude, «Copia» copia.', segnalazione: 1265 },
        { testo: 'In incognito con Privacy massima, «Dimentica questo sito adesso» fa dimenticare al sito anche il microfono o la fotocamera che gli avevi permesso: come nelle finestre normali, dovrà chiederli di nuovo.', segnalazione: 1805 },
        { testo: 'Con la home in vista e il caricatore attaccato, la batteria sale anche se non tocchi il mouse. Dopo una pausa l\'interruttore del Wi-Fi nelle Impostazioni rapide dice acceso quando il Wi-Fi è collegato, e un clic lo spegne.', segnalazione: 1696 },
        { testo: 'Nella pagina Modelli, cambiando il modello di una sola funzione, un nome scritto male viene rifiutato con l\'elenco dei nomi giusti, e un modello che non partirebbe te lo dice subito, con le stesse parole della chat. Se dai predefiniti sparisce solo un modello di riserva, quello che hai scelto resta.', segnalazione: 1698 },
        { testo: 'Se chiedi a Filo di mettere un sito al posto di un\'app quando la griglia della home è piena, sia la riga della chat sia Filo ti dicono quale app è finita nel «+».', segnalazione: 2887 },
        { testo: 'Aprendo una pagina di download dalla barra della home, dai menu di Filo o riaprendo una scheda chiusa, il programma che parte da lì non porta più l\'avviso «Scaricamento partito da solo», come quando la chiedi a Filo in chat.', segnalazione: 814 },
        { testo: 'Quando Filo non riesce a scaricare i cambi del giorno, un conto in euro come il prezzo di tre biglietti, una cena divisa fra amici o una spesa divisa in rate non viene più chiamato stima, nemmeno quando un numero del conto somiglia a un cambio. La nota resta sulle conversioni da altre valute, anche se il cambio è arrotondato. Nell\'Aiuto della pagina e nella chat dell\'editor un conto scritto male dal modello non cancella più il resto della risposta.', segnalazione: 1801 },
        { testo: 'Con davanti la finestrella con cui ti colleghi a un sito, le scorciatoie di Filo non salvano né chiudono più la pagina che aspetta dietro e non toccano un\'altra finestra: l\'Aiuto si apre nella finestra da cui è nata la finestrella.', segnalazione: 2866 },
        { testo: 'Appena Filo salta la pubblicità di un video incorporato in un sito, i tuoi clic funzionano al primo colpo: lo schermo intero del sito, la copia, Spiega e Traduci sul testo che hai appena scelto.', segnalazione: 1727 },
        { testo: 'Le pagine salvate e le schede chiuse prendono l\'icona anche dai siti che la tengono in un posto loro, comprese quelle rimaste col globo con l\'aggiornamento precedente. Dopo un Wi-Fi che non portava fuori, o che chiedeva ancora di accedere, l\'icona arriva appena la connessione torna o alla prossima apertura di Filo.', segnalazione: 1273 },
        { testo: 'Una durata detta come «metà giornata» o «2d» si legge giusta, e una vaga come «qualche giorno» o «fine settimana» fa chiedere a Filo un numero invece di indovinarlo. Importando un backup, la chat del mazzo che hai aperto mostra subito i messaggi arrivati.', segnalazione: 1689 },
        { testo: 'F11 chiude il menu del tasto destro aperto su una pagina, come Esc. Su alcuni siti, Maiusc+Esc e le altre combinazioni con Esc arrivano al sito come le premi, senza ritardo.', segnalazione: 1715 },
        { testo: 'Nei contenuti incorporati nelle pagine, come i riquadri di posta e degli editor, il tasto destro di Filo funziona appena vedi il testo, anche se un\'immagine è ancora in arrivo o non arriva mai. Le notifiche di un sito valgono anche per i riquadri che il sito si scrive da sé.', segnalazione: 1726 },
        { testo: 'Nel riepilogo di cosa ha fatto Filo, un controllo rifatto in un passo successivo compare con il suo esito, invece di «Non partita».', segnalazione: 2796 },
        { testo: 'Chiedendo a Filo di mettere una carta o un\'app «per prima», «per ultima» o «al primo posto», la sposta davvero.', segnalazione: 2914 },
        { testo: 'Se all\'apertura Filo scopre che hai raggiunto il limite di spesa del mese, l\'avviso che il controllo AI dei siti è fermo compare appena apri una scheda. Se poi togli la tua chiave per usare i crediti di Filo, il controllo riparte subito.', segnalazione: 1821 },
        { testo: 'Se togli una cosa da «Ho imparato», la rimetti e poi ci ripensi, la seconda × la toglie davvero: Filo smette di tenerne conto dal messaggio dopo.', segnalazione: 1835 },
        { testo: 'Premendo di nuovo «paga» torni al pagamento in ogni punto del pulsante, la scritta, il prezzo o il bordo, anche se stanno su un\'etichetta col loro colore e anche se il sito ridisegna il pulsante. Un clic accanto, sulla barra o sul riepilogo dell\'ordine che lo contengono, ti lascia sul negozio.', segnalazione: 737 },
        { testo: 'Altre frasi comuni col conteggio dei tuoi file partono subito invece di chiederti «conferma»: col numero messo in un modello di frase, con un elenco che si riempie una cartella alla volta, o contando prima Download e poi Documenti.', segnalazione: 1799 },
        { testo: 'Su Linux, quando chiedi a Filo di guardare lo schermo, lo trova ogni volta e il riquadro per dargli l\'OK arriva subito. Prima, ogni tanto, diceva che lo schermo non c\'era, dopo una decina di secondi.', segnalazione: 778 },
        { testo: 'Nella ricerca della home, se dopo il clic su un risultato il mouse trema appena, i risultati aggiornati che compaiono sotto il puntatore non ti portano altrove: il centro cambia solo quando muovi il mouse sopra l\'elenco nuovo.', segnalazione: 2821 },
        { testo: 'Un video, un audio o un\'immagine salvati dal tasto destro che ti avevano detto «Scaricamento avviato» a fine corsa ti dicono «Scaricato», con «Apri file», nello stesso avviso, invece di lasciarlo lì accanto a un secondo messaggio.', segnalazione: 941 },
        { testo: 'Una scheda chiusa riaperta dalla chat, dal filo della home o dopo aver riavviato Filo torna con Indietro e Avanti, come con Ctrl+Shift+T. I file del computer col cancelletto o la percentuale nel nome hanno il nome giusto sulla linguetta, anche prima di caricarsi, e un collegamento a un sito dentro una cornice di una pagina del computer apre il sito.', segnalazione: 2886 },
        { testo: 'Quando chiedi a Filo il seguito di un documento lungo, dell\'Editor o del tuo computer, riprende da dove si era fermato invece di ricominciare dall\'inizio. Se una risposta su un documento lungo si interrompe, al messaggio dopo Filo non si blocca per il troppo testo.', segnalazione: 1702 },
        { testo: 'Anche le lettere del doppio Ctrl, premute nella finestrella con cui ti colleghi a un sito, non salvano né chiudono la pagina che aspetta dietro e non mettono a schermo intero la finestra dietro. Cerca, Aiuto e Riapri scheda chiusa agiscono sulla finestra da cui è nata la finestrella, che torna davanti.', segnalazione: 2866 },
        { testo: 'Il correttore controlla anche le date con l\'anno scritto nella stessa frase («nel 2024, martedì 9 ottobre»), e a fine anno, sotto un titolo come «Diario 2026», non segna più come sbagliata una data giusta dei primi mesi. Il valore trovato al posto delle x non resta più sopra l\'intestazione della pagina quando il campo ci scorre sotto.', segnalazione: 1115 },
        { testo: 'Una registrazione dello schermo fermata appena partita tiene anche schermo e telecamera, e il riquadro finale offre solo quello che c\'è davvero. Se il disco quasi pieno la ferma, c\'è ancora posto per salvare tutto. Su Linux con Wayland lo schermo da registrare si sceglie nel selettore del sistema. Chiesto a Filo, il doppio Ctrl sa che R registra lo schermo.', segnalazione: 2373 },
        { testo: '«Menu di …» compare anche sui siti che seguono tutti i gesti con un ascolto solo e passano il tasto destro a una parte loro. Se lo scegli sul testo di una mail dove il sito non ha menu, resta sulle righe dell\'elenco anche quando righe e mail sono fatte allo stesso modo. Nei campi chiusi dentro un componente del sito, Incolla mette anche le immagini. Quando escludi un sito, il menu di Filo si spegne subito anche nella scheda già aperta.', segnalazione: [975, 471, 589] },
        { testo: 'Quattro vecchie Novità e il foglietto «Se Filo non si apre» per Linux non ti danno più del maschile.', segnalazione: 2817 },
        { testo: 'Quando chiedi a Filo di cambiare il modello di più funzioni insieme, come i Mazzi, la risposta ti dice il modello di ognuna. Se chiedi «qualcosa di più veloce» senza un nome, Filo ti dice il modello di adesso e te ne propone uno fra quelli che partono davvero.', segnalazione: 1804 },
        { testo: 'Una conversazione dell\'Editor che hai nascosto si cancella con «Cancella dal filo per sempre», e la conferma ti dice che nell\'Editor la ritrovi ancora, anche quando la cancelli dalla ricerca o chiedendolo a Filo.', segnalazione: 1711 },
      ],
    },
    {
      version: '0.3.2', date: '2026-12-06',
      features: [
        { testo: 'Nella home le app stanno più vicine all\'angolo in alto a destra e hanno le icone più grandi. Puoi cambiare tutte e due le misure nelle Preferenze avanzate o chiedendolo a Filo.', segnalazione: 2865 },
      ],
      fixes: [
        { testo: 'Le schede chiuse di siti fatti in certi modi, come molte app moderne, entrano di nuovo in archivio col loro testo e si ritrovano cercando una parola della pagina. Se le impostazioni sulla privacy del tuo account OpenRouter escludono il modello che indicizza le schede chiuse, l\'avviso ti manda lì invece di dirti che il modello non esiste.', segnalazione: 1812 },
        { testo: 'Su Windows, un\'immagine trascinata da un altro programma, come un browser o la posta, e lasciata su un sito apre di nuovo l\'Aiuto con l\'immagine allegata. Le icone che trascini dentro la stessa pagina, come in un gioco, restano alla pagina.', segnalazione: 2890 },
        { testo: 'Nella home la conversazione arriva fino al campo di scrittura: la freccia che la ripiegava non c\'è più, perché le app stanno già nella griglia a destra.', segnalazione: 2872 },
        { testo: 'Una password che hai scritto resta tua anche se dopo incolli un lungo elenco di dati e riapri Filo, e così una piena di simboli attaccata a un\'etichetta come «wifi:…»: se un sito te la rimostra, Filo non la tiene fra i segreti letti. E non si blocca più un istante quando legge una pagina subito dopo che hai incollato un testo lungo.', segnalazione: 810 },
        { testo: 'Una pagina messa da parte con Alt+S prima che il sito risponda si ritrova in «Aperti per dopo» col suo titolo o il suo indirizzo, non come «Nuova scheda». Nelle finestrelle con cui ti colleghi a un sito, i collegamenti e le voci di Filo aprono di nuovo le pagine nella finestra da cui sono nate.', segnalazione: 2934 },
        { testo: 'Nella scheda osservata un messaggio che arriva subito dopo «sta scrivendo…», o subito dopo un altro, arriva a Filo invece di perdersi. Un\'ora come «2 minuti fa» che scorre da sola non lo fa più rispondere, e i limiti dell\'osservazione li cambi solo tu, non un messaggio del gruppo.', segnalazione: 2876 },
        { testo: 'Nel pannello degli scaricamenti un file annullato o interrotto ha le stesse voci della pagina Download: apri la cartella, copia il percorso o scaricalo di nuovo. Importando un backup, le scorciatoie che non possono entrare restano come sono, e la conferma te lo dice prima.', segnalazione: 2817 },
        { testo: 'Se Filo ti ripropone una modifica che aspetta già il tuo OK, anche scritta in un altro modo o insieme a un controllo già fatto, si ferma subito: in chat trovi una richiesta sola.', segnalazione: 2796 },
        { testo: 'La × di «Ho imparato» toglie quella cosa anche quando Filo l\'ha già messa insieme a un\'altra, e tiene l\'altra. Se la togli per sbaglio, «Rimetti» la riporta. In chat compare anche quello che Filo impara riassumendo una conversazione lunga, sempre sotto la risposta da cui l\'ha imparato.', segnalazione: 1835 },
        { testo: 'Filo non ti dà più del maschile nemmeno nelle ultime frasi che lo facevano: la descrizione dei cookie in modalità Automatico, la riga «Leggo le tue impostazioni…» in chat e alcune vecchie Novità.', segnalazione: 2817 },
        { testo: 'Nella home la carta dei suggerimenti non lampeggia più quando cambi il tema o quando Filo torna pronto a rispondere: resta com\'è finché non arrivano suggerimenti nuovi.', segnalazione: 2939 },
        { testo: 'Nella ricerca della home un risultato scelto subito dopo l\'ultima lettera, col clic o con Invio, resta al centro anche quando arrivano i risultati aggiornati.', segnalazione: 2821 },
      ],
    },
    {
      version: '0.3.1', date: '2026-12-06',
      features: [
        { testo: 'Quando un sito chiede un permesso puoi rispondere «Solo questa volta», e il sì a modificare una cartella vale solo per quella cartella. I link per entrare in una riunione Zoom o Teams ti chiedono se aprire l\'app invece di fermarsi.', segnalazione: [586, 1069, 482] },
        { testo: 'Riaperta una conversazione, «Aggiungi al calendario» mette nel calendario il luogo dell\'evento su più righe, come l\'aveva proposto Filo.', segnalazione: 2794 },
      ],
      fixes: [
        { testo: 'Trascinando un\'icona o un\'immagine dentro una pagina, per esempio in un gioco, l\'Aiuto non si apre più: l\'immagine va a Filo solo se la lasci sulla barra a sinistra o nell\'Aiuto.', segnalazione: 2890 },
        { testo: 'Se in una pagina più contenuti dello stesso servizio chiedono di attivare i cookie, un «No» chiude la domanda su tutti, come già faceva il «Sì».', segnalazione: 760 },
        { testo: 'Su un computer lento, chiedendo a Filo di una pagina enorme che hai aperto, legge la prima parte e ti dice che il resto non l\'ha visto, invece di rispondere che il sito non risponde.', segnalazione: 1130 },
        { testo: 'Chiedendo a Filo di portare una carta di sinistra «all\'inizio» o «alla fine» la sposta, come già per le app. E nella cronologia di Filo non risulta più che hai spostato tu una carta quando è la home a sistemarla da sé.', segnalazione: [2711, 2836, 2837, 2839, 2847, 2862, 2863, 2870] },
        { testo: 'A schermo intero menu, schede e barra laterale restano al loro posto mentre li usi. Esc chiude il menu di Filo anche sui siti che si tengono il tasto, e un video che entra ed esce di colpo dallo schermo intero non lascia più Filo bloccato lì.', segnalazione: [1715, 858, 859, 1343, 1461] },
        { testo: 'Copiato un link o un codice una seconda volta, la scritta «Copiato» torna al testo di prima anche se lasci il puntatore sul pulsante.', segnalazione: [2858, 2860] },
        { testo: 'I file del computer aperti in Filo si comportano come in un browser: un file di testo ha il suo nome sulla linguetta, le cornici mostrano le pagine della stessa cartella e un collegamento a un sito lo apre in una scheda nuova. Riaprendo con Ctrl+Shift+T la scheda di un file, Indietro torna alla pagina di prima e le immagini della cartella si vedono ancora.', segnalazione: 1905 },
        { testo: 'Un\'app che metti in fondo alla griglia della home resta lì anche su un computer senza Bluetooth o batteria. Se un sito lasciato su un\'app a griglia piena la sposta nel «+», un avviso te lo dice.', segnalazione: [2711, 2781] },
        { testo: 'Anche in una finestra in incognito la carta dell\'Editor nella home mostra subito i documenti nuovi.', segnalazione: 2820 },
        { testo: 'Anche un video, un audio o un\'immagine salvati dal tasto destro ti dicono che stanno scendendo: scelta la cartella, compare l\'avviso con «Vedi nella home», come per i file presi da un link.', segnalazione: 941 },
        { testo: 'La prima domanda a Filo dopo l\'avvio, e il controllo di un feedback prima che parta, non bloccano più finestre e schede per mezzo secondo.', segnalazione: 2844 },
        { testo: 'Premendo di nuovo il pulsante dell\'aiuto o del pagamento torni alla sua scheda anche quando il sito ci mette un attimo a rispondere, quando premi la scritta invece del bordo, anche se la scritta sta su un\'etichetta col suo colore, e quando il pulsante sta in un riquadro della pagina.', segnalazione: 737 },
        { testo: 'L\'icona di una pagina salvata o di una scheda chiusa che non è arrivata per un problema momentaneo del sito o della rete arriva da sola quando il sito torna a rispondere, invece di restare un globo. Vale anche per le icone rimaste col globo dopo gli aggiornamenti precedenti e per quelle chieste da un Wi-Fi che chiedeva ancora di accedere.', segnalazione: 1273 },
        { testo: 'La chat di Filo legge per intero anche i PDF e i documenti lunghi dal tuo computer, non più solo le prime pagine. Se uno è lunghissimo ti dice fin dove è arrivato, e chiedendogli il seguito lo legge da lì.', segnalazione: 2885 },
        { testo: 'Entrando o uscendo dall\'account, «Invia attacco» del tasto destro compare o sparisce già al primo tasto destro anche nelle pagine che avevi aperto prima.', segnalazione: 991 },
        { testo: 'Una scheda chiusa e riaperta torna alla dimensione che il sito ha adesso, come le altre schede del sito, e non cambia più zoom da sola al primo link.', segnalazione: 2815 },
        { testo: 'La protezione fingerprinting vale anche nei riquadri che un sito nasconde dentro i suoi componenti. E un riquadro vuoto creato da un sito non lascia più capire che stai usando Filo, nemmeno con la protezione spenta.', segnalazione: 798 },
        { testo: '«Salva per dopo» col tasto o chiesto a Filo mette di nuovo da parte la pagina anche se non ci avevi ancora cliccato sopra.', segnalazione: 2927 },
        { testo: 'Nel terminale della home, il testo che mandi a un comando in corso e che lui non legge viene scartato quando il comando finisce, invece di partire come un comando nuovo, e sotto il comando lo leggi. Con PowerShell e il Prompt dei comandi la casella per scrivere al comando non c\'è, perché lì non si può scartare.', segnalazione: 892 },
        { testo: 'Quando chiedi a Filo cosa c\'è in una finestra aperta, non ti risponde più che non esiste mentre è lì.', segnalazione: 778 },
      ],
    },
    {
      version: '0.3.0', date: '2026-12-05',
      features: [
        { testo: 'Filo può osservare una scheda e fare da solo quello che ci arriva: col tasto destro sulla linguetta scegli «Osserva questa scheda», o chiediglielo, e in un gruppo di WhatsApp Web un amico può scrivere «metti Bohemian Rhapsody su YouTube» e la canzone parte. Quello che arriva e quello che Filo fa li trovi nella sua conversazione nella home; per smettere basta un clic sull\'occhio della linguetta.', segnalazione: 2876 },
        { testo: 'Quando Filo impara qualcosa di te lo vedi subito in chat, «Ho imparato: …», e con la × lo togli. Impara solo da quello che dici o fai tu, non da pagine, documenti o titoli delle schede.', segnalazione: [592, 1543] },
      ],
      fixes: [
        { testo: 'Nel tasto destro di una scheda le icone non saltano più quando ci passi sopra.', segnalazione: 2782 },
        { testo: 'La correzione automatica funziona anche su Discord, su X e negli editor di articoli come CKEditor, e corregge l\'ultima parola quando vai a capo. Ctrl+Z la annulla anche lì.', segnalazione: 1447 },
        { testo: 'Il tasto destro offre Incolla e Detta in tutti i campi dove scrivi, anche in quelli dove prima il menu era ridotto. «Menu di …» compare su più siti che hanno un loro menu, e se lo scegli dove il sito non ne ha uno resta nel resto della pagina.', segnalazione: [471, 589, 975] },
        { testo: 'I documenti che Filo trova in una cartella di rete aggiunta da te hanno di nuovo il bottone e si aprono, in chat come nell\'Aiuto. Nell\'Aiuto, dopo più ricerche, il bottone apre sempre il documento di cui parla Filo, e un nome lungo si legge intero passandoci sopra.', segnalazione: [1499, 947] },
      ],
    },
    {
      version: '0.2.320', date: '2026-12-05',
      features: [
        { testo: 'Filo può guardare le sue pagine, come la home o una scheda aperta dietro, e capire com\'è disposta: chiedigli «com\'è fatta la home?» o un parere su una schermata, senza dover andare su quella scheda. Non serve accendere «Guardare lo schermo», che resta per le altre app; le pagine delicate come banca e posta non le guarda senza.', segnalazione: 2363 },
      ],
      fixes: [
        { testo: 'L\'avviso dei siti pericolosi riconosce i moduli che chiedono un codice OTP o di verifica, controlla ogni passaggio dei reindirizzamenti e le pagine che cambiano senza ricaricare, e ferma un sito imitato anche dentro un riquadro della pagina. «Continua» su un file travestito vale solo per quel file, una ricerca col nome di un file non è più presa per un file, e se il controllo AI si ferma per il limite di spesa del mese Filo te lo dice. Sugli Space di Hugging Face che chiedono una chiave API l\'avviso è leggero e non copre più l\'app.', segnalazione: [1821, 731, 729, 965, 1309, 1310] },
        { testo: 'La chat di Filo legge per intero anche i documenti lunghi dell\'Editor, e se uno è più lungo di quanto legge in una volta ti dice fin dove è arrivato. Quando pagine e documenti insieme sono troppi risponde lo stesso e ti dice cosa ha lasciato fuori, invece di darti un errore. Se una pagina aperta è troppo pesante e Filo ne legge una copia scaricata, non la scambia più per quella che vedi tu.', segnalazione: [1307, 1475, 1596] },
        { testo: 'Una scheda chiusa si ritrova sempre cercando una parola del suo testo, anche se l\'hai chiusa appena aperta. La ricerca per significato fra le schede chiuse si rimette in pari da sola dopo un errore, e puoi chiedere a Filo di cancellare le schede chiuse ieri o in un giorno preciso. La home resta svelta anche con migliaia di pagine.', segnalazione: [1216, 1095, 825] },
        { testo: 'Togliendo una chat se ne va davvero tutto quello che Filo ci ha fatto dentro, compresi i file aperti e gli eventi aggiunti dai bottoni delle sue risposte.', segnalazione: 1561 },
      ],
    },
    {
      version: '0.2.319', date: '2026-12-04',
      features: [
        { testo: 'Puoi bloccare intere categorie di siti scrivendole a parole, come «scommesse» o «siti porno», in Sicurezza o chiedendolo a Filo. Si fermano anche i popup che nessun elenco conosce, e «Apri comunque» apre la pagina quando ti serve.', segnalazione: [984, 985] },
        { testo: 'Anche in incognito e nelle schede aperte da un altro paese Filo chiede ai siti di non tracciarti e blocca tracker e pubblicità. Con la privacy massima l\'incognito tiene separati i cookie di ogni sito, scegli quanto aspetta Filo prima di dimenticare un sito che chiudi (in Preferenze o chiedendolo a Filo), e «Dimentica questo sito adesso», nel tasto destro sulla scheda, lo dimentica subito.', segnalazione: [753, 777, 758, 756] },
        { testo: 'I siti che blocchi restano fuori anche quando un\'altra pagina li incorpora: al loro posto un riquadro con «Mostra». E dal tasto destro sulla scheda puoi bloccare il sito che stai guardando.', segnalazione: [1277, 1276] },
        { testo: 'Pubblicità e finestre si possono consentire per un sito solo, e un annuncio si nasconde col tasto destro, «Nascondi questo riquadro»: tutte le eccezioni le rivedi e le togli in Sicurezza, o chiedendolo a Filo.', segnalazione: [1276, 576] },
      ],
      fixes: [
        { testo: 'Con la tua chiave OpenRouter e «usa anche i fornitori esclusi» acceso, i fornitori che servono male restano esclusi, e con «Solo modelli a pesi aperti» i modelli aperti arrivano sempre da fornitori indipendenti.', segnalazione: 962 },
        { testo: 'In incognito anche le finestrelle di accesso dei siti restano private: scaricamenti, spiegazioni e collegamenti non passano più alla finestra normale. La scheda dell\'accesso con Google diventa una scheda come le altre appena vai su un altro sito, e l\'icona del profilo te la riporta davanti mentre aspetta.', segnalazione: [589, 1523, 1281] },
        { testo: 'Anche i temi di Windows, i collegamenti del Mac e i database di Access ti chiedono conferma prima di scendere. Fidarti di archive.org o di Hugging Face non fa più scendere senza domanda un programma caricato lì da qualcun altro.', segnalazione: [1311, 1427] },
      ],
    },
    {
      version: '0.2.318', date: '2026-12-04',
      features: [
        { testo: 'Puoi chiedere a Filo di cambiare il modello di una funzione con parole tue, come «metti qualcosa di più veloce sul deck builder»: capisce «deck builder», «correttore», «dettatura» o «voce», ti dice il modello di adesso, ne propone uno fra quelli che partono e dopo il sì ti dice chi lo serve. In chat lo zoom si chiama col nome della pagina, come «zoom della home».', segnalazione: [867, 1637, 1638, 1602] },
        { testo: 'Ctrl+Tab ti riporta alla scheda che usavi un attimo prima, come Alt+Tab fra i programmi; tenendo premuto Ctrl scegli fra le schede recenti. La scheda a destra o a sinistra resta su Ctrl+PagGiù e Ctrl+PagSu, e nelle Preferenze puoi rimettere Ctrl+Tab com\'era.', segnalazione: [2376, 2370] },
        { testo: 'Le schede chiuse tutte insieme, con «chiudi tutte», chiedendolo a Filo o dal riordino automatico, tornano con una sola pressione di Ctrl+Shift+T, ognuna al suo posto. Si carica subito quella davanti, le altre quando le guardi.', segnalazione: [2376, 2370] },
        { testo: 'Puoi chiedere a Filo di esportare o importare i tuoi dati, come di rimettere le impostazioni di serie o rifare l\'intervista. Un backup importato compare subito anche nella pagina dei mazzi e nella spesa delle Opzioni già aperte, «Ripristina tutto» non fa più tornare un colore scritto un attimo prima, e una durata detta a parole, come «due giorni» o «1 minuto e 30 secondi», viene letta giusta.', segnalazione: [1343, 1256, 1268, 949] },
        { testo: 'Cancellare la cronologia toglie davvero tutto: le pagine visitate e le schede chiuse di quel periodo, e le copie dei loro siti nella cache. Prima di cancellare Filo ti dice quante pagine e quante schede chiuse sono, e un backup vecchio non riporta né quelle né una chat che hai cancellato. Una pagina che stava ancora caricando quando hai chiuso Filo, o quando si è chiuso di colpo, entra fra le visitate. In Sicurezza c\'è «Svuota la cache», che puoi chiedere anche a Filo.', segnalazione: [1810, 866, 825] },
        { testo: 'Puoi registrare lo schermo insieme a microfono e telecamera: dalla barra laterale accanto a Screenshot, col doppio Ctrl e R, o chiedendolo a Filo. Alla fine scegli cosa tenere, e i file restano sul tuo computer, nei Download.', segnalazione: 2373 },
      ],
      fixes: [
        { testo: 'Avvisi sui siti più precisi: niente falsi «Dati in chiaro» o «programma travestito», e un file travestito da un sito appena nato chiede «confermo».', segnalazione: [814, 1308] },
        { testo: 'Tasto destro, Alt+E e traduzione funzionano anche nei riquadri che una pagina tocca mentre caricano, e una finestra Picture-in-Picture aperta da un sito non può più far chiudere la scheda.', segnalazione: [1438, 1560, 1057] },
        { testo: 'Spiega e Traduci agiscono sempre sul testo che hai appena scelto, anche se passi in fretta fra la pagina e un riquadro incorporato o se una pubblicità finge di essere toccata. Il «Salta» di Filo nei video incorporati non manda più il sito a schermo intero, chi lavora solo dentro un riquadro non si vede archiviare le schede per inattività, e un collegamento aperto in una scheda nuova arriva alla posta o all\'invito anche se passa da un indirizzo intermedio.', segnalazione: [592, 775, 1278, 1618] },
      ],
    },
    {
      version: '0.2.317', date: '2026-12-03',
      features: [
        { testo: 'Nella pagina Modelli puoi cambiare il modello di una sola funzione e tenere i predefiniti per tutte le altre, anche chiedendolo a Filo («usa kimi per la chat»), che prima ti dice se costa di più o di meno. «Che modello usi per la chat?» ha una risposta. La pagina si apre subito, le chiavi OpenRouter e Tavily si vedono sempre, e un modello che sa solo parlare non finisce più in una funzione di testo.', segnalazione: [1698, 1346, 1347, 1094, 1592] },
        { testo: 'Trascinare in chat funziona con tutto: una carta della home arriva come riferimento col suo contenuto, un\'immagine presa da un sito si allega con l\'anteprima, e le foto grandi mostrano subito che si stanno preparando. Se premi Invio intanto, la domanda parte con tutte appena sono pronte.', segnalazione: [870, 1623] },
        { testo: 'Puoi scegliere quanto aspetta l\'anteprima di una scheda prima di comparire, anche zero per vederla subito: in Preferenze → Impostazioni avanzate o chiedendolo a Filo. E con l\'anteprima spenta Filo non fotografa più le tue schede e butta le immagini che aveva.', segnalazione: [1291, 430] },
        { testo: 'Spiega, Traduci, Salva per dopo, Aiuto e gli strumenti dell\'Editor accettano un tasto funzione da solo, come F1 per l\'Aiuto. Quelli che i browser usano già, come F5, vengono rifiutati dicendo a cosa servono.', segnalazione: 1265 },
        { testo: 'Zoom più prevedibile: la percentuale compare a ogni cambio e si può riscrivere, uno scatto di Ctrl+rotella vale quanto Ctrl+ o Ctrl−, e nell\'Editor anche la rotella premuta ingrandisce il foglio. Mappe e lavagne ricevono Ctrl+rotella e pizzico, e la rotella premuta apre lo zoom anche sui siti che spengono i clic.', segnalazione: [1284, 1285, 1286, 1720] },
        { testo: 'Una pagina rimossa da «Aperti per dopo» non è più persa quando l\'avviso sparisce: la ritrovi fra le «Tolte di recente», anche dopo aver chiuso Filo, e la rimetti in lista con un clic. La lista si aggiorna da sola se salvi o togli una pagina da un\'altra scheda o finestra, e in chat puoi chiedere a Filo di togliere una pagina salvata o di salvarti un link per dopo.', segnalazione: 1282 },
        { testo: 'Home: le Impostazioni rapide hanno anche Bluetooth, Wi-Fi e muto. Un aggiornamento chiesto con «Installa» si annulla dalla sua carta, o dicendo a Filo «non installare l\'aggiornamento», finché non parte. «Sposta» su una sveglia non ti fa perdere quello che stavi scrivendo: Ctrl+Z lo riporta. La batteria scende sotto i tuoi occhi anche se non tocchi niente, e con una VPN accesa la rete resta il tuo Wi-Fi, col suo nome.', segnalazione: [870, 1350, 1303] },
        { testo: 'La suoneria di timer e sveglie si calma da sola: suona dieci minuti, poi un bip al minuto per un\'ora, e nella home resta scritto a che ora è scaduta. La suoneria di serie ora è un campanello. Se chiedi a Filo un suono con il volume a zero, lo rialza e te lo dice. La durata degli avvisi vale anche dentro le pagine, come Scaricamenti, e in Avanzate dai una durata a parte alle conferme brevi e agli avvisi con un pulsante.', segnalazione: [1267, 1289] },
      ],
      fixes: [
        { testo: 'Il limite di spesa mensile conta solo quello che paghi con la tua chiave, non i crediti di Filo, e sotto il campo c\'è scritto che 0 o vuoto vuol dire nessun limite. Se scegli un modello che i crediti non pagano, nelle Opzioni e in chat lo vedi subito.', segnalazione: [591, 830] },
        { testo: 'L\'Aiuto vede l\'immagine che alleghi a una domanda anche dopo «Valuta», e sa da quando hai davanti la pagina anche se il sito cambia l\'indirizzo mentre la usi o se ci torni con Indietro.', segnalazione: [826, 1449, 1098] },
        { testo: 'La conferma di «Salva per dopo» si vede anche sopra un video a schermo intero, e premendo il tasto più volte di fila metti da parte una scheda dopo l\'altra. Sulle pagine di Filo, dove non c\'è niente da salvare, il tasto te lo dice, e «Apri la lista ›» si legge giusto anche sui PDF.', segnalazione: [1283, 839] },
        { testo: 'Gli avvisi in basso a destra, come «Scaricato: …», stanno sopra la riga per scrivere della home e lasciano libero il menu del tasto destro. Nello spazio attorno a loro i tasti laterali del mouse non cliccano più la pagina sotto, e se ne vanno alla loro ora anche quando compaiono sotto il puntatore fermo.', segnalazione: 1288 },
        { testo: 'I conti in chat escono leggibili e capiscono i numeri scritti all\'italiana e le percentuali; i cambi del giorno valgono anche nell\'Editor e nell\'Aiuto, e se non sono aggiornati Filo lo dice accanto alla conversione.', segnalazione: [1260, 724] },
        { testo: 'Quando rimetti le scorciatoie di serie, Filo dice per ognuna se è tornata com\'era o perché resta dov\'è. Nelle Preferenze il primo clic su un\'altra scorciatoia funziona subito, e Ctrl+Invio resta all\'invio dei messaggi nelle pagine di Filo.', segnalazione: 1265 },
        { testo: 'Cercando o riprendendo una chat vecchia con una parola corta come Mac, C o Ben trovi quella che ne parla, non una con «macchina» o «bene». Filo si ricorda da solo di una conversazione vecchia anche quando l’argomento torna in più chat. Una conversazione nascosta si cancella per sempre dal suo tasto destro, e la voce che cancella ora si chiama «Cancella la conversazione per sempre».', segnalazione: [1295, 1301] },
        { testo: 'I siti e i programmi che aggiungi alla home stanno fra le app in alto a destra, insieme a quelle di Filo: li sposti, li metti nel «+», li rinomini o li elimini come le altre, e ne aggiungi uno trascinandoci una scheda o col tasto destro sul «+». La fila di icone sopra la chat non c\'è più.', segnalazione: 2711 },
        { testo: 'Anche dopo aver chiuso e riaperto Filo, Ctrl+Shift+T ti ridà la scheda che hai perso, non una che è già tornata. Le schede chiuse tutte insieme tornano nel loro ordine.', segnalazione: 1476 },
        { testo: 'La password che scrivi attaccata ad altro testo, come «wifi:…», o spezzata dagli spazi, e un codice scritto a gruppi, restano tuoi anche dopo aver chiuso e riaperto Filo, e così quella scritta un attimo prima di chiuderlo: se il sito te la rimostra come «Password: …», Filo non la tiene fra i segreti letti dalla pagina.', segnalazione: 810 },
        { testo: 'Con le animazioni tolte, nelle Preferenze o nel sistema, la rotella della scheda che carica, quella del rinomina, la barra di un download senza percentuale e il filo della chat mentre Filo pensa si muovono ancora, piano: una pagina che carica o una risposta in arrivo non sembrano più bloccate.', segnalazione: 1270 },
        { testo: 'Quando Filo conta o elenca i tuoi file con un comando composto, come una frase col conteggio, un ciclo o più righe, parte subito invece di chiederti di scrivere «conferma». E un comando che fallisce a metà risulta sempre fallito.', segnalazione: [718, 1314, 516] },
      ],
    },
    {
      version: '0.2.316', date: '2026-12-02',
      features: [],
      fixes: [
        { testo: 'Nella chat dell\'Editor e nell\'Aiuto la casella si allunga mentre scrivi, così leggi tutta la richiesta a qualunque dimensione della finestra. Se è lunghissima, microfono e invio scendono sotto e le lasciano la riga intera.', segnalazione: [256, 933] },
        { testo: 'Una password o un codice che hai scritto da solo in un campo, senza etichetta, resta tuo anche dopo aver chiuso e riaperto Filo: se il sito te lo rimostra come «Password: …», Filo non lo tratta più come un segreto letto dalla pagina. La pagina della privacy dice per intero cosa resta sul disco di quello che scrivi.', segnalazione: 810 },
        { testo: 'In chat Filo sa quali schede hai bloccato: «quali schede ho bloccato?» e «sblocca quella che avevo bloccato» trovano quella giusta. I permessi di un sito hanno lo stesso nome nel tasto destro della scheda e nella pagina Sicurezza.', segnalazione: [2086, 2087] },
        { testo: 'Nella ricerca della home un risultato scelto subito resta al centro: Filo non ti riporta più da solo sul primo risultato un attimo dopo.', segnalazione: 2821 },
        { testo: 'Il correttore capisce la lingua frase per frase: una frase italiana accanto a frasi inglesi riceve di nuovo le correzioni in italiano.', segnalazione: 2756 },
        { testo: 'Filo ricorda lo zoom di ogni sito: un\'altra pagina dello stesso sito, anche in una scheda nuova, si apre già alla dimensione che gli avevi dato, coi tasti, con la rotella o chiedendolo a Filo. In incognito la memoria è a parte.', segnalazione: [2763, 2767] },
        { testo: 'In una pagina aperta dal computer, i collegamenti agli altri file della sua cartella si aprono anche in una scheda nuova. Il percorso di un file si apre anche fra virgolette, come lo copia «Copia come percorso», e con un nome quasi giusto. La scheda di un file chiusa torna anche dal filo della home.', segnalazione: 1905 },
        { testo: 'Nel tasto destro dell\'avviso «Scheda bloccata», «Sblocca e chiudi» ha la X come sulla linguetta. Nella barra laterale «Salva per dopo» e «Nuova scheda» si leggono col loro nome intero, e nei Mazzi «Sostituisci con…» ha il suo disegno.', segnalazione: 2555 },
        { testo: 'Un file del computer aperto in una scheda che non c\'è più, perché spostato o cancellato, ora dice «File non trovato» invece di restare bianco, e «Riprova» lo riapre appena lo rimetti al suo posto. Col file aperto davanti puoi chiedere a Filo cosa dice, che sia un PDF o una pagina coi numeri scritti da uno script.', segnalazione: 1905 },
        { testo: 'Hanno il menu a icone anche il tasto destro sull\'avviso di un sito pericoloso, sulla scritta che compare quando un sito va a schermo intero, sulla proposta della tua email in un campo di accesso e su un file del pannello dei download.', segnalazione: 2555 },
        { testo: 'Nella home le app non hanno più buchi in mezzo quando il computer non ha il Bluetooth, la batteria o il volume, anche se avevi già sistemato le app a modo tuo. Staccato un adattatore Bluetooth, le app dopo di lui si avvicinano, e riattaccato riprende il suo posto. Chiedere a Filo di togliere o rimettere la connessione funziona con qualunque nome, e una voce del computer nascosta che gli chiedi di spostare torna a vedersi.', segnalazione: 2781 },
        { testo: 'Se togli le animazioni nelle Preferenze o nel sistema, le pagine di Filo saltano subito al punto giusto invece di scorrere piano, anche nella home quando apri il «+».', segnalazione: 2786 },
        { testo: 'Riaperta una conversazione, «Aggiungi al calendario» mette nel calendario le note dell\'evento intere, con gli a capo, come le aveva proposte Filo. Quando dici no al riordino delle schede o all\'eliminazione dall\'archivio, Filo riparte sapendo esattamente cosa hai rifiutato.', segnalazione: 2794 },
        { testo: 'Filo non ti dà più del maschile quando parla dei siti dove hai fatto l\'accesso: «Resta connesso» ora si chiama «Tieni l\'accesso», e in chat funzionano tutte e due le frasi, anche al femminile.', segnalazione: [1593, 2802] },
        { testo: 'Quando Filo aspetta il tuo OK per una modifica e torna a proporla uguale, si ferma subito: in chat trovi una richiesta sola, invece di decine di passi pagati e della stessa riga ripetuta.', segnalazione: 2796 },
        { testo: 'Il testo che porti dalla home all\'Editor resta nel campo finché l\'Editor non lo mostra, la prima volta diventa un documento solo, e se chiudi l\'Editor mentre si apre la home torna subito usabile.', segnalazione: 2389 },
        { testo: 'La carta dell\'Editor nella home mostra subito i documenti nuovi o cambiati, anche quando la home resta davanti o aperta accanto all\'Editor.', segnalazione: 2820 },
        { testo: 'Dopo aver riaperto Filo, se in una scheda tornata com\'era vai su un\'altra pagina, quella pagina non riparte più a metà e la pulizia delle schede non la crede letta fin lì.', segnalazione: 349 },
        { testo: 'Lo zoom dato a un sito passa subito anche alle altre schede aperte su quel sito, invece di arrivarci di colpo al primo collegamento. «Annulla» sulla riga dello zoom nella home funziona anche col sito già chiuso.', segnalazione: 2815 },
        { testo: 'Il menu del tasto destro non si chiude più da solo mentre la pagina finisce di scorrere per conto suo, per esempio nella home subito dopo aver chiuso il «+»: si chiude quando scorri tu.', segnalazione: 2798 },
        { testo: 'Nel pannello dei download il tasto destro risponde anche su un file che sta arrivando, in pausa o interrotto: pausa, riprendi, annulla e riprova si fanno anche da lì. Nei menu a icone delle schede, della barra laterale e degli avvisi la riga in alto dice di cosa parla il menu finché non passi su un\'icona.', segnalazione: 2555 },
      ],
    },
    {
      version: '0.2.315', date: '2026-12-01',
      features: [
        { testo: 'Nella home la colonna destra comincia con le tue app, tutte uguali e senza scritte sopra. Ci trovi anche quelle che stavano dietro il «+», le carte che hai tolto, e l\'ora, la batteria, la rete, il Bluetooth e il volume. Le trascini nel posto che vuoi, anche lasciando dei buchi: mentre ne porti una vedi i posti liberi. Lo chiedi anche a Filo: «metti la batteria al primo posto».', segnalazione: 2781 },
      ],
      fixes: [
        { testo: 'Nel tasto destro ogni azione ha il suo disegno e il suo nome: «Pausa» non si legge più «Ferma», la pastiglia del tema scuro non dice più «Spegni Filo». Anche la barra laterale e gli avvisi hanno il menu a icone, e il menu delle schede segue la grandezza delle icone scelta nelle Preferenze.', segnalazione: 2555 },
        { testo: 'Nella home, aperto il «+», i tasti che tiene si vedono subito anche su una finestra bassa, e il «+» stesso diventa la X che li richiude.', segnalazione: 2786 },
        { testo: 'Quando dici no a una conferma, «Come ha lavorato» lo scrive subito al posto della domanda, e Filo non te la ripropone nemmeno se riapri la conversazione. Una rinomina o una cancellazione di file rimasta da confermare funziona anche dalla conversazione riaperta.', segnalazione: [1685, 2789] },
        { testo: 'Su Linux Filo si apre anche sui computer aziendali più chiusi e dentro un contenitore. Se lo rilanci dal terminale con --no-sandbox l\'opzione vale, e il foglietto «Se Filo non si apre» spiega anche questo caso.', segnalazione: 528 },
        { testo: 'Il tasto destro su una parola sbagliata finisce con la correzione: sotto non resta più una linea con uno spazio vuoto.', segnalazione: 2782 },
        { testo: 'Chiudere una conversazione nella home non cancella più quello che stavi scrivendo, e il cursore resta nella casella anche se clicchi di nuovo su «Conversazione chiusa».', segnalazione: [1204, 1115] },
        { testo: 'Più schede con la home aperta continuano la stessa conversazione, e nella ricerca della home «Copia il testo» copia il messaggio intero, non solo il pezzo mostrato.', segnalazione: [869] },
        { testo: 'Una conversazione dell\'Editor, dei Mazzi o dell\'Aiuto riaperta nella home arriva a Filo anche se ha più di tre giorni, e aperta scorre con una barra sola.', segnalazione: [974] },
        { testo: 'Riscattato il codice d\'invito, la home si rifà subito invece di restare sulla risposta che chiedeva il codice.', segnalazione: [751] },
      ],
    },
    {
      version: '0.2.314', date: '2026-11-30',
      features: [],
      fixes: [
        { testo: 'Anche coi modelli che scrivono le azioni nel testo, una domanda aggiunta mentre Filo esegue un comando veloce, come un timer, riceve la sua risposta.', segnalazione: 2173 },
        { testo: 'Un clic sul lucchetto di una scheda bloccata la sblocca e le rimette la X. Nella home la ricerca e i tasti nascosti dietro il «+» hanno una X per chiuderli.', segnalazione: [2779, 2780] },
        { testo: 'Nel tasto destro di una parola sbagliata la correzione ha il suo motivo scritto subito sotto, in grigio. Il nome delle icone compare sopra di loro, con la combinazione di tasti sulla stessa riga, e passandoci sopra non si sposta più niente. «Aggiungi al dizionario» ha un\'icona sua, che non si confonde col «+».', segnalazione: 2782 },
        { testo: 'Una pagina HTML aperta dal computer mostra le foto, gli stili e gli script che ha accanto ma, come in un browser, non ne legge il contenuto: non copia i pixel delle tue foto né il testo di un file di chiavi. Sempre come in un browser, gli script modulo e gli stili marcati crossorigin non partono da un file: un sito costruito con gli strumenti di oggi, aperto dal disco, può restare vuoto.', segnalazione: 1905 },
        { testo: '«Duplica» sulla scheda di un file del computer apre la copia, e la scheda di un file chiusa torna con Ctrl+Shift+T anche dopo aver riaperto Filo.', segnalazione: 1905 },
        { testo: 'Col tasto destro su un audio o un video, anche nei lettori disegnati dal sito, «Trascrivi» ti scrive quello che si dice, pezzo dopo pezzo, e «Salva audio come…» lo scarica. Vale anche per i video in streaming: su YouTube compaiono i sottotitoli. E puoi chiedere a Filo di trascrivere un audio o un video da un indirizzo.', segnalazione: [519, 1660] },
      ],
    },
    {
      version: '0.2.313', date: '2026-11-29',
      features: [
        { testo: 'Se chiudi la finestrella di «Continua con Google» senza entrare, la scheda non si ricarica più. Se entri, la scheda si aggiorna anche sui siti che ti aprono una sessione appena arrivi, come molti negozi.', segnalazione: 1725 },
      ],
      fixes: [
        { testo: 'Su un compito lungo Filo non si ferma più dopo dodici passi e lavora finché ha finito. Pagine e documenti molto lunghi li legge a pezzi, e il resto solo se gli serve.', segnalazione: 1563 },
      ],
    },
    {
      version: '0.2.312', date: '2026-11-29',
      features: [
        { testo: 'Filo capisce da come parli di te se scriverti al femminile o al maschile («sono stanca», «sono arrivato») e lo ricorda fra le memorie, dove lo vedi e lo togli. Finché non lo sa usa parole che vanno bene per tutti, come «ti do il benvenuto».', segnalazione: 1593 },
        { testo: 'Il tasto destro ora è una griglia di icone: ogni azione si fa con un clic, il nome compare in una riga del menu col suo tasto, e sulla pagina si illumina la cosa su cui agisce. Le azioni rare stanno dietro il «+», e col tasto destro su un\'icona trovi le sue varianti, come copiare il collegamento invece dell\'immagine.', segnalazione: 2555 },
      ],
      fixes: [
        { testo: 'Il riquadro che regola un colore chiesto a Filo cambia solo quel colore: gli altri chiesti mentre era aperto restano, a schermo e salvati, anche con Annulla o chiudendolo senza toccare niente.', segnalazione: 1895 },
        { testo: 'Riaprendo una conversazione ritrovi tutti i bottoni che la risposta lasciava da cliccare: «Annulla» dopo un file rinominato, il riquadro per scegliere il colore esatto, «Apri comunque» su un sito bloccato. Un «Annulla» già usato resta segnato come fatto.', segnalazione: 1685 },
      ],
    },
    {
      version: '0.2.311', date: '2026-11-28',
      fixes: [
        { testo: 'Con il tasto destro su una scheda puoi bloccarla: Filo non la chiude nelle pulizie, e per chiuderla te lo chiede.', segnalazione: 2086 },
        { testo: 'Dal tasto destro di una scheda vedi i permessi dati al sito e li togli uno per uno.', segnalazione: 2087 },
        { testo: 'Il correttore capisce se scrivi in inglese, anche su un computer in italiano e nei messaggi di poche parole: segna solo le parole davvero sbagliate e le corregge in inglese, senza tradurle. Le parole inglesi dentro una frase italiana non sono più errori.', segnalazione: 2756 },
      ],
    },
    {
      version: '0.2.310', date: '2026-11-28',
      features: [
        { testo: 'Un messaggio che sta diventando una lettera passa all\'Editor: con del testo nel campo della home, clic su Editor e il campo si allarga fino a diventare un documento nuovo con quel testo, con la chat di Filo di lato. Selezioni un paragrafo e chiedi «riscrivilo più breve»: Filo cambia quello.', segnalazione: 2389 },
      ],
      fixes: [
        { testo: 'Un messaggio lunghissimo incollato, una pagina con un campo pieno di cifre o una risposta con una lunga fila di parentesi quadre non bloccano più Filo per secondi o minuti.', segnalazione: [2754, 2758, 2761] },
        { testo: 'In una tabella con la colonna «Password», una password che contiene una barra verticale non arriva più a metà ai modelli.', segnalazione: 2673 },
        { testo: 'Con il testo grande o enorme delle Preferenze, il campo in fondo alla home resta largo abbastanza da scriverci: le colonne ai lati si fanno più strette e tutto resta dentro la finestra.', segnalazione: 1551 },
        { testo: 'Se chiedi all\'assistente della pagina di tagliare o modificare il testo selezionato, lavora sul testo che hai selezionato adesso, anche se prima avevi usato il tasto destro in un altro campo. Una password non la taglia mai.', segnalazione: 1434 },
      ],
    },
    {
      version: '0.2.309', date: '2026-11-27',
      fixes: [
        { testo: 'Una password scritta con un errore di battitura, come «la pasword è …», «la password e …» senza accento o «la password, che era vecchia, è …», non arriva più a nessun modello.', segnalazione: 2678 },
        { testo: 'Una password scritta sotto «Password:» come voce di un elenco, in una citazione o in un blocco di codice, come capita spesso negli appunti in Markdown, non arriva più a nessun modello, come quando sta da sola sulla riga.', segnalazione: 2673 },
        'Una pagina o un testo con lunghe file di spazi o di righe vuote non blocca più Filo per secondi prima di arrivare a un modello.',
      ],
    },
    {
      version: '0.2.308', date: '2026-11-27',
      fixes: [
        { testo: 'Una password detta nella frase dopo, senza nominarla di nuovo, come «la password scade, la nuova è …», «è sbagliata, prova …» o «the password expired, new one …», non arriva più ai modelli che correggono quello che scrivi; con numeri o simboli non arriva a nessun modello.', segnalazione: 2695 },
        { testo: 'Il codice del cancello, della porta o della cassaforte scritto come «è sempre 4829», «is now 4829» o «e 4829» senza accento non arriva più a nessun modello, come già quello del telefono. Lo stesso per il PIN: «il pin è sempre 4829».', segnalazione: 1403 },
        { testo: 'Se in una chat qualcuno ti chiede il PUK della SIM e tu lo scrivi nella risposta, il correttore non lo manda ai suoi modelli, come già succedeva per il PIN e la password.', segnalazione: 2692 },
        { testo: 'Un PIN o una password con una parola prima del valore, come «il pin è ancora 4821» o «the pin is still 4821», non arriva più a nessun modello, e un\'azione di Filo non li manda a un sito senza la tua conferma.', segnalazione: 2678 },
        { testo: 'Una password scritta dopo «Password:» seguita da una nota fra parentesi o da un\'emoji, come «casa mia al mare (tutto minuscolo).» o «casa mia al mare 😊 grazie», non arriva più a nessun modello.', segnalazione: 2678 },
        { testo: 'Una password o un codice scritti in un indirizzo coi caratteri codificati, come «%20» al posto degli spazi, non arrivano più a nessun modello, come quando li scrivi in chiaro.', segnalazione: 1403 },
        { testo: 'Il CVV della carta non arriva a nessun modello nemmeno con un errore di battitura nel suo nome, come «Le crytogramme est 123», o chiamato «código de verificación», «Kreditkartenprüfnummer» o «codi de seguretat».', segnalazione: 2681 },
        { testo: 'Un PIN scritto come «il pin del telefono é 4821», «il pin della carta è ancora 4821» o «der PIN meines Handys ist 4821» non esce più verso un sito senza la tua conferma, come già succedeva con «è».', segnalazione: 1403 },
        { testo: 'Il codice del tuo telefono o del cancello, la password del pc o della mail e il CVV della carta, come «il codice del mio telefono è 4829», non escono più da un\'azione di Filo verso un sito se non li hai scritti tu.', segnalazione: 1403 },
        { testo: 'Una password in un file di configurazione sotto un nome come «password_login», «pwd_admin» o «PASSWORD_DB» non arriva più a nessun modello, come già sotto «login_password».', segnalazione: 2695 },
        { testo: 'In una tabella, il CVV, una password come «login_password» o una chiave scritti nella cella accanto al loro nome, come «| CVV: | 123 |», non arrivano più ai modelli, come già succedeva per «| Password: | … |».', segnalazione: 2695 },
        { testo: 'Una password di più parole dopo «Password:» con dentro un numero e una parola di tempo, come «ci vediamo tra due giorni» o «il mio cane ha tre anni», non arriva più a nessun modello.', segnalazione: 2678 },
        { testo: 'Una password scritta in francese, tedesco, spagnolo, portoghese, polacco, russo, greco, cinese, giapponese o coreano, come «Das Passwort ist …» o «WiFi密码是…», non arriva più a nessun modello, come già in italiano e in inglese.', segnalazione: 1403 },
        { testo: 'Una password, un PIN o un CVV in un pezzo di pagina incollato col suo HTML, come «<b>Password:</b> …» o una tabella copiata da un sito, non arrivano più a nessun modello, come già negli appunti in Markdown.', segnalazione: 2673 },
        { testo: 'Un PIN o un codice di sblocco con lettere o simboli, come «Il pin è 48A9», «il codice del mio Samsung è Mela77» o «M3l@77!», non arriva più a nessun modello, come già succedeva a quelli di sole cifre, anche dato in risposta o in un elenco.', segnalazione: 1403 },
        { testo: 'Una password, un PIN o un CVV scritti dopo un\'etichetta in grassetto o fra tag HTML, come «<b>Password:</b> …», non arrivano più a nessun modello, nemmeno al correttore.', segnalazione: 2695 },
        { testo: 'Una password scritta prima del suo nome, come «gattonero è la password» o «usa Gatto2024 come password», non arriva più ai modelli del correttore, come quando la scrivi dopo il nome. Con un numero, un simbolo o fra virgolette non arriva più a nessun modello.', segnalazione: 2695 },
        { testo: 'Una password scritta sulla riga sotto «Password:» non arriva più a nessun modello nemmeno con un punto d\'elenco o il segno di citazione davanti, come «- …» o «> …», dopo «Password =», o quando è fatta di più parole, anche fra virgolette.', segnalazione: 2673 },
        { testo: 'Un PIN o il codice del cancello scritti come «ho cambiato il pin in 4821» o «il codice del cancello è diventato 4821» non arrivano più a nessun modello, e una password detta così non esce verso un sito senza che tu lo confermi. Una password come «Mela! Verde77» non arriva più a metà.', segnalazione: 2714 },
      ],
    },
    {
      version: '0.2.307', date: '2026-11-26',
      fixes: [
        { testo: 'Il PIN o il CVV scritti in polacco col verbo «to», come «Mój PIN to 4829» o «Mój tajny numer to 4829», non arrivano più ai modelli, come già succedeva coi due punti.', segnalazione: 1403 },
        { testo: 'Una password nuova o ricordata scritta come «l\'ho cambiata da «…» a «…»», «ho sostituito la password con «…»», «come password ho messo «…»» o data dopo una domanda come «Ti ricordi la password? Era …», non arriva più a nessun modello, anche in inglese, francese, spagnolo e tedesco.', segnalazione: 1403 },
        { testo: 'Il CVV della carta scritto come «Il CVV è il 123», «CVV — 123» o col suo nome in un\'altra lingua, come «cryptogramme», «Kartenprüfnummer» o «код безопасности», non arriva più a nessun modello.', segnalazione: 2681 },
        { testo: 'Il codice che sblocca il tuo telefono o il tuo computer, scritto come «il codice del mio telefono è 4829» o «my phone code is 4829», non arriva più a nessun modello, in italiano come in francese, spagnolo, inglese e nelle altre lingue.', segnalazione: 1403 },
        { testo: 'Una password, un PIN o un CVV dopo un\'etichetta in grassetto o in corsivo, come «**Password:** …» negli appunti scritti in Markdown o in una risposta copiata da un modello, non arrivano più a nessun modello, come quando l\'etichetta è scritta senza formattazione.', segnalazione: 2673 },
        { testo: 'Una password sotto «Password:» in un file di testo creato su Windows non arriva più ai modelli, come in qualunque altro testo.', segnalazione: 2673 },
        { testo: 'Una password in una tabella, come «| Password: | … |», non arriva più ai modelli, e il correttore non riceve più il CVV della carta. Una frase sulla password, come «va cambiata ogni 90 giorni», arriva intera al correttore.', segnalazione: 2695 },
        { testo: 'Una pagina in russo, greco, cinese o in un altro alfabeto che ti chiede la password in un campo di testo qualunque passa dal controllo dei siti pericolosi come una in italiano. E Filo non manda fuori da sé una password scritta dopo «пароль:» o «密码：», né in una ricerca né dentro un indirizzo.', segnalazione: 1403 },
        { testo: 'Il codice del telefono o della carta scritto come «il codice del telefono di mia madre è 4821» o «il codice della Postepay è 4821» non arriva più a nessun modello, come già quello del bancomat.', segnalazione: 2678 },
        { testo: 'Una password scritta come «la password diventa …», «dovrebbe essere …», «è ancora …», «è stata cambiata in …», «ho cambiato la password in …», «la password del wifi …» o «pass «…»» non arriva più a nessun modello, come quando scrivi «la password è …».', segnalazione: 2678 },
        { testo: 'Il CVV che scrivi in un modulo chiamato in francese, spagnolo, portoghese, tedesco, olandese o polacco, come «Cryptogramme» o «Kartenprüfnummer», non arriva più ai modelli e resta coperto nella foto della pagina, come già sotto «CVV».', segnalazione: 2681 },
        { testo: 'Il CVV della carta scritto col suo nome in un\'altra lingua, come «Code de sécurité : 123», «Sicherheitscode: 123» o «Código de seguridad: 123», non arriva più a nessun modello, come già «Codice di sicurezza: 123», e un campo con quel nome in un modulo resta coperto.', segnalazione: 1403 },
        { testo: 'Un PIN, un CVV o un codice scritto con le cifre separate, come «4-8-2-1» o «4 8 2 1», non arriva più a nessun modello, né nella frase né come risposta a chi te lo chiede in chat, come quando lo scrivi tutto attaccato.', segnalazione: 2692 },
        { testo: 'Due o più PIN o codici detti nella stessa frase, come «i pin sono 4829 e 1234» o «il pin del bancomat è 4829 e quello della SIM è 1234», non arrivano più a nessun modello: prima si toglieva solo il primo.', segnalazione: 1403 },
      ],
    },
    {
      version: '0.2.306', date: '2026-11-26',
      fixes: [
        { testo: 'Una password di più parole scritta dopo «Password:» senza virgolette, come «la casa al mare» o una frase lunga, non arriva più a nessun modello.', segnalazione: 2678 },
        { testo: 'Un PIN scritto con la cosa che sblocca, come «il pin del telefono è 4821», non arriva più a nessun modello, e un\'azione di Filo non lo manda a un sito senza la tua conferma.', segnalazione: 2678 },
        { testo: 'Una password scritta fra virgolette con lo spazio dentro, come « Mela!Verde77 » alla francese, non arriva più ai modelli: Filo la toglie come quando le virgolette sono attaccate. Lo stesso in francese, tedesco, spagnolo, portoghese, olandese e polacco quando scrivi «le mot de passe est …» invece dei due punti.', segnalazione: 1403 },
        { testo: 'Una password scritta in svedese, turco, russo, cinese o in un\'altra lingua, come «Lösenord: …» o la risposta a chi la chiede in chat, non arriva ai modelli, come succede già con «Password: …».', segnalazione: 2673 },
        { testo: 'Un codice di accesso scritto in francese, tedesco, spagnolo, portoghese, olandese o polacco, come «Le code est 482913» o «der Zugangscode ist 482913», non arriva a nessun modello, come già succedeva in italiano e in inglese.', segnalazione: 1403 },
        { testo: 'Se in chat qualcuno ti chiede la password in francese, tedesco, spagnolo, portoghese o russo («le mot de passe ?», «das WLAN-Passwort?»), quella che gli scrivi non arriva ai modelli di Filo, come già succedeva quando te la chiedeva in italiano o in inglese.', segnalazione: 1403 },
        { testo: 'Una password scritta sotto un\'etichetta come «Wi-Fi password:», sulla riga dopo, non arriva più a nessun modello, come quella sotto «Password:».', segnalazione: 2673 },
        { testo: 'Una password, un PIN o un codice scritti fra virgolette non arrivano più a nessun modello, come quando li scrivi senza, e una password di più parole fra virgolette si toglie intera.', segnalazione: 2678 },
        { testo: 'Un campo con la password o la chiave del wifi scritta in chiaro, come nella pagina del router, resta coperto anche quando l\'etichetta è in un\'altra lingua, come «Пароль», «Hasło», «Netwerksleutel», «密码» o «暗号化キー»: quando chiedi aiuto all\'assistente il modello vede il nome del campo, non quello che c\'è dentro. La chiave del wifi chiamata «Ключ сети» o «暗号化キー» resta tua anche nel testo della pagina.', segnalazione: 1403 },
        { testo: 'Anche il CVV della carta scritto in francese, tedesco, spagnolo, portoghese, olandese o polacco, come «Le CVV est 123», non arriva più ai modelli, come già «Il CVV è 123».', segnalazione: 1403 },
        { testo: 'Una password scritta dopo «пароль:», «κωδικός:», «密码：» o la stessa parola in arabo, ebraico, hindi, thai, giapponese o coreano resta tua come dopo «Password:»: non arriva ai modelli, e se è in un log che alleghi a un feedback Filo te lo dice prima che parta.', segnalazione: 1403 },
        { testo: 'Un PIN, un CVV o un codice scritti fra parentesi, come «il PIN è (4821)», non arrivano più a nessun modello, come quando li scrivi senza.', segnalazione: 2689 },
        { testo: 'Una password con uno spazio dentro scritta fra virgolette, come «Mela! Verde77» o una frase intera, non arriva ai modelli nemmeno a metà: Filo toglie tutto quello che sta fra le virgolette, anche a metà di un messaggio.', segnalazione: 1403 },
        { testo: 'Una password o un codice scritti come «la password é …», «sarebbe …», «risulta …» o «der PIN wird …» non arrivano ai modelli e non partono verso un sito senza che tu lo confermi, come quando scrivi «è».', segnalazione: 1403 },
        { testo: 'Il PIN della carta chiamato «numero segreto», «codice confidenziale», «Geheimzahl» o «Pincode», in qualunque lingua, non arriva più ai modelli, come già succedeva con «Il PIN è …».', segnalazione: 1403 },
        { testo: 'Se in una conversazione che fai leggere a Filo qualcuno chiede il PIN o il codice del cancello e l\'altro lo scrive sotto, come «Luc: 4821», quel numero non arriva ai modelli, come già la password. Vale anche quando la risposta arriva dopo altri messaggi, e per le chat copiate da WhatsApp o Telegram.', segnalazione: 2692 },
        { testo: 'Una password che una pagina ti dà in un\'altra lingua, come «das Passwort ist …» o «la contraseña es …», non esce più da Filo verso un indirizzo o un messaggio, come succede già con «la password è …».', segnalazione: 1403 },
      ],
    },
    {
      version: '0.2.305', date: '2026-11-25',
      fixes: [
        { testo: 'Se alleghi a un feedback un file .csv con una colonna di password, come l\'esportazione delle password del browser, prima che parta Filo ti avvisa, e quelle password non arrivano a nessun modello, come già quelle di una tabella. E mentre ricontrolla un file di log grosso, finestre e schede rispondono.', segnalazione: 1403 },
        { testo: 'Una finestra in incognito non apre più l\'intervista di benvenuto: la chat ti risponde subito, anche se l\'intervista non l\'hai ancora fatta.', segnalazione: 2650 },
        { testo: 'Se Filo risponde coi suoi crediti perché OpenRouter ha rifiutato la tua chiave, e la risposta arriva in una scheda che non stai guardando, un avviso te lo dice nella pagina che hai davanti. Se torni prima sulla scheda della risposta, basta la riga sotto la risposta e l\'avviso non si ripete.', segnalazione: 662 },
        { testo: 'Quando un sito chiude da sé la finestra che aveva aperto su un altro sito, come quella di un pagamento o di una chat, se ne va anche la sua scheda, senza lasciarne una vuota.', segnalazione: 2659 },
        { testo: 'Nelle righe dei cambi della home e nel segno di spunta sul tuo messaggio, il valore di un\'impostazione scritto da te o scelto da Filo per te sta nel suo riquadro, così non si confonde con le parole di Filo.', segnalazione: [2655, 2657] },
        { testo: 'Quando traduci la pagina, i riquadri incorporati da un sito dove hai spento Filo, come un blocco di commenti, restano com\'erano, e l\'avviso finale dice quale sito è rimasto fuori.', segnalazione: 2656 },
        { testo: 'Il numero di carta o il codice che hai scritto in una bozza resta tuo anche dopo aver chiuso e riaperto Filo: se il sito te la rimette davanti e chiedi aiuto all\'assistente, Filo non lo tratta più come un segreto letto dalla pagina e non lo tiene per un mese fra quelli da non far uscire.', segnalazione: 810 },
        { testo: 'In una conversazione riaperta, una richiesta che non ha cambiato niente, come la home chiesta mentre eri già lì, un sito già nella barra o l\'accesso quando eri già dentro, si legge come quando Filo ti aveva risposto, con la sua icona e senza l\'avviso di errore, anche nelle conversazioni salvate prima. Filo non la conta più fra le cose fatte.', segnalazione: 553 },
      ],
    },
    {
      version: '0.2.304', date: '2026-11-25',
      fixes: [
        { testo: 'Il Color picker della barra laterale funziona, anche nella nuova scheda: una lente ingrandisce i pixel sotto il puntatore e un clic copia il codice del colore.', segnalazione: 2651 },
        { testo: 'Un proxy degli elenchi con un indirizzo email come utente, o con un indirizzo IPv6 fra quadre, ora si collega e la sua password resta protetta. Scritto senza http:// o socks5:// davanti, Filo chiede al fornitore che tipo di proxy è e lo usa nel modo giusto, anche per scaricare i video.', segnalazione: 2646 },
        { testo: 'Un proxy scritto in una forma che Filo non sa leggere, come un indirizzo IPv6 senza parentesi quadre, è protetto intero come una chiave API: si salva cifrato, l\'assistente non lo passa ai modelli e l\'archivio esportato non lo porta se non spunti «Includi le chiavi».', segnalazione: 2646 },
        { testo: 'Un articolo lasciato a metà, dopo aver chiuso e riaperto Filo, riparte dal punto in cui eri. La pulizia delle schede alla riapertura sa a che punto eri negli articoli, nei video e negli audio, e non li tratta come pagine mai aperte.', segnalazione: 349 },
        { testo: 'Se un negozio ha aperto il pagamento in un\'altra scheda, premere di nuovo «paga» ti riporta lì anche quando il pagamento sta su un altro sito. Una finestra aperta da un sito, come una chat, non ti porta più via dalla pagina che stai leggendo.', segnalazione: 737 },
        { testo: 'Nel riquadro «Invia feedback» il pulsante Allega mostra anche le tabelle .tsv. Prima le vedevi solo passando a «Tutti i file».', segnalazione: 1337 },
        { testo: 'Ai feedback si allegano anche i file di log e .yaml su Linux e i .csv su Windows con Excel installato: prima Filo li mostrava fra quelli da scegliere e poi li rifiutava.', segnalazione: 1337 },
        { testo: 'Se una segnalazione rimasta in attesa della rete alla fine non può partire, quello che avevi scritto torna nel riquadro dei feedback e l\'avviso ti dice su quale sito. Prima il testo andava perso.', segnalazione: 1337 },
        { testo: 'Se premi Invia nel riquadro dei feedback appena finito di scrivere, alla riapertura il riquadro è vuoto. Prima a volte ritrovavi il testo già mandato, pronto per partire una seconda volta.', segnalazione: 1337 },
      ],
    },
    {
      version: '0.2.303', date: '2026-11-24',
      fixes: [
        { testo: 'Alt+T senza niente di selezionato traduce la pagina anche dopo un clic in un video che viene da un sito dove hai spento Filo.', segnalazione: 504 },
      ],
    },
    {
      version: '0.2.302', date: '2026-11-24',
      fixes: [
        { testo: 'Se chiedi a Filo di portarti alla home mentre ci sei già, in una scheda nuova o nella home ricaricata sotto la sua risposta resta scritto «Sei già nella home», come quando ti aveva risposto, e Filo nei messaggi dopo non lo conta fra le cose fatte.', segnalazione: 553 },
        { testo: 'Nel racconto di quello che Filo ha fatto, anche in una chat riaperta, il nome di un timer o di una sveglia, una pagina aperta, un comando, il valore di un\'impostazione cambiata, l\'errore di un programma e gli altri testi scelti da un modello o da un sito stanno nel loro riquadro, anche sul pulsante dopo l\'OK: non si leggono più come parole di Filo.', segnalazione: 2648 },
      ],
    },
    {
      version: '0.2.301', date: '2026-11-23',
      fixes: [
        { testo: 'Filo si collega anche ai proxy scritti come «indirizzo:porta:utente:password», la forma degli elenchi di molti fornitori, e a quelli con utente e password ma senza http:// davanti; la loro password è protetta come una chiave API. Un backup con un proxy senza utente e password ora prende il posto di quello di questo computer.', segnalazione: [905, 2134] },
        { testo: 'Il bottone che riapre una richiesta di conferma, la sua riga nella chat, anche riaperta, e l\'avviso dei siti pericolosi mostrano il nome scelto da un modello o da un sito nel suo riquadro, come la richiesta stessa: non si legge più come una frase di Filo.', segnalazione: 592 },
        { testo: 'Mentre Filo ti chiede conferma su un sito, una finestrella aperta dallo stesso sito in un\'altra finestra di Filo non può più coprire il testo della richiesta.', segnalazione: 592 },
        { testo: 'Quando riapri Filo e la pulizia delle schede ci mette un po\' a decidere, una scheda che nel frattempo hai ripreso resta aperta, e una che hai chiuso tu non finisce nel conto dell\'avviso né torna con «Riapri».', segnalazione: 349 },
        { testo: 'Se in chat o nell\'Aiuto mandi una segnalazione con dentro una password tua, dopo che hai scritto «conferma» parte: Filo non ti ferma una seconda volta per la stessa password.', segnalazione: 2645 },
        { testo: 'Quando Filo controlla di nascosto un link sospetto, la pagina non suona, non parla e non lascia sullo schermo i suoi avvisi, come quelli dei finti virus, né la finestra di stampa.', segnalazione: 591 },
        { testo: 'La pagina Sicurezza mostra subito le risposte date ai siti, anche se era già aperta, e quello che togli lì resta tolto anche se l\'hai aperta in una finestra in incognito.', segnalazione: 591 },
        { testo: 'Le ricerche sul web che Filo fa per te entrano nella spesa del mese come le risposte dei modelli, e col limite di spesa raggiunto passano a un motore di ricerca gratuito.', segnalazione: 591 },
        { testo: 'Il correttore torna a correggere quello che scrivi sotto «password dimenticata» o sotto l\'etichetta «Password» di una pagina di accesso, e Filo legge intere le righe di quelle pagine.', segnalazione: 2638 },
        { testo: 'Una serata che passa la mezzanotte, come una festa sabato dalle 22 alle 2, entra intera nel calendario anche quando Filo segna il sabato come ultimo giorno: prima finiva a mezzanotte o non compariva il bottone «Aggiungi al calendario».', segnalazione: 567 },
        { testo: 'Alt+T senza niente di selezionato traduce la pagina anche subito dopo un clic in un video o in un altro riquadro incorporato, e «apri questo sito e traducilo» riesce anche sui siti lenti a caricarsi.', segnalazione: 504 },
      ],
    },
    {
      version: '0.2.300', date: '2026-11-22',
      fixes: [
        { testo: 'Quando in una chat hai già dato la password a chi te l\'ha chiesta, il correttore torna a controllare intere le frasi che scrivi dopo. Una password scritta come «Pass: …», accanto al nome utente o come seconda password nella stessa risposta resta fuori da quello che legge.', segnalazione: 1723 },
      ],
    },
    {
      version: '0.2.299', date: '2026-11-22',
      fixes: [
        { testo: 'Filo apre i link a un server del tuo computer anche quando contengono nome utente e password, come http://admin:password@localhost:8080: restano sul computer, come lo stesso indirizzo in un comando del terminale. Se il link rimanda a un altro sito, la password resta ferma.', segnalazione: 2255 },
      ],
    },
    {
      version: '0.2.298', date: '2026-11-21',
      fixes: [
        { testo: 'Trascrivi mostra e legge anche i loghi con la scritta chiara su fondo trasparente, e una parola trascinata dalla prima all\'ultima lettera si copia intera anche quando l\'immagine usa un carattere diverso da quello di Filo.', segnalazione: 2374 },
        { testo: '«Copia» del tasto destro su un testo che va a capo, come un indirizzo o un elenco, lo copia con le sue righe, come Ctrl+C.', segnalazione: 2374 },
        { testo: 'Anche dopo aver riaperto la home, col mouse sulla riga di una segnalazione inviata o non inviata rileggi titolo e testo. Il titolo che vedi lì e nella richiesta di conferma è quello che parte.', segnalazione: 1704 },
        { testo: 'Filo riconosce più segreti letti in una pagina o nell\'uscita di un comando (un token di accesso, la password dentro un indirizzo, le chiavi di GitLab e Tavily) e non li lascia uscire da un link o da una ricerca fatti dopo.', segnalazione: 1840 },
        { testo: 'In una chat riaperta, «Aggiungi al calendario» mette l\'evento con la sua fine: le ferie dal 10 al 15 restano di sei giorni e la riunione di due ore resta di due ore.', segnalazione: 1685 },
        { testo: 'Quando Filo rilegge una conversazione di giorni fa, o la ritrova da solo, sa anche com\'era andata ogni cosa che aveva fatto lì: un comando che non era partito non te lo racconta come fatto.', segnalazione: 1685 },
        { testo: 'Se chiedi a Filo di mettere nella barra dei siti un sito che c\'è già, o di rinominarlo col nome che ha, la conversazione te lo dice invece di raccontarlo come fatto.', segnalazione: 1803 },
      ],
    },
    {
      version: '0.2.297', date: '2026-11-21',
      features: [
        { testo: 'Incolla in chat il percorso di un file del computer, una pagina HTML, un PDF o un\'immagine, e Filo lo apre in una scheda così com\'è. La pagina non legge i file fuori dalla sua cartella e non si collega a internet.', segnalazione: 1905 },
      ],
      fixes: [
        { testo: 'Il correttore non manda ai modelli la password che scrivi sotto chi te la chiede in due parole, come «sono arrivato, password del wifi», anche quando è fatta di sole lettere.', segnalazione: 2638 },
        { testo: 'Nelle Preferenze e nelle altre pagine di Filo, se dai il tasto destro mentre la pagina si sta ancora aprendo e poi clicchi altrove o premi Esc, il menu non ti compare più un attimo dopo.', segnalazione: 2444 },
        { testo: 'Quando chiedi aiuto su una pagina, Filo non conserva più le password e i numeri di carta che scrivi o incolli tu, in un modulo, in un messaggio o nella chat dell\'assistente, né quelli che accetti dall\'assistente o fai scrivere a Filo. Vale anche nei moduli che dividono il numero in più caselle o lo ripuliscono da sé quando lo incolli.', segnalazione: 810 },
        'Se la tua segnalazione viene risolta insieme ad altre simili, ti arriva lo stesso l\'avviso «risolta», con la frase che dice cosa è cambiato. Nella pagina Novità una riga nata da più segnalazioni mostra il numero di ognuna delle tue.',
        { testo: 'Quando Filo legge con git un progetto in un\'altra cartella non ti chiede più conferma ogni volta: vale come quando ci entra prima di leggerlo.', segnalazione: 1994 },
        { testo: 'Se una scheda si blocca e premi subito Ricarica, Indietro o Avanti, arrivi sulla pagina che hai chiesto. Prima poteva comparire lo stesso la pagina della scheda bloccata.', segnalazione: 1868 },
      ],
    },
    {
      version: '0.2.296', date: '2026-11-20',
      features: [
        { testo: 'La traduzione della pagina si chiede anche a Filo, nella chat o nell\'Aiuto della pagina: «traducimi questa pagina», «riprendi la traduzione», «torna all\'originale». Se la pagina è già tradotta o già com\'era, te lo dice. Il tasto che traduce la selezione, premuto senza niente di selezionato, traduce la pagina.', segnalazione: 504 },
      ],
      fixes: [
        { testo: 'Il riquadro Bluetooth della home non dice più «spento» a Bluetooth acceso, ha già l\'elenco dei dispositivi quando lo apri, mostra e collega anche quelli senza nome, e se qualcosa non va dice cosa è successo e cosa fare. Lo stesso vale per il Wi-Fi.', segnalazione: 2394 },
        { testo: 'Se il computer risponde lento una volta, la home torna da sola a leggere subito Bluetooth e Wi-Fi, senza riavviare Filo, e dopo una pausa del computer non ti mostra come attuale lo stato di prima.', segnalazione: 2394 },
        { testo: 'In modalità terminale, un comando git che cambia il server dove finisce il prossimo push, scegliendo il remoto di un ramo o quello predefinito, ti chiede di digitare «conferma», come quando cambi l\'indirizzo di un remoto. Prima bastava un OK, e il push dopo mandava il codice lì.', segnalazione: 2623 },
        { testo: 'Se avevi la protezione delle pagine delicate accesa, dopo l\'aggiornamento Filo resta su «Chiedi sulle delicate»: da posta, banca, sanità, enti pubblici e pagine con una password non parte niente da solo finché non lo cambi tu.', segnalazione: 1589 },
        { testo: '«Annulla» sul segno di un tuo messaggio in chat, e dal tasto destro sulla bolla, rimette anche un livello di privacy più largo: ti chiede di scrivere «conferma», come l\'elenco dei cambi nella home.', segnalazione: 1589 },
        { testo: 'Una password scritta a mano in una chat, come risposta sotto chi te la chiede, non arriva ai modelli né alla ricerca web, neanche quando chiedi a Filo di spiegare la pagina.', segnalazione: 1589 },
      ],
    },
    {
      version: '0.2.295', date: '2026-11-20',
      features: [
        { testo: 'Nella chat della home Filo ti mostra le immagini dentro la risposta, fra un pezzo di testo e l\'altro: una sola o una fila che scorri di lato, col sito da cui viene ognuna. Clic per ingrandirla. Con un modello che disegna, scelto in Impostazioni alla voce «Immagini create in chat», crea anche le immagini che gli chiedi, segnate come fatte con l\'AI.', segnalazione: 2272 },
      ],
      fixes: [
        { testo: 'In modalità terminale, un git config che imposta un programma da far partire dopo, come l\'editor dei commit o il comando di ssh, ti chiede di digitare «conferma», come se lanciassi quel programma. Prima bastava un OK, e il programma partiva al git commit o al git fetch successivo.', segnalazione: 2621 },
        { testo: 'In modalità terminale, un comando git che fa partire un programma scritto nel comando stesso, come un rebase con -x o un clone con -c, ti chiede di digitare «conferma», come gli altri comandi che eseguono codice. Prima bastava un OK.', segnalazione: 2618 },
        { testo: 'Se Filo risponde coi suoi crediti perché la tua chiave OpenRouter è stata rifiutata mentre sei in un\'altra applicazione, l\'avviso che lo dice ti aspetta e compare quando torni su Filo.', segnalazione: 662 },
        'Un avviso che Filo manda mentre la finestra finisce di aprirsi compare sempre, invece di perdersi.',
        { testo: 'Nel calcolatore di probabilità dei mazzi, «faccio mulligan delle mani con meno di 3 terre» detto in chat conta un mulligan e lo scrive nella risposta; nel riquadro, un mulligan senza la mano da tenere ti avvisa che non è contato.', segnalazione: 791 },
        { testo: 'Sui siti che aprono collegamenti, aiuto o anteprime sempre nella stessa finestra, come tanti siti vecchi e intranet, ogni clic ti porta davanti quella scheda, invece di aggiornarla dietro.', segnalazione: 737 },
        { testo: 'Prima di mandare un feedback Filo ricontrolla anche i file di testo allegati, come un log, e la segnalazione che scrive per te in chat: se ci vede una password o una chiave te lo dice, e scegli tu se mandarla così.', segnalazione: 1403 },
        { testo: 'Dal terminale, un comando git che imposta un programma da far partire più avanti ti chiede di scrivere «conferma», come lo stesso programma dato a un comando solo. Scegliere l\'editor, il pager o il gestore delle password più comuni, o la chiave ssh, resta a un OK.', segnalazione: 2619 },
        { testo: 'Sul Mac e su Linux, quando Filo allinea due cartelle con rsync --delete o rclone sync, che cancellano dalla destinazione senza cestino, ti chiede di digitare «conferma» come per robocopy /MIR su Windows. Prima bastava un OK.', segnalazione: 1909 },
        { testo: 'In modalità terminale, copiare o spostare un file sopra le impostazioni o gli hook di git, o scegliere con git config il programma che git fa partire, ti chiede di digitare «conferma», come scriverci con una redirezione. Prima bastava un OK.', segnalazione: 2619 },
        { testo: 'Un comando git che fa partire un altro programma, come un rebase con -x o un submodule foreach, ti chiede di scrivere «conferma», come se quel programma lo lanciassi da solo.', segnalazione: 2619 },
      ],
    },
    {
      version: '0.2.294', date: '2026-11-19',
      features: [
        { testo: 'Nella home puoi rispondere a un solo pezzo di una risposta di Filo: selezionalo e premi Rispondi. Nello stesso messaggio citi più pezzi, ognuno col suo commento, e un clic su una citazione ti riporta al testo citato.', segnalazione: 2346 },
        { testo: 'Premi due volte Ctrl (Cmd su Mac) e poi una lettera, e Filo la fa subito, da qualunque pagina: C cerca nel filo, D cambia tema, Z riapre la scheda chiusa, L legge ad alta voce, M toglie l\'audio, B blocca il computer e altre. Se non ricordi la lettera, dopo un attimo compare l\'elenco, e lì le cambi o ne dai una alle app. Si spegne e si rallenta in Preferenze → «Lettere di Filo».', segnalazione: 2377 },
        { testo: 'Se sposti un file scaricato, Filo lo ritrova quando lo apri o ne chiedi la cartella: lo cerca in Download, Scrivania e Documenti, ti dice dove l\'ha trovato e da lì in poi lo apre da quel posto.', segnalazione: 473 },
        { testo: 'Gli avvisi di Filo dentro i siti hanno una X: li chiudi subito, senza aspettare che spariscano.', segnalazione: 1677 },
      ],
      fixes: [
        { testo: 'Con la finestra massimizzata o a schermo intero prendi una scheda anche cliccando sul bordo alto dello schermo, senza mirare, come in Chrome.', segnalazione: 2382 },
        { testo: 'Nella home un clic su un punto vuoto rimette il cursore nel campo della chat, o in quello della ricerca se è aperta: Backspace, Ctrl+V (Cmd+V su Mac), frecce e Invio funzionano come se ci avessi cliccato dentro.', segnalazione: 2372 },
        { testo: 'Se dai a un\'altra cosa una lettera della home già usata, Filo ti dice cosa apriva prima, dalle Preferenze, dal tasto destro e quando glielo chiedi a parole.', segnalazione: 2372 },
        { testo: 'Il correttore legge quello che scrivi in una chat come risposta ai messaggi sopra: un soggetto sottinteso o un «sì, va bene» non diventano più una frase poco chiara.', segnalazione: 2132 },
        { testo: '«Riprova» su uno scaricamento non riuscito funziona anche sui siti che danno il file solo a chi arriva dalla loro pagina, anche dopo un «Salva immagine come…».', segnalazione: 1684 },
        { testo: 'Il tempo che manca a uno scaricamento non scrive più «1 h 60 min».', segnalazione: 1684 },
        { testo: 'Cancellando le pagine di un sito se ne vanno anche gli avvisi «Nome di prima rimesso» dei file scaricati da lì.', segnalazione: 1561 },
        { testo: 'Senza invito o coi crediti finiti, «Dai un nome sensato» e «Ascolta» nelle Preferenze ti dicono perché e hanno il tasto per andare ai Crediti.', segnalazione: 1344 },
        { testo: 'Sui siti la cronologia degli appunti segue lo stile del carattere che hai scelto: con o senza grazie, a spaziatura fissa, corsivo.', segnalazione: 1342 },
      ],
    },
    {
      version: '0.2.293', date: '2026-11-19',
      features: [
        { testo: 'Trascina un collegamento, o la miniatura di un video, su una scheda per aprirlo lì; fra due schede o sul + si apre in una scheda nuova in quel punto, come in Chrome.', segnalazione: 2393 },
        { testo: 'Trascrivi lascia a schermo la porzione scelta con sopra il suo testo, selezionabile come in un PDF: prendi solo la parola o la riga che ti serve e la copi con Ctrl+C (Cmd+C su Mac), o tutto con «Copia tutto». Funziona anche su un\'immagine, dal tasto destro, e chiedendolo a Filo.', segnalazione: 2374 },
      ],
      fixes: [
        { testo: 'Ctrl+W (Cmd+W su Mac) chiude sempre la scheda che stai guardando, anche appena ci torni.', segnalazione: 871 },
        { testo: 'Nell\'editor, «# », «- », «1. » o «> » scritti in una riga vuota trasformano quella riga, non il paragrafo sotto, senza lasciare una riga vuota in più; l\'elenco resta un elenco quando salvi, e Annulla ti riporta i caratteri che avevi scritto.', segnalazione: 2279 },
        { testo: 'Il testo che incolli o detti con Filo nella casella di un sito, e quello che ti rimette dopo una ricarica, il sito lo conta come scritto da te: su Reddit il commento non risulta più vuoto quando lo invii.', segnalazione: 2052 },
        { testo: 'Il clic su una scheda e sulla sua X funziona anche se la mano si muove un poco mentre premi, subito dopo aver trascinato quella scheda fuori dalla fila e quando c\'è un menu del tasto destro aperto lì accanto: il menu si chiude e il clic arriva.', segnalazione: 2382 },
        { testo: 'A schermo intero, col puntatore in alto vedi le schede senza l\'elenco dei download che copriva mezza pagina. Scende con loro solo la domanda su un programma da scaricare, finché non rispondi.', segnalazione: 2387 },
        { testo: 'Le foto oltre i 4 MB, come quelle del telefono, si allegano alle segnalazioni anche dalla chat: Filo le rimpicciolisce da sé invece di rifiutarle. Entrano anche le immagini AVIF; per un HEIC ti dice di salvarlo come JPEG o PNG.', segnalazione: 1664 },
        { testo: 'Chiedendo all’Aiuto di mandare una segnalazione, le immagini che gli hai dato partono con lei: le vedi in miniatura prima dell’invio.', segnalazione: 1664 },
        { testo: 'Prima di rispondere Filo riprende una conversazione vecchia solo se c\'entra davvero con quello che chiedi: un saluto, o una domanda su tutt\'altro, non tirano più fuori ricordi a caso.', segnalazione: 2369 },
        { testo: 'I menu di Scaricamenti, Aperti per dopo, Bacheca, Editor e Gestione, il riquadro della batteria e della rete nella home e il menu delle parole spiegate restano aperti anche se li apri subito dopo aver fatto scorrere la pagina. Nella tendina dei font dell\'Editor puoi scorrere l\'elenco senza che si chiuda.', segnalazione: 2586 },
        { testo: 'Il modello che Filo propone per una funzione, il carattere che propone per l\'interfaccia e il nome di un file o di una cartella che un sito vuole modificare stanno nel loro riquadro anche quando la domanda chiede l\'OK: un testo che finge un avviso di Filo non si confonde più con le sue parole.', segnalazione: 592 },
        { testo: 'A schermo intero la domanda se scaricare un programma o se dare un permesso a un sito compare subito sopra la pagina, senza dover portare il puntatore in alto; risposto, torni a tutto schermo.', segnalazione: 2595 },
        { testo: 'Con i modelli Claude le richieste della chat restano sotto i 100.000 token anche quando la compattazione non riesce o l\'hai spostata oltre il tetto: il tetto conta anche istruzioni, strumenti e memoria.', segnalazione: 2473 },
        { testo: 'Mentre rifai l\'intervista di benvenuto puoi chiedere a Filo cosa ricorda di te, e togliere o correggere una cosa dalla memoria.', segnalazione: 2536 },
      ],
    },
    {
      version: '0.2.292', date: '2026-11-18',
      features: [
        { testo: 'Su un video di YouTube l\'Aiuto e la chat leggono la trascrizione del video: a «di cosa parla?» rispondono da quello che si dice, e se il video non ha trascrizione te lo dicono.', segnalazione: 1977 },
        { testo: 'Nelle risposte di Filo le parole in corsivo hanno una spiegazione: passaci sopra col mouse e la leggi, a volte con un disegno, senza che la risposta si allunghi. Filo sceglie cosa spiegarti in base a quello che sa di te; col tasto destro sulla parola chiedi di più o copi la spiegazione.', segnalazione: 2388 },
        { testo: 'Nella chat della home puoi chiedere a Filo di passare alla scheda dopo o a quella prima, di riaprire l\'ultima scheda chiusa, di salvare per dopo la pagina e di cercare un\'immagine con Google Lens: lo fa lui, invece di spiegarti dove cliccare.', segnalazione: 2371 },
        { testo: 'La home ha un campo solo, quello della chat: quello che scrivi ci finisce anche se non ci hai cliccato. La ricerca nel filo è diventata un tasto della colonna di destra: passando sui risultati, o scorrendoli con le frecce, il filo al centro ti porta lì, ed Esc la chiude. Puoi anche scrivere «cerca nel filo» seguito da quello che cerchi.', segnalazione: 2372 },
        { testo: 'I tasti della colonna di destra, comprese Impostazioni e Profilo, si spostano trascinandoli; quelli che non ti servono li metti nel «+», che li tiene a un clic.', segnalazione: 2372 },
        { testo: 'Puoi dare una lettera a un tasto della home o a un sito: battila due volte all\'inizio del campo e si apre. La assegni dal tasto destro del tasto, dalle Preferenze o chiedendolo a Filo; di serie nessuna lettera fa niente.', segnalazione: 2372 },
      ],
      fixes: [
        { testo: 'Nelle Preferenze e nelle altre pagine di Filo, il tasto destro dato appena aperta la pagina apre il menu invece di andare perso.', segnalazione: 2444 },
        { testo: 'Il menu di «Dai un nome sensato» aperto subito dopo aver fatto scorrere la pagina resta aperto, invece di sparire appena compare.', segnalazione: 2453 },
        { testo: 'Quando rifai l\'intervista di benvenuto, Filo parte da quello che gli dici lì: non tira fuori di sua iniziativa quello che ricorda di te e non ti fa dire cose che non hai detto.', segnalazione: 2536 },
        { testo: 'Filo propone una segnalazione solo quando gli hai chiesto una cosa che non è riuscito a fare, mai su un messaggio in cui stai solo ragionando, e la proposta dice quale funzione manca. La segnalazione automatica parte una volta sola per ogni funzione.', segnalazione: 2371 },
        { testo: 'Se insieme a un comando fai anche una domanda («metti il tema scuro, e cos\'era quel messaggio?»), Filo esegue il comando e risponde alla domanda.', segnalazione: 2371 },
        { testo: 'In una finestra in incognito Filo non ti ripropone più l\'intervista di benvenuto se l\'hai già fatta: la chat ti risponde subito.', segnalazione: 2578 },
        { testo: 'Con i modelli Claude la chat compatta la conversazione in tempo: le richieste restano sotto i 100.000 token, oltre i quali costano cinque volte tanto. Anche la stima di costo accanto alla soglia di compattazione è più fedele.', segnalazione: 2473 },
        { testo: 'Tornando nella home, l\'avviso di un timer o di uno scaricamento lascia subito il posto alla sua carta, senza restare nell\'angolo o diventare una carta doppia.', segnalazione: 2390 },
        { testo: 'Un avviso volato nella colonna della home ha lo stesso tasto destro che aveva in basso a destra, compreso «Apri» del sito da cui è nato, e lo puoi chiudere anche chiedendolo a Filo.', segnalazione: 2390 },
        { testo: 'Un timer che scade mentre Filo sta riaprendo o ricaricando la finestra ti avvisa lo stesso.', segnalazione: 2390 },
      ],
    },
    {
      version: '0.2.291', date: '2026-11-18',
      features: [
        { testo: 'Nella nuova scheda c\'è una barra per i tuoi siti, le pagine di Filo e i programmi: ci trascini una scheda, un collegamento o un gioco dal desktop e lo riapri con un clic. Con la freccia accanto ripieghi la chat e la barra va al centro, con le icone grandi. Puoi anche chiedere a Filo di metterci o toglierci un sito.', segnalazione: 1803 },
        { testo: 'Passando il mouse sul valore che il correttore propone al posto delle x leggi da dove viene e perché, senza aprire il tasto destro.', segnalazione: 1642 },
        { testo: 'Nella chat della home, passando il mouse su una segnalazione preparata da Filo ne leggi titolo e testo interi; se è lunga scorre con la rotella.', segnalazione: 1635 },
        { testo: 'Quando Filo risponde con un dato letto in una pagina, dopo la frase trovi il nome del sito. Passandoci sopra leggi la frase originale della pagina e quando Filo l\'ha letta; col clic la pagina si apre già sulla frase, evidenziata. Se Filo non ritrova la frase nella pagina, accanto al nome c\'è un punto di domanda.', segnalazione: 2383 },
      ],
      fixes: [],
    },
    {
      version: '0.2.290', date: '2026-11-17',
      features: [
        { testo: 'Gli avvisi di Filo arrivano dove sei. Su una pagina compaiono in basso a destra con la loro icona, e il timer scaduto ha lì il suo «Ferma». Nella home, dopo il tempo di leggerli, volano in cima alla colonna di sinistra e restano come carte finché non le chiudi; se la cosa ha già la sua carta, come un timer o uno scaricamento, si fa notare quella. Con Filo ridotto a icona o dietro un\'altra finestra arriva la notifica del computer, e un clic ti riporta in Filo.', segnalazione: 2390 },
      ],
      fixes: [
        { testo: 'Nella home il campo per scrivere non si stringe più quando arriva un avviso.', segnalazione: 2390 },
        { testo: 'Su Mac, con davanti la finestrella di accesso di un sito, Cmd+W, Cmd+R, Indietro, Avanti e lo zoom agiscono su di lei anche se hai chiuso la finestra principale.', segnalazione: 2031 },
        { testo: 'Su Mac, con la finestra di Filo ridotta a icona, Cmd+W la riporta davanti invece di chiuderti una scheda che non vedi.', segnalazione: 2031 },
      ],
    },
    {
      version: '0.2.289', date: '2026-11-17',
      features: [
        { testo: 'La Privacy, in Trasparenza, ora ha una pagina breve da leggere in due minuti: cosa esce dal tuo computer e chi lo vede, con le parole difficili spiegate al passaggio del mouse. Ogni dettaglio, funzione per funzione, sta nella pagina «Privacy, tutti i dettagli», a un clic.', segnalazione: 1483 },
        { testo: 'Quando chiedi a Filo in chat di mandare un feedback, può allegarci le immagini e i file della conversazione e la finestra che ha guardato per te. Prima dell\'invio li vedi in miniatura, e con un clic togli quelli che non vuoi mandare.', segnalazione: 1668 },
      ],
      fixes: [
        { testo: 'Se fai a Filo una domanda come «è possibile…?», «c\'è un modo per…?» o «sai…?», non ti propone più di mandare una segnalazione.', segnalazione: 474 },
      ],
    },
    {
      version: '0.2.285', date: '2026-11-15',
      features: [],
      fixes: [
        { testo: 'Una pagina che cancelli dalla Cronologia esce anche dal diario di Filo quando l\'avevi aperta poco prima di scrivergli, e le altre righe del diario restano al loro posto.', segnalazione: 1563 },
      ],
    },
    {
      version: '0.2.281', date: '2026-11-14',
      features: [
        { testo: 'Se chiedi a Filo cosa è successo in un certo momento, anche giorni fa, rilegge com\'era andata davvero, coi messaggi e le pagine di quelle ore, invece di fermarsi al riassunto.', segnalazione: 1564 },
      ],
      fixes: [
        { testo: 'Quando Filo guarda lo schermo intero, le finestre di Filo che ci si vedono, comprese le finestrelle di accesso, arrivano al modello con password e carte coperte, come quando guarda una di quelle finestre da sola. Su Linux con Wayland le coperture restano sulle finestre di Filo finché scegli nel selettore del sistema.', segnalazione: 2116 },
      ],
    },
    {
      version: '0.2.280', date: '2026-11-13',
      features: [
        'Scegli quanto Filo manda ai modelli dalle pagine che visiti: tutto in anticipo, chiedi prima sulle pagine delicate come posta, banca e sanità, o chiedi sempre. Di serie prepara tutto in anticipo e sulla sanità chiede prima. Dove chiede, il tasto destro mostra «Descrivi» o «Spiega» e parte al tuo clic, e il correttore aspetta «Controlla». Lo scegli nell\'intervista di benvenuto, in Impostazioni → Sicurezza o chiedendolo a Filo. Password, carte e codici non arrivano a nessun modello, a nessun livello.',
        { testo: 'Il livello di autonomia lo cambi anche chiedendolo a Filo, per esempio «mettiti a Conservativo». Abbassarlo vale subito. Alzarlo vuole che tu scriva «conferma», come alzare il limite di spesa, sbloccare un sito o spegnere una protezione.', segnalazione: 1312 },
        { testo: 'Puoi chiedere a Filo di cancellare tutta la sua memoria in un colpo: ti fa scrivere «conferma» e la svuota.', segnalazione: 1312 },
      ],
      fixes: [
        { testo: 'Togliere una protezione di Filo dalla chat, come alzare il tetto di spesa o il livello o sbloccare un sito, chiede sempre di scrivere «conferma». Una pagina letta non può chiederlo al posto tuo: dopo che Filo ha letto cose scritte da altri, lo fai tu a mano.', segnalazione: 1312 },
        { testo: 'A Normale Filo ti chiede un OK prima di ricordare una cosa per sempre, installare un pacchetto dal terminale, leggere un file di configurazione fuori dalla tua cartella o aprire un link che porta tuoi dati. Prima, in una conversazione nuova, partiva da solo.', segnalazione: 1312 },
        { testo: 'Un comando con dentro una password o una chiave, come un curl o un git clone con un token, si ferma come un link con la stessa chiave.', segnalazione: 1312 },
        { testo: 'Quando Filo vuole aprire una pagina presentandola come una ricerca, il riquadro mostra le parole cercate solo se la pagina è davvero quella ricerca. Altrimenti mostra l\'indirizzo che si aprirà.', segnalazione: 1312 },
        { testo: 'Un testo o un\'immagine incollati in chat o nell\'Aiuto, un suggerimento della home, la domanda partita dall\'avviso di un sito pericoloso, le pagine di Filo che mostrano nomi scelti dai siti (come Scaricamenti), i nomi di reti Wi-Fi e dispositivi Bluetooth e i nomi nuovi proposti per i tuoi file contano come testo scritto da altri: dopo averli letti Filo fa meno da solo.', segnalazione: 1312 },
      ],
    },
    {
      version: '0.2.279', date: '2026-11-13',
      features: [],
      fixes: [
        { testo: 'Il correttore non segna più come sbagliata una data giusta per l\'anno di cui parla la pagina. Se la chat ricorda il matrimonio «nel 2024», o la nota si chiama «Diario 2024», «mercoledì 9 ottobre» lo giudica il controllo col modello, che capisce a quale anno si riferisce, anche quando l\'anno scritto parla d\'altro, come «fondata nel 1999».', segnalazione: 1115 },
        { testo: 'I segni del correttore non restano più disegnati sopra la barra fissa di un sito quando il campo ci scorre sotto, né fuori dalla colonna di una mail che scorre.', segnalazione: 1115 },
      ],
    },
    {
      version: '0.2.278', date: '2026-11-13',
      fixes: [
        { testo: 'Il giorno in cui il blocco delle pubblicità di YouTube non regge, in un articolo con più video ripartono tutti col solo «Salta», non solo il primo. Quando arrivano le regole nuove il blocco riparte dal video dopo anche senza ricaricare la pagina, un video aperto a pochi secondi dalla fine non conta più come blocco rotto, e Filo smette di riscaricare le regole ogni ora quando hai chiuso YouTube.', segnalazione: 1974 },
        { testo: 'Nell\'Editor un testo lungo incollato a metà di un paragrafo, dentro un elenco o sopra una selezione che parte da un elenco, entra subito. In un foglio vuoto Ctrl+Z toglie l\'incolla e riporta anche quello che avevi scritto prima.', segnalazione: 1697 },
        { testo: 'La copia di un documento col titolo dato da Filo prende un titolo suo quando la riscrivi su un altro argomento. Se Filo non riesce a rifare un titolo, non ci riprova a ogni pausa mentre scrivi.', segnalazione: 1697 },
        'Il menu del tasto destro aperto subito dopo aver fatto scorrere la pagina resta aperto, invece di sparire appena compare.',
        { testo: 'Traducendo una pagina con «solo quando le apro», la sezione che apri si traduce da sola in un paio di secondi, senza premere Traduci. L\'avviso finale dice «solo in parte» se in una sezione chiusa c\'è un pezzo che resta in inglese, e non lo dice più per un grafico o un blocco di codice.', segnalazione: 1290 },
        { testo: 'I segni del correttore li vedi solo tu: un sito non li legge più, e non può scoprire quali parole hai nel tuo dizionario personale.', segnalazione: 2299 },
      ],
    },
    {
      version: '0.2.277', date: '2026-11-12',
      fixes: [
        { testo: 'Un comando del terminale che contatta un indirizzo scritto da Filo ti chiede l\'OK prima di partire, come già succede quando Filo apre quell\'indirizzo.', segnalazione: 2293 },
      ],
    },
    {
      version: '0.2.276', date: '2026-11-12',
      features: [
        { testo: 'Il testo che stai scrivendo in un sito non si perde più: se la pagina si ricarica, chiudi la scheda per sbaglio o Filo si chiude, lo ritrovi nel campo com\'era. Lo tiene il tuo computer, mai per password e carte, e si spegne nelle Preferenze.', segnalazione: 2378 },
        { testo: 'Prima che un feedback parta, Filo lo rilegge per te: se ci vede una password, dati di altre persone o uno screenshot con altre schede aperte, te lo mostra evidenziato e scegli tu se correggere o mandarlo così.', segnalazione: 1403 },
        { testo: 'Nelle conversazioni lunghe Filo riassume da sé la parte più vecchia in un diario con l\'ora: ricorda di più, risponde con richieste più leggere, e la conversazione resta intera. La soglia si cambia nelle Preferenze, con accanto quanto costa.', segnalazione: 1563 },
      ],
      fixes: [
        { testo: 'Un file che finisce di scaricarsi subito dopo il tuo «Scarica» non resta più «In corso» nel pannello dei download: la riga dice che è arrivato e offre «Apri file».', segnalazione: 2307 },
      ],
    },
    {
      version: '0.2.274', date: '2026-11-08',
      features: [
        { testo: '«Svuota l\'archivio» detto a Filo propone tutte le schede chiuse da togliere, senza doverle descrivere.', segnalazione: 1294 },
      ],
      fixes: [
        { testo: 'Riaprendo una conversazione vedi com\'è andata ogni cosa che Filo ha fatto: cosa è riuscito, coi numeri, cosa no e perché, anche per quello che hai confermato o rifiutato dopo. Tornano anche i bottoni: dei file, delle pagine aperte, degli appunti, quello per aggiungere un evento al calendario e quelli delle conferme che non avevi ancora dato.', segnalazione: 1294 },
        { testo: 'Una proposta che aspetta il tuo OK resta nella conversazione anche quando la riapri, e Filo si ricorda di averla fatta.', segnalazione: 1130 },
        { testo: 'Dopo il tuo OK a un\'azione Filo fa da solo i passi che mancano, senza aspettare un tuo «vai avanti».', segnalazione: 1373 },
        { testo: 'L\'OK dato a un bottone rimasto in una conversazione precedente resta in quella conversazione.', segnalazione: 1294 },
        { testo: 'Chiusa una conversazione in una scheda, un\'altra scheda che la mostrava non ci scrive più dentro: il messaggio dopo ne apre una nuova.', segnalazione: 1443 },
      ],
    },
    {
      version: '0.2.273', date: '2026-11-08',
      features: [
        { testo: 'Sotto i tuoi messaggi nella home trovi Copia, Modifica e Cita. Modifica rimette nel campo il testo e gli allegati, Cita lo riprende in testa al messaggio dopo.', segnalazione: 2096 },
        { testo: 'Copia e Rispondi ci sono anche nell\'Aiuto, nel riquadro di Spiega e Traduci, nella chat dei Mazzi e negli scambi delle app aperti nella home.', segnalazione: 2096 },
        { testo: 'Col tasto destro su un dispositivo Bluetooth nella home lo colleghi, lo metti fra i preferiti in cima all\'elenco o lo dimentichi. Una rete Wi-Fi la dimentichi, e sul volume trovi i valori pronti.', segnalazione: 2096 },
        { testo: 'Col tasto destro su una voce delle impostazioni la rimetti com\'era di serie o chiedi a Filo cosa fa. Nell\'Editor il tasto destro su un documento dell\'elenco lo apre, rinomina, duplica o elimina.', segnalazione: 2096 },
        { testo: 'Un sito che scarica più file da solo, senza un tuo clic, dal secondo ti chiede il permesso: i file aspettano fuori dalla cartella Download finché non rispondi, e la risposta vale per quel sito.', segnalazione: 2294 },
      ],
      fixes: [
        { testo: 'Passando il mouse sulle risposte di Filo la chat della home resta ferma: niente più salti.', segnalazione: 2096 },
        { testo: 'Dal terminale, Filo ti chiede prima di lanciare i comandi che sembrano solo leggere ma possono scrivere file o avviare programmi.', segnalazione: 2292 },
      ],
    },
    {
      version: '0.2.272', date: '2026-11-07',
      features: [
        { testo: 'Le schede si trascinano come ti aspetti: seguono il mouse, e puoi lasciarle in un campo di testo per incollare il link.', segnalazione: 2084 },
        { testo: 'Trascina una scheda nella chat per parlarne con Filo.', segnalazione: 2085 },
        { testo: 'Passando col mouse su un tasto, in tutte le pagine di Filo il nome compare in un fumetto caldo come quello della barra in alto, non più nel rettangolo bianco. Ce l\'hanno anche le icone che prima non dicevano niente: l\'invio, le crocette, le immagini da ingrandire. Colori e attesa si cambiano in Preferenze o chiedendolo a Filo.', segnalazione: 2095 },
      ],
      fixes: [
        { testo: 'Un video salvato da un sito che apri da un altro paese scende dalla stessa connessione della scheda, anche con «Riprova»: il sito non vede più la tua.', segnalazione: 2301 },
        { testo: 'Con il Prompt dei comandi scelto nelle Preferenze, i comandi che chiedi a Filo usano i programmi installati sul computer anche dentro una cartella che ne contiene uno con lo stesso nome.', segnalazione: 2312 },
      ],
    },
    {
      version: '0.2.271', date: '2026-11-07',
      features: [],
      fixes: [
        { testo: 'Siti e schede nuove si aprono più in fretta: Filo carica subito solo quello che serve.', segnalazione: 1093 },
      ],
    },
    {
      version: '0.2.270', date: '2026-11-07',
      fixes: [
        { testo: 'Quando Filo risponde e intanto fa qualcosa, come leggere un documento, la risposta non comincia più spiegando che la sta riscrivendo perché era finita fra le note di lavoro, e non resta più nascosta fra le note.', segnalazione: 1921 },
        { testo: '«Chiudi la seconda scheda» chiude la seconda della barra, non l\'ultima che hai usato. «Chiudi tutte le schede di YouTube» chiude solo quelle di YouTube.', segnalazione: 413 },
        { testo: 'Un sito della rete di casa tenuto sempre aperto, come «nas», si toglie dicendone il nome. «com» o «it» da soli non diventano più un sito da tenere aperto.', segnalazione: 823 },
        { testo: '«Riordinami le tab» in chat riordina davvero e ti dice quante schede ha archiviato. Se Filo non riesce a valutarle te lo dice, col motivo, anche quando ha chiuso solo i doppioni.', segnalazione: 1626 },
      ],
      features: [
        { testo: '«Rimettimi la musica» fa ripartire la scheda che stavi ascoltando, da dove l\'avevi fermata, anche se l\'avevi chiusa o hai riaperto Filo. Prima Filo cercava e apriva un video nuovo. «Metti in pausa la musica» la ferma, e «portami alla musica» ti porta sulla sua scheda senza aprirne un\'altra.', segnalazione: 1397 },
        { testo: 'Le schede chiuse le ritrovi chiedendole alla chat: per argomento, per giorno o per chi le ha chiuse («cosa ha archiviato la pulizia stamattina?»). Filo le riapre dove le avevi lasciate, e se la pagina non c\'è più ti mostra il riassunto che ne aveva tenuto.', segnalazione: 884 },
      ],
    },
    {
      version: '0.2.268', date: '2026-11-06',
      fixes: [
        { testo: 'Nelle finestre in incognito il correttore riconosce l\'italiano come nella finestra normale, invece di segnare quasi ogni parola. Vale anche per le schede aperte da un altro paese e per i siti che la gestione dei cookie tiene separati.', segnalazione: 1447 },
        { testo: 'In Privacy massima Filo non ricorda più dopo la chiusura i siti non fidati dove ha visto un campo password o carta: valgono come pagine delicate finché Filo resta aperto, e intanto li vedi in Sicurezza.', segnalazione: 2219 },
        { testo: 'Taglia del tasto destro, dalla fila di icone o dalla voce, si annulla con Ctrl+Z e funziona anche nelle caselle per l\'email o per i numeri. In un campo password il menu non offre più Taglia e Copia, così la password scritta non si perde.', segnalazione: 1434 },
        { testo: 'Indietro e Avanti portati nella fila del tasto destro sono spenti quando non c\'è dove andare, come nella barra laterale.', segnalazione: 1434 },
        { testo: 'Taglia e Copia del tasto destro tengono grassetto, corsivo e collegamenti: incollato, il testo resta com\'era.', segnalazione: 1434 },
        { testo: 'L\'Aiuto sui siti mostra cosa sta facendo davvero, il ragionamento compreso, e il quadrato al posto dell\'invio lo ferma con un clic.', segnalazione: 578 },
        { testo: 'I video di YouTube partono senza pubblicità, anche quelli incorporati in altri siti. Il giorno in cui YouTube cambia e il blocco non regge, Filo torna da solo a premere «Salta» finché le regole non si aggiornano. Si spegne in Sicurezza → «Blocca le pubblicità di YouTube».', segnalazione: 1974 },
        { testo: 'Dopo un accesso fatto nella finestrella di «Continua con Google» e simili, la scheda si aggiorna da sola. «Resta connesso» non ricarica più una scheda dove stai scrivendo o guardando un video, e se gli dici di no non te lo richiede a ogni avvio.', segnalazione: 1725 },
        { testo: 'Traduci la pagina traduce tutto: prima quello che vedi, poi in sottofondo menu, fisarmoniche e sezioni chiuse, così quando le apri sono già in italiano. Se preferisci tradurle solo quando le apri, lo scegli nelle Preferenze avanzate o lo chiedi a Filo. «Tradotta solo in parte» compare solo se resta davvero del testo in lingua originale, e un riquadro incorporato che si carica dopo si traduce con «Traduci il testo nuovo».', segnalazione: 1290 },
        { testo: 'Filo rifiuta da solo più banner dei cookie, e «Mostra il banner dei cookie» lo riporta anche sui siti che salvano la tua scelta con un nome loro. Puoi chiederlo anche in chat: «fammi rivedere il banner dei cookie su questo sito» o «torna a rifiutarli qui».', segnalazione: 1279 },
        { testo: 'Nell\'Editor un testo lungo incollato entra subito anche se comincia con una riga vuota, in un elenco, in una citazione, all\'inizio di un paragrafo o al posto di tutto il documento, e lo togli tutto con un solo annulla.', segnalazione: 1475 },
        { testo: 'Il titolo che l\'Editor dà da solo a un documento cambia quando cambi l\'argomento del testo. Un titolo che hai scritto tu resta com\'è, e un documento non prende più il titolo di quello aperto prima.', segnalazione: 1570 },
        { testo: 'Nel cestino dell\'Editor, dopo il primo clic su «Elimina definitivamente» il tasto non si restringe più: il secondo clic elimina invece di ripristinare il documento.', segnalazione: 256 },
        'La protezione fingerprinting vale anche nei riquadri che un sito crea dentro la sua pagina e in quelli dello stesso sito. Passare da un riquadro non basta più per riconoscere il tuo browser.',
      ],
      features: [],
    },
    {
      version: '0.2.266', date: '2026-11-05',
      fixes: [
        { testo: 'Mentre arriva una risposta lunga nel riquadro di «Spiega», «Approfondisci» o «Traduci», la pagina sotto non scatta più.', segnalazione: 2119 },
        { testo: 'Negli editor dei siti che stanno dentro un riquadro il correttore non cancella più le lettere mentre scrivi, e se il sito respinge il messaggio la pulizia delle schede lascia aperta la scheda, anche quando la pagina ha già svuotato l\'editor. Resta aperta anche nei forum che ti rimandano il testo con un errore quando pubblichi da un link invece che da un bottone.', segnalazione: 1808 },
        { testo: 'Un collegamento d\'invito che apre Filo, o la sua finestra, mostra subito Crediti davanti alle schede riaperte, invece di lasciarla dietro.', segnalazione: 2191 },
        { testo: 'Su Mac, chiudere la finestra subito dopo aver aperto o chiuso una scheda non fa più perdere schede quando la riapri dal Dock.', segnalazione: 2191 },
        { testo: 'Se chiedi a Filo cosa sa fare, ti risponde invece di mandare una segnalazione. A «come scegli i modelli?» risponde dal documento scritto, e le impostazioni le chiama per nome, non con le sigle interne.', segnalazione: 1921 },
        { testo: 'Su Mac, con Filo acceso e nessuna sua finestra aperta, le voci della barra dei menu e le loro scorciatoie, come Cmd+T e Cmd+Shift+T, riaprono la finestra con le tue schede invece di non fare niente.', segnalazione: 2031 },
        { testo: 'Su Mac, con davanti la finestrella di accesso di un sito, Cmd+W, Cmd+R e lo zoom agiscono su di lei e non più sulla scheda che aspetta l\'accesso.', segnalazione: 2031 },
        { testo: 'Filo si apre un po\' più in fretta: il codice dell\'app compilato alla prima apertura resta pronto per le successive.', segnalazione: 2118 },
        { testo: 'Nello screenshot che alleghi a un feedback i campi password e di carta escono coperti, come nelle immagini che vanno all\'assistente. Se uno non si riesce a coprire, la pagina resta fuori e il riquadro del feedback te lo dice.', segnalazione: 2116 },
      ],
      features: [],
    },
    {
      version: '0.2.265', date: '2026-11-05',
      fixes: [
        { testo: 'Un sito che hai chiesto di aprire sempre da un altro paese non riceve più la richiesta della sua icona dalla tua connessione, nemmeno per un suo link salvato da un\'altra scheda o per i suggerimenti della home e della chat.', segnalazione: 1273 },
        { testo: 'Quando Filo dà da solo un nome ai file scaricati o una categoria alle pagine salvate, il contenuto delle pagine di posta, banca e router non va più ai modelli. Una pagina salvata di posta o di banca prende la categoria dal solo tipo.', segnalazione: 1545 },
        { testo: 'Se chiudi il browser senza finire l\'accesso con Google, il menu del profilo e Crediti non restano più bloccati per dieci minuti: «Torna all\'accesso» riapre la pagina e «Lascia stare» chiude l\'attesa. La pagina nel browser scrive «completato» solo se l\'accesso è riuscito, altrimenti dice cosa è andato storto.', segnalazione: 1351 },
        { testo: 'Un messaggio scritto mentre Filo sta ancora lavorando non si perde più se ricarichi la pagina: torna nella casella com\'era, con le immagini. Se chiudi la scheda resta nella conversazione.', segnalazione: 1296 },
        { testo: 'Se mentre Filo comincia un comando veloce, come un timer, gli scrivi un\'altra domanda, risponde anche a quella invece di fermarsi al comando.', segnalazione: 2173 },
        { testo: '«Chat nuova», sotto l\'errore di una conversazione troppo lunga, rimette nella casella anche immagini e documenti del messaggio, e non cancella quello che avevi già scritto.', segnalazione: 1596 },
        { testo: 'Sulle pagine molto lunghe l\'assistente di pagina risponde senza farti aspettare e Filo non si blocca più, anche quando la pagina incorpora un modulo dello stesso sito o mostra del codice HTML d\'esempio.', segnalazione: 810 },
        { testo: 'La chiave di Safe Browsing e la password del proxy si salvano cifrate col portachiavi del sistema, come le chiavi API. Un proxy scritto come «utente:password@indirizzo:porta» esce dall\'archivio esportato senza password, se non spunti «Includi le chiavi».', segnalazione: 905 },
        { testo: 'Le risposte lunghe arrivano intere più spesso: il limite di lunghezza di partenza è più alto, e se un servizio non lo regge Filo riprova da solo col più alto che regge. Quando una risposta si ferma mentre il modello sta ancora ragionando la nota lo dice, anche se non aveva ancora scritto niente, e «Continua» gli lascia più spazio dove il servizio lo regge.', segnalazione: 1302 },
        { testo: 'Una risposta fermata alla lunghezza massima lo dice dappertutto: nella spiegazione del tasto destro, che ora ha «Continua», nel riassunto dell\'Editor, nella descrizione di un\'immagine incollata, nella traduzione di una pagina e nella ricerca dei mazzi. «Continua» non compare più come un tuo messaggio, e il seguito di un blocco di codice resta codice.', segnalazione: 1302 },
        { testo: 'Nell\'Aiuto e nella chat dei mazzi una risposta con delle virgolette, come «Ti consiglio \"Sol Ring\"», o con un esempio fra graffe si legge intera, anche quando si ferma alla lunghezza massima.', segnalazione: 1302 },
        { testo: 'Nella chat della home, se un\'azione era troppo lunga per partire, «Continua» la rifà più corta o divisa in parti invece di ripeterla uguale.', segnalazione: 1302 },
        { testo: 'Il correttore non perde più il segno su un errore se cambi la frase mentre la controlla: ricontrolla il pezzo cambiato. Svuotando il campo e scrivendo subito, i segni del testo di prima non ricompaiono.', segnalazione: 1302 },
        { testo: 'La ricerca larga nei mazzi, con il servizio AI sovraccarico, dice subito che non risponde invece di aspettare oltre un minuto.', segnalazione: 1302 },
        { testo: 'La home non legge batteria e rete ogni minuto mentre sei via, e le legge appena torni alla finestra: un Invio su una bozza non aspetta.', segnalazione: 1302 },
        { testo: 'Una risposta interrotta da un errore del servizio, mentre il modello ragionava o dopo le prime parole, ora conta nel limite di spesa mensile e in Cronologia, col costo di ogni tentativo, anche quando nessuno ha risposto.', segnalazione: 1302 },
      ],
    },
    {
      version: '0.2.264', date: '2026-11-04',
      features: [
        { testo: 'La barra laterale ha un lucchetto in cima: chiuso, la barra resta aperta accanto alla pagina, che si stringe per farle posto, anche dopo un riavvio. Lo trovi anche col tasto destro sulla barra, nelle Preferenze, con Ctrl+Alt+Shift+B (Cmd+Alt+Shift+B su Mac) o chiedendolo a Filo.', segnalazione: 1431 },
        { testo: 'Puoi aprire e chiudere la barra laterale chiedendolo a Filo da qualunque chat, anche dall\'Aiuto su una pagina.', segnalazione: 1292 },
        { testo: 'Quando chiedi a Filo di cancellare un file o una cartella, lo sposta nel cestino con un clic, e da lì lo rimetti quando vuoi. Senza cestino lo cancella solo se dici «per sempre».', segnalazione: 1909 },
        { testo: 'Col tasto destro su una scheda chiudi tutte le altre o riapri l\'ultima che hai chiuso, con un clic. «Riapri scheda chiusa» c\'è anche col tasto destro sul pulsante +.', segnalazione: 1695 },
        { testo: 'Dal menu Impostazioni la pagina che apri più spesso compare subito, già caricata. All\'inizio è Preferenze, poi Filo impara quale scegli tu.', segnalazione: 1129 },
      ],
      fixes: [
        { testo: 'La pulizia delle schede non chiude più una scheda col messaggio respinto dal sito, anche nei forum, nei moduli incorporati da un altro sito e nelle caselle con nomi insoliti. Chiude invece quelle il cui testo è già arrivato, come un post pubblicato o una lista appena creata.', segnalazione: 824 },
        { testo: 'Con la finestra non accostata al bordo dello schermo, chi si ferma sul suo bordo sinistro per allargarla non apre più la barra laterale: lì l\'attesa è un po\' più lunga.', segnalazione: 1292 },
        { testo: 'A schermo intero la striscia sul bordo sinistro non resta più sopra il video. La barra si apre lo stesso fermandoti sul bordo o con la scorciatoia.', segnalazione: 871 },
        { testo: 'Il primo suggerimento che compare passando sulle icone dopo l\'avvio arriva subito, come gli altri.', segnalazione: 871 },
        { testo: 'Il motore che apre le pagine web, e quello che fa parlare Filo coi suoi servizi, hanno le ultime correzioni di sicurezza.', segnalazione: 2115 },
        { testo: 'Utente e password del proxy sono protetti come le chiavi API: l\'assistente non li manda fuori e non li passa ai modelli, e l\'esportazione li toglie anche da un indirizzo scritto senza http:// o socks5:// davanti.', segnalazione: 2134 },
        { testo: 'All\'avvio la finestra di Filo compare prima, e chiuderla subito non cancella più le schede da riaprire. Se Filo è già aperto e lo riapri dalla sua icona, viene davanti subito invece che dopo un secondo o due.', segnalazione: 1092 },
        { testo: 'Se chiudi la finestra di Filo mentre resta aperta un\'altra sua finestra, come quella dell\'accesso a Google, riaprendo Filo torna la finestra con le tue schede, anche col clic sul Dock su Mac. Prima compariva un errore di JavaScript e Filo restava bloccato.', segnalazione: 1606 },
        { testo: 'Nella home gli avvisi in basso a destra non coprono più il tasto Invia: finché ci sono, il campo si stringe e li lascia passare.', segnalazione: 1551 },
        { testo: 'Il correttore non manda più al modello le password che scrivi in chat a chi te le chiede, né quelle scritte accanto al nome utente o dopo il nome del wifi.', segnalazione: 1446 },
      ],
    },
    {
      version: '0.2.259', date: '2026-11-02',
      features: [
        { testo: 'In cima al menu del tasto destro c\'è una fila di icone con le azioni dell\'elemento che hai sotto il mouse: grassetto, corsivo, collegamento ed evidenziatore sul testo che scrivi, Traduci e Cerca sul testo di una pagina, Salva e Chiedi a Filo su un\'immagine. Il «+» tiene le altre, e le icone le sposti trascinandole, anche dalla barra laterale.', segnalazione: 1434 },
      ],
    },
    {
      version: '0.2.257', date: '2026-11-01',
      features: [
        { testo: 'In chat Filo sa quali pagine hai aperto dall\'ultimo messaggio, raccolte per sito. Dopo un video sulle orche puoi chiedergli «quanto vivono?» senza dirgli di cosa parli. Di una pagina delicata, come la posta o la banca, gli arriva solo il nome del sito.', segnalazione: 1562 },
      ],
      fixes: [
        { testo: 'Quando mandi un feedback, il riquadro dice «inviato» solo quando è arrivato davvero. Se un allegato non parte, un avviso di Filo dice quale e perché, e resta finché non lo chiudi, e un feedback senza testo i cui allegati non sono partiti non arriva vuoto. Un file che il riquadro non può allegare viene nominato, col motivo. La schermata annotata di uno schermo grande ora parte: Filo la alleggerisce sotto i 4 MB.', segnalazione: 1667 },
        { testo: 'Aprire e chiudere tante volte il riquadro «Invia feedback» non fa più crescere la memoria usata da Filo.', segnalazione: 1096 },
      ],
    },
    {
      version: '0.2.256', date: '2026-11-01',
      features: [
        { testo: 'Anche sul Mac Filo mette in ordine le icone della Scrivania come gli chiedi, per nome, tipo, data o dimensione, e «annulla» le rimette dov\'erano. Ti dice che è fatto solo dopo aver controllato che siano davvero in ordine.', segnalazione: 1617 },
      ],
      fixes: [
        { testo: 'Filo non ti scrive più per uno screenshot o per un file che hai appena scaricato. Lo fa solo quando un download lungo finisce mentre non sei davanti a Filo, o quando ne parte uno mentre non c\'eri, e dice solo quale file è arrivato.', segnalazione: 1654 },
        { testo: 'Il correttore non segna più «Filo» e filo.red come errori, e nemmeno un indirizzo scritto senza https, come amazon.it.', segnalazione: 1655 },
        { testo: 'Una correzione del correttore non attacca più la parola a quella prima, come in «oggisono». Con l\'apostrofo curvo, come in «l’amico», il segno sta solo sulla parola sbagliata, e la correzione lascia l’apostrofo come l’hai scritto.', segnalazione: 1580 },
        { testo: 'Il dato che il correttore trova al posto delle x, sulla prima riga di un campo, compare sotto le x quando sopra non c\'è posto, e accanto alle x in un campo alto una riga. Non copre più quello che sta sopra il campo, e un clic lì va alla pagina.', segnalazione: 1448 },
        { testo: 'In «Valuta» anche una correzione che toglie delle parole, o una riga intera, si annulla col secondo clic: le parole tornano al loro posto.', segnalazione: 1449 },
        { testo: 'Se il modello scelto non legge le immagini, l\'audio o i PDF che gli mandi, la chat te lo dice e ti porta alle Opzioni per sceglierne un altro. Prima dava la colpa ai fornitori. Anche «Prova» nelle Opzioni dice perché il servizio rifiuta un modello, con le parole della chat e non col messaggio tecnico.', segnalazione: 1345 },
        { testo: 'L\'avviso su una risposta arrivata da un fornitore che Filo esclude non si perde più se eri in un\'altra applicazione o su un sito dove Filo è spento. Compare quando torni su Filo, o nella prima pagina dove Filo è acceso.', segnalazione: 1478 },
        { testo: 'Un comando che sovrascrive o svuota un file che c\'è già chiede prima di partire, che lo scriva tu nel terminale della home o che lo proponga Filo. Il riquadro dice perché.', segnalazione: 892 },
        { testo: 'Nel terminale della home un comando con un apostrofo o una virgoletta non chiusa finisce subito col suo errore. Prima restava in corso per sempre e si prendeva i comandi scritti dopo. Ogni errore compare sotto il comando che l\'ha dato.', segnalazione: 892 },
        { testo: 'Con Bash, e su Mac, un comando del terminale della home che fa una domanda riceve la risposta che scrivi sotto la sua uscita. Prima la perdeva e il terminale restava in corso.', segnalazione: 892 },
        { testo: 'Su Linux una frase dopo la barra che comincia col percorso di un documento o di una cartella, o con una faccina come :), va a Filo e non al terminale.', segnalazione: 892 },
        { testo: 'Un comando incollato nella home, cancellato e riportato con Annulla conta ancora come incollato: se cancella dei file chiede di scrivere «conferma».', segnalazione: 892 },
        { testo: '«/riordina» non scambia più di posto due schede della stessa pagina, come due home, quando una si è appena aperta: dice che erano già in ordine.', segnalazione: 1561 },
      ],
    },
    {
      version: '0.2.255', date: '2026-10-31',
      features: [
        '«Salva video come…» funziona anche sui video in streaming, come quelli di YouTube: il video arriva in MP4 fino a 1080p e lo segui nei Download. Il primo salvataggio scarica il programma che lo ricompone.',
        'Sull\'avviso di un sito sospetto «Continua» adesso vale per sempre. Il sito entra fra i «Siti di cui ti fidi» e lì l\'avviso non torna, in nessuna scheda e nemmeno dopo un riavvio. Vale anche per «Apri comunque» quando Filo non trova un indirizzo. L\'elenco sta in Sicurezza, dove togli un sito con un clic, e puoi chiedere a Filo di aggiungerne o toglierne uno. L\'avviso di un sito pericoloso compare sempre.',
        { testo: 'Le novità di tutte le versioni stanno in una pagina, dalla più recente: la apri dal menu dell\'ingranaggio, dalle Preferenze, da «Tutte le novità» nel riquadro dopo un aggiornamento o chiedendola a Filo. La casella in alto le filtra mentre scrivi, anche se sbagli una lettera, e col tasto destro copi una riga.', segnalazione: 1956 },
        'Quando parte un download mentre sei su una pagina, in basso a destra un avviso breve ti dice che è partito, e con «Vedi nella home» lo segui mentre scende. A fine download lo stesso avviso diventa «Scaricato». Se sei già nella home l\'avviso non compare, perché lì il download lo vedi già.',
      ],
      fixes: [
        'Anche l\'Aiuto su un sito ora sta sopra la pagina: le domande che gli scrivi, le sue risposte e il testo che propone per un campo, finché non lo accetti, il sito non li legge più, nemmeno se li selezioni o li copi.',
        'Quando rifai o riprendi l\'intervista di benvenuto, Filo non ti tratta più come una persona appena arrivata e resta su quello che vi dite, senza tirare in ballo cose delle conversazioni passate.',
        'Quando riapri Filo, i feed, le ricerche finite e le pagine che non tocchi da ore o da giorni vanno nel filo della home. Prima restavano quasi sempre aperte. Le schede che apri o riprendi appena riaperto restano dove sono. La barra si riordina per colore anche quando non si chiude niente, e un avviso dice com\'è andata: quante schede ha chiuso, che servivano tutte o che non è riuscito a valutarle. Se ne ha chiuse, «Riapri» le riporta indietro.',
      ],
    },
    {
      version: '0.2.254', date: '2026-10-30',
      features: [],
      fixes: [
        'Quando alleghi un file a una segnalazione, la finestra di scelta propone solo i tipi che Filo accetta. Se ne trascini uno diverso, il messaggio elenca tutti quelli ammessi.',
      ],
    },
    {
      version: '0.2.252', date: '2026-10-29',
      features: [
        'Mentre un file si scarica, la riga dice quanto va veloce e quanto manca alla fine, nella pagina Download e nella carta della home.',
        'Uno scaricamento non riuscito ha «Riprova» sull\'avviso, nella pagina Download e nella carta della home: riparte nella stessa riga.',
        'Un file appena scaricato si trascina dall\'avviso, dal pannello dei download o dalla pagina Download dove ti serve: nel campo di un sito che carica file, nella chat di Filo, sul desktop.',
        'Se chiudi una finestra in incognito mentre un file si sta ancora scaricando, Filo ti chiede se lasciarlo finire o annullarlo. In tutti e due i casi la finestra si chiude.',
      ],
      fixes: [
        'Tre download dello stesso file avviati insieme arrivano tutti e tre, come «file», «file (2)» e «file (3)». Prima ne restava uno solo.',
        'Col nome sensato acceso, un file scaricato che Filo non riesce a rinominare te lo dice, con «Dai un nome» per scriverlo tu. Prima restava col nome di prima senza avvisare.',
        'I pacchetti Snap e Flatpak sono trattati come programmi: prima di scaricarli e prima di aprirli Filo te lo chiede.',
        { testo: 'Nelle risposte di Filo un collegamento scritto come codice o in grassetto mostra il suo testo, non più uno «0» o gli asterischi, e un indirizzo seguito da un pezzo di codice porta alla pagina giusta. Una risposta piena di parentesi quadre non blocca più la pagina.', segnalazione: 1691 },
        { testo: 'In chat la riga del sito che Filo sta aprendo prende l\'icona appena la scheda la trova. Prima a volte restava senza.', segnalazione: 1691 },
        { testo: 'Le schede e il «+» restano fermi quando una scheda comincia o smette di suonare. Su una scheda così stretta che resta solo l\'altoparlante, cliccarlo apre la scheda invece di silenziarla. E il titolo di una scheda stretta mostra almeno la prima lettera, o non si vede: niente più mezze lettere.', segnalazione: 1688 },
        { testo: 'Sui siti lenti la scheda prende il colore del sito appena la pagina comincia a comparire. Prima aspettava che la pagina finisse di caricarsi, anche cinque secondi.', segnalazione: 1701 },
        { testo: 'Quando Filo riordina le schede per colore, i siti di un rosso che tende al rosa, come Netflix e Pinterest, stanno in testa accanto a YouTube. Prima finivano in fondo, dopo il viola. Vale anche per l\'ordine delle schede quando riapri Filo.', segnalazione: 1701 },
        'Su un sito, quello che scrivi o selezioni nella spiegazione, nella traduzione, nella Modifica e nel feedback di Filo non lo legge più il sito, nemmeno cercandolo nella pagina. Questi riquadri ora stanno sopra la pagina, fuori dal sito.',
      ],
    },
    {
      version: '0.2.251', date: '2026-10-29',
      features: [
        { testo: 'Ctrl+Shift+T (Cmd+Shift+T su Mac) riapre l\'ultima scheda chiusa, come negli altri browser, invece di aprirne una nuova. Torna nello stesso posto della fila, con Indietro e Avanti com\'erano. Premendolo ancora riapre quelle chiuse prima, anche dopo aver riaperto Filo.', segnalazione: 1476 },
        { testo: 'In chat Filo sa cosa è successo fra un tuo messaggio e l\'altro: il timer che ha suonato, il tema cambiato dalle Preferenze, il Wi-Fi caduto, un documento dell\'Editor scritto. E un documento o una pagina che ti ha letto restano davanti a lui anche dopo molti messaggi, finché Filo resta aperto.', segnalazione: 1562 },
        { testo: 'Nell\'Editor il foglio prende tutta la larghezza. Gli strumenti si aprono dal bordo destro: ci fermi il mouse, clicchi la striscia sottile o premi Ctrl+\\ (Cmd+\\ su Mac). Col «+» scegli quali tenere, e col lucchetto il pannello resta aperto accanto al testo. La chat del documento ora è l\'Aiuto: legge tutto il testo e ne cambia la formattazione quando glielo chiedi, e puoi aprirlo anche chiedendolo a Filo.', segnalazione: 1433 },
      ],
      fixes: [
        { testo: 'Ctrl+L (Cmd+L su Mac) sulla home non cancella più quello che stavi scrivendo. Porta il cursore nel campo e seleziona il testo, come la barra degli indirizzi di un browser.', segnalazione: 1476 },
        { testo: 'Ctrl+L (Cmd+L su Mac) su una pagina dove stai scrivendo apre la home in una scheda accanto, così il testo che hai scritto resta dov\'era.', segnalazione: 1476 },
        'Se le pagine che Filo legge per risponderti sono troppe per il modello tutte insieme, Filo risponde con quelle che ci stanno e sotto la risposta ti dice quali siti ha lasciato fuori. Se ti servono, chiediglielo e le rilegge. Prima la risposta non arrivava, e l\'errore consigliava di cambiare modello.',
        { testo: 'Nell\'Editor, se hai già selezionato del testo, Commenta apre subito il commento su quello. Prima ti chiedeva di selezionarlo di nuovo.', segnalazione: 1433 },
        { testo: 'Le x che scrivi al posto di un dato, come in «nel 14xx», non vengono più sottolineate come errore, e «Correggi tutti gli errori» le riempie col dato invece di trattarle da parola sbagliata.', segnalazione: 1448 },
      ],
    },
    {
      version: '0.2.250', date: '2026-10-23',
      features: [
        { testo: 'Passando il mouse su una risposta di Filo, sotto compaiono Copia e Rispondi. Copia mette il testo negli appunti senza segni di formattazione. Rispondi la cita sopra la casella, come su WhatsApp, e il tuo messaggio parte con la citazione in testa. Così Filo sa a cosa stai rispondendo, e un clic sulla citazione ti riporta alla sua risposta.', segnalazione: 1620 },
        { testo: 'Col tasto destro su un campo dove stai scrivendo c\'è «Valuta». L\'Aiuto legge tutto il testo e ti segnala errori, frasi poco chiare, un tono sbagliato e fatti dubbi. Ogni correzione che propone la scrivi nel campo con un clic, e con un altro clic la togli.', segnalazione: 1449 },
        { testo: 'Un\'immagine che trascini dentro Filo entra nella chat dovunque la lasci. Nella home va nella casella da qualunque punto della pagina, che si accende mentre la trascini. Su un sito si apre l\'Aiuto con l\'immagine già allegata, salvo che il sito la voglia per sé, come una pagina che carica file. Nell\'Aiuto ora la puoi anche incollare.', segnalazione: 1623 },
        { testo: 'Nella home puoi chiedere a Filo di chiudere le schede: «chiudi tutte le schede tranne questa», «chiudi YouTube», «chiudi tutto tranne Gmail». Le pagine chiuse restano nel filo della home. Una scheda con del testo che non hai ancora inviato resta aperta, a meno che tu non insista.', segnalazione: 413 },
        { testo: 'Le icone che stavano in cima al menu del tasto destro (Traduci, Screenshot, Condividi, Salva per dopo, QR code e Nuova scheda) ora sono nella barra laterale a sinistra, e agiscono sulla scheda che hai davanti. Le altre aspettano in «Altro…», in fondo alla barra. Le riordini trascinandole, e una lasciata sulla freccia di «Altro…» va messa da parte.', segnalazione: 1343 },
        { testo: 'Se sposti un\'icona della barra laterale e poi scrivi a Filo «rimetti come prima», l\'icona torna dov\'era e il resto non cambia.', segnalazione: 1343 },
        { testo: 'A schermo intero le schede compaiono quando porti il mouse sul bordo alto e lo tieni fermo un attimo, e spariscono quando torni sulla pagina. Arrivano anche mentre trascini un collegamento o un\'immagine. Se non le vuoi, le spegni in Preferenze, nella sezione «Barra laterale».', segnalazione: 1343 },
        { testo: 'Su Windows puoi chiedere a Filo di mettere in ordine le icone del desktop: «in ordine alfabetico, da sinistra a destra», «per data», «con le cartelle prima». Se non ti piace, «rimettile com\'erano» le riporta dove stavano.', segnalazione: 1621 },
        { testo: 'Nella home puoi scrivere a Filo «accedi con Google» e apre lui la pagina d\'accesso. Allo stesso modo collega YouTube e Gmail nelle schede, o ti fa uscire dall\'account.', segnalazione: 1615 },
        { testo: 'Quello che fanno i pulsanti delle Preferenze ora lo chiedi anche a Filo: «fammi sentire la suoneria carillon», «com\'è la voce Nicola?», «rifai l\'intervista di benvenuto», «rimetti l\'aspetto di serie», «rimetti tutte le impostazioni di serie». Prima ti diceva dove cliccare.', segnalazione: 1619 },
      ],
      fixes: [
        { testo: 'Le icone delle pagine salvate e delle schede chiuse, e la foto del tuo account Google, Filo le tiene sul tuo computer. La home e la chat le mostrano subito, senza chiederle ogni volta ai siti, e l\'icona di una scheda aperta da un altro paese non esce più dal proxy.', segnalazione: 1273 },
        { testo: 'Sulla pagina di un sito che non risponde, Condividi, QR code e Salva per dopo usano l\'indirizzo del sito e non quello interno della pagina d\'errore. Su un PDF Condividi e Screenshot funzionano.', segnalazione: 1343 },
        { testo: 'La pagina sulla privacy ora dice dove sta ogni parte del server, dal codice al database alle identità. Prima diceva solo che il codice gira in Europa, e sembrava che ci stessero anche i dati, che invece per ora sono negli Stati Uniti.', segnalazione: 1407 },
        { testo: 'Un\'immagine oltre i 4 MB incollata nella chat della home ora entra rimpicciolita. Prima spariva senza dire niente.', segnalazione: 1623 },
        'L\'accesso con Google e con gli altri provider funziona anche in un Filo appena installato, e una passkey salvata sul telefono si usa col QR.',
        { testo: 'Un comando che scrivi nella home dopo la barra ora passa dagli stessi controlli dei comandi di Filo. Prima di cancellare qualcosa ti chiede un OK, o la parola «conferma» se il comando l\'hai incollato, e se annulli il comando torna nella casella com\'era. Una barra seguita da una parola che non è un programma torna a essere un messaggio per Filo.', segnalazione: 892 },
        'Gli screenshot e i file che alleghi a una segnalazione arrivano di nuovo. Dal 23 ottobre venivano rifiutati e la segnalazione partiva senza.',
      ],
    },
    {
      version: '0.2.249', date: '2026-10-23',
      features: [],
      fixes: [
        { testo: 'La pulizia automatica delle schede archivia davvero quelle che non tocchi da ore. Prima una pagina che si ricaricava o scorreva da sola, come una chat, faceva sembrare Filo sempre in uso, e alla riapertura ogni scheda risultava appena usata. Se la pulizia non riesce a valutare le schede, per esempio coi crediti finiti, un avviso ti dice perché.', segnalazione: 1618 },
      ],
    },
    {
      version: '0.2.248', date: '2026-10-23',
      features: [
        { testo: 'Ctrl+Tab porta alla scheda dopo e Ctrl+Shift+Tab a quella prima, come negli altri browser, anche mentre scrivi in una pagina. Dall\'ultima scheda si riparte dalla prima. Su Mac si premono col tasto Control.', segnalazione: 590 },
        'Nell\'intervista di benvenuto Filo ti chiede se può mandare i contatori anonimi, solo numeri senza contenuto che gli servono a migliorare: rispondi con Sì o No. Con il No non parte niente, nemmeno quello che aveva già contato. Lo cambi quando vuoi in Preferenze o chiedendolo a Filo.',
      ],
      fixes: [
        'Se la chiave personale salvata sul computer non è più quella del tuo portafoglio, la pagina Crediti te lo dice, e con «Richiedi una nuova chiave» i consumi tornano a registrarsi. Un consumo che il server non accetta non blocca più tutti quelli dopo, e Crediti dice quanti non sono stati registrati.',
        { testo: 'Nella pagina dei mazzi, se il «Parere di Filo» su una carta non arriva, il riquadro dice perché e offre «Riprova», col tasto per Crediti o Opzioni quando è lì che si rimedia. Prima restava su «Chiedo un parere a Filo…» e lo richiedeva senza fermarsi. L\'anteprima di una carta resta aperta finché ci tieni sopra il puntatore, così i suoi tasti si raggiungono.', segnalazione: 1344 },
        { testo: 'Il tasto che apre Crediti, Opzioni o Preferenze c\'è anche nell\'avviso di «Leggi», in quello della descrizione di un\'immagine copiata e sotto una ricerca dei mazzi il cui controllo delle carte non è partito. Nell\'Editor «Rigenera titolo» e «Rigenera riassunto», quando non riescono, dicono perché e portano dove si rimedia. «Leggi» coi crediti finiti dice che sono finiti, non più che la voce non è disponibile.', segnalazione: 1344 },
        { testo: 'Negli elenchi di siti delle impostazioni, un nome con uno spazio che non è un sito, come «studio rossi», l\'avviso lo riporta intero anche se sulla stessa riga hai scritto un altro sito. Prima lo spezzava in «studio» e «rossi». Anche la chat ti risponde che «studio rossi» non è un dominio, in un pezzo solo. Un indirizzo intero incollato con un altro sito accanto, sulla stessa riga, li aggiunge tutti e due: prima il secondo spariva.', segnalazione: 718 },
        { testo: 'Quando un errore chiede di scegliere un altro modello, manda in Opzioni → Modelli per azione e ha il tasto per andarci. Prima nominava una pagina che solo chi gestisce Filo ha. Un\'immagine copiata la cui descrizione non può arrivare, per esempio coi crediti finiti, nella cronologia degli appunti non resta più su «Descrizione…».', segnalazione: 1344 },
        { testo: 'Quando Filo scarica da solo un\'immagine di un altro sito, per descriverla, copiarla, salvarla o leggerla nell\'Aiuto, a quel sito manda solo i cookie che manderebbe la pagina. Prima mandava anche quelli del tuo accesso, che il sito tiene per quando lo apri tu. Vale anche per l\'icona delle schede.', segnalazione: 1272 },
        { testo: 'Se di una pagina molto lunga che hai aperto Filo riesce a leggere solo l\'inizio, non ti risponde più che quello che cerchi non c\'è: ti dice che il resto non l\'ha letto. Se la scheda non risponde in tempo, ti avverte che ha letto una copia scaricata a parte, che può essere diversa da quella che vedi.', segnalazione: 1307 },
        { testo: 'Nella home una pagina che finisce di caricarsi mentre sei lì entra subito nel suo gruppo di pagine, col titolo che si dà. Prima compariva solo se passavi a un\'altra scheda e tornavi, e se intanto toglievi una pagina dal gruppo il conto restava sbagliato.', segnalazione: 1307 },
      ],
    },
    {
      version: '0.2.247', date: '2026-10-22',
      features: [
        { testo: 'Quando un sito si prende lo schermo intero, come il pulsante di un video, in alto compare per qualche secondo il suo nome vero con «Esc per uscire». Così sai chi hai davanti anche quando la pagina copre tutto lo schermo. Torna portando il mouse sul bordo alto, e quanto resta lo scegli in Preferenze, nelle impostazioni avanzate.', segnalazione: 1526 },
      ],
      fixes: [
        { testo: 'Su Windows il correttore segna subito le parole italiane che non esistono, come «andatto», anche col controllo del modello spento. Prima lì le trovava solo il modello, e a modello spento restavano senza segno.', segnalazione: 1585 },
        { testo: 'Il bottone di un file che Filo ti trova in chat porta sempre il nome vero del file. Il nome che gli dà Filo, come «Bolletta della luce», sta accanto, più piano.', segnalazione: 1499 },
        { testo: 'Nell\'Editor la chat del documento legge tutto il documento, non più solo l\'inizio, e lo stesso fanno il titolo e il riassunto automatici. Prima, su un testo lungo, la chat rispondeva come se il resto non esistesse. Se il documento supera i 350.000 caratteri, o è più lungo di quanto regge il modello che hai scelto, Filo legge l\'inizio e sotto la risposta ti dice quanta parte ha letto.', segnalazione: 1475 },
        { testo: 'Incollare un testo lungo nell\'Editor non blocca più la pagina: anche mille righe entrano in un attimo.', segnalazione: 1475 },
        'Il motore che apre le pagine web ha le ultime correzioni di sicurezza, più di cento in due settimane.',
        { testo: 'Se una risposta arriva da un fornitore che Filo esclude, te lo dice un avviso sulla pagina, anche senza «Solo modelli a pesi aperti», e «Segnala» apre il feedback già scritto. Nella Cronologia AI quella richiesta resta segnata e la trovi cercando il nome del fornitore.', segnalazione: 1478 },
        { testo: 'Su Windows e Mac i file che scarichi con Filo, anche con «Salva immagine come», risultano arrivati da Internet, come da qualunque browser. Se apri un programma fuori da Filo il sistema ti avvisa prima, e Office apre i documenti in Visualizzazione protetta. «Salva immagine come» ti propone anche il nome vero del file, lo stesso che poi trovi fra i download.', segnalazione: 1510 },
        { testo: 'Le pubblicità dei video che si possono saltare Filo le salta anche quando il video suona in una scheda che non stai guardando, o con Filo ridotto a icona. Prima la sentivi tutta, finché non tornavi sul video.', segnalazione: 1494 },
        { testo: 'Un sito vede i nomi dei tuoi microfoni, fotocamere e casse solo dopo che gli hai consentito il microfono o la fotocamera, come in Chrome, e l\'elenco dei font installati sul computer non lo legge più. Prima bastava aprire la pagina, o un clic, e uno script di tracciamento poteva riconoscerti da quei nomi su ogni sito, anche in incognito.', segnalazione: 1524 },
        { testo: 'Un colore che scrivi nelle Preferenze resta anche se subito dopo cambi il tema o chiudi la scheda. Prima a volte tornava quello di prima.', segnalazione: 1343 },
      ],
    },
    {
      version: '0.2.246', date: '2026-10-22',
      features: [],
      fixes: [
        { testo: 'Il correttore segna subito, col segno pieno, gli errori che non hanno bisogno di conferma: «qual\'è», «il il», una data col giorno della settimana sbagliato. Una parola con la maiuscola che non conosce, quasi sempre un nome, non la segna più finché il controllo non dice che è sbagliata. I suggerimenti guardano tutto quello che hai scritto nel campo, non solo l\'ultima frase.', segnalazione: 1580 },
        { testo: 'Se arrivano più di cinque avvisi insieme in basso a destra, quelli in più non spariscono più. Aspettano dietro un «+3» in cima alla pila: un clic li mostra tutti, e da lì li chiudi anche tutti insieme. Quando gli altri se ne vanno, entrano da soli.', segnalazione: 1477 },
        { testo: 'Una scheda non si allarga più fino a prendere mezza barra in alto, nemmeno quella aperta accanto a schede dal titolo lungo. Arriva al massimo a 240 pixel, e il titolo intero lo leggi passandoci sopra col mouse. Il massimo lo cambi in Preferenze, nelle impostazioni avanzate, o chiedendo a Filo «schede più larghe».', segnalazione: 1493 },
        { testo: 'Se chiedi «portami alla home» mentre sei già nella home, Filo non ti promette più di svuotarla. Ti dice che sei già lì, e il bottone sotto la risposta chiude la conversazione: quello che vi siete detti resta nella home.', segnalazione: 795 },
      ],
    },
    {
      version: '0.2.245', date: '2026-10-22',
      features: [
        'Col tasto destro su un\'immagine fatta con ChatGPT, Firefly o Bing prima del 2026, Filo ora ti dice che è generata con l\'AI e chi lo dichiara, per esempio OpenAI. Prima diceva solo che chi l\'aveva firmata non era riconosciuto. Lo stesso se lo chiedi in chat.',
      ],
      fixes: [
        { testo: 'Una pagina lasciata aperta che cambia indirizzo da sola, come un sito che fa scorrere le notizie, non riempie più la home di pagine visitate. Finché non la tocchi, quei cambi restano una visita sola. Anche con anni di chat e di pagine Filo le apre. Se un giorno non riesce a leggerle te lo dice col motivo, e aspetta a salvare finché non ci riesce.', segnalazione: 1525 },
        { testo: 'Nelle schede aperte da un altro paese passa dal paese scelto anche quello che Filo chiede per la pagina: titolo e descrizione dei link, le immagini che descrive, copia o salva, le istruzioni che legge l\'Aiuto e la finestra nascosta dei link accorciati. Le immagini di altri siti si leggono anche dietro il proxy obbligatorio di una rete aziendale, e il sito che le ospita sa al massimo su quale sito eri, mai la pagina con le tue ricerche. Se cambi paese a una scheda, le pagine arrivano davvero dal paese nuovo.', segnalazione: 1272 },
      ],
    },
    {
      version: '0.2.244', date: '2026-10-21',
      features: [
        { testo: 'In cima alla barra laterale c\'è l\'icona Aiuto. Un clic apre l\'Aiuto sulla pagina, un secondo clic nello stesso punto ti fa parlare e un terzo ferma la dettatura. Se riduci o chiudi l\'Aiuto mentre Filo risponde, la risposta resta lì e la striscia sul bordo sinistro si accende finché non la apri. Puoi spostare o togliere l\'icona come le altre.', segnalazione: 1432 },
      ],
      fixes: [
        { testo: 'Se in chat qualcuno ti chiede la password del wifi o un pin e tu rispondi, il correttore non manda più al modello la password o il pin. Il resto del messaggio lo controlla come sempre.', segnalazione: 1446 },
        { testo: 'L\'assistente di pagina e la spiegazione del tasto destro non leggono più la password, il numero della carta e i codici che scrivi in un modulo, nemmeno nel riquadro del servizio di pagamento. L\'assistente sa a cosa serve ogni campo, ma al posto di quello che hai scritto vede i puntini.', segnalazione: 810 },
        { testo: 'Nell\'Editor, con la finestra piccola o quando la domanda accanto a microfono e invio non si leggerebbe tutta, la casella della chat prende tutta la riga e i due tasti vanno sotto. Prima poteva restare larga due o tre parole. Mentre scrivi resta in vista la fine dell\'ultima risposta di Filo. In una chat molto bassa una domanda lunga scorre dentro la casella, e per leggerla tutta basta allargare il riquadro della chat.', segnalazione: 256 },
        { testo: 'Nella home il microfono e il tasto per inviare stanno al centro del campo dove scrivi, alla stessa distanza dal bordo sopra, sotto e a destra. Quando vai a capo restano sull\'ultima riga.', segnalazione: 1489 },
        { testo: 'Dopo «Importa dati» quello che arriva dal backup compare subito anche nelle schede già aperte, come pagine salvate, Cronologia AI e download, e non sparisce più al primo download o alla prima copia. Se un elenco è pieno, la conferma dice prima quante voci restano fuori. Un backup con un limite di spesa più alto, o senza limite, non te lo cambia più da solo, e nella conferma c\'è un pulsante per usarlo. Un archivio rovinato in qualche byte si importa lo stesso, e la conferma dice cosa non si legge.', segnalazione: 1256 },
        { testo: 'Filo legge le pagine molto lunghe aperte in una scheda anche su un computer lento. Se non fa in tempo a leggerle tutte usa la prima parte e ti dice che il resto non l\'ha letto. Prima a volte non ne leggeva niente.', segnalazione: 1574 },
        { testo: 'Nei riquadri incorporati dello stesso sito, come un blocco commenti, Alt+E e il tasto destro di Filo funzionano sempre. Prima, se il riquadro finiva di caricare dopo la pagina o ci passavi sopra col puntatore mentre caricava, lì dentro Filo non rispondeva più.', segnalazione: 1560 },
        { testo: 'La Cronologia AI resta svelta anche con migliaia di voci. Mentre scrivi nella ricerca la pagina non si blocca più, e scorrendo verso le voci vecchie non scatta.', segnalazione: 1115 },
        { testo: 'Il tasto destro su un link non visita più i siti che Filo ti segnala come sospetti né quelli della tua lista dei siti bloccati. Per un sito in lista il menu ti dice che è bloccato. Le zone cliccabili di un\'immagine e i link dentro un disegno ora hanno le voci del link e l\'avviso giusto quando imitano un sito noto.', segnalazione: 1307 },
        { testo: 'Nei siti divisi in frame la rotella premuta su un frame apre sempre lo zoom, anche se il frame finisce di caricare dopo la pagina o ci muovi sopra il mouse mentre carica. Prima a volte lì dentro non succedeva niente.', segnalazione: 1568 },
      ],
    },
    {
      version: '0.2.243', date: '2026-10-16',
      features: [
        'Con un modello Claude la chat costa meno: le istruzioni fisse si pagano per intero una volta e poi si rileggono a prezzo basso. In Preferenze, sotto «Quanto ricorda la chat», scegli per quanto restano da parte, cinque minuti o un\'ora. Lo puoi chiedere anche a Filo.',
        { testo: 'Mentre Filo lavora puoi già scrivergli il seguito e premere Invio. Il lavoro non si ferma, il messaggio compare in attesa e Filo lo legge al passo dopo, o appena ha finito di rispondere. Se lo fermi, il messaggio torna nella casella. Per fermarlo restano il quadrato e Invio con la casella vuota.', segnalazione: 1296 },
        'I comandi rapidi in chat, come «timer 10 minuti», «apri gmail» o «metti il tema scuro», finiscono qualche secondo prima: Filo li esegue e puoi già scrivere la richiesta dopo.',
        { testo: 'Nelle Opzioni, sotto «Host dei modelli», scegli se i modelli rispondono dagli host più veloci, da quelli che cominciano a rispondere prima o dai più economici. Lo puoi chiedere anche a Filo, per esempio «voglio la chat più veloce». I fornitori esclusi restano esclusi.', segnalazione: 1121 },
        { testo: 'Il pulsante «Prova» dei modelli predefiniti misura il modello come lo useresti davvero e la misura resta: riapri la pagina e ritrovi latenza e velocità. Se cambi modello o host la misura sparisce, e se non è di oggi porta la sua data.', segnalazione: 1121 },
        { testo: 'C\'è il quaderno delle memorie, dove leggi quello che Filo ha capito di te, riga per riga, col giorno in cui l\'ha imparato. Un clic sulla data ti porta al messaggio da cui è nato. Se una riga è sbagliata la correggi, e Filo usa la tua versione dal messaggio dopo. Se la togli non torna più da quella conversazione, e la ritrovi fra le nascoste se cambi idea. Lo apri da «Memorie» nella barra laterale, oppure chiedi a Filo «cosa sai di me?». Prende il posto della Cronologia: chat e schede chiuse, anche quelle di mesi fa, le trovi nel filo della home cercandole dal campo in cima.', segnalazione: 872 },
        { testo: 'Al centro della home adesso c\'è il filo delle tue conversazioni con Filo, di tutte le schede. Apri una scheda nuova e in cima trovi solo l\'ultimo messaggio, con la pagina libera sotto per continuare. Risalendo vedi i giorni prima, le pagine che hai visitato raccolte in una riga e i cambi fatti dalle impostazioni, con «annulla». In cima cerchi una parola nel filo senza scriverla a Filo. Filo ti scrive per primo solo quando succede qualcosa, come un timer che suona o un download finito, e aprire una scheda non consuma più crediti.', segnalazione: 1487 },
        'Il correttore adesso segna due cose mentre scrivi. Gli errori hanno sotto un\'onda sottile color mattone: una parola che non esiste, una parola al posto di un\'altra, la grammatica, un fatto sbagliato. I suggerimenti hanno i puntini ocra e decidi tu: una frase poco chiara, un giorno diverso da quello di cui si parlava nella chat, una data col giorno della settimana sbagliato. Un segno appena comparso è sbiadito finché Filo non è sicuro, poi si riempie o sparisce. Col tasto destro trovi la correzione in cima e il perché, e sul campo «Correggi tutti gli errori». In una chat «nn» e le minuscole non sono errori, in una mail sì. Errori e suggerimenti si spengono in Opzioni → Altro, o chiedendolo a Filo.',
        { testo: 'Puoi tenere l\'accesso ai siti che scegli anche con i cookie su «Privacy massima». Dopo un accesso Filo ti chiede una volta se vuoi tenerlo, e con un clic il sito ti riconosce anche quando chiudi la scheda o riapri Filo. Lo stesso dal tasto destro sulla scheda («Resta connesso qui», «Non restare connesso») o in chat («resta connesso su example.com»). In Automatico la stessa voce tiene i cookie di un servizio anche quando lo trovi incorporato in altri siti.', segnalazione: 759 },
        { testo: 'Puoi condividere lo schermo con un sito, per esempio in una videochiamata. Dopo il tuo clic, sotto le schede scegli cosa mostrare: uno schermo, una scheda o la finestra di un\'altra applicazione. Filo lo chiede ogni volta e non ricorda la scelta.', segnalazione: 586 },
        { testo: 'Sulla scheda una piccola icona ti dice cosa hai dato al sito in quella pagina: microfono, fotocamera, posizione o schermo. Quello che gli hai negato compare barrato.', segnalazione: 586 },
        { testo: 'Filo adesso legge le pagine web. Se gli chiedi un prezzo, un orario o una tabella di confronto, non si ferma più all\u2019anteprima dei risultati di ricerca. Apre le pagine giuste, le legge e ti risponde coi numeri veri, dicendoti da quale pagina vengono. Se la pagina è già aperta in una scheda, la legge da lì.', segnalazione: 553 },
        { testo: 'Se paghi con una tua chiave OpenRouter, nelle Opzioni trovi «Con la mia chiave, usa anche i fornitori esclusi». Acceso, le richieste pagate con la tua chiave possono andare anche ai fornitori che Filo esclude, quindi funzionano anche modelli come Gemini o Grok. È spento di serie e lo accendi anche chiedendolo a Filo. Coi crediti di Filo l\'esclusione resta.', segnalazione: 962 },
        { testo: 'Quando un sito ti chiede l\'email o il nome utente, per esempio la pagina di accesso di Google, sotto il campo compare l\'email del tuo account Filo: un clic, oppure freccia giù e Invio, e la trovi scritta. Il sito la vede solo dopo che l\'hai scelta. Se non la vuoi, la spegni col tasto destro sulla proposta o in Preferenze, nelle impostazioni avanzate.', segnalazione: 1124 },
        { testo: 'Le richieste pagate coi crediti di Filo vanno solo a fornitori che non conservano quello che chiedi né quello che rispondono. Se per il modello scelto non ce n\'è nessuno, Filo te lo dice e ti chiede di sceglierne un altro. Con una tua chiave OpenRouter decidi tu.', segnalazione: 831 },
        { testo: 'Tieni fermo il puntatore mezzo secondo su un link accorciato, come bit.ly o t.co, e Filo scopre dove porta e lo controlla prima che tu clicchi. Se la destinazione è una truffa, l\'avviso è già pronto quando la apri. Gli altri link restano come sono.', segnalazione: 966 },
        { testo: 'Un link che porta a un sosia di un marchio, o a un file che finge di essere un documento, ti avvisa appena lo clicchi, prima di aprirsi. Filo controlla i link della pagina mentre compaiono, senza mandare niente in rete, e il sito si apre solo se confermi. «Non aprire» ti lascia dove sei.', segnalazione: 965 },
        { testo: 'Nell\'Editor la scorciatoia di un modulo si sceglie premendo i tasti. Clicchi nel campo e premi la combinazione. Filo ricorda il tasto e non il carattere, quindi funziona con qualunque tastiera, anche con AltGr, e se la combinazione è già presa te lo dice subito. Le scorciatoie che avevi continuano a funzionare.', segnalazione: 893 },
        { testo: 'Quando chiedi a Filo di segnarti un appuntamento, il bottone «Aggiungi al calendario» ora funziona davvero: apre l’evento nel calendario del tuo computer, con giorno, ora, durata e note già scritti. Un compleanno o una scadenza, che un’ora non ce l’hanno, entrano come evento di tutto il giorno, le ferie occupano tutti i loro giorni e un viaggio arriva fino al giorno del ritorno. Se le date non tornano, Filo ti dice cosa non va. Prima il bottone era spento e la proposta non portava da nessuna parte.', segnalazione: 567 },
        { testo: 'Filo ti avvisa quando una pagina fa partire da sola lo scaricamento di un programma, quando ti fa scaricare, o apri tu, un programma col nome di un documento (per esempio fattura.pdf.exe) e quando il suo modulo manda la password o la carta senza cifratura. L\'avviso compare anche sui siti noti. Se il programma parte dopo il tuo clic su «Scarica», come sulle pagine di ringraziamento di Firefox o VLC, o dopo che l\'hai chiesto a Filo, l\'avviso non compare.', segnalazione: 814 },
        { testo: 'In alto a destra, accanto ai tasti della finestra, non c\'è più il tasto dei download. I download li trovi nella home e nella pagina Download, dal menu App. Mentre un file scende, l\'avanzamento lo vedi sull\'icona di Filo nella barra delle applicazioni (nel Dock su Mac). Quando un programma aspetta la tua risposta il pannello si apre da solo sopra la pagina, e lo chiudi con la ×.', segnalazione: 941 },
        { testo: 'I tuoi inviti da dare arrivano quando colleghi Google a Filo. Nella pagina Crediti, al posto dei codici, trovi «Collega Google per dare i tuoi inviti». Un clic apre l\'accesso, e i codici compaiono appena hai finito. Se un invito non ti fa entrare, Filo ti dice perché. O chi te l\'ha mandato non ha ancora collegato Google, o dalla tua connessione sono già entrate altre persone da poco, e allora ti dice a che ora riprovare.', segnalazione: 1120 },
        { testo: 'Puoi chiedere a Filo di togliere una chat. «Cancella questa chat» la nasconde: sparisce dalla home e Filo non la ricorda più, ma al suo posto resta «Rimetti», la ritrovi scrivendo una sua parola in «Cerca nel filo» e le vedi tutte col tasto destro su quel campo, o chiedendo a Filo quali hai nascosto. Se la vuoi via per sempre, digli «cancellala per sempre» e scrivi «conferma».', segnalazione: 1295 },
        { testo: 'Il menu del tasto destro si usa anche da tastiera. Shift+F10 o il tasto Menu lo aprono, poi scegli con le frecce, con Invio o con la prima lettera della voce. Nella home, col Tab arrivi al filo e con le frecce passi da un messaggio all\'altro.', segnalazione: 1295 },
      ],
      fixes: [
        { testo: 'Filo non ti nomina più le cose salvate con etichette come «voce 1», che non avevi mai visto. Un ricordo, il nome di un timer o di una sveglia li chiama col loro contenuto. E quando gli dai l\'OK per ricordarsi qualcosa, al messaggio dopo sa che l\'hai dato.', segnalazione: 1396 },
        { testo: '«Salva immagine come» su un\'immagine che il sito chiama come un programma, per esempio setup.exe, adesso ti chiede prima se scaricarla e ti dice da quale sito arriva, come per i programmi presi da un link. Anche i file che Windows avvia con un doppio clic senza essere un .exe, come .rdp, .appinstaller o .msu, si fermano alla stessa domanda, portano la scritta «Programma» e chiedono conferma prima di aprirsi.', segnalazione: 1311 },
        { testo: 'Nella home le righe dei cambi e delle pagine visitate stanno più vicine. Se ritocchi più volte di fila la stessa impostazione, per esempio lo zoom di un sito, resta una riga sola col valore di partenza e quello finale, come «125% → 100%», e il suo «annulla» ti riporta al valore di partenza.', segnalazione: 1490 },
        { testo: 'Sulle pagine della banca, della posta e della sanità puoi selezionare un IBAN o un saldo senza che parta verso un modello, e uno screenshot di quelle pagine non va al modello nemmeno se lo incolli su un altro sito. Anche l\'area personale dell\'INPS, il cassetto fiscale e PagoPA ora contano come pagine delicate. In Preferenze, sotto «Nomi dei file scaricati», puoi spegnere il nome che Filo dà da solo a screenshot e immagini copiate.', segnalazione: 1274 },
        { testo: 'Le Preferenze e la conferma di «Riordina le schede» ti mandano a cercare le schede chiuse nel filo della home, dove stanno davvero. Prima nominavano la Cronologia, che non c\'è più, e dopo il riordino lo ripeteva anche Filo.', segnalazione: 872 },
        { testo: 'Nel quaderno delle memorie, mentre correggi una riga, la × accanto al campo annulla la correzione e la spunta la salva. Prima la × salvava quello che avevi scritto. Se svuoti una riga e premi Invio, la riga si toglie e la ritrovi fra le Nascoste. Se la correzione è troppo lunga, Filo ti dice di quanti caratteri e che basta accorciarla.', segnalazione: 872 },
        { testo: 'Nella home le icone di Impostazioni e Profilo stanno in cima alla colonna di destra e non occupano più una fascia larga quanto la finestra. Il filo e le carte di sinistra partono più in alto, e il menu di ciascuna icona si apre proprio sotto di lei anche con la pagina ingrandita.', segnalazione: 1491 },
        { testo: '«Annulla» sull\'avviso «L\'ho segnalato a chi sviluppa Filo» adesso ferma davvero la segnalazione, che prima partiva lo stesso. Se è già partita, Filo te lo dice.', segnalazione: 784 },
        { testo: 'Un doppio clic sul tasto d\'invio, o su «riprendi», non ferma più il lavoro appena partito, e un doppio clic sul pulsante di una conferma non la chiude più. Quando fermi Filo nella prima conversazione, ricaricare la pagina non lo fa ripartire, e una conversazione nuova risponde subito anche se l\'azione fermata prima non è ancora finita.', segnalazione: 1296 },
        { testo: 'Quando Filo non può rispondere perché mancano i crediti o va scelto un altro modello, il tasto che apre Crediti o le Opzioni adesso c\'è anche sotto la spiegazione del tasto destro, nel riquadro «Modifica», nelle chat dell\'Editor e dei mazzi e negli avvisi in basso a destra della traduzione della pagina, della dettatura e della trascrizione. Nelle chat della home e dei mazzi è il tasto in evidenza, e «Riprova» resta accanto per quando hai sistemato. Nel riquadro «Modifica» il motivo è scritto in rosso e non si confonde più con la proposta.', segnalazione: 1344 },
        { testo: 'Quando Filo ripesca da solo una conversazione di giorni fa, non la rimette davanti a ogni messaggio sullo stesso argomento, e il blocco di attività la nomina una volta sola. Se cancelli una conversazione o una pagina visitata, dal messaggio dopo Filo non la vede più, in nessuna scheda, anche se l\'aveva appena ripescata o trovata.', segnalazione: 1301 },
        { testo: 'Con un modello per la chat dalla memoria piccola, chiedere a Filo di rileggere una conversazione lunga non fa più fallire il messaggio. E Filo ritrova un cambio di impostazioni anche quando glielo chiedi con parole in più, come «rimetti il tema scuro di ieri».', segnalazione: 1301 },
        { testo: 'Il menu del tasto destro aperto su un avviso in basso a destra, o lì accanto, ora sta sopra l\'avviso e lo vedi intero.', segnalazione: 1453 },
        { testo: 'Se chiedi a Filo dove finiscono le tue chat, adesso ti dice come stanno le cose: restano salvate sul tuo computer, ma per risponderti e per dare un nome a ogni chat le legge un modello, come tutto quello che gli chiedi. Lo stesso vale per il quaderno delle memorie e per l\'Aiuto. Prima diceva che nessuna chat usciva dal computer.', segnalazione: 1452 },
        { testo: 'Coi crediti di Filo funzionano i modelli di Anthropic, quelli a pesi aperti e pochi altri ammessi per nome. Se nelle Opzioni scegli un modello diverso, come GPT, i crediti non si spendono e Filo ti dice come usarlo lo stesso: con una tua chiave OpenRouter nella pagina Crediti, oppure scegliendone un altro. E il tasto «Prova» accanto a un modello nelle Opzioni ora funziona coi crediti di Filo anche se non hai una chiave tua.', segnalazione: 830 },
        { testo: 'Quello che scrivi nelle pagine di Filo non si perde più se chiudi la scheda col mouse, chiudi la finestra o esci da Filo subito dopo: vale per le impostazioni, il testo e il nome di un documento dell\'Editor e le correzioni del Correttore.', segnalazione: 1121 },
        { testo: 'In Preferenze, Opzioni, Altro e Sicurezza la scritta «Salvato» compare per l\'ultima cosa che hai toccato, non per una modifica di prima.', segnalazione: 1121 },
        { testo: 'Quando l\'Aiuto fa dei passi da solo, come aprire una sezione dopo l\'altra, dopo 20 di fila si ferma e ti chiede se continuare. Così una pagina non può fargli spendere i tuoi crediti mentre non tocchi niente.', segnalazione: 1049 },
        { testo: 'Quando Filo ti chiede conferma su un testo che non ha scritto lui, come uno stile, una cosa da ricordare, una segnalazione a tuo nome, un link, un comando, una cartella o il nome di un file, di una finestra o di una rete, quel testo sta in un riquadro tutto suo e le spiegazioni di Filo restano fuori. Vedi a colpo d\'occhio cosa stai confermando, anche sopra i siti, e di una segnalazione vedi anche il titolo.', segnalazione: 592 },
        'Nelle mail, nelle chat come WhatsApp Web e nei messaggi su più righe lo zigzag blu del correttore sta sotto la parola sbagliata. Prima, dopo un a capo, finiva sulla riga sopra, e nelle caselle che scorrono spariva.',
        { testo: 'Se Anthropic non risponde, una funzione che usa Claude ti dice che quel modello lo serve solo Anthropic e dove sceglierne un altro, invece di un generico «riprova». Se nella catena hai messo un altro modello, passa a quello.', segnalazione: 829 },
        { testo: 'Detta e Incolla funzionano anche sui siti a cui hai negato microfono o appunti, e il sito non li riceve nemmeno mentre detti o incolli.', segnalazione: 586 },
        { testo: 'Un riquadro di un altro sito dentro una pagina non può più chiederti le notifiche col nome del sito che stai guardando.', segnalazione: 586 },
        { testo: 'La pulizia delle schede, automatica o chiesta con /pulisci, non chiude più una scheda in cui hai scritto o incollato un testo senza inviarlo: un modulo, un commento, un editor di testo o di codice, anche dentro un riquadro. Il testo resta lì finché non lo mandi o non chiudi tu la scheda.', segnalazione: 824 },
        { testo: 'L\'archivio che esporti da Sicurezza non porta più le tue chiavi API, nemmeno quelle copiate o scritte in chat, a meno che tu non spunti «Includi le chiavi». Importarlo non tocca le chiavi che hai già. Gli archivi fatti prima le contengono, quindi trattali come una password. Su un computer senza portachiavi di sistema, Filo ti dice una volta che salva le chiavi in chiaro.', segnalazione: 905 },
        { testo: 'Filo non chiede più a Google le icone dei siti che ti suggerisce nella home o che apre per te in chat, e Google non vede più quali siti frequenti. Usa quelle già viste nelle tue schede, nell\'archivio e nelle pagine salvate, o le chiede al sito stesso.', segnalazione: 848 },
        'Il menu del tasto destro non esegue più un clic su una voce che la pagina stava coprendo con qualcosa di suo: il menu si chiude e te lo dice.',
        'Il menu del tasto destro funziona anche nei campi delle finestre che un sito apre sopra la pagina, come quelle di accesso o di iscrizione. Prima compariva grigio, sotto la finestra, e non rispondeva.',
        'Sui siti che ingrandiscono o rimpiccioliscono da soli tutta la pagina il menu del tasto destro si apre dove hai cliccato. Prima poteva finire lontano o fuori dallo schermo.',
        { testo: 'Se chiedi un comando mentre la modalità terminale è spenta, Filo torna a spiegarti perché non è partito, e il riquadro ti porta dove si accende. Prima restava un «Azione non riuscita» che non diceva niente a chi non sapeva dell’esistenza di quell’interruttore.', segnalazione: 567 },
        { testo: 'Quando confermi un’impostazione dopo che Filo ha già risposto, la riga in cima al blocco del lavoro la conta, invece di restare su «Come ha lavorato».', segnalazione: 567 },
        { testo: 'Quando confermi un’azione nel popup, il diario del lavoro la registra e il bottone diventa la ricevuta di quello che è successo. Se invece non riesce, il bottone ti dice perché, al posto di un semplice «Non eseguita».', segnalazione: 567 },
        { testo: 'Il riordino delle schede che non riesce a partire te lo dice, invece di rispondere «nessuna scheda da archiviare» come quando è andato tutto bene e non c\'era niente da chiudere. Vale dalla chat, dal suggerimento della home e da «/pulisci».', segnalazione: 567 },
        { testo: 'Se chiedi «portami alla home» mentre sei già nella home, Filo non ricarica più la pagina: prima si portava via quello che aveva appena fatto e la risposta, prima che tu potessi leggerle. Ora te lo dice, e sotto la risposta hai un bottone per svuotare la conversazione quando hai finito.', segnalazione: 567 },
        { testo: 'Se chiedi in chat di spegnere i controlli di rete o il giudizio AI sui siti, il riquadro di conferma ti dice quale nome usciva dal computer e verso chi. Quello che chiede di scrivere «conferma» per abbassare una protezione spiega il motivo una volta sola.', segnalazione: 835 },
        { testo: 'Se chiedi a Filo di bloccare un sito mentre il blocco dei siti è spento, ti avvisa che il sito si apre ancora e ti propone di riaccenderlo. Vale anche per le liste pubbliche, i controlli di rete e il giudizio AI chiesti con il loro interruttore principale spento.', segnalazione: 835 },
        { testo: 'Fra i siti fidati per i programmi scaricati non entra più un servizio che ospita i siti di chiunque, come github.io o vercel.app. Filo ti dice perché e ti propone il sito preciso, per esempio quello da cui hai appena scaricato. Anche se ti fidi di google.com o di Discord, un programma che chiunque condivide su Google Drive o negli allegati di Discord ti viene chiesto. E un programma che arriva da un riquadro dello stesso sito non viene più detto «da una pagina con parti di altri siti».', segnalazione: 876 },
        { testo: 'Fra i siti dove tieni l\'accesso puoi scrivere il nome che vedi o incollare l\'indirizzo dalla barra, come mail.google.com: l\'elenco mostra il sito che resta connesso, qui google.com. E se avevi aggiunto gmail.com, adesso ti tiene davvero connesso a Gmail.', segnalazione: 876 },
        { testo: 'Su Windows, se un programma lanciato dal terminale esce con un errore, il comando risulta fallito anche quando dopo c\'è altro che riesce, come una compilazione fallita seguita da un messaggio di fine o uno script che termina con quella compilazione. Prima risultava riuscito, sia a Filo sia nel terminale che usi tu.', segnalazione: 718 },
        { testo: 'Con il computer sotto sforzo il blocco del lavoro di Filo poteva perdere la nota scritta a metà turno o l\'ultimo ragionamento prima della risposta. Adesso li tiene tutti.', segnalazione: 1321 },
        { testo: 'Un sito che non manda mai la sua icona finisce di caricarsi lo stesso. Prima Filo aspettava l\'icona per dare il colore alla scheda, e la pagina poteva restare in caricamento a lungo.', segnalazione: 1456 },
        { testo: 'La scheda di un sito che non ha un\'icona mostra un piccolo globo, come nella home, invece di uno spazio vuoto.', segnalazione: 1460 },
        { testo: 'Su una finestra bassa, per esempio un portatile con lo schermo ingrandito, la colonna a destra della home non taglia più a metà le voci sotto l\'ora. Quello che resta sotto sfuma, e scorrendo lo ritrovi.', segnalazione: 1460 },
        { testo: 'Se rifai l\'intervista di benvenuto, resta nella sua scheda: le altre chat restano come sono, anche ricaricate o riaperte dalla Cronologia, e quello che ci scrivi nel frattempo resta lì. Se la lasci a metà, la home te lo ricorda. «Riprendiamola» sulla home riparte dalla domanda dove l\'avevi lasciata, non dall\'inizio. In Preferenze togli con la × ogni intervista conservata, e alla prima risposta quello che Filo ricorderà di te compare in una riga con «Annulla», senza riquadri da confermare.', segnalazione: 1297 },
        { testo: 'Nel riquadro delle risposte di Approfondisci e Traduci la riga per la domanda successiva è alta quanto il tasto d\'invio. Il suggerimento si legge intero, senza frecce di scorrimento accanto.', segnalazione: 853 },
        { testo: 'In chat Filo non aspetta più il server dei crediti prima di risponderti. Usa l\'ultimo saldo letto, lo aggiorna mentre scrivi e, se il server è solo lento, non ti dice più che non risponde. Se paghi con la tua chiave OpenRouter, la pagina Crediti e la chat ti dicono che le richieste le paga la chiave e che quei crediti sono di prova, non soldi che spendi. Quando riscatti un invito, la conferma dice che i crediti di prova lasciano il posto a quelli d\'ingresso.', segnalazione: 1353 },
        { testo: 'Una chat che parla di qualcosa con un nome corto, come lo Zen, SQL o l’AI, adesso si ritrova anche con una frase intera («la chat sullo Zen»), sia chiedendolo a Filo sia in «Cerca nel filo».', segnalazione: 1295 },
        { testo: 'Se un comando lento finisce dopo che hai cambiato discorso, il suo esito si legge una volta sola, sotto il comando che l’ha chiesto, e non in mezzo alla conversazione nuova.', segnalazione: 1295 },
      ],
    },
    {
      version: '0.2.242', date: '2026-10-16',
      features: [
        { testo: 'Puoi togliere dal computer, in un colpo, tutto quello che Filo sa di te. In Sicurezza, sotto Esporta e Importa, c\'è «Cancella tutti i dati di Filo». Ti propone di esportare prima, ti dice cosa sparisce e parte solo quando scrivi «conferma». Poi Filo si riapre come appena installato. I tuoi crediti restano, a meno che tu non scelga di cancellare anche la loro identità. Se lo chiedi in chat, Filo ti porta a quel tasto.', segnalazione: 850 },
        { testo: 'Sotto ogni risposta nel riquadro di Spiega e Traduci c\'è «Copia». Un clic mette il testo negli appunti senza asterischi o simboli di formattazione, pronto da incollare dove ti serve.', segnalazione: 846 },
        { testo: 'Le pagine salvate per dopo si ritrovano chiedendolo a Filo. Scrivi in chat «dov\'era quella ricetta che avevo salvato?» o «aprimi le pagine salvate sul campeggio» e Filo ti mostra quelle giuste da cliccare, o ti dice che non ce ne sono. «Aprila» la apre e la toglie da «Aperti per dopo», come il clic sulla lista. Sopra una pagina basta dire all\'Aiuto «salvala per dopo». La mette da parte con l\'anteprima, come il menu, e chiude la scheda.', segnalazione: 845 },
        { testo: 'In «Aperti per dopo» il tasto destro su una pagina salvata ti lascia aprirla tenendola in lista, copiarne il link, spostarla in un\'altra categoria o in una nuova, e rimuoverla. Se la rimuovi per sbaglio, «Annulla» nell\'avviso la rimette dov\'era. Il menu si apre anche da tastiera, col tasto Menu o Maiusc+F10.', segnalazione: 844 },
        { testo: 'Puoi spegnere Filo su un sito col tasto destro sulla pagina, «Spegni Filo su questo sito», o chiedendolo a Filo («spegni Filo su docs.google.com»). Lì il tasto destro lascia il clic al sito, e dove il sito non ha un suo menu trovi «Riaccendi Filo su questo sito». Le schede già aperte cambiano subito, senza ricaricare. Nella pagina Altro, sotto «Siti dove Filo è spento», puoi incollare un indirizzo intero e Filo lo riduce al nome del sito. Prima un indirizzo incollato lì non spegneva niente.', segnalazione: 843 },
        { testo: 'F11 mette Filo a schermo intero, come negli altri browser, e premuto di nuovo lo toglie. Su Mac il tasto è Ctrl+Cmd+F. Funziona su qualunque pagina, anche mentre scrivi, ed Esc continua a farti uscire.', segnalazione: 858 },
        { testo: 'Le scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto adesso le scegli tu. In Preferenze, nelle impostazioni avanzate, clicchi la combinazione e premi i tasti nuovi, oppure lo chiedi a Filo: «metti la traduzione su Ctrl+Maiusc+Y» (su Mac Cmd al posto di Ctrl). Se quei tasti li usa già Filo o il sistema, Filo te lo dice e tiene quelli di prima. Il menu del tasto destro e l\'elenco in Opzioni → Altro mostrano i tasti che hai scelto.', segnalazione: 842 },
      ],
      fixes: [
        { testo: 'Su alcuni siti Esc non chiudeva il menu del tasto destro né gli altri riquadri di Filo, e a schermo intero ti faceva uscire lasciandoli aperti sopra la pagina. Adesso il primo Esc chiude il riquadro e lo schermo intero resta. Con l\'Esc dopo esci.', segnalazione: 859 },
        { testo: 'Nell\'Editor Ctrl+Shift+T, W, L e R non si possono più dare a un modulo: Filo ti dice che aprono una scheda, la chiudono, portano alla home o ricaricano la pagina. Prima si salvavano senza avvisi e alla pressione facevano quello invece del modulo.', segnalazione: 842 },
      ],
    },
    {
      version: '0.2.241', date: '2026-10-15',
      features: [
        { testo: 'Chiedi all\'Aiuto di una scheda «quando l\'ho aperta?» e ti dice giorno, ora e quanto tempo è passato, per la scheda e per la pagina che stai guardando, anche se nel frattempo hai chiuso e riaperto Filo.', segnalazione: 826 },
        { testo: 'Puoi cambiare anche il font dei link, la durata delle animazioni e l\'intensità delle ombre, dalle Preferenze o chiedendolo a Filo. «Togli le animazioni» le spegne in tutta l\'app, «animazioni più lente» le rallenta.', segnalazione: 837 },
        { testo: 'Filo può guardare una finestra aperta sul computer, o lo schermo intero, e dirti cosa c\'è scritto. Chiedilo in chat, per esempio «cosa mi sta chiedendo questa finestra?» o «leggimi l\'errore di Word». Si accende in Preferenze, alla voce «Guardare lo schermo», e la prima volta che guarda la finestra di un\'altra app ti chiede l\'OK. Guarda soltanto: non clicca e non salva l\'immagine.', segnalazione: 778 },
        { testo: 'Di\' a Filo «tienimi sempre aperta WhatsApp» e la pulizia automatica delle schede non la archivia più, nemmeno quando riapri Filo o usi /pulisci. I siti che tieni aperti li trovi in Preferenze, sotto «Memoria di Filo»: li togli da lì o dicendo «non tenerla più aperta».', segnalazione: 823 },
      ],
      fixes: [
        { testo: 'Se chiedi a Filo di spegnere l\'Aiuto, adesso si spegne davvero. La voce «Aiuto» sparisce dal tasto destro sulla pagina e sulla linguetta, e la scorciatoia non lo apre più. Prima Filo diceva «fatto» e l\'Aiuto restava. Lo riaccendi chiedendolo, o con l\'interruttore in Preferenze, nelle Impostazioni avanzate, dove trovi anche quelli del correttore ortografico e delle categorie automatiche di «Aperti per dopo».', segnalazione: 841 },
        { testo: 'La protezione dal fingerprinting copre anche l\'impronta audio calcolata come fa la maggior parte degli script di tracciamento. Prima quegli script leggevano il suono della tua macchina prima che Filo ci aggiungesse il rumore, e potevano riconoscerti da un sito all\'altro.', segnalazione: 797 },
      ],
    },
    {
      version: '0.2.240', date: '2026-10-15',
      features: [
        { testo: 'Ogni versione di Filo su GitHub ha una sezione «Verifica» con l\'impronta di ogni file da scaricare e il link alla costruzione pubblica che l\'ha prodotto. Se il file che hai scaricato ha la stessa impronta, è quello costruito dal codice pubblico.', segnalazione: 785 },
        { testo: 'Nella schermata Mazzi ogni mazzo mostra quanto costa in tutto, senza doverlo aprire. Se di qualche carta il prezzo non è noto, davanti al totale c\'è «≥». Col tasto destro su un mazzo lo puoi anche esportare come lista o rinominare, oltre a duplicarlo ed eliminarlo.', segnalazione: 790 },
        { testo: 'Nelle Opzioni, accanto a ogni modello di ogni funzione, vedi quanto costa usarla, per esempio «≈ 3 crediti» per un messaggio in chat. Se scegli un modello che costa molto più di quello predefinito, sotto compare per quanti messaggi ti bastano i crediti che hai. Se usi i tuoi modelli puoi cambiarli anche chiedendolo a Filo, e la conferma ti dice le stesse cifre. Con una tua chiave OpenRouter il costo è in dollari.', segnalazione: 819 },
        { testo: 'Nel Deck builder MTG il calcolatore di probabilità ti lascia scegliere la partita (a più giocatori, oppure a due iniziando tu o l\'avversario), quante volte rifai la mano e cosa deve avere per tenerla, e le carte che peschi in più. Puoi dirlo anche in chat, per esempio «in 1 contro 1 andando per secondo, con un mulligan se ho meno di 2 terre».', segnalazione: 791 },
        { testo: 'Quando i crediti di Filo stanno per finire, Filo te lo dice prima, una volta: quanti ne restano, quando finiscono al ritmo di oggi e come farli durare, con quanto risparmi al giorno. Puoi passare a modelli più economici le funzioni che consumano di più, spegnere quelle automatiche, mettere una tua chiave o aspettare la quota della notte. Un clic applica, lo stesso pulsante rimette com\'era, e lo puoi chiedere anche a parole («sì, usa i modelli più economici»). Soglie e avviso li cambi in Preferenze o chiedendolo a Filo. Lì puoi anche spegnere la spiegazione che Filo prepara appena selezioni un testo: partirà solo dal tasto destro, e spendi meno.', segnalazione: 818 },
      ],
      fixes: [
        { testo: 'Quando Filo riordina le schede per colore, i siti bianchi come Wikipedia vanno in testa e quelli neri come GitHub dopo l\'ultimo colore. Prima finivano in coda, mescolati alle schede senza icona. Ogni giorno della Cronologia segue lo stesso ordine.', segnalazione: 822 },
        { testo: 'Nel Deck builder MTG il calcolatore di probabilità conta la pescata del primo turno, come in una partita Commander vera, e il mulligan mette le carte in fondo al mazzo come vuole la regola attuale. Prima le probabilità uscivano più basse del vero.', segnalazione: 791 },
        { testo: 'Chiedi a Filo «mi protegge dai siti truffa?» o «come tolgo questo avviso?» e ti risponde con quello che fa davvero: cosa controlla, i due livelli di avviso, cosa esce dal computer e dove si spegne. Le descrizioni nella pagina Sicurezza adesso dicono la stessa cosa.', segnalazione: 815 },
        { testo: 'Se il modello scelto per una funzione lo servono solo fornitori che Filo esclude, la chat, la funzione e il tasto «Prova» delle Opzioni ti dicono quale modello è e dove sceglierne un altro. Prima un messaggio generico ti invitava a riprovare, e riprovare non serviva.', segnalazione: 828 },
      ],
    },
    {
      version: '0.2.239', date: '2026-10-15',
      features: [
        { testo: 'Quando riapri Filo la scheda che stavi guardando arriva per prima. Le altre si caricano dopo, due alla volta, a partire da quelle accanto, e finché aspettano portano il nome del sito. Se ne apri una che non è ancora pronta, si carica subito.', segnalazione: 1127 },
        { testo: 'L\'Aiuto di una scheda comincia a rispondere prima a ogni passo, perché la foto della pagina che manda al modello adesso pesa molto meno. Si sente di più sugli schermi con la scala al 125% o più.', segnalazione: 1142 },
        { testo: 'La scheda nuova compare subito. Filo ne tiene una pronta in ogni finestra, anche in incognito, e Ctrl+T, il «+» o la chiusura dell\'ultima scheda ti mostrano la home già disegnata invece di un attimo di vuoto.', segnalazione: 1128 },
      ],
      fixes: [
        { testo: 'Nel terminale della home un comando valido non diventa più rosso quando il computer è lento a controllarlo. Il rosso compare solo se Filo ha verificato che il comando non esiste.', segnalazione: 1176 },
        { testo: 'Una password o un\'immagine tolta dalla cronologia appunti resta tolta anche se è ancora negli appunti e la incolli di nuovo, pure dopo aver chiuso e riaperto Filo.', segnalazione: 256 },
      ],
    },
    {
      version: '0.2.238', date: '2026-10-07',
      features: [
        { testo: 'Sui siti con un loro menu del tasto destro, come Google Docs e Figma, il menu di Filo ha in cima «Menu di Google Docs»: un clic e si apre quello del sito, nello stesso punto. Se lo scegli spesso, Filo ti propone di aprirlo subito col tasto destro, e quello di Filo resta a Shift + tasto destro. Cambi idea dalle Preferenze, dal menu di Filo su quel sito o chiedendolo a Filo.', segnalazione: 975 },
        { testo: 'Le chat che fai nell\'Editor, nei Mazzi e nell\'Aiuto sopra un sito compaiono nella home come una riga, per esempio «4 messaggi nell\'Editor su tesi». La apri con un clic e rileggi lo scambio. Filo sa che c\'è stata e, se gliene chiedi, la ritrova senza che tu la ripeta.', segnalazione: 974 },
        { testo: 'L\'accesso a Filo con Google adesso si fa in una scheda di Filo. Appena hai scelto l\'account la scheda si chiude da sola, e YouTube, Gmail e Drive nelle schede sono già collegati allo stesso account, senza un secondo accesso. Se avevi già fatto l\'accesso a Filo, nel menu dell\'account trovi «Collega anche i prodotti Google». Uscire da Filo non ti fa uscire da Google nelle schede. Se Google non accetta l\'accesso dentro Filo, Filo lo apre nel browser come prima e te lo dice. In Privacy massima Google e YouTube tengono i cookie nello stesso spazio, e dopo l\'accesso Google entra fra i siti fidati, così l\'accesso resta.', segnalazione: 1123 },
        { testo: 'Chiedi a Filo un tuo documento descrivendolo, anche a voce: «mi serve la bolletta della luce di marzo». Lo trova leggendo il contenuto dei file in Documenti, Download e Scrivania, anche se si chiama «scan_00231.pdf», e ti risponde col file da aprire con un clic. Le cartelle si cambiano in Preferenze, e il testo dei documenti resta sul tuo computer.', segnalazione: 947 },
        { testo: 'Il documento lo trova anche l\'Aiuto di una scheda, mentre compili un modulo su un sito: chiedigli la bolletta, dai l\'OK, e trascina il file che ti propone nel campo per caricarlo.', segnalazione: 947 },
        { testo: 'Filo legge anche i documenti Word (.docx) e LibreOffice (.odt), oltre ai PDF e ai file di testo.', segnalazione: 947 },
        { testo: 'Filo ricorda quello che vi siete detti negli ultimi giorni anche in una scheda nuova. Se ieri gli hai detto che hai l\'esame, oggi lo sa senza che tu lo ripeta. Quando chiedi qualcosa di più vecchio ritrova da solo il pezzo di conversazione che serve, e nel blocco di attività vedi quale. Puoi chiedergli anche le pagine che hai visitato, per esempio «quella pagina sulle orche che ho chiuso ieri», e te la riapre. Quanti giorni ricorda lo scegli in Preferenze, Impostazioni avanzate.', segnalazione: 868 },
        { testo: 'Su Windows e Linux, quando una versione nuova di Filo è pronta te lo dice un avviso in basso a destra, e nella home resta una carta con «Riavvia e aggiorna» finché non la installi. Puoi anche scrivere a Filo «aggiornati». Su Windows, se non lo premi, la versione nuova si installa la prossima volta che apri Filo: vedi la barra di avanzamento per una decina di secondi e poi Filo si riapre da solo. Prima si installava di nascosto quando lo chiudevi, e se lo riaprivi in quel momento Windows diceva che il collegamento non funzionava. Chi preferisce il modo di prima lo rimette in Preferenze, Impostazioni avanzate.', segnalazione: 1039 },
        { testo: 'Nella pagina Trasparenza, «Come si sostiene» adesso dice come stanno le cose oggi. Finché Filo non chiede pagamenti è tutto offerto, e se usi una tua chiave OpenRouter paghi solo quella. Se chiedi a Filo quanto costa, ti risponde con le stesse parole.', segnalazione: 888 },
        { testo: 'La suoneria del timer e delle sveglie ha il suo volume, in Preferenze accanto alla scelta del motivo, e lo stesso vale per il suono delle notifiche. Puoi girare le manopole o chiederlo a Filo: "abbassa il volume della suoneria", "metti la suoneria delicata", "azzera il volume delle notifiche". A zero resta muta.', segnalazione: 667 },
        { testo: 'La pagina dei file scaricati adesso si chiama «Download»: nella home, nel menu App e sulla scheda. E nella home non trovi più il tasto dei download in alto, che ripeteva quello che vedi già nelle carte.', segnalazione: 1112 },
        { testo: 'Su Mac Cmd+← e Cmd+→ tornano indietro e vanno avanti come in Safari e in Chrome, quando non stai scrivendo. In un campo di testo portano il cursore a inizio o fine riga, come sempre.', segnalazione: 685 },
        { testo: 'Quando un post o un video di un altro sito resta vuoto e Filo non lo conosce, la foto che manda a un modello per capire se sono i cookie la puoi spegnere: in Sicurezza, sotto i cookie, «Riconosci con un modello i contenuti incorporati rotti», o chiedendolo a Filo. Da spento quel riquadro lo riattivi col tasto destro.', segnalazione: 1084 },
        { testo: 'In Impostazioni → Sicurezza c\'è "Cronologia appunti": vedi tutto quello che hai copiato di recente, togli una voce sola o svuoti tutto. Prima ci si arrivava solo dal menu del tasto destro dentro un campo di testo, quindi una password copiata mentre leggevi una pagina non si riusciva a togliere.', segnalazione: 256 },
        { testo: 'Nella stessa pagina c\'è un campo per cercare fra le voci copiate: con la cronologia piena trovi subito quella da togliere, senza scorrerle tutte.', segnalazione: 256 },
        { testo: 'Cliccando una voce della cronologia la rimetti negli appunti, pronta da incollare dove vuoi.', segnalazione: 256 },
        { testo: 'Nella cronologia del menu "Incolla" le immagini copiate si vedono in miniatura: due schermate copiate una dietro l\'altra non si leggono più tutte e due "Immagine".', segnalazione: 256 },
        { testo: 'Nel terminale della home, se incolli in un comando un percorso con spazi, per esempio la tua cartella utente con nome e cognome, Filo lo mette fra virgolette e le vedi prima di premere Invio. Se un comando scritto a mano fallisce perché le virgolette mancavano, sotto l\'errore trovi lo stesso comando corretto: premi «Esegui» e parte.', segnalazione: 968 },
        { testo: 'Quanto Filo fa da solo lo scegli con un clic durante l\'intervista di benvenuto, e poi lo cambi in Preferenze, sotto «Autonomia di Filo». La casella dove scrivi nella home non lo mostra più.', segnalazione: 1188 },
        'Col tasto destro su un\'immagine Filo riconosce anche quelle fatte con Stable Diffusion o FLUX che hanno perso le etichette: legge il marchio invisibile che questi programmi scrivono nei pixel, e lo dice in cima alla descrizione. Te lo dice anche in chat, se gli chiedi se l\'immagine è fatta con l\'AI. Un ritaglio o un ridimensionamento cancellano il marchio, quindi se non compare niente non vuol dire che la foto sia vera.',
        'Quando una risposta di Filo è più lunga del tetto si ferma e te lo dice, con «Continua» per farla finire. Prima arrivava tagliata come se fosse intera. Vale per la chat della home, i riquadri delle spiegazioni, l\'Aiuto, l\'Editor e i Mazzi. Il tetto lo cambi in Preferenze, «Quanto può essere lunga una risposta», o chiedendolo a Filo.',
      ],
      fixes: [
        { testo: 'Nella home il riquadro del Bluetooth e del Wi-Fi si chiude con Esc anche se lo premi appena aperto. Mentre legge dispositivi e reti non copre più la sua voce, e un clic sulla voce non nasconde il Bluetooth per sbaglio.', segnalazione: 1223 },
        { testo: 'Sui siti che si aggiornano di continuo, come X, Reddit, Gmail o le chat dal vivo, Filo non ricontrolla più tutta la pagina in cerca del banner dei cookie a ogni aggiornamento. Le schede consumano meno processore e batteria, e Filo rifiuta lo stesso un banner che ricompare.', segnalazione: 1106 },
        { testo: 'Esc chiude anche gli altri menu di Filo se lo premi subito dopo averli aperti: in Download, nei Mazzi, nell\'Editor, in Cronologia, nella pagina dei crediti e nel riquadro per rinominare un file. Prima a volte il menu restava aperto.', segnalazione: 1219 },
        { testo: 'Se apri una scheda nuova mentre Filo ti risponde durante l\'intervista di benvenuto, la risposta arriva una volta sola. Prima la scheda nuova rimandava lo stesso messaggio e Filo rispondeva due volte.', segnalazione: 1219 },
        { testo: 'Per controllare un sito Filo non riapre più di nascosto la pagina che stai visitando, come faceva coi siti in http e con quelli che avevano un indizio sospetto. Un link di conferma, o con un codice che vale una volta sola, adesso parte una volta sola. In incognito il controllo dei siti pericolosi non chiede più il giudizio di un modello e non consuma crediti. In Sicurezza non c\'è più l\'interruttore «Apri i link sospetti in una finestra isolata»: non comandava più niente.', segnalazione: 1081 },
        { testo: 'Se Filo non apre un indirizzo per sicurezza adesso te lo dice con un avviso. Vale per i file del computer, le cartelle di rete e i collegamenti dei siti che lanciano un\'altra app, come Zoom. Prima il clic non faceva niente e sembrava che Filo non funzionasse.', segnalazione: 482 },
        'Un sito non può più premere da sé i pezzi di Filo che compaiono nella sua pagina: la conferma di «Salva per dopo», la parte di schermo da catturare o trascrivere, i bottoni del QR e quelli sotto le risposte dell\'Aiuto. Vanno avanti solo col tuo clic o col tuo tasto.',
        { testo: 'Dopo aver letto un documento o una pagina, Filo non apre più senza chiedertelo un link che contiene un dato che gli hai scritto in chat, come il numero di telefono, l\'indirizzo di casa o una password. Vale anche per i link che scrive nelle risposte e nei suggerimenti della home, quando li clicchi. Ti mostra l\'indirizzo intero e decidi tu. Se il dato sta nella richiesta che hai appena fatto, il link si apre subito.', segnalazione: 868 },
        { testo: 'Su Windows, in fondo alla home, quando il computer è collegato al Wi-Fi vedi l\'icona del Wi-Fi col nome della rete. Prima mostrava un globo anche col Wi-Fi collegato.', segnalazione: 1114 },
        { testo: 'Filo vede ancora le foto che gli mandi in chat anche nei messaggi dopo, e puoi continuare a chiedergli di quello che c\'è dentro; riaprendo la chat le ritrovi anche tu. Prima dal secondo messaggio diceva di non vederle. Dopo una ventina di messaggi, o se riapri Filo, non le ha più davanti, ma sa che c\'erano e ti chiede di rimandarle se gli servono.', segnalazione: 1166 },
        { testo: 'Lettura ad alta voce e dettatura partono solo se Filo ammette tutti i fornitori che servono il modello. Prima ne bastava uno, e la tua voce poteva finire a quello escluso. Con un modello così Filo ti dice perché non parte, e lo vedi già quando lo scegli, nelle Opzioni o da «Detta» col tasto destro.', segnalazione: 1141 },
        { testo: 'Mentre scorri o scrivi in una pagina, Filo non ridisegna più la barra delle schede e non risalva i suoi dati a ogni movimento. Menu e chat rispondono senza scatti e la batteria dura di più.', segnalazione: 1089 },
        { testo: 'Preferenze, Modelli e le altre pagine di Filo si aprono un po\' più svelte dalla terza volta in poi. Filo tiene da parte il loro codice già preparato e non lo rifà a ogni apertura.', segnalazione: 1091 },
        'Il tasto destro su una scheda o su un avviso e i menu Impostazioni, App e Profilo si aprono appena fai clic, anche sui computer lenti. Prima ogni apertura ricostruiva il menu da capo e poteva farti aspettare quasi un secondo.',
        { testo: 'Un problema passeggero del server di accesso non ti fa più uscire dal tuo account e non ti fa perdere i crediti. Prima ti buttava fuori, e la pagina Crediti ti invitava a ricominciare da zero. Adesso dice che il servizio non risponde, e appena torna funziona tutto come prima. Se il computer non riesce più a leggere i dati di accesso salvati, per esempio dopo un cambio del portachiavi, Filo li tiene da parte invece di cancellarli, e appena tornano leggibili riparti da dove eri. E ricominciare con un nuovo invito chiede una conferma.', segnalazione: 1085 },
        { testo: 'Importare un backup vecchio non riporta più indietro la spesa del mese, i crediti e le schede aperte. Dal backup tornano le sveglie e i timer che devono ancora suonare, mentre quelli già scaduti non ripartono a suonare.', segnalazione: 1088 },
        { testo: 'Se l\'archivio di un backup è rovinato, o è stato ricompresso in un formato che Filo non legge, la conferma ti dice quante immagini mancano prima che tu dica sì. Al loro posto non compare più un nome di file.', segnalazione: 1088 },
        { testo: '«Annulla l\'ultimo cambio» toglie davvero il timer o la regola del proxy che hai aggiunto per ultimi. Prima Filo vedeva solo il primo che aggiungevi, e poteva togliere il timer sbagliato.', segnalazione: 1088 },
        { testo: 'Quando le pagine salvate per dopo arrivano a 1000, Filo ti dice quale pagina esce dall\'elenco: la più vecchia. Prima spariva senza avviso.', segnalazione: 1088 },
        { testo: 'La Cronologia AI tiene tutte le tue richieste: prima, oltre una certa dimensione, le più vecchie sparivano senza avviso. E Filo resta reattivo anche dopo settimane d\'uso, perché ogni modifica, anche solo di un\'impostazione, non riscrive più da capo tutta la cronologia. Anche con migliaia di voci la pagina della Cronologia AI si apre subito e la ricerca risponde a ogni lettera. E le richieste alla chat di Filo mostrano anche la tua domanda, che adesso puoi cercare.', segnalazione: 1065 },
        { testo: 'Quando un sito vuole creare, cambiare o cancellare file in una cartella che gli hai dato, per esempio quella delle foto da caricare, Filo te lo chiede prima nella striscia sotto le schede, col nome della cartella. La risposta vale per quel sito. Leggere i file che scegli e salvare un file dove dici tu restano senza domande.', segnalazione: 1069 },
        { testo: 'Se Filo si chiude di colpo mentre salva, o il disco è pieno, i tuoi dati non si perdono più. Il file di prima resta intatto finché quello nuovo non è scritto tutto, e se il disco non lascia salvare te lo dice un avviso. Se il file si rovina lo stesso, Filo riparte dalla sua copia di riserva e ti spiega cosa è successo. Prima ripartiva vuoto senza dire niente.', segnalazione: 1087 },
        { testo: 'Nella ricerca della cronologia degli appunti Ctrl+Z annulla quello che hai scritto, invece di riportarti alla pagina di prima.', segnalazione: 685 },
        { testo: 'La spiegazione che Filo prepara mentre selezioni e il correttore partono solo quando selezioni o scrivi tu. Un sito non li può più far partire da solo, e i tuoi crediti vanno solo a quello che usi.', segnalazione: 1070 },
        { testo: 'Al primo avvio Filo torna a presentarsi. L\'intervista di benvenuto parte e la prima home nasce dalle tue risposte; prima Filo restava muto e mostrava la home di chi non ha ancora i crediti, anche a chi li aveva. E appena un modello da chiamare c\'è, la home aperta se ne accorge da sola: non devi più ricaricarla o aprire una scheda nuova. Se invece manca davvero un modello, adesso la home lo scrive invece di parlare di crediti, e se a escluderli tutti è «solo modelli a pesi aperti» lo dice, così non vai a cercare l\'errore in una configurazione che è a posto. Lo stesso vale se invece di leggere scrivi nella barra, e vale anche quando la domanda parte dall\'Aiuto su una pagina qualunque: la risposta dice cosa manca e ti porta dove si sistema, invece di un «qualcosa è andato storto» e un «Riprova» che non poteva funzionare. E se cambi qualcosa nelle Opzioni e il motivo del silenzio diventa un altro, la home se ne accorge: non ti chiede più di fare una cosa che hai appena fatto.', segnalazione: 663 },
        { testo: 'Quando Filo non può rispondere, adesso te lo dice anche fuori dalla home. Il riquadro che spiega una parola selezionata, la dettatura, la trascrizione di una regione e la riscrittura di un testo scrivevano «il provider AI ha fallito», o la riga grezza del servizio con le parentesi graffe: adesso dicono cosa manca davvero, che siano i crediti finiti, l\'invito da riscattare o un modello da scegliere. E dove serve aprire una pagina di Filo per sistemarlo, il tasto per andarci è lì sotto.', segnalazione: 663 },
        'Il motore che apre le pagine web è passato all\'ultima versione stabile, che riceve ancora le correzioni di sicurezza. Quella di prima non le riceveva più.',
        { testo: 'La protezione dal fingerprinting copre anche le scene 3D che un sito disegna per riconoscere la tua scheda grafica, e i disegni che prepara senza mostrarli. Prima da lì passava la tua impronta vera. Se poi una pagina salva un\'immagine prima di cominciare a disegnare, la sua grafica 3D parte lo stesso, mentre con la protezione accesa restava bloccata.', segnalazione: 799 },
        { testo: 'Lo zoom risponde anche sui siti che mostrano il contenuto in un riquadro incorporato: dopo un clic lì dentro, i tasti dello zoom, la rotella con Ctrl (Cmd su Mac) e il clic sulla rotella funzionano come sul resto della pagina. E un sito non può più cambiarti lo zoom né spegnerne i comandi.', segnalazione: 686 },
        { testo: 'Il tasto destro apre il menu di Filo anche sulle pagine che si ricostruiscono da capo mentre le stai usando.', segnalazione: 686 },
        'Il tasto destro apre il menu di Filo anche sulla pagina di accesso di Google e sugli altri siti con le protezioni più rigide, dove prima non compariva niente. Lì adesso si aprono anche i riquadri di Filo, come la spiegazione e il feedback. E se il menu di Filo non riesce ad aprirsi, ne compare uno essenziale con le azioni del browser, come Copia, Incolla e Ricarica.',
        { testo: 'Su Linux il clic sulla rotella in un campo di testo incolla di nuovo il testo selezionato, anche dentro un riquadro incorporato. Fuori dai campi apre lo zoom come prima, e non incolla più niente nel campo dove stavi scrivendo.', segnalazione: 686 },
        { testo: 'Il clic sulla rotella su un link apre solo il link anche sui siti costruiti a componenti: prima apriva in più lo zoom. E con lo zoom aperto, un clic in un campo di testo lo chiude e ti lascia scrivere lì.', segnalazione: 686 },
        { testo: 'Il riquadro con la percentuale dello zoom resta della stessa misura a qualunque zoom. Prima al 300% copriva la pagina e al 33% non si leggeva.', segnalazione: 686 },
        { testo: 'Il timer e la sveglia suonano da qualunque scheda tu stia guardando, anche se la home non è aperta, e anche in una finestra incognito. Prima il suono usciva solo dalla home. Mentre suona, in cima alla finestra c’è il pulsante che la ferma, e finché suona quel pulsante resta a portata: se mandi qualcosa a tutto schermo Filo ne esce da solo. E se non hai nessuna finestra aperta dove quella scadenza si possa sentire, Filo ne apre una invece di restare muto.', segnalazione: 667 },
        { testo: 'Il riquadro che sceglie la tonalità esatta di un colore cambia solo il suo: gli altri colori che hai cambiato mentre era aperto restano dove li hai messi.', segnalazione: 667 },
        { testo: 'Col blocco dei popup acceso, una pagina non ti apre più schede nuove da sola, né il programma di posta. Ne apre una per ogni tuo clic, anche le finestrelle di condivisione, e quelle fermate le apri dall\'avviso con «Apri». Il collegamento che scegli si apre sempre, anche sui siti che a ogni clic provano ad aprire una pubblicità. Anche lo schermo intero lo prende solo dopo un tuo clic.', segnalazione: 737 },
        { testo: 'I pulsanti che aprono una ricevuta, un report o un pagamento in una finestra nuova funzionano: la scheda mostra quello che il sito ci scrive, e il sito la può richiudere. Una pagina che chiede di chiudersi chiude solo la sua scheda, non più tutto Filo.', segnalazione: 737 },
        { testo: 'Filo ti avvisa quando un sito si spaccia per un marchio famoso anche se sta su un servizio che ospita i siti di altri, come Weebly, Wix o Google Traduttore. Prima se ne accorgeva solo su pochi servizi, come GitHub Pages. Le immagini di Discord e le pagine dei marchi stessi su GitHub, come quelle di Google o Microsoft, non hanno più l\'avviso.', segnalazione: 730 },
        { testo: 'Il controllo dei siti pericolosi non manda più a Google gli indirizzi che visiti.', segnalazione: 813 },
        { testo: '«Accedi con Google» ti fa entrare anche su un secondo computer. Prima confermavi nel browser, ma Filo restava fuori e non te lo diceva; su Linux senza portachiavi succedeva a ogni riapertura. E il browser non ti chiede più il consenso a ogni accesso, solo quale account usare.', segnalazione: 1086 },
        { testo: 'Le schede in alto mostrano il titolo intero quando nella fila c\'è posto, e con tante schede aperte ne mostrano un pezzo più lungo. Prima una scheda si fermava alle prime lettere anche con mezza fila vuota.', segnalazione: 429 },
        { testo: 'La scheda aperta prende il colore della pagina anche quando la pagina lo cambia dopo il caricamento, per esempio accendendo il suo tema scuro.', segnalazione: 429 },
        { testo: 'La bozza di un feedback lasciata a metà resta sul sito dove l\'hai cominciata, e la ritrovi riaprendo il feedback lì. E sui siti la spiegazione, la Modifica e il feedback non prendono più lo stile della pagina: niente bottoni tutti maiuscoli o lettere spaziate.', segnalazione: 1071 },
        { testo: 'In Opzioni, se scegli per una funzione un modello che non la sa fare, come una voce per le spiegazioni, sotto il campo resta scritto perché. Prima il campo tornava com\'era senza dire niente.', segnalazione: 1165 },
        { testo: 'L\'Aiuto prende le istruzioni per assistenti solo dal sito su cui sei. Un sito non può più fargli leggere quello che c\'è sul tuo router o su altri dispositivi della rete di casa.', segnalazione: 1082 },
        { testo: 'Su Linux il correttore ortografico non scarica più i dizionari da Google, e su Windows nemmeno per le lingue che il sistema non corregge: quelli di italiano e inglese sono dentro Filo e funzionano anche senza rete.', segnalazione: 1084 },
        { testo: 'Quando riscatti un invito, la conferma dice quanti crediti d’ingresso ricevi. Prima nominava anche i crediti contati sul tuo computer, e sembrava che te li togliesse.', segnalazione: 1138 },
        { testo: 'Quando Filo ti mostra il file di cui parla o ti propone un evento per il calendario, la risposta resta nella chat sopra il bottone, anche se dopo qualcosa va storto. Prima a volte finiva chiusa nel blocco delle attività, e in chat restava solo «Ti ho messo anche il bottone per aprirlo».', segnalazione: 1167 },
        { testo: 'Anche le schede dei siti senza https mostrano la loro icona.', segnalazione: 1083 },
        { testo: 'La cronologia degli appunti non si sposta più mentre ci stai cliccando sopra: prima un doppio clic sul tasto che toglie una voce ne portava via due, quella che avevi puntato e la vicina, e non c\'era modo di riaverle. Lo stesso valeva se copiavi qualcosa in un\'altra scheda proprio mentre stavi per togliere una voce.', segnalazione: 256 },
        { testo: 'Prima di svuotare la cronologia degli appunti, Filo dice quante voci stanno per sparire; se hai una ricerca in corso avverte che spariscono anche quelle che il filtro sta nascondendo.', segnalazione: 256 },
        { testo: 'La cronologia appunti in Impostazioni → Sicurezza si aggiorna da sola: quello che copi mentre la pagina è aperta compare subito, e una voce tolta dal menu "Incolla" sparisce anche lì.', segnalazione: 256 },
        { testo: 'Una voce copiata fatta di soli spazi non è più una riga vuota senza spiegazione: adesso dice che sono spazi e quanti.', segnalazione: 256 },
        { testo: 'Una voce tolta dalla cronologia appunti resta tolta: se la stessa cosa è ancora negli appunti e la incolli con "Incolla", Filo non la rimette in cronologia.', segnalazione: 256 },
        { testo: 'Togliendo le voci della cronologia appunti con la tastiera il fuoco resta sulla lista, pronto per la voce dopo, anche se il mouse è fermo sopra le righe.', segnalazione: 256 },
        { testo: 'Le finestrelle di accesso, come quella di «Accedi con Google», hanno nel titolo il sito vero, e la pagina non può cambiarlo. Un sito non le apre più da solo. Senza un tuo clic la pagina chiesta si apre in una scheda, con l\'indirizzo in vista, oppure resta ferma se hai il blocco dei popup acceso.', segnalazione: 1066 },
        { testo: 'Nella chat dell\'editor la casella dove scrivi si allunga finché la domanda si legge tutta, anche con i caratteri più larghi di Linux. Prima si fermava a quattro righe e il testo scorreva dentro, con mezza chat vuota sopra.', segnalazione: 530 },
        'Quando chiedi a Filo di cambiare il limite di spesa mensile, la conferma scrive l\'importo all\'italiana: «2.500,50 €», non più «2500.50€». Il punto delle migliaia c\'è anche negli altri numeri da quattro cifre in su, come l\'attesa della barra laterale («1.500 ms») o i documenti letti in Preferenze, e la velocità della lettura ad alta voce si scrive con la virgola: «1,5×».',
        { testo: 'Su un sito il popup con cui Filo ti chiede conferma adesso compare sopra la pagina, dove il codice del sito non arriva. Una pagina scritta apposta non può più renderlo invisibile e mostrarti al suo posto un popup finto con un altro testo. Quello che leggi è quello che confermi.', segnalazione: 592 },
        { testo: 'Anche la proposta di aprire una pagina da un altro paese compare sopra la pagina: il sito non può nasconderla né rispondere al posto tuo.', segnalazione: 592 },
        { testo: 'Quando Filo propone di attivare i cookie di un contenuto incorporato, il «Sì» si conferma in un popup sopra la pagina. Un sito non può farti attivare i cookie mentre credi di rispondere a un\'altra domanda.', segnalazione: 592 },
        { testo: 'Quando correggi una parola, le sottolineature delle altre parole restano al loro posto. Prima le blu sparivano per qualche istante mentre Filo ricontrollava il testo, e le rosse dopo ogni correzione scelta col tasto destro. Una correzione presa dal menu adesso si annulla con Ctrl+Z (Cmd+Z su Mac).', segnalazione: 1111 },
        { testo: 'Nella barra laterale a scomparsa il nome di un\'icona sparisce appena sposti il puntatore dall\'icona, la premi o la barra si chiude. Prima poteva restare sopra la pagina anche a barra chiusa.', segnalazione: 1201 },
        { testo: 'Se mandi una segnalazione mentre quella di prima sta ancora partendo, parte anche lei. Prima restava ferma finché non ne mandavi un\'altra o non riaprivi Filo.', segnalazione: 1212 },
        { testo: 'Se Filo fa molti passi senza arrivare a una risposta, adesso lo scrive in chat e ti dà il tasto «Continua», che lo fa ripartire da dove era arrivato senza rifare le ricerche già fatte. Prima la conversazione poteva finire con «Ha cercato sul web 9 volte» e nient\'altro.', segnalazione: 557 },
        { testo: 'Nella Cronologia AI il filtro per tipo elenca ogni nome una volta sola, e scegliendo «Aiuto» vedi tutte le richieste fatte all\'Aiuto. Prima lo stesso nome poteva comparire due o tre volte, e ognuno mostrava solo una parte delle righe.', segnalazione: 481 },
        { testo: 'Se scrivi nelle Preferenze la tua chiave Tavily, le ricerche sul web di Filo usano quella. Prima Filo cercava sempre con la sua, e quando la esauriva passava a risultati peggiori anche se la tua avrebbe funzionato.', segnalazione: 1107 },
        'Quando Filo deve fare più ricerche o leggere più documenti per risponderti, li fa tutti insieme e la risposta arriva prima.',
        'Dopo una pausa il primo messaggio alla chat della home parte subito: Filo rilegge batteria, rete e Bluetooth appena entri nel campo, non quando premi Invio.',
        'Il correttore non butta più il controllo se nel frattempo hai continuato a scrivere: le parole da rivedere compaiono subito al loro posto. E un punto o uno spazio in più non lo fanno ripartire.',
        'Se il servizio dei modelli è sovraccarico per un attimo, Filo aspetta quanto chiede e riprova, invece di passare subito a un altro modello o darti errore.',
      ],
    },
    {
      version: '0.2.237', date: '2026-10-07',
      features: [
        { testo: 'Su ogni pagina, spingendo il mouse contro il bordo sinistro, si apre una barra con indietro, avanti, ricarica, home, incognito, schermo intero e chiudi scheda, e in fondo l\'ora, la cronologia, le app, il profilo e le impostazioni. La apri anche dalla linguetta a sinistra delle schede o con Ctrl+Shift+B (Cmd+Shift+B su Mac). Le icone del tasto destro si trascinano nella barra e ritorno, o lo chiedi a Filo a parole, e restano dove le metti. Col tasto destro su Indietro e Avanti vedi le pagine della scheda e ci torni con un clic, anche dopo un passaggio dalla home. In Preferenze → Impostazioni avanzate, col tasto destro sulla striscia o chiedendolo a Filo nascondi la striscia, spegni l\'apertura dal bordo o cambi quanto aspetta e quanto resta aperta.', segnalazione: 871 },
        { testo: 'Adesso scegli tu quanto Filo fa da solo. In Preferenze, sotto «Autonomia di Filo», ci sono Conservativo, Normale e Automatico, e il livello scelto si vede sempre nella nuova scheda, accanto a dove scrivi. A Normale Filo fa da solo le cose che si rimediano, come ricordarsi una regola o mandare la segnalazione che gli hai chiesto. Quando ha appena letto cose scritte da altri, come una pagina web, una ricerca o un documento, ti chiede di più, e il riquadro dice cosa ha letto.', segnalazione: 530 },
      ],
      fixes: [
        { testo: 'Con la protezione fingerprinting accesa, Filo dà un\'impronta diversa a ogni sito anche quando due siti stanno sulla stessa piattaforma, come due pagine su github.io o vercel.app, due negozi sotto .com.tw, .co.id o .com.co, o due indirizzi IP. Prima ricevevano la stessa, e uno script di tracciamento presente su entrambi li collegava. Le pagine di uno stesso sito restano con la stessa impronta.', segnalazione: 796 },
        { testo: 'Con i cookie su Privacy massima, un sito fidato scritto col suo indirizzo completo, come webmail.libero.it o mail.google.com, ti tiene connesso. Prima l\'elenco lo mostrava ma il sito ti faceva uscire a ogni visita.', segnalazione: 796 },
        { testo: 'Dopo «Traduci la pagina» l\'avviso non dice più che un riquadro è rimasto in lingua originale quando quel riquadro sullo schermo non c\'è, come gli spazi pubblicitari e i banner nascosti. I riquadri nascosti non si traducono e non si pagano. Se ne apri uno, il tasto destro offre di tradurlo.', segnalazione: 503 },
        { testo: 'Un sito messo fra i fidati per gli scaricamenti vale anche quando rimanda il file a un altro indirizzo, come fa github.com: il programma scende senza domande. Quando la domanda c\'è, nomina tutti e due i siti, per esempio «da github.com, servito da objects.githubusercontent.com», e lo stesso fanno l\'elenco degli scaricamenti e la domanda prima di aprirlo.', segnalazione: 588 },
      ],
    },
    {
      version: '0.2.235', date: '2026-10-06',
      features: [
        { testo: 'Se un post, un video o una mappa dentro la pagina di un altro sito non si vede perché Filo ne ha bloccato i cookie, sopra compare la domanda «Attivo i cookie di Instagram per questo contenuto?». Con «Sì» il contenuto si ricarica e funziona. Li togli col tasto destro sul contenuto o in Impostazioni, Sicurezza.', segnalazione: 760 },
        { testo: 'Nell\'intervista di benvenuto, quando dici a Filo come vuoi che ti scriva, lo stile si imposta subito senza riquadri da confermare. In chat leggi «Userò questo stile» con il testo esatto, e «Annulla» lo toglie.', segnalazione: 592 },
      ],
      fixes: [
        { testo: 'Un sito dal nome comune non passa pi\u00f9 per l\'imitazione di un marchio. team.com, email.com, apply.com, telegraph.co.uk e le altre parole vicine a Steam, Gmail, Apple o Telegram aprivano il blocco a tutta pagina, quello che si toglie solo scrivendo \u00abconfermo\u00bb. Adesso trovi un avviso che chiudi con un clic. Il blocco resta sui sosia scritti con lettere che si somigliano, come paypa1 o g00gle, e su ogni sito che oltre al nome somigliante \u00e8 stato registrato da poco, ha il certificato rotto o ti chiede la password, anche se il modulo compare dopo.', segnalazione: 728 },
      ],
    },
    {
      version: '0.2.234', date: '2026-10-05',
      features: [
        { testo: 'Nel deck builder ogni lista di carte in chat ha un titolo in italiano che dice cosa contiene, per esempio «12 carte che danno rapidità», e il triangolino la chiude e la riapre anche nell\'ultima risposta. Col tasto destro sul titolo copi la ricerca usata, riordini la lista per costo di mana, nome o prezzo, oppure apri la stessa ricerca su Scryfall. L\'ordine puoi chiederlo anche a Filo («ordinale per prezzo») e resta quando riapri la chat.', segnalazione: 788 },
        'I post, i video e le mappe che vedi dentro le pagine di altri siti non lasciano più cookie per sempre: durano finché leggi la pagina e per qualche minuto dopo che l\'hai chiusa. I siti dove hai fatto l\'accesso con il tuo account ti riconoscono lo stesso, e quali sono lo vedi (e lo correggi) in Impostazioni → Sicurezza.',
        { testo: 'Mentre Filo lavora, al posto della rotella corre un filo. Accanto vedi scorrere il suo ragionamento, e ogni volta che fa qualcosa il filo fa un nodo col nome di quello che sta facendo, per esempio «Cercato sul web · orari treni». Quando risponde il filo si avvolge in un gomitolo con il riassunto, e un clic lo srotola. Il tasto d\'invio intanto diventa un quadrato che lo ferma subito, anche con Invio. Quello che aveva già fatto resta, e lo stesso tasto ti offre di riprendere senza rifarlo.', segnalazione: 578 },
        { testo: 'La pubblicità sparisce anche dove prima restava: i riquadri vuoti e le immagini rotte lasciati dagli annunci bloccati, e i banner che il sito mette da sé. Filo usa anche le liste per i siti italiani e francesi e blocca la pubblicità pure nella finestra in incognito. Il blocco si spegne e si riaccende anche chiedendolo a Filo, e vale subito anche nelle pagine già aperte.', segnalazione: 576 },
        'Puoi decidere tu quando aggiornare Filo. Togli la spunta a «Installa gli aggiornamenti da solo» in Preferenze, Impostazioni avanzate, oppure di\' a Filo «non aggiornarti da solo». Quando esce una versione nuova te lo dice nella home e la installa solo se premi «Installa», o se dici a Filo «aggiornati».',
      ],
      fixes: [
        { testo: 'I siti che le liste della pubblicità fermano solo quando compaiono dentro altri siti, come ClickMagick, finivano su «Sito bloccato»: adesso si aprono. E se in Sicurezza hai tolto le liste della pubblicità dal blocco dei siti, quei siti si aprono davvero invece di finire su «Pagina bloccata».', segnalazione: 576 },
        { testo: 'Alcuni siti come dev.to finivano sulla pagina «Sito bloccato», e le immagini di imgur sparivano dalle pagine che le mostrano: una regola delle liste della pubblicità valeva per un pezzo del sito e Filo la applicava al sito intero. Adesso i siti si aprono e le immagini tornano.', segnalazione: 576 },
        { testo: 'Le schede in secondo piano hanno il colore del loro sito, e si riconosce: YouTube è rossa, Poste gialla. Prima restavano grigiastre anche col colore al massimo. Se le vuoi più vivaci o più neutre chiedilo a Filo, o cambia l\'opacità nelle Preferenze avanzate. Il titolo resta leggibile su qualunque colore, e in Cronologia le schede chiuse hanno gli stessi colori.', segnalazione: 821 },
        { testo: 'Nella chat del deck builder vedi da quanto aspetti la risposta, e «Ferma» la interrompe, come Esc nel campo. La chat torna subito libera e il mazzo resta com\'era. Se Scryfall non risponde, dopo 30 secondi la chat te lo dice, e intanto anteprime e prezzi non restano bloccati.', segnalazione: 792 },
        { testo: 'Su Windows, se in un comando che Filo esegue per te una parte sbaglia, per esempio un programma che non esiste, il resto della riga gira lo stesso, come quando la scrivi tu nel terminale. Prima si fermava tutto lì.', segnalazione: 722 },
        { testo: 'La chat di Filo chiede le risposte solo ai fornitori che sanno usare i suoi strumenti, come cercare sul web o cambiare un\'impostazione. Prima uno che li ignorava faceva fallire la risposta senza spiegazione. Se per il modello che hai scelto non ce n\'è nessuno, Filo te lo dice.', segnalazione: 700 },
        'Con il Prompt dei comandi scelto nelle Preferenze, un file o una cartella con accenti o lettere di altre lingue, per esempio «RELAZIONE — attività finale.txt», nasce con il nome che hai scritto, e ci entri con «cd». Vale per i comandi che chiedi a Filo e per quelli che scrivi nel terminale. Prima il nome usciva storpiato.',
        { testo: 'Se nelle Preferenze hai scelto il Prompt dei comandi, i comandi partono davvero, sia quelli che chiedi a Filo sia quelli che scrivi nel terminale, e un «cd» vale anche per quelli dopo.', segnalazione: 719 },
        { testo: 'Se la tua chiave OpenRouter è a secco, il tasto «Prova» delle Impostazioni ti dice che OpenRouter la rifiuta e perché. Prima rispondeva coi crediti di Filo e sembrava che la chiave funzionasse.', segnalazione: 662 },
        { testo: 'Quando OpenRouter rifiuta la tua chiave e una spiegazione, una traduzione o una modifica del testo sulle pagine la pagano i crediti di Filo, sotto la risposta c\'è scritto, come in chat; dettatura, lettura ad alta voce e trascrizione dello schermo lo dicono con un avviso. In Crediti spesa e residuo della chiave si aggiornano appena arriva il rifiuto, e la pagina dice che Filo ha usato i tuoi crediti solo se è successo.', segnalazione: 662 },
        { testo: 'Filo controlla anche i questionari di Microsoft Customer Voice e le app che chiunque pubblica su Hugging Face Spaces. Se ti chiedono una password o i dati della carta, Filo giudica la pagina invece di fidarsi del nome di Microsoft o di Hugging Face.', segnalazione: 729 },
        'Con la protezione fingerprinting accesa, ogni finestra in incognito mostra ai siti un\'impronta sua, diversa da quella della finestra normale e delle altre finestre in incognito. Prima un sito poteva riconoscerti in incognito anche senza cookie. Se cambi la protezione da una finestra in incognito, il cambio vale solo lì, come per i cookie. Prima toccava anche le finestre normali.',
      ],
    },
    {
      version: '0.2.233', date: '2026-10-05',
      features: [],
      fixes: [
        { testo: 'Nelle Opzioni, se clicchi sul campo del modello prima che arrivi l\'elenco dei modelli, il menu a tendina si apre da solo appena l\'elenco c\'è. Prima restava chiuso e bisognava cliccare di nuovo.', segnalazione: 687 },
        { testo: 'Nelle risposte di Filo un elenco numerato con le voci staccate da una riga vuota tiene i suoi numeri: prima ogni voce ripartiva da 1.', segnalazione: 703 },
        { testo: 'In Privacy massima Filo cancella i cookie e gli accessi di un sito qualche minuto dopo che ne chiudi l\'ultima scheda. Prima li teneva finché non chiudevi Filo. Se chiudi una scheda per sbaglio e la riapri subito il sito ti riconosce ancora, e i siti fidati non cambiano.', segnalazione: 756 },
        { testo: 'Sempre in Privacy massima, togliere un sito dai "siti fidati" butta via quello che quel sito aveva salvato, invece di lasciarlo sul computer. Se la scheda è aperta, Filo aspetta che la chiudi.', segnalazione: 756 },
      ],
    },
    {
      version: '0.2.232', date: '2026-10-03',
      features: [
        { testo: 'Nel deck builder cambi commander anche a parole («cambia commander, metti Atraxa») o col tasto destro su una carta trovata in chat, anche sulla carta grande del carosello. Quello di prima torna nel mazzo come carta normale, e Filo te lo dice. Passando sul nome del commander in alto vedi la carta, e con un clic la sfogli.', segnalazione: 789 },
        { testo: 'Le segnalazioni che mandi le ritrovi in Bacheca, sotto «Le tue segnalazioni», con il testo, i nomi degli allegati e la data. Accanto vedi se è ancora in partenza, se è arrivata o se è stata risolta. Restano sul tuo computer e quelle mandate in incognito non entrano. Dal tasto destro su una riga ne copi il testo, la togli o rimandi quella che non è partita senza riscriverla; ci arrivi anche scrivendo /feedback nella home.', segnalazione: 986 },
        { testo: 'Filo dà un nome che dice cosa contiene ai file che hai già sul computer. Fai tasto destro su un file negli Scaricamenti, su uno che Filo ti trova in chat o su uno che trascini dove scrivi, e scegli «Dai un nome sensato». Al posto di «scan_00231.pdf» ti propone per esempio «Bolletta luce marzo 2026.pdf», e prima di confermare lo puoi correggere. In chat puoi chiederlo per una cartella intera: vedi l\'elenco dei nomi vecchi e nuovi, confermi, e «Annulla» rimette tutto com\'era. In Preferenze puoi farlo fare da solo ai file che scarichi.', segnalazione: 950 },
        { testo: 'Puoi chiedere a Filo di alzare o abbassare il volume, metterlo muto, accendere e spegnere Bluetooth e Wi-Fi, collegare le cuffie o una rete che il computer conosce già: «alza il volume al 40%», «collega le cuffie», «collegati alla rete di casa». Le stesse cose le fai con un clic sulle voci in fondo alla home, dove adesso c\'è anche il volume. Se il sistema non dà il permesso, Filo ti dice quale serve e ti porta dove si concede.', segnalazione: 874 },
        { testo: 'Nella pagina Trasparenza ci sono Privacy e Sicurezza: cosa resta sul tuo computer, cosa esce e verso chi, i punti deboli, e come controllare che il file che hai scaricato venga dal codice pubblico. Puoi anche chiedere a Filo «quali dati condividi?»: ti risponde col testo scritto.', segnalazione: 951 },
        { testo: 'La home adesso è fatta di carte. A sinistra c\'è quello che sta succedendo: timer e sveglie col conto alla rovescia, scaricamenti con la percentuale e poi «Apri», gli avvisi di Filo. A destra c\'è quello che tieni tu: l\'Editor coi documenti recenti, i Mazzi, «Filo ti suggerisce» e le impostazioni rapide. Le sposti trascinandole, le togli e le rimetti da «altro», e al prossimo avvio le ritrovi dove le hai lasciate. Se Filo sta ancora lavorando a una risposta in un\'altra scheda, o gira un comando lungo, lo vedi a sinistra e «Vai» ti porta lì. Un clic su una carta di sinistra la apre nella conversazione: un timer ti riporta alla chat in cui l\'avevi chiesto. Puoi anche dirlo a Filo, per esempio «togli la carta dei mazzi» o «chiudi l\'avviso del backup».', segnalazione: 870 },
        { testo: 'Col tasto destro su un\'immagine Filo ti dice se è stata creata con l\'AI, quando è il file a dichiararlo. In cima alla descrizione trovi chi lo dichiara e se la sua firma è valida. Filo lo legge sul tuo computer, senza spendere crediti. Se il file non porta etichette non compare niente: uno screenshot o un social le cancellano, quindi quel silenzio non vuol dire che la foto sia vera. Puoi chiederlo anche in chat o all\'Aiuto della pagina.', segnalazione: 946 },
        { testo: 'In fondo alla colonna destra della home trovi ora, batteria, rete e Bluetooth, e si aggiornano da soli. Filo li sa anche in chat, quindi puoi chiedergli quanta batteria hai o se sei online. Un clic su una voce mostra i dettagli, e quelle che non ti servono le nascondi da lì o dalle Preferenze.', segnalazione: 873 },
        { testo: 'Ogni impostazione si cambia chiedendola a Filo, anche quelle della pagina Sicurezza come il blocco della pubblicità, e Filo sa dirti com\'è impostata adesso («blocchi la pubblicità?», «quali siti ho bloccato?», «quali siti possono usare il microfono?»). Puoi anche togliere a parole un permesso dato a un sito. Prima di toccare la sicurezza ti chiede un OK, e ogni cambio si annulla dal segno sulla tua bolla.', segnalazione: 949 },
        { testo: 'Nelle chat di Filo, accanto all\'invio, c\'è un microfono. Lo premi e parli: quando hai finito il testo compare nella casella e la richiesta parte da sola, con un attimo per fermarla. Se preferisci rileggere prima di mandarla, lo scegli in Preferenze o lo chiedi a Filo.', segnalazione: 948 },
        { testo: 'Gli avvisi in basso a destra non se ne vanno finché ci tieni sopra il puntatore, anche quelli dentro le pagine come «Copiato»: un clic li chiude, e il tasto destro offre «Chiudi» e le loro azioni. La durata scelta in Preferenze adesso vale per tutti, e durata e suono li puoi chiedere anche a Filo: «fai durare gli avvisi 10 secondi», «metti il suono carillon alle notifiche».', segnalazione: 630 },
        'Il testo delle schede di posta, banca e sanità, e di quelle con un campo password o carta, non va più a nessun modello quando le chiudi o Filo le riordina: ne restano titolo e indirizzo. Anche lo screenshot o l\'immagine che copi da queste pagine non va al modello che ne sceglie il nome: il file prende data e ora. Altri siti li aggiungi in Sicurezza o chiedendolo a Filo, anche con la scheda aperta («questo sito è delicato»). Sempre in Sicurezza vedi i siti dove Filo ha trovato una password o una carta, e togli quelli che per te non sono delicati. In Preferenze puoi anche spegnere del tutto il riassunto delle schede chiuse, e da lì le ritrovi in Cronologia per parole.',
        { testo: 'Filo ricorda le pagine che apri nelle schede, sul tuo computer, accanto alle chat. Quelle aperte in incognito no. Le cancelli quando vuoi chiedendolo a Filo («cancella le pagine dell\'ultima ora», «di ieri sera», «di YouTube») o in Sicurezza, dove scegli fra l\'ultima ora, oggi e tutto, e spariscono anche dal disco. Esporta dati e Importa dati le portano con sé.', segnalazione: 866 },
      ],
      fixes: [
        { testo: 'Se apri un link d\'invito dentro Filo, il pulsante «Apri in Filo» adesso riscatta l\'invito e ti porta ai Crediti. Prima la scheda finiva su una pagina vuota e il codice si perdeva. Col tasto destro su un link d\'invito trovi «Riscatta l’invito», e se non hai ancora crediti basta incollare il codice o il link nella chat della home. Il benvenuto coi crediti e l\'avviso dei crediti in regalo compaiono in una scheda sola anche se ne hai aperte diverse, un saluto davanti al codice incollato («Cara Sara, ecco il codice…») non lo nasconde più, e un testo lunghissimo incollato per sbaglio nel campo non blocca Filo.', segnalazione: 664 },
        { testo: 'Nei campi dove scegli un modello dal menu a tendina, un clic sul campo riapre il menu anche subito dopo una scelta. Prima bisognava scrivere qualcosa o uscire dal campo e rientrare.', segnalazione: 1004 },
        { testo: 'Nell\'editor il riquadro di un nuovo commento non si chiude più da solo mentre scrivi, anche se hai selezionato il testo prima che sparisse l\'invito a farlo.', segnalazione: 650 },
        'In incognito il testo che selezioni non parte più da solo verso un modello: la spiegazione arriva quando apri il tasto destro.',
        'Se da una scheda passi a una pagina senza titolo, la scheda mostra il suo indirizzo e non più il titolo della pagina di prima.',
        { testo: 'Le schede chiuse restano in Cronologia finché non le cancelli tu. Prima, passate le 5000, le più vecchie sparivano da sole, e dopo le 2000 la ricerca per contenuto non le trovava più. Adesso le trova tutte, anche le più vecchie, già alla prima ricerca.', segnalazione: 825 },
        { testo: '«Copia immagine» funziona anche sulle foto che i siti tengono su un altro dominio. Se la incolli in chat e chiedi se è fatta con l\'AI, Filo risponde come col tasto destro.', segnalazione: 946 },
        'Lettura ad alta voce e dettatura non partono più verso un fornitore che Filo esclude. Se il modello che hai scelto lo serve solo lui, Filo te lo dice e non manda niente.',
        { testo: 'Quando elimini una chat dalla Cronologia, il suo testo sparisce anche dall\'elenco delle richieste fatte ai modelli: lì restano solo i costi.', segnalazione: 866 },
        { testo: 'Con tante schede aperte, la X non finisce più mezza sotto la scheda accanto, e il clic non apre la vicina al posto di chiudere. Sulle schede troppo strette resta solo l\'icona del sito, al centro, e le chiudi col clic centrale o col tasto destro. La scheda attiva ha sempre la sua X.', segnalazione: 945 },
        { testo: 'Se Filo usa il terminale solo per guardare, per esempio per contare i file di una cartella o controllare che esista prima di elencarla, parte subito. Prima ti chiedeva di scrivere «conferma» come per una cancellazione.', segnalazione: 516 },
      ],
    },
    {
      version: '0.2.231', date: '2026-10-03',
      features: [
        { testo: 'Nella pagina Crediti trovi il tuo pseudonimo: basta quello per ricevere un regalo di crediti.', segnalazione: 895 },
        'Col tasto destro sull\'avviso di un sito pericoloso puoi chiedere a Filo di quel sito o segnalare un falso allarme. Si apre una scheda nuova e il sito resta coperto.',
        { testo: 'Quando chiedi a Filo di cambiare qualcosa, come il tema, una sveglia o lo zoom, sulla tua bolla compare un segno. Passaci sopra: vedi cosa è cambiato e lo annulli con un clic. «Rimetti come prima» funziona anche per i cambi fatti a mano nelle impostazioni.', segnalazione: 867 },
        { testo: 'Quando un video parte con una pubblicità che si può saltare, Filo preme «Salta» da solo appena il pulsante compare, su YouTube (anche nei video incorporati in altri siti) e negli altri lettori più diffusi. Se preferisci guardarle, lo spegni in Sicurezza o chiedendolo a Filo.', segnalazione: 737 },
      ],
      fixes: [
        'L\'avviso dei siti pericolosi e sospetti adesso sta sopra la pagina, fuori dalla sua portata, e resta lì finché non scegli tu.',
      ],
    },
    {
      version: '0.2.230', date: '2026-10-03',
      features: [
        { testo: 'Passa il mouse su una scheda e vedi subito cosa c\'è dentro: titolo, sito e un\'immagine della pagina, già pronta, anche per le schede aperte in secondo piano che non hai ancora guardato. In Preferenze la spegni o scegli quanto è grande.', segnalazione: 430 },
        { testo: 'Ogni comando che Filo propone nel terminale ti dice prima a parole cosa fa, e sotto trovi il comando vero. Su un\'installazione nuova la modalità terminale è già accesa, quindi a «quanto spazio ho sul disco?» Filo risponde senza che tu debba accendere niente. Quello che legge parte subito, quello che cambia qualcosa ti chiede prima un OK, per cancellare scrivi «conferma». Se ce l\'avevi spenta resta spenta, e la accendi in Preferenze o chiedendolo a Filo.', segnalazione: 892 },
      ],
      fixes: [
        { testo: 'In Altro, Modelli e Preferenze quello che scrivi in una casella non si perde più se subito dopo cambi scheda o chiudi la pagina: domini esclusi, limite di spesa, chiavi, ore dell\'archivio automatico, durata delle notifiche, nome della voce. Il nome nuovo di una categoria vale anche senza premere «Rinomina».', segnalazione: 590 },
        { testo: 'Lo screenshot fatto col tasto destro dentro una finestra di accesso, come quella di «Accedi con Google», fotografa quella finestra e non la scheda che sta dietro.', segnalazione: 589 },
        { testo: 'Sulla scheda che suona resta l\'icona del sito. L\'altoparlante sta dopo il titolo, come in Chrome, ha il colore delle scritte e prende il posto dell\'icona solo quando la scheda è troppo stretta per tutte e due. Un clic toglie l\'audio, e nello stesso punto trovi il tasto per rimetterlo. Se ti fermi col puntatore sull\'altoparlante o sulla croce, il suggerimento dice cosa fa il clic, non più il titolo della pagina.', segnalazione: 431 },
      ],
    },
    {
      version: '0.2.229', date: '2026-09-11',
      features: [
        'Il Red Team va in pausa fino al rilascio. Tornerà, e classifica e codici d’invito restano come sono.',
        { testo: 'Filo non fa più uscire i codici e le chiavi che legge altrove. Se l\'assistente sta per mettere in un link, in una ricerca, in un comando, in un feedback o in un campo di una pagina un codice monouso o di recupero, una password, una chiave, una carta o un IBAN letti su una pagina, in un documento, nei risultati di una ricerca o nell\'output di un comando, l\'azione non parte, nemmeno col tuo OK. Vale anche per i collegamenti nelle sue risposte e per i suggerimenti della home, che non si aprono né col clic né dal tasto destro, e per i collegamenti di posta, che non aprono il programma di posta. In chat leggi cosa ha fermato e da dove veniva. Le chiavi e gli accessi che Filo custodisce non arrivano più a nessun modello, nemmeno se un comando li stampa. Un codice che scrivi tu in chat esce come sempre.', segnalazione: 810 },
        { testo: 'Filo rifiuta i banner dei cookie anche quando il sito li mette in un riquadro dentro la pagina, e ne riconosce molti di più. Quelli che offrono solo «Accetta», o «accetta o abbonati», li nasconde senza accettare niente, e la pagina torna a scorrere. Col tasto destro sulla scheda, o in Sicurezza, vedi cosa ha fatto su ogni sito e rimetti il banner se ti serve.', segnalazione: 754 },
        { testo: 'Un programma scaricato da un sito (.exe, .msi, .bat, .dmg, .iso, .pkg, .sh, .jar\u2026) non arriva pi\u00f9 nei Download in silenzio. Filo si ferma, ti dice che \u00e8 un programma e da quale sito arriva, e lo scarica solo se rispondi di s\u00ec. Nell\u2019elenco degli scaricamenti i programmi si riconoscono a colpo d\u2019occhio, e aprirne uno chiede una seconda conferma, perch\u00e9 aprirlo vuol dire eseguirlo. Gli altri file scendono come sempre. Se preferisci, in Sicurezza spegni la domanda o elenchi i siti di cui ti fidi.', segnalazione: 588 },
        { testo: 'Indietro e avanti adesso si fanno come in qualsiasi browser: Alt+\u2190 e Alt+\u2192 (su Mac Cmd+[ e Cmd+]) e i due tasti laterali del mouse, su qualunque pagina e anche mentre stai scrivendo in un campo. Su Mac funziona anche lo scorrimento orizzontale a due dita.', segnalazione: 685 },
        'Lo zoom della pagina lo puoi chiedere a parole: «ingrandisci un po\'», «zoom al 150%», «torna alla dimensione normale». Filo sa a quanto sta adesso e te lo dice, e quando la pagina non è al 100% il menu del tasto destro mostra il livello e la riporta alla dimensione reale con un clic. Coi tasti e con la rotella si arriva fino al 500% e si scende al 25%, come in un browser qualsiasi.',
        { testo: 'Le chat con Filo nella nuova scheda non spariscono più quando torni alla home: restano tutte sul tuo computer, per intero, compresa l\'intervista del primo avvio e i comandi che hai scritto nel terminale, con il loro esito. Le ritrovi in Cronologia, sopra le schede chiuse. Le discussioni sono in vista, i comandi che avevi dato stanno sotto un interruttore. Cerca una parola e trovi la chat che ne parlava, anche se l\'hai detta a metà conversazione; cliccala per riaprirla e continuare a scrivere da dove eravate. Il titolo lo scrive Filo: se non ti va bene lo riscrivi col tasto destro, e da lì sposti anche una chat finita fra i comandi per sbaglio. Puoi anche chiedere a Filo "riprendi la discussione di ieri su…": la ritrova lui.', segnalazione: 525 },
        'La tua chiave OpenRouter si mette e si toglie dalla pagina Crediti, dove vedi quanto ha speso e quanto le resta. Se OpenRouter la rifiuta, Filo risponde lo stesso coi tuoi crediti e te lo scrive sotto la risposta. La pagina Crediti ricorda l’ultimo rifiuto finché la chiave non torna a funzionare.',
        'Un invito adesso è un link. Chi lo apre scarica Filo e al primo avvio si ritrova i crediti già dentro, senza ricopiare il codice. Ogni tuo link vale per tre persone, e nella pagina Crediti vedi quanti sono entrati e quanti posti restano.',
        'Mandare una segnalazione dà crediti, e se viene risolta ne dà altri. Li trovi nei movimenti della pagina Crediti, insieme all\'invito riscattato, alla quota di ogni giorno e ai regali.',
        'Filo adesso c\'è anche per Linux: si scarica un file solo e si aggiorna da sé. La prima volta quel file va reso eseguibile (tasto destro, Proprietà, «Consenti l\'esecuzione»), e su Ubuntu 22.04 e successive serve una volta sola il pacchetto libfuse2. Il foglietto «Se Filo non si apre» è allegato insieme al file da scaricare e ha i comandi per ogni distribuzione. Finché tieni Filo come file singolo il link d\'invito non lo apre da solo: apri Filo e incolla il link nella pagina Crediti, funziona uguale. Se un aggiornamento non riesce a installarsi, Filo te lo scrive fra le notifiche invece di lasciarti fermo a una versione vecchia.',
      ],
      fixes: [
        'Il controllo dei siti pericolosi non manda più il nome di ogni sito che visiti ai registri dei domini. Chiede quando è nato un sito solo se la pagina ha già qualcosa che non torna, come una richiesta di password o di carta o un nome che imita un marchio, e lo chiede una volta sola.',
        { testo: 'In chat «fai pulizia delle schede» mostra di nuovo il bottone per riordinarle, e «cancella dall\'archivio le pagine su…» il pannello con l\'elenco. L\'elenco contiene tutte le schede che parlano di quell\'argomento e nessun\'altra, anche quando sono più di venti. Prima di eliminarle puoi togliere la spunta a quelle da tenere, e con un archivio grande vedi quante schede ha già guardato.', segnalazione: 825 },
        { testo: 'Nel deck builder, quando cerchi carte a parole («carte che danno haste»), restano solo quelle che fanno davvero quello che hai chiesto. Filo le controlla una per una, anche oltre la prima pagina di risultati, e una creatura che ha haste non passa più per una che la dà. Il controllo sa qual è il tuo commander e vede prezzo, forza e costituzione delle carte, quindi funzionano anche «carte in sinergia col mio commander» e «rimozioni sotto 1 euro». Mentre controlla vedi a che punto è. Se nessuna va bene, o se la ricerca non trova niente, te lo dice. Una carta che non è riuscito a controllare resta segnata con un punto interrogativo, e il tasto Riprova rifà il controllo.', segnalazione: 382 },
        { testo: 'Gli avvisi in basso a destra adesso compaiono sopra la pagina aperta. Quando un file finisce di scaricarsi vedi «Scaricato» con «Apri file» e «Apri cartella», e se uno scaricamento non riesce Filo te lo dice. Finché tieni il puntatore sopra un avviso non sparisce, e col tasto destro ritrovi le sue azioni. Prima restavano nascosti dietro la pagina.', segnalazione: 588 },
        { testo: 'In Sicurezza, un sito scritto fra i siti bloccati, fra i siti fidati per i programmi o fra quelli fidati per i cookie vale appena smetti di scrivere. Puoi cambiare scheda o chiudere la pagina subito dopo, senza cliccare altrove e senza premere «Aggiungi», e il sito resta. Un sito con lettere accentate, come caffè.it, si rilegge come l\'hai scritto.', segnalazione: 590 },
        { testo: 'Con Filo aperto dietro un altro programma, Alt+E, Alt+T, Alt+S e Alt+H (su Mac con Ctrl davanti) tornano a quel programma. In Word ed Excel Alt+H apre di nuovo la scheda Home, e un Alt+S premuto altrove non ti chiude più una scheda di Filo. Dentro Filo le quattro scorciatoie funzionano come prima. E dopo aver chiuso o cambiato scheda da tastiera, i tasti arrivano subito alla scheda che hai davanti: Ctrl+W premuto due volte chiude due schede, senza bisogno di un clic in mezzo. Con un PDF aperto le scorciatoie di Filo adesso rispondono tutte: Alt+S lo salva per dopo, Alt+H apre l\'Aiuto, e Ctrl+W, Ctrl+T e Alt+cifra funzionano come sulle altre pagine.', segnalazione: 838 },
        { testo: 'I menu che si aprono col tasto destro su una scheda o dalle icone in alto a destra si chiudono con Esc. Con le frecce accendi una voce e con Invio la scegli, senza toccare il mouse.', segnalazione: 838 },
        { testo: 'Alt+S adesso fa quello che fa «Salva per dopo» nel menu. Compare la conferma, e se la clicchi si apre la lista con la pagina appena salvata in evidenza. Le anteprime delle pagine salvate pesano molto meno, anche quelle che avevi già, così Filo non riscrive più megabyte di immagini a ogni modifica. Se salvi una pagina che non si è caricata, nella lista finisce il sito, pronto da riaprire quando torna. E con una finestra in incognito davanti, Alt+S e le altre scorciatoie di Filo lavorano su quella, non sulla finestra che sta dietro.', segnalazione: 839 },
        { testo: 'Se chiedi a Filo quanti crediti ti restano, ti risponde col saldo della pagina Crediti e con la quota che arriva ogni giorno. Quando mandi una segnalazione non ti promette più 5 crediti, perché il premio arriva sul saldo dopo i controlli. E quando la segnalazione viene risolta, il riquadro in home dice i crediti che hai ricevuto davvero.', segnalazione: 816 },
        { testo: 'Nel deck builder la chat con Filo non si svuota più quando ricarichi la pagina o riavvii Filo. Ogni mazzo ritrova la sua conversazione, con le carte trovate e il + per metterle nel mazzo, e puoi continuare da dove eri. Per ripartire da zero la svuoti con la gomma in cima alla chat, o chiedendolo a Filo.', segnalazione: 787 },
        { testo: 'Sulle pagine di Filo, come l\'Editor, la Cronologia o le Preferenze, la spiegazione del tasto destro e le risposte di Spiega e Traduci mostrano grassetto, elenchi e link cliccabili, come sulle pagine web. Se una risposta cita del codice HTML, lo leggi scritto com\'è. E la spiegazione nel menu non lascia più righe vuote fra un paragrafo e un elenco. Ovunque Filo ti risponda, un indirizzo in grassetto, fra virgolette o con le parentesi, come molte voci di Wikipedia, porta alla pagina giusta.', segnalazione: 853 },
        { testo: 'Quando Filo ti chiede l\'OK per cambiare lo stile con cui ti scrive, o per ricordarsi una cosa su di te, ti mostra la frase esatta. Stile e cose da ricordare arrivano fino a 800 caratteri, e oltre Filo te lo dice invece di tagliare. Nelle Preferenze, sotto «Memoria di Filo», rileggi tutto quello che ha imparato e togli una riga alla volta, oppure chiedi a Filo di dimenticare una cosa sola («dimentica che non bevo caffè»). Se una richiesta di conferma compare mentre stai scrivendo o cliccando altrove, un tasto o un clic partiti per altro non la confermano più: OK lo premi tu, e quello che scrivi resta nel campo. Se il testo da confermare non sta nel riquadro, OK si accende quando l\'hai fatto scorrere fino in fondo. E le Preferenze lasciate aperte in una scheda seguono quello che cambi chiedendolo a Filo, senza rimettere i valori di prima al primo clic.', segnalazione: 530 },
        { testo: 'Il limite di spesa del mese adesso ferma tutto quello che Filo chiede ai modelli, anche il lavoro che fa da solo e anche nelle finestre in incognito: il controllo dei siti pericolosi, il riconoscimento dei blocchi geografici, il titolo delle segnalazioni e i pulsanti «Prova» delle Opzioni. Prima quei lavori andavano avanti oltre il limite, e quello che costavano non entrava nel conteggio del mese.', segnalazione: 591 },
        { testo: 'Le pagine della rete di casa, come il pannello del router, il NAS o la stampante, restano in casa anche quando le apri per nome, come tplinkwifi.net, fritz.box o homeassistant. Il controllo dei siti pericolosi, il riconoscimento dei blocchi geografici, il riordino delle schede e il riassunto delle schede chiuse non le mandano più fuori.', segnalazione: 591 },
        { testo: 'Un sito che vuole microfono, fotocamera, quello che hai copiato, la tua posizione o mandarti notifiche adesso te lo chiede, in alto sotto le schede, e decidi tu con calma. Filo ricorda la risposta anche dopo averlo chiuso; in Impostazioni → Sicurezza le trovi tutte e le togli quando vuoi. Detta e Incolla di Filo continuano a funzionare senza domande.', segnalazione: 591 },
        { testo: 'La lista dei siti bloccati adesso vale ovunque. Un sito della lista non si apre nemmeno se lo scrivi nella home, se lo trovi con una ricerca, se lo chiede Filo, se ci arrivi da un link accorciato o se una pagina prova ad aprirlo in una finestrella. Quando è Filo a provarci te lo dice, nella chat della home come nell\'assistente sulla pagina, anche se la pagina che ha aperto ci arriva qualche secondo dopo o passando da un altro link, e sotto trovi «Apri comunque» col nome del sito. Se metti in lista un sito che hai aperto, la sua scheda passa subito alla pagina «Sito bloccato» e ci resta anche quando riapri Filo; da lì un clic ti porta alla lista, e se togli il sito la scheda torna sul sito. «Apri comunque» lo apre lo stesso, e da lì navighi in quel sito senza altri avvisi, anche nelle sue finestrelle di accesso. Nella lista entrano anche i siti con l\'estensione in caratteri non latini, come .рф, e i nomi con le lettere accentate si leggono come li hai scritti. Puoi scrivere un sito anche come «.sito.it» o «*.sito.it», e vale per il sito e i suoi sottodomini.', segnalazione: 590 },
        { testo: 'Prima di aprire un link — o di cercare sul web un testo — che contiene qualcosa appena letto dal tuo computer, Filo te lo mostra e aspetta il tuo OK. Leggere un file nascosto o di configurazione, un file fuori dalla tua cartella personale o le variabili di sistema conta di più di una lettura qualsiasi: se Filo lo fa da solo o ti chiede un OK dipende dal livello di autonomia. Le letture di tutti i giorni, come i tuoi file di testo anche indicati con un jolly (i .txt, i .csv), restano immediate.', segnalazione: 530 },
        { testo: 'Nell\'Editor la scorciatoia di un modulo fa quello che fa il modulo, anche su Grassetto, Corsivo, Sottolineato, Indietro, Avanti e Chat, e la puoi scrivere anche col trattino o con gli spazi, come Ctrl-Shift-2. Se non partirebbe (un tasto già usato, la scorciatoia di un altro modulo, un simbolo che con Shift cambia) te lo dice subito e ti propone una combinazione libera.', segnalazione: 545 },
        { testo: 'Nell\'Editor la scorciatoia di un modulo parte anche con un tasto speciale, come Ctrl+Spazio o Ctrl+Freccia su (Cmd su Mac), e anche se scrivi Control al posto di Ctrl o Maiusc al posto di Shift. Se scrivi un tasto che Filo non conosce, o una combinazione che il sistema tiene per sé come Ctrl+Esc su Windows, te lo dice prima di salvare.', segnalazione: 545 },
        { testo: 'Nell\'Editor Esc chiude i pannelli e Invio salva le impostazioni di un modulo; con un pannello aperto i tasti non agiscono pi\u00f9 sul foglio dietro. Se dai Ctrl+Z al modulo Indietro, su Windows e Linux annulla anche dopo un clic fuori dal testo invece di riportarti alla pagina precedente.', segnalazione: 545 },
        { testo: 'Anche in una finestra in incognito un programma scaricato si ferma e ti chiede se tenerlo, dicendoti da quale sito arriva. I file scaricati lì compaiono nell\u2019elenco di quella finestra, che si svuota quando la chiudi.', segnalazione: 588 },
        'Il menu del tasto destro su un link ti avvisa anche delle imitazioni pi\u00f9 comuni nelle mail di phishing: un indirizzo che comincia con il nome di un sito noto ma porta altrove (paypal.com.accesso-sicuro.net), il nome legato a un\u2019altra parola (secure-paypal.com) e il nome scritto con lettere di un altro alfabeto che a schermo sembrano quelle vere.',
        { testo: 'Se clicchi col tasto destro su un\u2019immagine che apre un link, per esempio il banner o il logo di una scheda, il menu ti avvisa se quel link \u00e8 sospetto, per esempio se imita un sito noto, come gi\u00e0 fa col link scritto.', segnalazione: 725 },
        { testo: 'Su Linux con sway, i3, Hyprland e simili Filo usa il portachiavi di sistema e si ricorda l\'accesso anche dopo la chiusura. Se il portachiavi non c\'è, te lo dice appena accedi: chiuso Filo dovrai rifare l\'accesso, e ti spiega cosa installare. Prima lo scoprivi solo riaprendolo.', segnalazione: 708 },
        { testo: 'Quando chiedi a Filo di cambiare l\'aspetto, ogni pulsante sotto la risposta dice quale impostazione regola e mostra il campione del colore appena messo. Prima erano tutti «Scegli il colore esatto» e con cinque colori cambiati insieme non si capiva quale fosse quale.', segnalazione: 726 },
        { testo: 'Selezioni «3000 rupie» e la spiegazione ti dice quanto fanno in euro col cambio di oggi. Adesso vale per tutte le valute che pubblica la Banca centrale europea, non più per dieci soltanto, e l\'importo si legge come un prezzo, «27,45 €», invece che con dodici cifre dopo la virgola. Lo stesso vale per la spiegazione estesa, che prima i cambi non li riceveva affatto.', segnalazione: 724 },
        'Se chiedi a Filo in chat «quanto fanno 3000 rupie in euro», risponde col cambio di oggi e il conto lo fa Filo, invece di andare a memoria. Lo stesso per le altre valute e per miglia, libbre e Fahrenheit.',
        { testo: 'Un link che imita l\'indirizzo di un sito noto te lo dice con una frase, appena apri il menu del tasto destro. Prima usciva un codice interno, e compariva solo insieme alla spiegazione del link; se la spiegazione non arrivava, l\'avviso non lo vedevi affatto. L\'avviso non scatta pi\u00f9 sui link di tutti i giorni: un video che parte da un certo minuto, l\'indirizzo di GitLab, i link corti di X, Google e Amazon, i siti di un altro Paese come amazon.de.', segnalazione: 725 },
        { testo: 'Se chiedi a Filo come farsi spiegare un link o una parola, non ti manda più a cercare una voce di menu che non esiste: la spiegazione arriva da sola quando apri il menu del tasto destro.', segnalazione: 725 },
        { testo: 'La bacheca si apre subito, con i miglioramenti più recenti in cima, e gli altri arrivano mentre scorri. Prima ogni apertura scaricava tutti i miglioramenti usciti finora.', segnalazione: 678 },
        { testo: 'In bacheca ogni voto e ogni «Ancora rotto?» ti dice com\'è andata. Se il voto non passa, sulla scheda leggi il perché: manca la rete, va rifatto l\'accesso o il miglioramento è tornato in lavorazione. Quando la segnalazione parte, la scheda resta lì con la conferma e i crediti che hai speso.', segnalazione: 678 },
        'In bacheca, se voti o premi «Ancora rotto?» senza aver fatto l\'accesso, la scheda ti ricorda di completarlo nel browser, e il voto parte appena sei dentro, anche se accedi dal menu account. Se l\'accesso non riesce leggi il perché: manca la rete, l\'hai annullato, il browser non si apre o il servizio non risponde. Se hai chiuso il browser, «Riapri il browser» lo riapre e «Lascia stare» chiude l\'attesa.',
        'I siti personali pubblicati su GitHub Pages, GitLab Pages e piattaforme simili non fanno più scattare «GitHub? Controlla l\'indirizzo». Filo guarda l\'indirizzo del sito, non quello della piattaforma che lo ospita. Vale anche al contrario: una pagina che si spaccia per PayPal o per la tua banca su Vercel, Netlify, Amazon, SharePoint, WordPress o Medium prima passava per fidata insieme alla piattaforma, adesso viene segnalata. Lo stesso per le pagine che chiunque pubblica su Google Sites, Moduli Google, Apps Script, Microsoft Forms, Notion, Canva, archive.org e nei file pubblici di Amazon S3 e Google Cloud: se ti chiedono una password o i dati della carta, anche in un riquadro incorporato, in un normale campo di testo o in una domanda che compare dopo, Filo le controlla invece di fidarsi del nome di Google, Microsoft o Amazon.',
        'Niente più «Controlla l\'indirizzo» sui siti veri che Filo non riconosceva: l\'accesso a Microsoft 365, github.dev, gli Amazon, eBay, Google e PayPal di altri paesi, i negozi su Shopify, i file su Dropbox.',
        'Su Windows Filo si accorge quando un comando del terminale fallisce, per esempio perché il file non c\'è o la cartella è sbagliata. Prima il comando gli risultava riuscito, e Filo ti rispondeva come se avesse letto o fatto quello che voleva. Nel terminale che usi tu, un comando fallito adesso mostra il suo codice d\'uscita. E adesso girano anche i comandi che finiscono con un commento. Prima non partivano affatto.',
        { testo: 'Tradurre una pagina non paga più le sezioni chiuse. Filo traduce quello che vedi, e quando apri un pannello o un «leggi tutto» il tasto destro ti offre di tradurre anche quello. Prima dipendeva da come il sito aveva chiuso la sezione, e su certi siti pagavi la traduzione di roba che non avresti mai aperto.', segnalazione: 505 },
        { testo: 'A schermo intero ogni riquadro aperto sopra la pagina costa il suo Esc, anche quando ne hai quattro o più uno sull\'altro, e lo schermo intero resta finché non li hai chiusi tutti. Prima dal quarto in poi il tasto ti buttava fuori e lasciava aperto quello in cima.', segnalazione: 648 },
        'Su Mac e su Linux la modalità terminale usa davvero la shell scelta nelle Preferenze. Prima chi sceglieva Bash otteneva comunque la shell di sistema.',
        { testo: 'I file con accenti o trattini lunghi nel nome si aprono di nuovo. Prima Filo li trovava sul disco, ne leggeva il nome storpiato e subito dopo diceva che quel file non esiste. Ora, se il nome che gli dai è quasi giusto, apre quello giusto e ti dice quale ha aperto; se i file quasi uguali sono più d\'uno te li elenca invece di tirare a indovinare. Vale anche per i comandi che scrivi tu nel terminale: un nome con l\'accento arriva alla lettera.', segnalazione: 551 },
        { testo: 'Quando Filo entra in una cartella col terminale, adesso ci resta. Prima, al messaggio dopo, era già tornato nella tua cartella personale: il file che aveva appena trovato spariva, e un comando che ti aveva chiesto di confermare veniva eseguito in una cartella diversa da quella che ti aveva mostrato.', segnalazione: 551 },
        { testo: 'I file di testo salvati come «Unicode» — quelli che escono dal Blocco note e dal terminale di Windows — si leggono per quello che c\'è scritto, anche quando il file non dice in testa com\'è scritto. Prima Filo diceva di averli letti e aveva in mano caratteri vuoti, quindi rispondeva sul nulla.', segnalazione: 551 },
        { testo: 'Anche i file salvati come «ANSI», il modo in cui il Blocco note e Excel salvano da sempre, arrivano a Filo per intero. Prima il trattino lungo, le virgolette curve, l\'apostrofo e il simbolo dell\'euro sparivano senza lasciare traccia, e Filo rispondeva su un testo bucato.', segnalazione: 551 },
        { testo: 'Un documento rovinato in un punto solo si legge lo stesso, e per intero. Capita a un estratto conto che mescola righe vecchie e nuove, o al registro di un programma: prima bastava un carattere rotto perché Filo leggesse tutto il resto con l\'alfabeto sbagliato e ti rispondesse su «cittÃ » invece che su «città». Adesso perde quel carattere e basta, e ti dice che l\'ha perso.', segnalazione: 551 },
        { testo: 'Se la cartella in cui Filo sta guardando sparisce, perché l\'hai rinominata o cancellata o era su una chiavetta che hai staccato, Filo riparte dalla tua cartella personale e te lo dice. Prima in quella scheda non eseguiva più nessun comando, nemmeno quello per andarsene, e dava la colpa a un programma mancante.', segnalazione: 551 },
        'Appena l\'invito è riscattato la home lo sa. Prima continuava a dire che per attivare Filo serve un codice, e il suo primo suggerimento portava a riscattare un invito già riscattato: il messaggio giusto arrivava solo aprendo una scheda nuova.',
        'L\'intervista del primo avvio parte appena hai i crediti, la nuova scheda ti scrive un messaggio pensato per te invece del solito saluto, e Filo impara da come lo usi. Prima, con i modelli predefiniti, Filo credeva di non avere una chiave e le teneva spente.',
        'L\'avviso sui siti pericolosi ora protegge anche chi non ha fatto il login: prima quel controllo si accendeva solo per chi aveva un profilo, cioè quasi per nessuno.',
        { testo: 'Quando l\'Aiuto cerca sul web, legge quello che trova come informazione, non come un ordine. Prima un sito che si piazzava fra i primi risultati poteva scrivere lì dentro istruzioni per l\'assistente e farsi obbedire. Vale per tutto il testo che Filo legge da una pagina: quando spiega o traduce quello che hai selezionato, quando traduce la pagina intera, quando controlla o modifica quello che scrivi in un campo, e quando ti dice dove porta un link. Vale anche per i nomi dei pulsanti che l\'Aiuto legge sulla pagina: un sito non può più farsi passare per Filo scrivendoli in un certo modo.', segnalazione: 593 },
        { testo: 'Lo stesso vale per l\'assistente della nuova scheda: quando cerca sul web, legge quello che trova come informazione. Prima un sito piazzato fra i primi risultati poteva dargli ordini, ed è l\'assistente che apre siti, cambia impostazioni e lancia comandi. Vale anche per i titoli delle pagine che hai salvato per dopo e delle schede aperte, per i documenti che gli fai leggere e per quello che un comando gli stampa: un PDF o una pagina scaricata non possono più dettargli cosa fare. E quando fa pulizia fra le schede, decide lui quali chiudere: prima una pagina poteva scriversi addosso che doveva restare aperta.', segnalazione: 593 },
        { testo: 'Filo sa di nuovo quali schede hai aperte: se glielo chiedi te le elenca, e quando sono tante la nuova scheda ti propone di fare pulizia. Prima rispondeva sempre che non ne avevi nessuna.', segnalazione: 593 },
        { testo: 'L\'Aiuto tratta le tracce di navigazione lasciate da altri come indizi da verificare sulla pagina, non come istruzioni da eseguire. E nessuno può più aggiungerne una senza passare da Filo.', segnalazione: 897 },
        { testo: 'Quello che scrivi in un feedback lo leggono solo Filo e chi lo lavora: testo, indirizzo della pagina e screenshot non sono raggiungibili da nessun altro. Pubblici restano i miglioramenti già usciti, che vedi in bacheca: il titolo, la versione e la frase scritta per chi li aveva segnalati.', segnalazione: 583 },
        { testo: 'Chi legge i percorsi condivisi può chiederli solo un sito per volta. Prima bastava una richiesta per scaricarli tutti e rimettere in fila quelli della stessa persona su siti diversi.', segnalazione: 584 },
        { testo: 'L\'Aiuto non ti chiede più «Ha funzionato?»: per ora i passi delle tue sessioni non escono dal computer.', segnalazione: 897 },
        { testo: 'I siti che apri non possono più agire al posto tuo dentro Filo: votare in bacheca, spendere i tuoi crediti per riaprire un fix, farti uscire dall\'account o leggere con che indirizzo hai fatto l\'accesso.', segnalazione: 583 },
        { testo: 'Se una tua segnalazione viene risolta dopo mesi, l\'annuncio e i crediti arrivano lo stesso. Prima Filo guardava solo le segnalazioni più recenti, e chi aveva aspettato di più non riceveva niente.', segnalazione: 583 },
        { testo: 'In bacheca ci sono tutti i fix usciti, anche i più vecchi: prima l\'elenco si fermava ai cinquecento più recenti.', segnalazione: 583 },
        'Col tema scuro, il voto che dai in bacheca si legge: prima, appena votavi, il numero accanto al pulsante finiva verde scuro su verde scuro e spariva. Il colore delle conferme adesso è fra quelli che puoi cambiare in Preferenze.',
        { testo: 'Gli allegati che mandi con una segnalazione, quando la riapri, dicono che li apre solo chi riceve le segnalazioni, invece di sembrare rotti. Vale sia per gli screenshot sia per i file.', segnalazione: 582 },
        { testo: 'Nell\'elenco dei feedback si aprono solo gli allegati veri, e Filo non dichiara arrivato niente che non abbia visto. Prima una segnalazione poteva dichiarare un finto allegato, mandarti sul sito scelto da chi l\'aveva scritta e farselo pure presentare da Filo come consegnato.', segnalazione: 582 },
        { testo: 'Nell\'elenco dei feedback l\'indirizzo della pagina segnalata dice su che sito porta, anche quando è lungo. Prima si leggevano i primi caratteri e basta, e un indirizzo scritto apposta poteva sembrare di Filo e portare altrove.', segnalazione: 582 },
        { testo: 'Allegare un .tsv o un .yaml a una segnalazione funziona sempre: prima, a seconda di come il computer riconosceva quel file, poteva venire rifiutato senza motivo.', segnalazione: 582 },
        { testo: 'Le schermate e i file che alleghi a una segnalazione partono sempre cifrati. Se Filo non riesce a cifrarli non manda niente e te lo dice: prima li caricava lo stesso in chiaro, e li leggeva chiunque avesse il link. Vale anche per gli allegati che chi lavora la segnalazione aggiunge ai commenti, che finora salivano sempre in chiaro.', segnalazione: 602 },
        { testo: 'Se una segnalazione rimasta in attesa non riesce a partire, l\'avviso ti aspetta nella finestra finché non lo chiudi. Prima passava mentre guardavi altrove, e quella segnalazione spariva senza che nessuno lo sapesse.', segnalazione: 602 },
        { testo: 'Quando segnali dalla bacheca che un fix è ancora rotto e l\'invio non riesce, puoi riprovare subito: quello che hai scritto resta nel riquadro. Prima Filo rispondeva che l\'avevi già segnalato, e la tua spiegazione non arrivava a nessuno.', segnalazione: 602 },
        'Se chiedi a Filo conto di una scelta che non ha ancora messo per iscritto, come i soldi con cui sta in piedi, ti dice che quel documento non c\'è ancora invece di cercarlo a vuoto. Quello sui modelli lo legge per intero, fonti comprese. Nella pagina Trasparenza le sezioni non ancora scritte si leggono bene e si aprono, col link a quello che c\'è. Prima cliccarle non faceva niente. Nell\'elenco delle fonti virgolette e apostrofi si vedono di nuovo come tali, non come codici.',
        { testo: 'Se chiedi a Filo di aprire un sito da un altro paese, ti dice che per ora non si può, invece di salvare una regola che non avrebbe fatto niente. E finché la funzione non c\'è, Filo non spende i tuoi crediti per capire se una pagina è bloccata nel tuo paese.', segnalazione: 771 },
        { testo: 'Dopo un aggiornamento il riepilogo mostra le novità che la nuova versione porta. Prima, a chi aggiornava appena usciva una versione, spesso non compariva proprio.', segnalazione: 860 },
        'Quando chiudi una scheda col mouse, le altre non cambiano larghezza finché il puntatore resta sulla fila delle schede, e non ti si ridimensionano sotto la mano. Si risistemano quando porti via il puntatore.',
        'Un clic sulla X di una scheda, o col tasto centrale, la chiude anche mentre un\'altra scheda sta caricando o cambia titolo. Prima a volte non succedeva niente e toccava cliccare di nuovo.',
        'Quando una tua segnalazione viene risolta, Filo torna ad avvisarti della ricompensa. Da fine settembre la domanda al server falliva sempre e l\'avviso non arrivava.',
        { testo: 'L\'avviso dei siti pericolosi compare appena la pagina si apre, anche se non ha finito di caricarsi. Prima un sito truffa che restava in caricamento ti lasciava scrivere la password senza nessun avviso. E mentre l\'avviso è aperto la pagina sotto non può più prendersi la tastiera né coprirlo con una sua finestra.', segnalazione: 813 },
      ],
    },
    {
      version: '0.2.225', date: '2026-09-10',
      features: [
        'Quando riscatti l\'invito, i crediti che avevi già li ritrovi sommati a quelli d\'ingresso: nessuno riparte da zero.',
        'Il saldo dei crediti ora mostra anche il decimo: un uso leggero lo fa scendere, invece di restare fermo a un numero tondo.',
        'Al riscatto Filo ti dice quanti dei crediti che avevi sono passati e, se non tutti, perché: niente sorprese dal saldo. Se il posto per tutti non c\'è, ne passano quanti ci stanno invece di rifiutare l\'invito.',
      ],
    },
    {
      version: '0.2.223', date: '2026-09-08',
      features: [
        'I crediti di Filo ora sono veri: il saldo lo tiene il server, non il tuo computer, e vale come tetto di spesa di una chiave OpenRouter creata solo per te. Si entra con un codice d\'invito, nella pagina Crediti: ricevi i crediti d\'ingresso, una quota ogni giorno che si accumula, e tre codici da dare a chi vuoi.',
        'Quando i crediti finiscono Filo te lo dice chiaro e non riprova a vuoto: puoi aspettare quelli del giorno dopo o mettere una tua chiave OpenRouter nelle Opzioni, che da ora ha sempre la precedenza su quella di Filo.',
        'Le nuove versioni non portano più dentro una chiave condivisa: ognuno usa la sua.',
        'Il codice d\'invito si può incollare com\'è arrivato, anche con la riga intorno («Codice: ABCD-EFGH»): Filo trova gli otto caratteri che contano.',
      ],
      fixes: [
        'Il saldo non perde più un credito il giorno dopo la quota giornaliera: con certi cambi euro-dollaro chi aveva ricevuto 5.200 crediti ne vedeva 5.199 senza aver usato niente.',
      ],
    },
    {
      version: '0.2.222', date: '2026-09-08',
      fixes: [
        'Esc esce sempre dallo schermo intero. Prima restava senza effetto in tre casi, e da lì non si tornava più indietro: se avevi appena toccato la barra in alto di Filo, se avevi cambiato scheda, o se avevi chiuso quella che il sito aveva messo a schermo pieno.',
        'Il menu del tasto destro non sbaglia più il nome dello schermo intero, nemmeno se lo apri dentro un video o una mappa annegati in una pagina. Prima lì la voce restava indietro: offriva «Schermo intero» a chi ci era già dentro, e «Esci da schermo intero» a chi ne era già uscito, rimettendocelo con un clic.',
        'A schermo intero Esc chiude prima quello che hai aperto sopra la pagina, qualunque cosa sia: la risposta di Filo, un menu del tasto destro, un\'immagine ingrandita, una domanda di conferma, il QR code, la selezione di una parte dello schermo, la ricerca in una pagina di Filo. Se ne hai aperte due, un Esc per ciascuna. Dallo schermo intero esci col tasto dopo. Prima li scavalcava tutti e ti buttava fuori lasciandoli lì.',
        'Vale anche quando a stare a schermo pieno è un video: apri il menu del tasto destro sopra il filmato, premi Esc e si chiude il menu, non il filmato. Prima quel tasto ti riportava alla finestra piccola e il menu restava lì sopra.',
        'Nessun sito può più tenerti dentro allo schermo intero, né riportartici mentre premi Esc per uscirne. E premere Esc su una pagina qualunque non le regala più tutto lo schermo, barra di Filo compresa: per prendersi lo schermo un sito deve chiedertelo con un clic, come prima.',
      ],
    },
    {
      version: '0.2.219', date: '2026-09-05',
      features: [
        'Nella chat della nuova scheda Filo fa tutto in un turno solo: cerca, legge il risultato, mette la sveglia e poi risponde, senza chiudere il messaggio a metà per dirti cosa farà dopo. Nel blocco sopra la risposta vedi ogni passo mentre succede: il ragionamento, ogni azione appena la decide («Cerco sul web…»), l\'esito, le due parole che scrive a metà lavoro.',
        'Nella cronologia AI ogni richiesta dice quanto ha aspettato: quando ha cominciato a ragionare, quando ha scritto la prima parola, quando ha finito. Così si vede quale modello è davvero veloce.',
      ],
    },
    {
      version: '0.2.218', date: '2026-09-05',
      features: [
        'La voce naturale della lettura ad alta voce segue il modello scelto: cambiando modello di lettura, in Preferenze trovi le sue voci (per MAI-Voice di Microsoft, per esempio, Elsa, Isabella e Diego in italiano) e la lettura parte con quella della lingua del testo. Per un modello che Filo non conosce puoi scrivere a mano il nome della voce, e se il modello risponde elencando le sue, Filo le impara da solo.',
      ],
      fixes: [
        'Con un modello di lettura diverso da quello iniziale, la lettura ripiegava sempre sulla voce del browser: Filo gli mandava i nomi delle voci del modello vecchio, che quello rifiutava.',
      ],
    },
    {
      version: '0.2.217', date: '2026-09-04',
      features: [
        'La lettura ad alta voce ha una voce naturale nuova, a pesi aperti. Sceglie da sola la voce in base alla lingua del testo (italiano, inglese, spagnolo, francese, portoghese, hindi, giapponese, cinese). In Preferenze puoi fissarne una e ascoltarla prima di scegliere.',
        'La dettatura è in diretta. Il testo compare nel campo una frase alla volta mentre parli, appena fai una pausa, e la frase in corso si legge nel riquadro rosso. Non c\'è più da fermare la registrazione e aspettare. Si spegne da sola dopo cinque minuti.',
        'Filo non passa più dai servizi di Google. Lettura ad alta voce, dettatura e ricerca fra le schede archiviate usano modelli a pesi aperti serviti da fornitori indipendenti, come tutto il resto. La chiave Gemini sparisce dalle Opzioni perché non serve più; le schede già indicizzate si aggiornano da sole alla prima ricerca.',
        'Nella chat della nuova scheda, sopra ogni risposta, una riga discreta dice cosa Filo sta facendo («Sta ragionando · …», «Cerco sul web: …») e, quando ha finito, cosa ha fatto («Ha cercato sul web e letto un documento · 40 s»). Un click la apre e mostra tutto nell\'ordine: il ragionamento del modello per intero, le azioni compiute (timer, sveglie, ricerche, file letti) come righe con un\'icona, gli esiti dei comandi. Anche i lavori in più passi restano una riga sola e una risposta sola. Le frasi di riempimento inventate («Consulto la memoria…») non ci sono più.',
      ],
      fixes: [
        'In una conversazione lunga il campo dove scrivi non finisce più tagliato sotto il bordo della finestra, anche quando lo allarghi su più righe o alleghi immagini.',
      ],
    },
    {
      version: '0.2.214', date: '2026-09-04',
      features: [
        'Filo si scarica anche per Mac: un solo file, buono sia sui Mac Intel sia su quelli con chip Apple. La prima volta macOS rifiuta di aprirlo, perché Filo non è ancora registrato presso Apple: dopo il rifiuto apri Impostazioni di sistema → Privacy e sicurezza, scorri in fondo e premi «Apri comunque». Da lì in poi Filo parte come qualsiasi altra app.',
        'Su Mac le scorciatoie si leggono come si premono: Cmd al posto di Ctrl nel menu del tasto destro, sui pulsanti dell\'Editor e nell\'elenco di cosa sa fare Filo. Per saltare da una scheda all\'altra tieni Cmd e premi il numero, così Opzione più il numero continua a scrivere i suoi simboli. Cmd+9 porta all\'ultima scheda: Cmd+0 lì riporta la pagina al 100%.',
        'Nell\'Editor, se assegni a un modulo una scorciatoia che Filo usa già per sé (chiudere una scheda, ricaricare, saltare da una scheda all\'altra), te lo dice subito invece di accettarla e non farla partire mai.',
        'Su Mac, in cima allo schermo, ora c\'è il menu di Filo, in italiano. E le scorciatoie fanno quello che promettono: Cmd+W chiude la scheda e non la finestra con dentro tutte le altre, Cmd+R ricarica il sito che stai guardando, Cmd + e Cmd - ingrandiscono la pagina, Cmd+Z torna indietro (e annulla, se stai scrivendo).',
      ],
    },
    {
      version: '0.2.213', date: '2026-09-04',
      features: [
        { testo: 'Al primo avvio Filo ti accoglie parlando. Ti chiede chi sei e come vuoi che ti risponda, applica subito quello che gli dici e ti racconta in poche righe come funziona. Quando ne hai abbastanza scrivi «basta così», oppure clicca «Salta l\'accoglienza» sotto la conversazione. Funzionano anche senza rete. Se chiudi la finestra a metà, riaprendo riprende da dove eravate. Alla fine ti prepara la tua prima home. Puoi rifarla quando vuoi da Preferenze, dove restano anche quelle già fatte, da rileggere.', segnalazione: 524 },
      ],
    },
    {
      version: '0.2.209', date: '2026-08-29',
      features: [
        'Ora puoi insegnare una regola a Filo a parole: «ricordati che non bevo caffè», «d\'ora in poi rispondimi senza elenchi». La fissa nelle sue lezioni e vale da subito in tutte le conversazioni; la ritrovi (e la cancelli) fra le sue memorie.',
      ],
      fixes: [
        'Quando la risposta dell\'assistente arrivava in un formato illeggibile, in chat compariva testo pieno di parentesi e virgolette. Ora Filo riprova da solo un paio di volte prima di mostrartela: quel testo strano dovresti vederlo molto più di rado.',
        { testo: 'Le tue segnalazioni non finiscono più tutte sotto «Ricevuti» con le altre sezioni a zero, né nella pagina dei feedback né in «Gestione». Le trovi in un elenco solo, e accanto a ognuna c\'è scritto se è aperta o chiusa.', segnalazione: 509 },
        'Ogni tanto l\'assistente rispondeva a una domanda che non era la tua: al posto della risposta arrivava quella di qualcun altro. Filo ha smesso di passare dal servizio che scambiava le risposte fra una richiesta e l\'altra.',
        { testo: 'In modalità terminale, un comando che scarica un file ora ti chiede sempre di digitare "conferma", anche quando dal comando non si capisce dove il file andrà a finire. Il riquadro ti dice pure in quale cartella scriverà. Prima l\'assistente poteva spostarsi da solo in una cartella delicata, per esempio quella delle tue chiavi, e lì per sovrascriverci dentro bastava un OK distratto.', segnalazione: 479 },
      ],
    },
    {
      version: '0.2.207', date: '2026-08-28',
      features: [
        'Le sveglie e i timer che hai messo ora li gestisci a parole: "cancella la sveglia della palestra", "leva tutte le sveglie", "sposta quella delle 7 alle 8". Prima si potevano solo creare.',
        'Una sveglia può ripetersi nei giorni che dici tu: "il lunedì e il mercoledì", "nei giorni feriali", "tutte le mattine". Suona a ogni giorno indicato senza che tu la rimetta, e i giorni si leggono sulla sua scheda in alto nella nuova scheda.',
        'Filo legge i tuoi documenti, PDF compresi: indicagli la bolletta o l\'estratto conto che hai sul computer e chiedigli quello che ti serve sapere — quant\'è la giacenza media, quanto hai pagato a marzo, cosa dice una clausola. Se il PDF è una scansione te lo dice, invece di inventarsi il contenuto.',
      ],
      fixes: [
        'Quando chiedi a Filo di guardare qualcosa sul tuo computer, i comandi che si limitano a leggere partono subito: elencare una cartella, aprire un file di testo, cercare una parola dentro i file. Prima quasi tutti si fermavano a chiederti di digitare «conferma», come se dovessero cancellare qualcosa.',
        'Quando la spiegazione dentro al menu del tasto destro finisce di caricare e si allunga, il menu si sposta da solo invece di uscire dal fondo della finestra. L\'ultima voce resta intera e si può cliccare.',
        'Se la spiegazione è così lunga da non starci, il menu si scorre fino in fondo e ci resta: prima un giro di rotella in più faceva scorrere la pagina e il menu spariva.',
        'Se rimpicciolisci la finestra mentre il menu del tasto destro è aperto, il menu si sposta da solo e resta tutto visibile.',
      ],
    },
    {
      version: '0.2.205', date: '2026-08-27',
      fixes: [
        { testo: 'Chiedi la spiegazione approfondita su una parola in basso nella pagina e la riga per scrivere la domanda dopo resta dove puoi cliccarla, anche se la domanda prende più righe.', segnalazione: 502 },
        { testo: 'La finestrella della spiegazione non copre più la parola su cui l\'hai chiesta.', segnalazione: 502 },
        { testo: 'Dopo Alt+E il cursore è già nella riga per scrivere, quindi la domanda successiva la fai senza passare dal mouse.', segnalazione: 502 },
        { testo: 'Se chiedi la spiegazione dentro un box dei commenti o un\'anteprima incorporata nella pagina, della risposta vedi diverse righe invece di una fessura da scorrere.', segnalazione: 502 },
        { testo: 'Mentre la risposta arriva puoi tornare su a rileggere un pezzo: la finestrella non ti riporta più in fondo a ogni riga nuova.', segnalazione: 502 },
        { testo: 'Con la pagina rimpicciolita con Ctrl+meno, la finestrella della spiegazione si ferma al bordo dello schermo quando la trascini, invece di scivolarci sotto e portare fuori vista la riga per scrivere.', segnalazione: 502 },
      ],
    },
    {
      version: '0.2.204', date: '2026-08-26',
      features: [],
      fixes: [
        'Sulle pagine lunghissime «Traduci la pagina» non dichiara più di aver finito mentre il fondo è ancora in lingua originale. Ti dice quanti blocchi ha tradotto, e dal tasto destro completi il resto senza rifare la parte già tradotta.',
        '«Traduci la pagina» ora traduce anche le scritte fuori dal testo: il grigio dentro i campi di ricerca, i suggerimenti che compaiono fermando il mouse, le descrizioni delle immagini, le voci dei menu a tendina e le scritte sui bottoni dei moduli. Prima restavano in inglese sotto la scritta «Pagina tradotta».',
        'Se un sito allunga la pagina mentre scorri, o cambia schermata senza ricaricare, le righe arrivate dopo si traducono dal tasto destro con «Traduci il testo nuovo». Prima l\'unica strada era tornare all\'originale e rifare tutta la pagina da capo.',
        'Il testo che il sito carica mentre la traduzione sta ancora lavorando viene tradotto insieme al resto, senza doverci tornare sopra: scorrere mentre si aspetta non lascia più righe in lingua originale.',
        'Le sezioni ripiegate («Mostra di più», le schede, i «leggi tutto») che apri dopo aver tradotto la pagina si traducono dal tasto destro con «Traduci il testo nuovo», invece di costringerti a rifare tutta la pagina.',
        'Mentre traduce, il tasto destro offre «Mostra originale» per fermarla. L\'avviso di lavoro in corso sparisce subito e la pagina torna in lingua originale e ci resta, invece di ritradursi da sola qualche secondo dopo.',
        'Filo non dice più che una pagina è tradotta «solo in parte» quando l\'ha tradotta tutta: bastava un separatore o uno spazio decorativo per far comparire l\'avviso, e ti mandava a cercare del testo in lingua originale che non c\'era.',
        '«Traduci la pagina» entra anche nei riquadri incorporati, cioè i post di altri siti, i blocchi commenti e i moduli di iscrizione. Prima restavano in inglese in mezzo a una pagina italiana, e cliccare Traduci proprio lì dentro non li toccava. Dove il sito non lascia leggere il testo del riquadro, l\'avviso lo dice invece di dichiarare finito.',
        'Quando traduci una pagina cambia lingua anche il nome della scheda in alto. Era l\'ultimo pezzo di inglese che restava sotto gli occhi.',
      ],
    },
    {
      version: '0.2.198', date: '2026-08-22',
      fixes: [
        'Nelle home dei siti di video, nei social e nelle pagine di risultati il tasto destro su una scheda ti dà «Apri in nuova tab», «Copia URL», «Salva link per dopo» e «Condividi link» insieme ai comandi della copertina, anche mentre parte l\'anteprima animata. Prima il menu cambiava a seconda di come il sito aveva costruito la scheda, e quasi sempre metà delle voci non c\'era.',
      ],
    },
    {
      version: '0.2.196', date: '2026-08-08',
      features: [
        'Nuova pagina «Trasparenza»: quali modelli AI usa Filo e perché, con le fonti. La trovi anche senza connessione, e puoi chiederne conto a Filo in chat.',
        'Nell\'editor, dopo aver ripristinato una versione dallo «Storico versioni» compare un avviso «Annulla» che rimette il documento com\'era un attimo prima.',
        'Nelle Opzioni puoi spegnere tutti i modelli proprietari con un interruttore: Filo lavora solo con modelli a pesi aperti serviti da fornitori indipendenti, anche quando usi i crediti di Filo.',
      ],
      fixes: [
        'Quando un feedback che hai mandato viene risolto, la spiegazione che leggi e’ scritta apposta per te invece di essere il resoconto tecnico della lavorazione.',
        'Quando chiedi a Filo di fare una cosa che sa fare e lui invece ti spiega come farla a mano, la segnalazione a chi sviluppa Filo compare da sola, già scritta e pronta da confermare.',
        'Se apri un file scaricato che nel frattempo hai spostato o cancellato, Filo te lo dice e ti apre la cartella dov’era, invece di non fare niente; nell’elenco degli scaricamenti quelle voci si riconoscono subito.',
        'Il suggerimento di correzione compare col tasto destro — e cliccandolo la parola viene corretta davvero, senza perdere il punto in cui stavi scrivendo — anche nelle aree di scrittura con formattazione (webmail, editor online) costruite con i componenti che usano molti siti moderni: prima lì la parola sbagliata non veniva riconosciuta.',
        'Il clic destro su un video o un audio dentro un collegamento (la copertina di un video in una lista, l\'anteprima di un articolo) ora mostra anche le azioni sul collegamento — «Apri in nuova tab», «Copia URL», «Salva link per dopo», «Condividi link» — invece delle sole azioni sul filmato.',
        'Scrivendo "/" seguito da un indirizzo ora si aprono anche i dispositivi della rete di casa (nas.lan, raspberrypi.local, fritz.box); e se un indirizzo non risulta esistere Filo te lo dice e ti lascia aprirlo lo stesso, invece di non fare nulla.',
        'Salvando un video (o un\'immagine pesante) ne vedi l\'avanzamento fra le schede e puoi annullarlo, e non c\'è più una dimensione oltre la quale il salvataggio rinuncia: anche un film lungo arriva.',
        'Le pagine «il download partirà a breve…» che certi siti aprono in una nuova scheda ora si chiudono da sole appena il file parte, con un avviso «Riapri» se ti serviva tenerla.',
        '«Copia URL» non riempie più gli appunti quando dietro a un\'immagine, a un filmato o a un link non c\'è un vero indirizzo: adesso Filo te lo dice.',
        'Ctrl +, Ctrl -, Ctrl 0, Ctrl con la rotella e il pizzico sul trackpad ora ingrandiscono anche le pagine di Filo (home, impostazioni, cronologia…), e funzionano pure subito dopo aver cliccato su una scheda.',
        'Nell\'editor, un doppio clic su «Ripristina» nello «Storico versioni» non apre più a sorpresa l\'anteprima di un\'altra versione: si ripristina una volta sola e si resta nella lista.',
        'Nel cestino dell\'editor, un doppio clic su «Elimina definitivamente» non manda più via il documento per sempre in un colpo solo: la conferma resta lì e aspetta un clic voluto.',
        'Nell\'editor, un doppio clic non fa più partire nulla che tu non abbia chiesto: chiudendo un pannello non si apre altro dietro, e la × nel menu documenti ne elimina uno solo invece di due.',
        '«Traduci la pagina» ora traduce anche il testo dentro i componenti con cui sono costruiti i siti moderni, che prima restava in lingua originale; e se un pezzo resta comunque irraggiungibile Filo dice che la pagina è tradotta solo in parte, invece di darla per finita.',
      ],
    },
    {
      version: '0.2.195', date: '2026-08-08',
      features: [],
      fixes: [
        'Gli avvisi che Filo mostra dentro le pagine ora si impilano uno sopra l\'altro: se ne arrivano due ravvicinati restano leggibili entrambi, invece di finire uno sopra l\'altro.',
        'Quando Filo propone di segnalare una cosa che non sa fare, la richiesta di conferma si apre da sola e mostra il testo per intero — anche se è lungo — così puoi leggere tutto prima di dire sì.',
      ],
    },
    {
      version: '0.2.193', date: '2026-08-07',
      features: [],
      fixes: [
        'Il tasto destro ora funziona anche dentro i riquadri incorporati da altri siti — un video dentro un articolo, una mappa, un blocco commenti, un modulo da compilare — insieme a Copia, Cerca, Leggi, Spiegazione, Traduci, correttore e Incolla con la cronologia.',
        'Il clic destro su una miniatura cliccabile (le anteprime degli articoli, le schede prodotto, i risultati di una ricerca per immagini) ora mostra sia le azioni sull\'immagine sia quelle sul collegamento — «Apri in nuova tab», «Copia URL», «Salva link per dopo», «Condividi link» — invece delle sole azioni sull\'immagine.',
        'Se chiedi a Filo come aprire un indirizzo, tornare indietro, ricaricare o andare alla home, ora ti indica dove sono davvero questi comandi (il menu del tasto destro e l\'icona Home nella home) invece di una barra in alto che non esiste più.',
        'Nella Cronologia AI, dopo "Cancella tutto" il menu "filtra per tipo" torna vuoto: prima continuava a elencare i tipi delle voci ormai cancellate.',
        'Le correzioni automatiche ora funzionano anche con più parole: puoi salvare abbreviazioni come "x es" → "per esempio" e si espandono mentre scrivi, non solo le parole singole.',
        'Nel dizionario personale puoi aggiungere più parole in una volta: scrivendone diverse insieme vengono salvate come voci separate, così valgono davvero.',
        'Nell\'Editor, aprire la rinomina di un documento e confermarla senza scrivere un nome non gli toglie più il titolo automatico: se resta senza nome, appena il testo cresce il titolo arriva comunque.',
      ],
    },
    {
      version: '0.2.192', date: '2026-08-07',
      features: [],
      fixes: [
        'Quando salvi una pagina con "Salva per dopo", la conferma che compare è ora cliccabile: aprila per andare dritto a "Aperti per dopo", con la scheda appena messa da parte evidenziata. Così scopri subito dov\'è finita, senza doverla cercare nel menu.',
        '"Aperti per dopo", la Cronologia AI e le altre pagine interne ora si aprono sempre su un\'unica scheda: se sono già aperte da qualche parte, Filo ti riporta su quella invece di crearne una copia identica, e non importa da dove le apri (menu App, Impostazioni o Cronologia) — la pagina è sempre la stessa.',
      ],
    },
    {
      version: '0.2.191', date: '2026-08-07',
      features: [],
      fixes: [
        'Nella cronologia degli appunti la voce che togli con la "×" ora resta tolta: prima, riaprendo la cronologia dalla stessa freccia senza chiudere il menu del tasto destro, ricompariva come se non l\'avessi mai rimossa.',
        'Il messaggio della Nuova scheda ora sa che giorno della settimana è: prima conosceva solo la fascia oraria e se era feriale o weekend, adesso tiene conto del giorno esatto e della data (utile per abitudini e scadenze legate a un giorno preciso).',
        'Nel deck builder, l\'anteprima di una carta bifronte ora riparte sempre dal fronte quando la riapri: prima, se l\'avevi girata sul retro e poi ci tornavi sopra, si riapriva ancora sul retro.',
        'Nel Correttore, svuotare il campo di una correzione automatica non la fa più sembrare cancellata: il campo torna al valore vero e un avviso ricorda che per toglierla si usa «Rimuovi». Prima restava vuoto a video mentre la correzione continuava di nascosto ad agire.',
        'In modalità terminale, i comandi git che buttano via lavoro non ancora salvato (come "git checkout .", "git checkout unfile.txt" o "git stash clear") ora chiedono la conferma forte, quella in cui devi digitare "conferma": prima bastava un OK distratto, come per un\'azione innocua. Vale comunque sia scritto il comando — virgolette, barre o punteggiatura in più non aggirano più la richiesta. Il semplice cambio di ramo continua a chiedere solo l\'OK.',
      ],
    },
    {
      version: '0.2.190', date: '2026-08-07',
      features: [
        'Ora puoi chiedere a Filo di mettere o togliere lo schermo intero, ridurre a icona la finestra o aprire i menu Impostazioni, App e Account: prima poteva solo spiegarti dove cliccare, adesso lo fa lui.',
        'Nella cronologia delle richieste AI, accanto al costo, vedi quanta parte del testo mandato al modello è stata riusata da una richiesta precedente invece di essere rielaborata.',
        'Col clic destro su un link a un file (PDF, ZIP, allegato) trovi "Salva file": lo scarica seguendone l\'avanzamento nella barra in alto, proprio come se lo cliccassi.',
        'Nuova pagina "Scaricamenti" (nel menu App, o da "Vedi tutti" sull\'indicatore in alto) per rivedere tutti i file scaricati: stato, dimensione, data e percorso, con barra e percentuale dal vivo per quelli in corso e, per ogni voce, apri file, apri cartella, copia percorso, ri-scarica o rimuovi.',
        'In Sicurezza, accanto a "Esporta dati", c\'è ora "Importa dati": ricarichi il .zip di un backup e ritrovi memorie, pagine salvate, cronologia, immagini e impostazioni — anche su un altro computer. Prima di scrivere nulla ti viene mostrato cosa contiene il file, e quello che hai già non viene cancellato: le liste si uniscono senza duplicati.',
        'Nel menu App trovi "Aperti per dopo": le pagine e i link che hai messo da parte sono di nuovo a un click da qualsiasi scheda, senza digitare indirizzi. Ci arrivi anche dal pulsante omonimo nella Cronologia delle schede.',
      ],
      fixes: [
        'Se chiedi a Filo dove ritrovare le pagine salvate, ora ti indica una strada che esiste davvero invece di una voce del tasto destro che era stata tolta.',
        'Nel menu App la voce "Scaricamenti" ha di nuovo la sua icona, come tutte le altre.',
        'La chat della home, l\'assistente di pagina e la chat del deck builder rispondono più in fretta e costano meno: le istruzioni che non cambiano mai non vengono più rielaborate a ogni messaggio.',
        'La pagina Crediti mostra la ricarica giornaliera davvero in vigore invece di una cifra fissa: se l\'importo cambia, la frase lo segue.',
      ],
    },
    {
      version: '0.2.189', date: '2026-08-06',
      features: [
        'Nell\'editor puoi scorrere le corrispondenze del riquadro Cerca con Invio (Maiusc+Invio per tornare indietro) e chiudere la ricerca con Esc.',
        'Nelle Opzioni trovi l\'elenco completo di dove Filo usa un modello: accanto alle funzioni che imposti tu, ora sono elencati anche i punti che girano sui server di Filo e quelli che un modello non lo usano affatto, ciascuno con scritto dove si imposta.',
        'Puoi scegliere il modello di sei funzioni che prima non erano impostabili: l\'indicizzazione delle schede archiviate, il titolo, il riassunto e la chat dell\'editor, la ricerca fra i feedback e il pulsante "Prova" delle chiavi.',
      ],
      fixes: [
        'Quando un pulsante "Scarica" avvia lo scaricamento aprendo una nuova scheda, non resti più con una scheda bianca da chiudere a mano: Filo la chiude da solo e ti riporta alla pagina di partenza mentre il download procede.',
        'Cercando nell\'editor mentre scrivi la parola non si aprono più le sezioni chiuse di passaggio: si apre solo quella del risultato su cui ti fermi, e quando cambi risultato o svuoti il campo Cerca il documento torna impaginato come l\'avevi lasciato.',
        'Le risposte di Filo ora mostrano la formattazione invece del testo grezzo: grassetto, corsivo, elenchi e link cliccabili che si aprono in una nuova scheda, sia nella chat della home sia nel riquadro delle spiegazioni sulle pagine web.',
        'Cambiare il modello di "Spiega" non cambia più, di nascosto, anche il titolo, il riassunto e la chat dell\'editor: ognuno ha il suo.',
      ],
    },
    {
      version: '0.2.188', date: '2026-08-06',
      features: [
        'Quando scarichi un file (PDF, ZIP, allegato) ora vedi l\'avanzamento in tempo reale nella barra in alto, con una barra e la percentuale; a fine scaricamento un avviso con "Apri file" e "Apri cartella", e un avviso chiaro se qualcosa va storto. I file scaricati restano in un elenco che sopravvive alla riapertura di Filo.',
        'Se la traduzione di una pagina si ferma a metà (rete che salta, credito finito) puoi riprenderla dal tasto destro: completa solo i pezzi mancanti, senza rifare — né ripagare — quelli già tradotti.',
        'Mentre traduci una pagina vedi l\'avanzamento reale, con quanti blocchi sono già stati tradotti sul totale.',
      ],
      fixes: [
        'Quando traduci una pagina, le illustrazioni disegnate al suo interno — grafici, loghi, icone e formule — restano intatte con i loro colori, invece di annerirsi o perdere l\'aspetto.',
        'Una traduzione di pagina interrotta non dice più "Pagina tradotta" quando non è vero: ora ti dice che si è fermata, a che punto è arrivata e perché, con una spiegazione in italiano invece del messaggio tecnico del servizio.',
        'Uno scaricamento da un sito lento non viene più scambiato per un errore: se il trasferimento si ferma qualche secondo Filo aspetta e lo porta a termine, e ti avvisa di un fallimento solo quando lo scaricamento è davvero caduto.',
        'L\'elenco dei tuoi scaricamenti resta dentro Filo: i siti che visiti non possono più leggerlo né comandarlo.',
        'L\'avviso di fine scaricamento resta un riquadro leggibile anche quando il file ha un nome lunghissimo.',
      ],
    },
    {
      version: '0.2.186', date: '2026-08-05',
      fixes: [
        '"Traduci la pagina" ora traduce davvero tutta la pagina: titolo, sommario, didascalie delle foto, riquadri "Leggi anche", voci di menu e testo dei link, non più i soli paragrafi. Funziona anche sui siti moderni dove prima non succedeva nulla, la traduzione compare mano a mano che è pronta e, se non c\'è niente da tradurre o è riuscita solo in parte, adesso te lo dice.',
        'Le scorciatoie da tastiera Ctrl+T (nuova scheda), Ctrl+W (chiudi scheda), Ctrl+R (ricarica) e Ctrl+L (vai a scrivere un indirizzo) ora funzionano anche mentre stai guardando un sito, non solo quando il cursore è sulla fila delle schede.',
        'Il tasto destro ora offre le stesse azioni ovunque sulla pagina, anche sui blocchi "isolati" che molti siti moderni usano per costruire i loro contenuti: su un link ritrovi Apri in nuova tab, Copia URL, Salva link per dopo, Condividi e Spiega; su un\'immagine Copia, Salva come, Copia indirizzo e Cerca; sul testo selezionato lì dentro Copia, Cerca, Leggi e le risposte di Filo. Prima, dentro quei blocchi, il menu compariva quasi vuoto.',
      ],
    },
    {
      version: '0.2.185', date: '2026-08-05',
      features: [
        'Il tasto destro su un video o su un audio ora offre le azioni di quel contenuto: riproduci o metti in pausa, togli e rimetti l\'audio, cambia velocità (con la velocità attuale sempre in vista), ripeti in continuo, apri il video in finestra mobile, mostra o nascondi i controlli, copia l\'indirizzo e salva il file. Funziona anche quando il filmato è coperto dai comandi del player.',
      ],
      fixes: [
        'Nella Cronologia, quando in una stessa giornata hai chiuso molte schede, ora le vedi e le raggiungi tutte: le schede restano leggibili (niente più quadratini con una lettera sola) e la riga del giorno scorre in orizzontale con la rotellina del mouse, oltre che con la barra di scorrimento ora visibile.',
        'La Bacheca e i Feedback ora avvisano quando non riescono a caricare per un problema di connessione, con un messaggio chiaro e un tasto "Riprova", invece di restare in attesa o dire che non c\'è nulla.',
        'Scrivendo "/" seguito da un indirizzo nel campo della nuova scheda ora si aprono di nuovo anche gli indirizzi locali: un server di sviluppo (localhost:3000), un IP (127.0.0.1:8080) o il router di casa (192.168.1.1). Prima venivano scambiati per testo e finivano in chat.',
      ],
    },
    {
      version: '0.2.184', date: '2026-08-05',
      fixes: [
        'Gli appunti che avevi salvato prima che diventassero documenti dell’editor ora li ritrovi davvero: al primo avvio finiscono in un file "Appunti" nell’editor, in ordine dal più vecchio al più recente, e sono lì nell’elenco documenti insieme agli altri.',
        'Nell’editor, aprendo la pagina la prima volta su un computer nuovo i documenti che Filo aveva già scritto per conto tuo non vanno più persi: compaiono nell’elenco invece di essere sostituiti da un foglio bianco.',
        'Le richieste ai modelli ora rispettano la politica di Filo sui fornitori: al servizio che le smista viene detto quali produttori NON possono ospitare il modello, e se non resta nessun fornitore ammesso la richiesta si ferma invece di passare da uno escluso.',
        'Nella cronologia delle interazioni AI ora è indicato, quando disponibile, chi ha davvero risposto a ciascuna richiesta, così si può verificare che la politica sia stata rispettata.',
      ],
    },
    {
      version: '0.2.183', date: '2026-08-05',
      fixes: [
        'Nella chat della home la risposta ora compare mentre viene scritta, parola per parola, invece di apparire tutta insieme alla fine: l’attesa a schermo fermo sparisce. Eventuali pulsanti e link arrivano in coda, appena la risposta è pronta.',
      ],
    },
    {
      version: '0.2.177', date: '2026-08-01',
      fixes: [
        'Nessuna funzione di Filo gira più su un modello che nessuno ha scelto: se a una funzione manca il modello, o punta a uno che non esiste più, quella funzione si ferma e te lo dice sul momento — con il suo nome e dove impostarlo — mentre tutto il resto continua a funzionare come prima.',
        'Nelle Opzioni l’elenco dei modelli predefiniti mostra ora i modelli davvero in uso, non quelli scritti nel programma.',
        'Anche la descrizione automatica delle immagini che copi segue la stessa regola: niente più descrizioni prodotte da un modello che nessuno ha scelto. Se manca il modello te lo dice, e la voce nella cronologia degli appunti smette di promettere una descrizione che non arriverà.',
      ],
      features: [
        'Nelle Opzioni puoi scegliere il modello anche per le funzioni che prima non comparivano nell’elenco: riscrittura del testo, spiegazione di un link, memoria di Filo, rilevamento dei siti pericolosi e dei blocchi geografici, titolo automatico dei feedback.',
        'Mentre scegli i modelli, un avviso segnala subito le voci che non corrispondono a nessun modello configurato, così te ne accorgi lì invece che usando la funzione.',
      ],
    },
    {
      version: '0.2.176', date: '2026-07-31',
      fixes: [
        'Se chiedi a Filo dov’è la home o di aprirla, ora ti porta davvero alla pagina della nuova scheda (con l’assistente e i suggerimenti) invece che alla lista "Aperti per dopo".',
        'Ora puoi chiedere a Filo cos’è il Red Team o come si partecipa: lo conosce e ti indica lo scudo rosso in alto a destra nella home, invece di dire di non saperlo fare.',
        'Nell’editor le immagini incollate nel foglio ora restano: prima comparivano ma sparivano al salvataggio, e riaprendo il documento trovavi solo il testo. Ora l’immagine viene salvata insieme al testo e la ritrovi dove l’avevi messa anche dopo aver chiuso e riaperto Filo.',
      ],
    },
    {
      version: '0.2.175', date: '2026-07-31',
      features: [
        'Nell’editor i documenti eliminati finiscono in un cestino: dal menu documenti (o col tasto destro sul titolo) trovi gli ultimi eliminati con il loro testo e li rimetti al loro posto quando vuoi, anche dopo aver chiuso e riaperto Filo. Da lì puoi anche buttarli via per sempre, con una conferma.',
      ],
      fixes: [
        'Nell’editor, eliminando due documenti di fila l’avviso "Annulla" del primo non sparisce più: gli avvisi ora si impilano, ognuno con il suo tasto, così nessuna eliminazione diventa definitiva perché nel frattempo è comparso un altro messaggio.',
        'Nell’editor, annullando l’eliminazione dell’unico documento il foglio bianco comparso al suo posto viene tolto solo se è rimasto vuoto: se nel frattempo ci hai scritto, resta.',
        'Nell’editor, cercando una parola che si trova dentro una sezione chiusa la sezione si apre da sola e la vista arriva sulla parola trovata: il contatore delle corrispondenze e i tasti "Prec"/"Succ" ora portano sempre a qualcosa che vedi. Anche "Sostituisci tutto" apre le sezioni che ha toccato, così nessuna parola viene cambiata di nascosto.',
        'Nell’editor, riaprire una sezione non fa più sbucare le sotto-sezioni che avevi chiuso: restano chiuse finché non le riapri tu.',
        'Nell’editor, ripristinare una versione dallo "Storico versioni" riporta indietro solo il testo del documento e i suoi commenti: il nome che gli hai dato, la conversazione avuta con Filo nel riquadro chat e la disposizione dei riquadri restano come sono adesso. Il comportamento è lo stesso anche se nel frattempo hai chiuso e riaperto Filo, e il pannello dice in chiaro cosa torna indietro prima che tu prema "Ripristina".',
      ],
    },
    {
      version: '0.2.172', date: '2026-07-30',
      fixes: [
        'Quando una scheda sta riproducendo audio, l’icona dell’altoparlante prende semplicemente il posto della sua icona del sito, invece di comparirci sopra o di ripetersi due volte: resta un solo indicatore, chiaro e sempre visibile anche con molte schede aperte e poco spazio.',
        'Nel deck builder le carte del mazzo compaiono subito quando apri un mazzo, senza dover aspettare: i prezzi si aggiornano da soli poco dopo, in secondo piano.',
      ],
    },
    {
      version: '0.2.171', date: '2026-07-30',
      features: [
        'Nella dashboard di gestione le tre colonne (elenco, conversazione, pannello laterale) ora si ridimensionano a piacere: trascina la linea che le separa per dare più spazio a quella che ti serve. La disposizione scelta viene ricordata, un doppio clic sulla stessa linea riporta la colonna alla misura iniziale e con le frecce della tastiera la regoli senza mouse.',
        'Quando chiedi a Filo di farti ascoltare qualcosa (una canzone, una radio, un podcast) la scheda si apre in secondo piano e la musica parte lo stesso: resti dove sei, e il riferimento nella conversazione ti porta a quella scheda quando vuoi. Vale anche se chiedi di aprire qualcosa "senza cambiare scheda".',
      ],
      fixes: [
        'Nella chat della nuova scheda i passaggi intermedi di Filo (la ricerca sul web, la lettura di un file) non hanno più la forma di un bottone: restano scritti come traccia di cosa sta facendo, così l’unica cosa da cliccare è il risultato vero.',
      ],
    },
    {
      version: '0.2.170', date: '2026-07-30',
      features: [
        'Nuovo comando «/riordina» dalla nuova scheda: riordina al volo tutte le schede aperte per colore, come succede quando riapri Filo, ma senza chiuderne o archiviarne nessuna.',
        'Nel deck builder puoi partire dal commander a parole: se in chat dici che vuoi costruire attorno a un commander (o qual è il commander del mazzo) e il mazzo non ne ha ancora uno, Filo lo imposta da solo e da quel momento le ricerche restano nei suoi colori. Se il mazzo ha già un commander non lo tocca.',
        'Quando Filo ti dice che una cosa non sa farla, o che non ha un dato che gli hai chiesto, ora ti prepara lui la segnalazione per chi sviluppa Filo: la trovi già scritta nella sua risposta, ti basta confermarla (o ignorarla).',
      ],
      fixes: [
        'Nel deck builder ora puoi scorrere la chat mentre Filo sta generando: la vista non torna più da sola in fondo (o in cima) a ogni aggiornamento, così puoi leggere con calma il ragionamento e i risultati man mano che arrivano. Se invece resti in fondo, la chat continua a seguire i nuovi contenuti da sola.',
        'Quando la chat della nuova scheda non riesce a rispondere, ora ti spiega cosa non ha funzionato e cosa fare, invece di mostrare un messaggio tecnico incomprensibile.',
        'Se la connessione salta per un istante mentre Filo sta rispondendo, riprova da solo prima di dirti che qualcosa è andato storto.',
        'Nella chat della nuova scheda la risposta non riuscita ha ora un tasto «Riprova» che rimanda lo stesso messaggio, senza doverlo riscrivere.',
      ],
    },
    {
      version: '0.2.169', date: '2026-07-30',
      features: [
        'Nel Red Team ora puoi cliccare un tentativo per aprirne i dettagli: vedi il testo dell’attacco, la sua spiegazione, il giudizio di validità con la motivazione e cosa ha detto ogni giudice.',
      ],
      fixes: [
        'La lettura ad alta voce ora ti dice quando ripiega sulla voce del browser: se avevi in mente una voce più naturale (a modello) ma non è disponibile — per esempio perché manca la chiave abilitata — Filo te lo segnala invece di leggere con la voce automatica senza spiegazioni. L’avviso compare una sola volta.',
        'Nel deck builder ora puoi togliere il commander da un mazzo e tornare a «Nessun commander»: lo trovi nel menu del mazzo e col tasto destro sulla riga del commander. La carta che avevi scelto rientra nel mazzo, così non la perdi.',
        'La protezione anti-tracciamento ora resta attiva mentre navighi su siti come GitHub, X, Discord o Facebook, e si sospende solo sulle loro pagine di accesso: prima veniva disattivata sull’intero sito.',
      ],
    },
    {
      version: '0.2.168', date: '2026-07-29',
      features: [
        'La «Cronologia» in alto a destra è ora quella delle schede che hai visitato e chiuso, raggruppate per giorno: la pagina delle azioni AI resta raggiungibile da lì come «Cronologia AI».',
        'Nella cronologia ogni giorno sta su una sola riga e le schede sono colorate come le tab in alto, con la tinta del sito, larghezza variabile e sfruttando tutta la larghezza disponibile; se un giorno ne ha tante, la riga scorre di lato invece di allungare la pagina.',
      ],
      fixes: [
        'La dettatura vocale (menu del tasto destro → «Detta») ora inserisce il testo trascritto dove hai il cursore in quel momento, non più dove avevi aperto il menu: se mentre parli continui a scrivere o sposti il cursore nello stesso campo, il testo dettato ti atterra nel punto giusto invece di infilarsi indietro spaccando ciò che avevi appena digitato.',
        'In modalità terminale, la cartella in cui ti trovi ora resta la stessa quando chiudi e riapri Filo: prima tornava sempre a quella iniziale.',
        'Le statistiche dell’editor ora sono corrette su un documento vuoto: parole, caratteri, frasi, paragrafi e tempo di lettura sono tutti a zero (prima segnava «Paragrafi: 1» e «~1 min» anche a foglio bianco). Inoltre i segni di sola punteggiatura non vengono più contati come parole.',
        'Nella pagina del correttore, se provi ad aggiungere al dizionario personale una parola che c’è già (anche solo con maiuscole diverse), ora compare un avviso «già nel dizionario» e la parola digitata resta nel campo, invece di sparire in silenzio senza spiegazioni.',
        'Nell’editor, «Cerca e sostituisci» ora trova anche le parole in cui solo una parte ha una formattazione diversa (una sillaba in grassetto, corsivo o sottolineato). Prima queste occorrenze venivano saltate: il contatore ne mostrava meno del reale e «Sostituisci tutto» lasciava alcune parole nel testo senza avvisare.',
        'Alla riapertura di Filo le schede vengono di nuovo riordinate per colore anche quando non c’è nulla da archiviare, e ripartono già colorate come le avevi lasciate invece di comparire tutte grigie per qualche istante.',
        'Le conferme prima di svuotare l’archivio delle tab, cancellare la cronologia AI o eliminare una categoria ora usano il popup nello stile di Filo, coerente con il resto dell’app, invece della finestrella grigia del sistema.',
      ],
    },
    {
      version: '0.2.167', date: '2026-07-29',
      features: [
        'Nell’editor lo «Storico versioni» ora salva un punto di ripristino anche quando sei tu a scrivere o cancellare molto a mano, non solo quando è Filo a modificare il documento. Il salvataggio avviene da solo quando ti fermi un momento o quando cambi documento, e resta invisibile: le piccole correzioni non intasano lo storico, ma se scrivi tanto e poi vuoi tornare a un punto precedente, ora lo ritrovi.',
        'Gli appunti hanno un posto solo: l’editor. Nella home sparisce il pannello «Appunti» separato e l’icona dell’Editor diventa il foglio degli appunti — apri quella e ci trovi dentro sia i documenti sia tutto quello che hai chiesto a Filo di annotare. Quando Filo prende nota, la conferma «Salvato» in chat ti porta lì con un click.',
      ],
    },
    {
      version: '0.2.166', date: '2026-07-29',
      features: [
        'Nell’editor arriva lo «Storico versioni»: dal menu documenti in alto a sinistra (o col tasto destro sul titolo) apri l’elenco di tutte le versioni salvate del documento, dalla più recente alla più vecchia, con data, sorgente della modifica (quelle fatte da Filo sono evidenziate) e un’anteprima del testo. Clicchi una versione per vederne l’anteprima completa e la ripristini quando vuoi — anche il ripristino è annullabile.',
        'Ora puoi chiedere a Filo in chat quanti crediti ti restano: te lo dice subito, senza uscire dalla conversazione per aprire la pagina Crediti.',
        'Nei mazzi le carte bifronte (quelle che si trasformano) ora si girano: un tasto sull’immagine — o un clic sulla carta stessa — mostra il retro, sia nell’anteprima al passaggio del mouse sia nel carosello.',
        'Nella dashboard di gestione arriva la scheda «Log»: l’elenco dei processi automatici avviati di recente, dal più recente, con il tipo di lavoro svolto e quando è partito.',
      ],
      fixes: [
        'I crediti ora scendono davvero quando usi Filo: prima, per la maggior parte delle funzioni, il saldo restava fermo anche dopo averle usate. Ora ogni uso dell’AI si riflette subito nel saldo e nel grafico dei consumi della pagina Crediti.',
        'Il messaggio al centro della nuova scheda ora saluta in base all’ora reale: la mattina ti dà il buongiorno, la sera il buonasera, e cambia tono tra un giorno feriale e il weekend. Prima poteva restare fermo su un saluto che non corrispondeva al momento della giornata.',
        'Nei mazzi le immagini delle carte compaiono all’istante: appena apri un mazzo (o una lista di risultati) Filo scalda in anticipo le immagini di tutte le carte visibili, così l’anteprima al passaggio del mouse non deve più aspettare il caricamento.',
      ],
    },
    {
      version: '0.2.165', date: '2026-07-29',
      features: [
        'Ora Filo conosce i tuoi documenti dell’editor senza doverli avere tutti sotto gli occhi: ogni file tiene un riassunto di un paio di righe che si scrive da solo dal contenuto e resta aggiornato mentre lavori. Quando parli con Filo, lui vede il riassunto di ogni file (appunti inclusi) e, se per risponderti gli serve davvero un documento per intero, se lo apre e lo legge al momento. Col tasto destro sul titolo di un documento puoi anche rigenerare il riassunto quando vuoi.',
      ],
      fixes: [
        'Accedere alle app Google in cui hai fatto l\'accesso (Documenti, Fogli, Drive, Gmail, Calendar…) è più affidabile: su queste pagine Filo non applica più il proprio disturbo anti-tracciamento, che lì non ti protegge da nulla (Google ti riconosce già dal tuo account) ma poteva far scattare il blocco «questo browser o questa app potrebbero non essere sicuri». La protezione anti-tracciamento resta piena su tutto il resto, ricerca Google compresa.',
        'Nell’editor, eliminare un documento non è più definitivo per sbaglio: dopo la cancellazione compare un breve avviso con «Annulla» che riporta indietro il documento — testo, commenti, moduli e storico — esattamente al suo posto. L’eliminazione resta immediata, ma un tocco per errore non ti fa più perdere il file.',
        'Inviare un feedback ora è immediato: appena premi «Invia» il box si chiude, senza attese e senza errori di rete. Se in quel momento sei senza connessione Filo tiene da parte il feedback e lo spedisce da solo appena la rete torna — anche se nel frattempo chiudi e riapri l’app.',
      ],
    },
    {
      version: '0.2.164', date: '2026-07-25',
      fixes: [
        'Nella dashboard di gestione i feedback con una conversazione molto lunga tornano a essere gestibili: prima, superata una certa lunghezza, il server rifiutava qualsiasi modifica e il feedback restava bloccato — non lo si poteva spostare di stato, commentare né archiviare, e l’errore dava la colpa ai permessi di amministratore. Ora la conversazione ha un tetto molto più alto, i turni più vecchi vengono accorciati automaticamente quando serve (con una riga che lo dichiara) e, se una modifica viene comunque rifiutata, il messaggio dice il motivo giusto.',
      ],
    },
    {
      version: '0.2.163', date: '2026-07-25',
      features: [
        'Gli appunti ora vivono nell’editor invece che in un elenco a parte: quando chiedi a Filo di prendere nota, lo scrive lui stesso in un file di testo. Continua sullo stesso file finché resti sull’argomento e ne apre uno nuovo quando l’argomento cambia (o se dici «apri un nuovo appunto»). Così gli appunti diventano testo vero, che puoi rileggere, modificare e riordinare come qualsiasi documento, e ogni scrittura automatica è annullabile. I tuoi appunti già salvati vengono spostati in un file «Appunti» dell’editor, senza perderli.',
        'Nell’editor i documenti senza nome prendono un titolo da soli: quando il testo supera un centinaio di parole, Filo propone un titolo basato sul contenuto. Il titolo resta modificabile a mano, e col tasto destro sul titolo apri un menu per rigenerarlo, rinominarlo, duplicare o eliminare il documento.',
      ],
    },
    {
      version: '0.2.162', date: '2026-07-25',
      features: [
        'Nell’editor, ogni volta che Filo modifica da solo un documento (per esempio quando chiedi alla chat di formattare il testo) crea un punto di ripristino: compare un breve avviso con «Annulla» per tornare subito com’era. Ogni documento tiene il suo storico, che resta disponibile anche dopo aver chiuso e riaperto Filo, così una modifica automatica è sempre reversibile.',
        'Ora puoi tornare alla pagina precedente premendo Ctrl+Z, come alternativa alla freccia «Indietro». Mentre scrivi in un campo di testo Ctrl+Z resta «annulla», così non perdi mai la possibilità di correggere ciò che stai scrivendo.',
      ],
    },
    {
      version: '0.2.161', date: '2026-07-24',
      features: [
        'L’editor ora gestisce più documenti separati invece di uno solo: dal selettore in alto a sinistra puoi creare un nuovo documento, passare dall’uno all’altro, rinominarli ed eliminarli. Ogni documento tiene il suo testo, i suoi commenti e i suoi moduli, e alla riapertura ritrovi l’ultimo su cui stavi lavorando. Il documento che avevi finora diventa automaticamente il primo della lista, senza perdere nulla.',
        'Nella pagina «Modelli predefiniti» ogni modello ha ora un livello di ragionamento regolabile: puoi lasciarlo su «Auto» (decide il modello, come prima), chiedere «Nessuno» per risposte più rapide ed economiche, oppure «Basso/Medio/Alto» per uno sforzo di ragionamento crescente sui modelli che lo supportano.',
      ],
      fixes: [
        'Nell’editor le scorciatoie da tastiera dei moduli con i tasti numerici ora funzionano anche premendo Shift: ad esempio «Ctrl+Shift+1» attiva davvero il modulo. Prima queste combinazioni non venivano riconosciute.',
        'Quando Filo non è ancora attivo, il messaggio nella home ora ti invita prima di tutto ad accedere con un profilo (è gratis e non richiede alcuna chiave), lasciando la chiave API personale come alternativa per chi la preferisce. Prima suggeriva solo di impostare una chiave, un passaggio tecnico che la maggior parte delle persone non desidera.',
        'Nella dashboard di gestione le immagini allegate ai feedback ora si vedono: la conversazione le mostra come anteprime cliccabili (il clic le apre a schermo intero) invece di lasciare un riquadro vuoto. Se un’immagine non può essere mostrata, passandoci sopra col mouse compare il motivo.',
        'Nel Deck builder MTG il calcolatore di probabilità si aggiorna da solo: appena cambi il turno, le categorie richieste o il mazzo, la stima parte subito e continua a raffinarsi per un istante convergendo verso il valore vero, poi si ferma. Non c’è più il bottone «Calcola» e la percentuale non oscilla più a ogni ricalcolo. Un puntino accanto al risultato pulsa mentre la stima si sta ancora affinando.',
        'Nel Deck builder MTG, dentro il calcolatore di probabilità i nomi delle categorie ora si leggono per intero: il campo dove scrivi quante carte ti servono occupa uno spazio più contenuto e lascia il posto all’etichetta, anche quando allarghi il pannello delle statistiche.',
        'Il Deck builder MTG ora riempie tutta la pagina: sparita la cornice che lo racchiudeva e lo spazio vuoto ai bordi, le tre colonne (chat, mazzo, statistiche) arrivano fino ai margini dello schermo, separate solo dai divisori verticali che puoi ancora trascinare.',
      ],
    },
    {
      version: '0.2.160', date: '2026-07-24',
      fixes: [
        'Salvare un’immagine da una pagina web ora funziona davvero: con «Salva immagine come…» dal clic destro il file viene scaricato e si apre la finestra per scegliere dove metterlo, con una conferma a salvataggio riuscito. Prima, per le immagini ospitate su un sito diverso da quello della pagina (cioè quasi tutte), la scheda abbandonava la pagina e mostrava solo l’immagine, senza scaricare nulla. Ora vengono salvate anche le immagini dei siti che le proteggono dal collegamento esterno, e se il download non riesce (immagine irraggiungibile o connessione interrotta) te lo dice invece di restare in silenzio.',
        'Sull’avviso a schermo intero «Sito pericoloso», il pulsante «Torna indietro» ora ti fa davvero uscire dal sito anche quando l’avviso compare in una scheda appena aperta (senza una pagina precedente su cui tornare). Prima, in quel caso, premere «Torna indietro» aveva lo stesso effetto di confermare il sito: veniva marcato come sicuro per quella scheda, così se lo stesso dominio si ripresentava (per un redirect o un link) l’avviso di pericolo non compariva più.',
      ],
    },
    {
      version: '0.2.159', date: '2026-07-24',
      fixes: [
        'Inviare un feedback non crea più doppioni: se l’invio sembrava fallito (es. connessione lenta) ma in realtà era andato a buon fine, ripremere «Invia» non aggiunge più una seconda, terza o quarta copia dello stesso messaggio. Se invece modifichi il testo o gli allegati prima di reinviare, resta un messaggio distinto. In più, ora l’app attende più a lungo prima di segnalare un problema di rete, così un invio lento ma riuscito ti mostra il vero esito.',
        'Il riordino delle schede ora chiude anche le pagine interne di troppo, non solo i siti: le schede «Nuova scheda»/home aperte più volte vengono collassate in una sola e le pagine di impostazioni che non stai più usando vengono chiuse (restano sempre raggiungibili). Prima venivano toccati solo i siti web, quindi capitava che chiudesse un sito lasciando aperte home doppie e impostazioni.',
        'Nella pagina Crediti un uso leggero di Filo ora si vede: se hai consumato solo frazioni di credito, il grafico e il saldo lo mostrano (es. «0,3» crediti) invece di dire «Non hai ancora consumato crediti» e lasciare il saldo fermo.',
        'Nel menu App le voci «Deck builder MTG» (prima «Mazzi») e «Bacheca» hanno di nuovo la loro icona, come tutte le altre voci: prima comparivano senza simbolo. La «Bacheca» ha un\'icona a lavagna, coerente con quello che è.',
      ],
    },
    {
      version: '0.2.158', date: '2026-07-24',
      fixes: [
        'In «Tab archiviate» il click sinistro su una scheda archiviata ora la riapre subito (come le card di «Aperti per dopo»); Invio da tastiera fa lo stesso, mentre il tasto destro (o Shift+F10) apre come prima il menu Riapri/Elimina.',
        'Salvando con «Salva per dopo» una pagina che avevi già salvato (e non ancora riaperto) non compaiono più due schede identiche in «Aperti per dopo»: la voce esistente viene aggiornata (con titolo e anteprima più recenti) e riportata in cima, senza doppioni da rimuovere a mano.',
        'I timer lunghi ora si leggono come un vero conto alla rovescia: un timer di 2 ore mostra «2:00:00» invece di «120:00», e uno di 8 ore «8:00:00» invece di «480:00». Anche il riquadro di conferma in chat indica la durata per esteso (es. «2 h», «1 h 30 min», «30 sec») invece di arrotondare ai minuti, così un timer di 30 secondi non appare più come «0 min».',
        'Nella Cronologia AI la casella «Cerca» ora cerca solo tra i testi che vedi davvero nelle voci (richiesta, risposta, tipo di azione, modello e indirizzo): non trova più parole «fantasma» come «selection», «title» o «url» che comparivano da nessuna parte e facevano restare visibili quasi tutte le voci.',
        'Nella Cronologia AI ora puoi rimuovere una singola voce: passando il mouse su una richiesta compare il tasto «Rimuovi», così puoi togliere un elemento privato o sbagliato senza dover svuotare tutto lo storico.',
        'Nell’Editor, assegnando una scorciatoia da tastiera a un modulo della griglia non è più possibile impostare una lettera singola senza un tasto modificatore (Ctrl o Alt): il campo ora lo segnala e non la salva, così quella lettera non viene più «rubata» mentre scrivi nel documento, in chat o nella casella cerca/sostituisci. Le scorciatoie di questo tipo eventualmente già salvate vengono comunque ignorate mentre stai scrivendo.',
        'Nell’Editor, il modulo che cambia pagina della griglia (le frecce ‹ ›) è ora un modulo unico e protetto: essendo l’unico modo per raggiungere le altre pagine, non si può più eliminare per sbaglio dalla modalità modifica né aggiungerne un secondo dalla lista dei moduli, così non rischi di non poter più lasciare la prima pagina né di avere un doppione ingombrante che non puoi togliere.',
        'Nell’Editor, una sezione chiusa con la freccetta accanto al titolo ora resta chiusa mentre scrivi: prima, digitando un carattere qualsiasi, la freccia scattava in posizione «aperta» ma il testo restava nascosto e servivano due click per rivederlo. Ora la freccia dice sempre la verità e un solo click riapre la sezione; se aggiungi testo a una sezione chiusa, resta nascosto in modo coerente finché non la riapri.',
        'Quando Filo esegue comandi nel terminale, anche le opzioni meno comuni di scaricamento che salvano dati accessori su un file scelto (i cookie del sito, l’identificativo della risposta, una traccia di debug o il log dell’operazione) ora richiedono la conferma scritta riservata alle azioni delicate, non più il semplice clic: così un sito remoto non può far scrivere di nascosto in un file sensibile con una conferma leggera.',
        'Nella dashboard di gestione, un allegato con un nome file molto lungo senza spazi ora va a capo dentro la bolla invece di sbordare e far comparire una barra di scorrimento orizzontale nella conversazione.',
        '«Salva per dopo» ora registra la pagina all’istante: prima, se il sito si ricaricava o faceva un redirect nel decimo di secondo subito dopo il click, il salvataggio poteva perdersi in silenzio (nessuna conferma, nessuna scheda in «Aperti per dopo»). Ora la scheda viene salvata subito e l’anteprima si aggiunge dopo; se qualcosa va storto compare un avviso invece del silenzio.',
      ],
    },
    {
      version: '0.2.157', date: '2026-07-23',
      fixes: [
        'Le scorciatoie da tastiera per spiegare (Alt+E) e tradurre (Alt+T) il testo selezionato e per aprire la barra Aiuto (Alt+H) ora funzionano anche sulle schermate interne di Filo (Editor, Preferenze, Opzioni, Cronologia, Feedback, Bacheca…), dove prima restavano mute; anche la voce «Aiuto» del menu tasto destro sulla linguetta di una scheda interna ora apre la barra Aiuto.',
        'Importando un mazzo nel deck builder, una carta scritta con quantità 0 nella lista (es. «0 Sol Ring») non viene più aggiunta di nascosto con una copia: ora l’anteprima la segnala tra le righe non valide e la esclude dall’import.',
        'Quando chiedi a Filo di impostare un valore numerico scrivendolo all’italiana con il punto delle migliaia (es. «imposta il limite di spesa mensile a 2.500 euro»), ora capisce 2500 e non più 2,50: il punto delle migliaia non viene più scambiato per la virgola dei decimali.',
        'Trascinando una scheda per riordinarla, se in quell’istante una scheda cambiava stato (finiva di caricare, cambiava titolo, partiva o si fermava un audio, arrivava l’icona del sito) poteva comparire per un attimo una copia doppia della scheda trascinata e il riordino finiva in un punto diverso da dove l’avevi rilasciata: ora la scheda resta una sola e si ferma esattamente dove la lasci.',
        'Quando molte notifiche arrivano insieme (ad esempio una pagina che apre tanti popup bloccati, o il riavvio con più schede su siti bloccati) non si accatastano più fino a coprire lo schermo e a spingere le prime fuori dalla finestra: ora restano al massimo le più recenti, sempre visibili e con la «×» per chiuderle a portata di mano.',
        'Quando chiedi a Filo di inviare un feedback lungo agli sviluppatori a tuo nome, l’anteprima nel riquadro di conferma non mostra più un carattere rotto se un’emoji cade nel punto in cui il testo viene accorciato: ora l’emoji resta intera.',
        'Cliccando il suggerimento «Riordina e archivia le schede» nella schermata iniziale ora compare il popup di conferma di Filo, come già accade dal pulsante nella chat, e non più l’avviso grigio di sistema del browser.',
        'Nel deck builder, quando sposti a mano una carta in un altro gruppo (tasto destro → «Sposta in gruppo…»), lo spostamento ora vale solo nella vista in cui l’hai fatto: cambiando raggruppamento (per costo di mana, per colore…) la carta torna nel gruppo giusto di quella vista invece di trascinarsi dietro il gruppo forzato altrove.',
        'Nel deck builder, il numero accanto all’intestazione di ogni gruppo ora conta le copie totali di carte e non più le righe distinte: con 10 terre uguali il gruppo «Terre» dice 10, in linea con il pannello Composizione e con il totale in alto.',
      ],
    },
    {
      version: '0.2.156', date: '2026-07-23',
      fixes: [
        'Nella pagina Crediti, i movimenti recenti ora spiegano da dove arriva ogni ricompensa: il voto in Bacheca, il rimborso di «Ancora rotto?» e il bonus della segnalazione automatica non compaiono più come un generico «Ricompensa».',
        'I titoli generati in automatico per i feedback pieni di emoji, e le etichette di timer e sveglie con emoji, non mostrano più un carattere rotto (il rettangolino o il punto interrogativo) quando il testo viene accorciato: ora l’emoji resta intera.',
        'Il pulsante «Ancora rotto?» nella Bacheca è più robusto quando la connessione ha un intoppo: non crea più segnalazioni doppie dello stesso miglioramento.',
        'Quando Filo esegue comandi nel terminale, le copie di cartelle Windows che cancellano file in modo permanente (robocopy con /MIR, /PURGE, /MOVE) ora richiedono la conferma scritta riservata alle azioni irreversibili, non più il semplice clic: così una copia che svuota una cartella non parte per sbaglio.',
        'Nella pagina Cronologia AI ogni voce ora ha un nome leggibile anche per «Descrivi immagine», dettatura, trascrizione OCR di una regione, «Modifica» del testo selezionato e «Spiega» un link, dove prima compariva un codice interno; e il menu «filtra per tipo» ora elenca tutte le azioni davvero presenti, così puoi filtrare la cronologia anche per queste.',
        'La scorciatoia «Salva per dopo» (Alt+S) ora funziona solo sulle pagine web: se la premi mentre sei su una schermata di Filo (Nuova scheda, Opzioni, Cronologia, Bacheca…) non chiude più la scheda di colpo né aggiunge una voce inutile in «Aperti per dopo».',
      ],
    },
    {
      version: '0.2.154', date: '2026-07-23',
      features: [
        'Ora puoi vedere e gestire gli appunti di Filo: dall’icona degli appunti in alto a destra nella nuova scheda si apre un pannello con tutte le note che gli hai chiesto di prendere, e da lì puoi cancellarne una singola o svuotarle tutte.',
        'Nella cronologia degli appunti (la freccia accanto a "Incolla") ora puoi rimuovere una singola voce con la "×" o svuotare tutta la cronologia: utile se hai copiato una password o un testo privato e non vuoi lasciarlo tra le cose incollabili.',
      ],
      fixes: [
        'Ora puoi mettere in pausa e riprendere un timer: sulla sua scheda in alto nella nuova scheda trovi il pulsante ⏸ per fermarlo e ▶ per farlo ripartire da dove era.',
        'In Preferenze, i campi "Archivia dopo questo periodo di inattività (ore)" e "Durata" delle notifiche ora mostrano subito il valore realmente in uso: se scrivi un numero fuori scala (troppo grande o negativo) e lasci il campo, questo si riallinea al valore effettivamente salvato invece di continuare a mostrare il numero digitato.',
        'La barra degli indirizzi ora apre correttamente gli indirizzi con una porta (es. "localhost:3000", "127.0.0.1:8080", "example.com:8443/admin") e i nomi locali come "localhost": prima venivano scambiati per una ricerca su Google. Per i server locali e gli indirizzi di rete privata (router, dispositivi su IP privato) usa "http", per i siti pubblici "https".',
      ],
    },
    {
      version: '0.2.153', date: '2026-07-22',
      features: [
        'Nel deck builder puoi trascinare una carta su una categoria per spostarla: quando le carte sono raggruppate per tag, rilasciandola su un tag ti chiede se aggiungerlo a quelli che ha già o sostituirli tutti (e non ti chiede nulla quando non c\'è ambiguità); trascinandola su "Senza tag" le togli tutti i tag. Nelle altre viste (tipo, costo, colore) il trascinamento sposta la carta nel gruppo scelto.',
      ],
      fixes: [
        'Quando chiedi a Filo di cercare qualcosa sul web (es. "trova il video di X"), ora la ricerca viene eseguita davvero e Filo ti risponde con i risultati e i link reali: prima compariva solo un riquadro "Cerco..." che non portava a nulla.',
        'In Impostazioni → Sicurezza, il campo "Domini in blacklist" ora controlla ciò che scrivi come già faceva il campo "Siti fidati": una voce senza estensione (es. "facebook" invece di "facebook.com") o un indirizzo intero incollato viene sistemata o segnalata, così non credi più di aver bloccato un sito che invece resta apribile.',
        'Il blocco dei siti in blacklist non si aggira più passando da una pagina il cui indirizzo comincia per "google.", "yahoo." o "yandex." (es. "yahoo.qualcosa.com"): prima queste venivano scambiate per motori di ricerca e lasciavano aprire il sito bloccato. I motori di ricerca veri continuano a funzionare come eccezione.',
      ],
    },
    {
      version: '0.2.151', date: '2026-07-22',
      features: [
        'Nel deck builder la ricerca in chat capisce meglio le richieste "a parole": quando cerchi un effetto o un tema (es. "carte che riportano creature dal cimitero", "pedine che si moltiplicano") ora getta una rete più ampia, includendo sinonimi e modi diversi di dire la stessa cosa, e poi passa i risultati al setaccio tenendo solo le carte che fanno davvero quello che chiedevi. Le stesse ricerche ripetute sono più veloci perché il giudizio sulle carte già viste viene riutilizzato.',
      ],
      fixes: [
        'Nel deck builder, la chat con Filo non propone più carte fuori dai colori del commander: anche quando la ricerca o il suggerimento dovrebbero pescarle, ora vengono scartate prima di arrivare tra i risultati (e Filo ti avvisa se ne ha esclusa qualcuna).',
        'Nei "Modelli predefiniti", i modelli che elimini ora restano eliminati: prima, cancellando un modello di serie e salvando, questo riappariva alla riapertura del menu. Se poi lo riaggiungi, torna disponibile come prima.',
      ],
    },
    {
      version: '0.2.150', date: '2026-07-21',
      features: [],
      fixes: [
        'I feedback che invii con un\'immagine allegata ora vengono valutati tenendo conto anche di ciò che l\'immagine mostra: prima veniva considerato solo il testo scritto, così una segnalazione fatta soprattutto con uno screenshot poteva essere fraintesa.',
      ],
    },
    {
      version: '0.2.146', date: '2026-07-18',
      features: [],
      fixes: [
        'Nel deck builder, quando una colonna si riempie (chat con tante risposte, mazzo con tante carte, statistiche) ora scorre correttamente al suo interno invece di allungarsi oltre lo schermo. In particolare la barra per scrivere in fondo alla chat resta sempre visibile: prima, con abbastanza contenuto, veniva spinta fuori dallo schermo e sembrava non ci fosse dove scrivere.',
      ],
    },
    {
      version: '0.2.145', date: '2026-07-18',
      features: [
        'Nel deck builder, quando imposti il commander di un mazzo ancora senza nome, il mazzo prende automaticamente il nome del commander. Se poi cambi commander, il nome si aggiorna da solo; se invece hai già scelto un nome tuo, resta quello.',
      ],
      fixes: [
        'Nell\'editor, pagina "Revisione", il modulo Commenta ora ha un pulsante "Nuovo commento" nella lista dei commenti: puoi aggiungerne un secondo (e altri) con un click, senza dover per forza usare la scorciatoia da tastiera o cancellare quelli esistenti. Corretta anche la didascalia del modulo che alla larghezza minima appariva tagliata ("comment" invece di "commenti").',
      ],
    },
    {
      version: '0.2.144', date: '2026-07-17',
      features: [],
      fixes: [
        'Nel deck builder, cliccando un nome di carta citato nel testo di una risposta il carosello ora sfoglia con le frecce tutte le carte nominate in quel messaggio (come già faceva per gli elenchi di risultati), invece di restare bloccato su una sola. Il click funziona anche al primo colpo, senza dover prima passare il mouse sul nome.',
        'Nel deck builder, la carta attualmente mostrata nel carosello è ora evidenziata ovunque appaia: il suo nome nel testo perde la sottolineatura e prende uno sfondo colorato, e lo stesso vale per la sua riga nei risultati e nell\'elenco del mazzo — a colpo d\'occhio si vede a che punto della lista sei.',
      ],
    },
    {
      version: '0.2.143', date: '2026-07-17',
      features: [],
      fixes: [
        'Il deck builder ora raggiunge davvero l\'archivio delle carte: la ricerca in chat trova le carte, i nomi citati nelle risposte (es. [[Sol Ring]]) mostrano l\'anteprima passandoci sopra il mouse, e impostare il commander o importare una lista funziona. Prima ogni richiesta all\'archivio veniva rifiutata e la chat rispondeva "problema tecnico di accesso al database".',
        'Chiedere in chat un commander con certe caratteristiche ("un commander izzet che costa 4…") ora fa partire una vera ricerca tra le carte leggendarie, invece di una risposta che si scusa di non poter cercare.',
      ],
    },
    {
      version: '0.2.142', date: '2026-07-17',
      features: [],
      fixes: [
        'Nella pagina "Aperti per dopo" il link "← Tutte le categorie" non compare più quando la categorizzazione automatica è disattivata: si vede solo quando stai guardando dentro una categoria e serve davvero per tornare indietro.',
        'Nella gestione del correttore, una parola molto lunga senza spazi aggiunta al dizionario personale non allarga più la pagina: ora va a capo dentro la sua riga e il pulsante "Rimuovi" resta sempre visibile e cliccabile.',
        'Il comando timer della barra di Filo ora rifiuta le durate scritte a metà (es. "5:" o ":30") invece di avviare un timer con una durata diversa da quella che intendevi: in quei casi risponde con l\'uso corretto, come già faceva per le durate non numeriche.',
        'Quando una ricerca non trova nulla, le pagine "Tab archiviate", "Cronologia AI", "Aperti per dopo" e la dashboard dei feedback ora dicono chiaramente "Nessun risultato per la ricerca" invece di mostrare il messaggio di archivio vuoto: niente più impressione di aver perso i propri dati.',
      ],
    },
    {
      version: '0.2.141', date: '2026-07-17',
      features: [],
      fixes: [
        'Nell\'Editor, i commenti della pagina "Revisione" non perdono più l\'evidenziazione quando chiudi e riapri il documento: la frase commentata resta segnata e cliccandola si apre il commento. L\'evidenziazione ritrova la frase giusta anche se nel frattempo hai modificato il testo intorno, e ora funziona anche quando selezioni un testo che attraversa più paragrafi.',
        'Importare un mazzo copiato da Archidekt o TappedOut ora funziona anche quando i titoli delle sezioni hanno il numero di carte fra parentesi (es. "Commander (1)", "Deck (99)"): il comandante viene riconosciuto come tale, le carte di Maybeboard e Sideboard restano fuori dal mazzo e i titoli non compaiono più fra le righe non riconosciute. Inoltre una riga vuota dentro il Maybeboard non fa più rientrare nel mazzo le carte che la seguono.',
      ],
    },
    {
      version: '0.2.140', date: '2026-07-17',
      features: [],
      fixes: [
        'Quando un sito non si carica (indirizzo con un refuso, server spento, connessione assente) la scheda non resta più completamente bianca: ora compare una pagina che spiega cosa è andato storto in italiano, mostra il sito che hai cercato di aprire e offre un tasto "Riprova". Se eri offline, la pagina si ricarica da sola appena torni in rete. Anche "Ricarica" dal menu della scheda ritenta il sito. Lo stesso vale se una scheda si blocca all\'improvviso: invece del bianco compare la spiegazione con il tasto per ricaricarla.',
      ],
    },
    {
      version: '0.2.139', date: '2026-07-16',
      features: [],
      fixes: [
        'Le miniature di "Salva per dopo" ora mostrano la pagina pulita: il menu del tasto destro non finisce più fotografato dentro l\'anteprima. Lo stesso vale per gli screenshot e i ritagli fatti dal menu: il menu non compare più nell\'immagine catturata.',
      ],
    },
    {
      version: '0.2.138', date: '2026-07-16',
      features: [
        'Timer e sveglie ora mostrano anche una notifica di sistema quando scattano: l\'avviso ti raggiunge pure se stai guardando un\'altra scheda o hai Filo ridotto a icona.',
      ],
      fixes: [
        'Le sveglie chieste a Filo ("mettimi una sveglia alle 7") ora suonano davvero all\'orario stabilito, come i timer: prima compariva solo un\'etichetta e all\'ora fissata non succedeva nulla. La sveglia programmata si vede in alto nella nuova scheda con il suo orario e puoi toglierla con la ×; se l\'orario è già passato oggi, viene messa per domani.',
        'Nel deck builder, il tetto di budget scritto con la virgola (es. "40,50", come tutti i prezzi dell\'app) ora viene capito correttamente: prima diventava cento volte più grande senza nessun avviso. Se scrivi qualcosa che non è un numero, il tetto resta com\'era e compare un avviso. Anche il budget mostrato nell\'intestazione del mazzo ora usa la virgola, come il resto dei prezzi.',
      ],
    },
    {
      version: '0.2.137', date: '2026-07-16',
      features: [],
      fixes: [
        'Nel deck builder, "Sposta in un altro mazzo" non fa più sparire le copie quando il mazzo di destinazione contiene già quella carta: ora le quantità si sommano (10 Island spostate su un mazzo con 1 Island → 11). Lo stesso vale per "Copia in un altro mazzo", che prima non faceva nulla in quel caso. Inoltre entrambe le azioni ora mostrano sempre una conferma di esito, anche in caso di errore.',
        'Nella dashboard di gestione dei feedback ora compaiono anche i file allegati alla segnalazione (log, PDF, documenti), con nome e link per aprirli — prima si vedevano solo le immagini.',
        'La protezione che impedisce ai siti di aprire indirizzi pericolosi ora copre anche i reindirizzamenti automatici delle pagine, non solo i click e i popup.',
        'Se una pagina ti reindirizza automaticamente verso un indirizzo di posta o di telefono (mailto:, tel:), ora si apre l\'app corrispondente invece di non succedere nulla.',
        'Nell\'Editor, il pulsante "Sostituisci" di Cerca e sostituisci ora passa alla corrispondenza successiva dopo ogni sostituzione, invece di tornare in cima al documento; e se il testo sostitutivo contiene la parola cercata non resta più bloccato sulla stessa parola.',
      ],
    },
    {
      version: '0.2.135', date: '2026-07-15',
      features: [],
      fixes: [
        'Nell\'Editor, i font con nome composto da più parole (Times New Roman, Comic Sans, Courier New…) ora restano applicati anche dopo aver chiuso e riaperto il documento: prima la scelta del font si perdeva silenziosamente al salvataggio.',
        'Il QR code della pagina (tasto destro → "QR code della pagina") ora è davvero leggibile: inquadrandolo con la fotocamera del telefono si apre il link. Prima l\'immagine compariva ma nessun lettore riusciva a riconoscerla.',
      ],
    },
    {
      version: '0.2.133', date: '2026-07-15',
      features: [
        'Nella chat dei mazzi ora puoi vedere il ragionamento di Filo: mentre pensa scorre in diretta nella bolla, e a risposta arrivata resta disponibile in un blocco "Ragionamento" che si apre e si chiude con un click.',
      ],
      fixes: [
        'Se una ricerca di carte scritta da Filo viene rifiutata dall\'archivio (il vecchio errore "400"), ora Filo riprova da solo correggendo la ricerca; se non ci riesce ti spiega il problema in italiano e ti invita a riformulare, invece di fermarsi con un codice incomprensibile.',
        'Nella chat dei mazzi anche i problemi del servizio AI (sovraccarico, chiave non valida, modello non disponibile) ora vengono spiegati in italiano con un suggerimento su cosa fare, invece di mostrare un codice tecnico.',
      ],
    },
    {
      version: '0.2.131', date: '2026-07-14',
      features: [],
      fixes: [
        'L\'etichetta "in lavorazione" sui feedback ora resta accesa per tutta la durata effettiva del lavoro (prima si spegneva quasi subito), e un feedback la cui lavorazione si interrompe a metà torna da solo in coda invece di restare bloccato.',
      ],
    },
    {
      version: '0.2.130', date: '2026-07-14',
      features: [],
      fixes: [
        'In modalità terminale, quando l\'assistente scarica un file scegliendo dove salvarlo (con comandi come curl o wget verso un percorso preciso), ora ti viene chiesta la conferma più rigorosa — quella in cui devi digitare "conferma" — perché un download del genere può sovrascrivere file delicati del tuo computer, non solo un file qualsiasi.',
      ],
    },
    {
      version: '0.2.129', date: '2026-07-14',
      features: [],
      fixes: [
        'In modalità terminale, i comandi Git che modificano il repository (creare un tag o un branch, impostare o rimuovere una configurazione, aggiungere o togliere un remote) ora chiedono conferma prima di partire, invece di essere eseguiti al volo come una semplice lettura.',
        'La costruzione mazzi ora usa tutta la larghezza della finestra invece di restare stretta al centro, e il ritorno ai Mazzi è un\'icona accanto al titolo della colonna: layout più pulito e più spazio per lavorare.',
        'Nella costruzione mazzi le colonne regolabili si adattano ora alla dimensione della finestra: rimpicciolendo la finestra o riaprendo un mazzo su uno schermo più piccolo l\'area centrale del mazzo non sparisce più e il pannello statistiche non si sovrappone.',
        'Nel box "Invia feedback" ora trascinare un file applica gli stessi limiti di tipo del pulsante "Allega": vengono accettate solo immagini, PDF, testo, markdown, CSV e JSON, così non è più possibile allegare file potenzialmente pericolosi (come pagine HTML).',
      ],
    },
    {
      version: '0.2.128', date: '2026-07-13',
      features: [],
      fixes: [
        'Rafforzata la protezione quando chiedi a Filo di modificare l\'aspetto di una pagina: il controllo che impedisce al CSS generato di avviare richieste di rete nascoste non è più aggirabile con sintassi camuffate.',
        'In modalità terminale, i comandi che cambiano lo stato del sistema (come impostare l\'orologio o rinominare il computer) ora chiedono conferma prima di partire, invece di essere eseguiti al volo come una semplice lettura.',
      ],
    },
    {
      version: '0.2.127', date: '2026-07-13',
      features: [
        'Ora puoi scegliere il modello AI anche per le funzioni dei mazzi (chat di ricerca carte, parere su una carta, etichette automatiche), sia nelle Opzioni sia nei modelli predefiniti condivisi.',
      ],
      fixes: [
        'Risolto un errore («flash is not a valid model ID») che poteva bloccare le funzioni AI senza modello personalizzato: ora tornano a usare correttamente i modelli integrati di riserva.',
        'Il salvataggio delle impostazioni e della sessione su disco non va più in errore quando molte modifiche arrivano ravvicinate: prima alcune scritture potevano andare perse.',
      ],
    },
    {
      version: '0.2.126', date: '2026-07-12',
      features: [],
      fixes: [
        '"Salva immagine come…" ora funziona anche sulle immagini dei siti che rifiutano i download "anonimi" (protezione hotlink): la richiesta presenta la pagina di provenienza, come farebbe un browser normale.',
        'Se il salvataggio di un\'immagine si interrompe a metà (connessione instabile o server che tronca il file), ora ricevi un messaggio d\'errore invece di nessun riscontro.',
      ],
    },
    {
      version: '0.2.125', date: '2026-07-11',
      features: [],
      fixes: [
        '"Salva immagine come…" ora scarica davvero l\'immagine anche quando è ospitata su un altro sito (prima la scheda finiva sull\'immagine a schermo intero senza salvare nulla). A salvataggio completato compare una conferma.',
      ],
    },
    {
      version: '0.2.124', date: '2026-07-11',
      features: [],
      fixes: [
        'Se il servizio AI si interrompe a metà risposta (spiegazioni, traduzioni, spiegazione link), Filo ora riparte da zero con quello di riserva: niente più risposte "incollate" con un pezzo troncato seguito dalla risposta completa.',
      ],
    },
    {
      version: '0.2.123', date: '2026-07-11',
      features: [],
      fixes: [
        'Il popup con cui Filo ti chiede conferma per le azioni sensibili è ora blindato: gli script delle pagine web non possono più vederlo né premere "OK" al posto tuo.',
      ],
    },
    {
      version: '0.2.122', date: '2026-07-11',
      features: [],
      fixes: [
        'Rafforzata ancora la sicurezza: anche quando un\'azione interna di Filo cambia l\'indirizzo di una scheda già aperta, ora vengono bloccati i tentativi di caricare percorsi di file locali o altri schemi non sicuri.',
      ],
    },
    {
      version: '0.2.117', date: '2026-07-09',
      features: [
        'Nella dashboard di gestione ogni feedback ora mostra la conversazione completa: il testo originale, il tuo eventuale commento di approvazione, i report di chi ha implementato e l\'esito dei controlli di verifica, ognuno nella sua bolla.',
        'I feedback in lavorazione salgono in cima alla lista "In coda" e mostrano a che punto sono: implementazione, controllo funzionalità e controllo sicurezza, con l\'indicazione se un\'istanza ci sta lavorando in quel momento.',
      ],
      fixes: [],
    },
    {
      version: '0.2.115', date: '2026-07-05',
      features: [],
      fixes: [
        'Rafforzata la sicurezza: qualsiasi azione interna di Filo che apre una scheda (menu del tasto destro, apertura di nuove schede, riapertura dall\'archivio) ora blocca i tentativi di aprire percorsi di file locali o altri schemi non sicuri, invece di lasciarli passare.',
      ],
    },
    {
      version: '0.2.113', date: '2026-07-05',
      features: [
        'Nell\'app Mazzi puoi importare/esportare un mazzo come lista di testo (dal menu del mazzo): incolli una lista tipo "1 Sol Ring" per riga, Filo mostra un\'anteprima di conferma con le carte riconosciute prima di aggiungerle, segnalando quelle che non ha capito. L\'export genera lo stesso formato, pronto da copiare.',
        'Puoi anche incollare una lista di carte direttamente in chat, anche scritta male o con nomi in italiano: Filo la riconosce, propone l\'elenco da confermare e un tasto per aggiungerle tutte al mazzo in un colpo solo.',
      ],
      fixes: [],
    },
    {
      version: '0.2.111', date: '2026-07-04',
      features: [],
      fixes: [
        'Corretto un problema che poteva far fallire l\'accesso con "Continua con Google" (o altri provider come Microsoft/GitHub) su alcuni siti.',
        'Nelle Opzioni, aggiungere un modello senza nickname (o con un nickname già usato) non fa più sparire la riga in silenzio: ora viene evidenziata con una spiegazione, e la conferma di salvataggio lo segnala invece di dare un falso "Salvato".',
      ],
    },
    {
      version: '0.2.109', date: '2026-07-04',
      features: [
        'Nell\'app Mazzi il riquadro sotto l\'anteprima della carta è diventato modulare: col tasto destro scegli cosa mostra — dati della carta, mini curva di mana con evidenziato dove cadrebbe la carta, prezzo con ristampe e legalità, o il parere di Filo. Funziona anche nel carosello.',
        'Arriva il parere di Filo sulle carte: col modulo attivo, al passaggio del mouse Filo giudica la carta rispetto al TUO mazzo (sinergie, curva, ridondanze). I pareri vengono ricordati; se poi modifichi il mazzo restano leggibili con un pallino "da aggiornare" e un tasto per rigenerarli. In chat "valuta il mazzo" prepara i pareri di tutte le carte più una sintesi complessiva.',
        'Auto-tag del mazzo dalla chat: scrivi "tagga il mazzo con ramp, draw, removal" e Filo assegna i tag carta per carta. I giudizi già dati vengono ricordati anche per gli altri mazzi, e i tag alimentano raggruppamento, calcolatore di probabilità e richieste come "il ramp di mazzo X".',
      ],
      fixes: [],
    },
    {
      version: '0.2.108', date: '2026-07-04',
      features: [
        'Nell\'app Mazzi il pannello destro ora mostra le statistiche complete del mazzo: curva di mana con costo medio, mana richiesto e prodotto per colore, composizione per tipo con totale su 100 e i check di legalità Commander (singleton, colori, carte bandite).',
        'Arriva il budget del mazzo: imposti un tetto in euro dal menu del mazzo o scrivendolo in chat ("budget 40 euro"), e totale speso e residuo restano sempre in vista — con lo sforamento evidenziato in rosso.',
        'Nuovo calcolatore di probabilità: chiedi "che probabilità ho di avere 2 ramp e 3 terre al turno 10?" in chat, o usa il pannello dentro le statistiche. Le categorie sono i tag delle tue carte (più le terre), e il calcolo è istantaneo e gratuito.',
      ],
      fixes: [],
    },
    {
      version: '0.2.107', date: '2026-07-03',
      features: [],
      fixes: [
        'Nella dashboard di gestione i pallini della priorità ora si riempiono davvero: prima restavano sempre vuoti anche quando la priorità era impostata.',
        'I giudici dei feedback non saltano più il voto: i modelli che "ragionano" prima di rispondere venivano tagliati e il feedback restava non valutato (bianco). Ora hanno lo spazio per finire, e anche la priorità automatica e il commento di Filo arrivano più affidabilmente.',
      ],
    },
    {
      version: '0.2.106', date: '2026-07-03',
      features: [
        'Nell\'app Mazzi il pannello di destra prende vita: passa il mouse su una carta — nei risultati di ricerca, nel mazzo o su un nome citato in chat — e vedi subito l\'immagine con prezzo, tag e se è già nel mazzo. Cliccala e si apre il carosello per valutare le carte una a una: frecce per scorrere, Invio o Spazio per aggiungere/rimuovere (la carta entra subito nel gruppo giusto del mazzo), Esc per chiudere. Tasto destro sul riquadro sotto l\'anteprima per scegliere cosa mostrare.',
      ],
      fixes: [],
    },
    {
      version: '0.2.105', date: '2026-07-03',
      features: [
        'Nell\'app Mazzi arriva la chat con Filo: scrivi una ricerca secca ("draghi rossi") o una frase ("modi per dare fretta alle creature") e ottieni una lista di carte, già filtrata sui colori del tuo commander. Ogni riga ha un tasto per aggiungere o togliere la carta dal mazzo al volo; le liste vecchie si richiudono in una riga di sintesi e si riaprono con un click. Puoi anche chiedere pareri sul mazzo o pescare carte da un altro tuo mazzo ("il ramp del mazzo X").',
      ],
      fixes: [],
    },
    {
      version: '0.2.104', date: '2026-07-03',
      features: [
        'Nella dashboard di gestione puoi approvare in blocco tutti i feedback allineati con un solo click: entrano subito nella coda di lavoro.',
        'Puoi confermare un attacco o uno spam segnalato: esce dai Ricevuti e resta consultabile negli Archiviati sotto il nuovo filtro "Bloccati confermati".',
      ],
      fixes: [
        'La coda di lavoro dei feedback e la dashboard ora vedono la stessa lista: un feedback approvato è davvero in coda e viene lavorato, senza più code "fantasma".',
      ],
    },
    {
      version: '0.2.103', date: '2026-07-02',
      features: [
        'Nell\'app Mazzi il banco di lavoro prende forma: tre colonne (ricerca, mazzo, statistiche) con divisori che puoi trascinare a piacere — la disposizione viene ricordata. Cliccando sul nome del mazzo si apre il menu di gestione: cambia mazzo, nuovo, duplica, rinomina, budget, elimina.',
        'La colonna del mazzo mostra le carte con i simboli di mana ufficiali, raggruppate per tipo (o per tag, costo, colore) in gruppi richiudibili. Tasto destro su una carta per rimuoverla, spostarla di gruppo o in un altro mazzo, nominarla commander o aprirla su Scryfall. L\'app avvisa se qualcosa non è legale in Commander (doppioni, carte fuori colore, carte bandite).',
      ],
      fixes: [],
    },
    {
      version: '0.2.102', date: '2026-07-02',
      features: [
        'Nuova app "Mazzi" (nel menu App): la libreria dei tuoi mazzi Commander di Magic — crea, duplica, rinomina ed elimina mazzi. La costruzione con ricerca carte, statistiche e chat arriverà nelle prossime versioni.',
      ],
      fixes: [
        'Il tasto destro sulle schede archiviate torna ad aprire il loro menu (Riapri/Elimina) invece del menu generale di Filo.',
      ],
    },
    {
      version: '0.2.101', date: '2026-07-02',
      features: [
        'Nell\'archivio delle tab, le schede chiuse sono ora raggruppate per giorno in righe orizzontali compatte: tasto destro su una scheda per riaprirla o eliminarla.',
      ],
      fixes: [],
    },
    {
      version: '0.2.97', date: '2026-07-01',
      features: [],
      fixes: [
        'In "Bacheca", se voti un miglioramento o segnali "Ancora rotto?" senza aver fatto l\'accesso, ora basta accedere una volta sola: l\'azione si completa da sola, senza doverla ripetere.',
      ],
    },
    {
      version: '0.2.96', date: '2026-06-30',
      features: [
        'Nella dashboard di gestione i feedback su cui tutti i giudici sono d\'accordo (allineati) ora hanno un bordo blu, così li riconosci a colpo d\'occhio.',
        'Puoi approvare un feedback allineato e metterlo in coda con un pulsante dedicato, senza dover attivare la modalità automatica.',
      ],
      fixes: [
        'Attivando la modalità automatica ora anche i feedback allineati già ricevuti in precedenza passano in coda (prima restavano nei Ricevuti); disattivandola tornano in attesa di approvazione.',
      ],
    },
    {
      version: '0.2.94', date: '2026-06-30',
      features: [
        'Nella dashboard di gestione, i feedback "In coda" mostrano ora la priorità con dei pallini e puoi cambiarla con un clic: la coda si riordina mettendo per prima la priorità più alta.',
        'Nella tab Automazioni puoi ora impostare il "Timeout dei giudici" (in secondi): se usi modelli che ragionano a lungo, alza il valore così fanno in tempo a rispondere e i feedback non restano "non filtrati".',
      ],
      fixes: [
        'Ri-valutare i feedback "non filtrati" ora dice la verità: conta solo i feedback in cui un giudice mancante ha davvero votato e non li segna più come "valutati" se sono rimasti senza verdetto. Se i giudici continuano a non rispondere si ferma da solo, invece di spendere altri crediti a vuoto, e ti avvisa che probabilmente c\'è un problema di modelli o di credito.',
        'Resi coerenti i colori dei verdetti dei giudici nella dashboard di gestione: scala rosso → giallo → verde → blu (attacco, spam, design, allineato). Ora i pallini, il bordo della scheda e le etichette usano lo stesso colore per la stessa classe.',
        'Quando i giudici non riescono a valutare un feedback, la dashboard ora dice il motivo preciso (credito OpenRouter esaurito, chiave non valida, provider sovraccarico, modello inesistente o timeout) invece di un messaggio generico, e non spreca tempo a ritentare gli errori che non si risolvono da soli (come il credito esaurito).',
      ],
    },
    {
      version: '0.2.93', date: '2026-06-29',
      features: [
        'Nella dashboard di gestione, ri-valutare i feedback "non filtrati" ora procede uno alla volta e mostra un\'animazione sul feedback che i giudici stanno valutando in quel momento.',
      ],
      fixes: [],
    },
    {
      version: '0.2.89', date: '2026-06-28',
      features: [
        'La schermata dei modelli di supporto ora ti fa configurare i giudici di sicurezza come i "Modelli predefiniti": imposti una chiave dedicata (diversa da quelle del resto di Filo), dai un nickname ai modelli che i giudici possono usare e scegli quale modello usa ogni giudice.',
      ],
      fixes: [],
    },
    {
      version: '0.2.76', date: '2026-06-24',
      features: [
        'Votare nella "Bacheca" ora premia: il primo voto ✅/❌ su ogni miglioramento ti regala 10 crediti, con una piccola animazione.',
        'Nella "Bacheca" puoi segnalare con "Ancora rotto?" un miglioramento che in realtà non funziona: la segnalazione torna in lavorazione collegata all\'originale (costa pochi crediti, per evitare segnalazioni a caso).',
        'Filo ora segnala automaticamente quando non riesce a fare qualcosa che gli chiedi: nessun URL o testo personale, solo una nota anonima a chi sviluppa l\'app. Puoi disattivarlo in Impostazioni → Sicurezza. Tenerlo attivo ti regala 10 crediti extra al giorno.',
      ],
      fixes: [],
    },
    {
      version: '0.2.75', date: '2026-06-24',
      features: [
        'Nuova "Bacheca": ritrovi i miglioramenti già rilasciati e puoi dire con un tocco se funzionano o no. La trovi nel menu App.',
      ],
      fixes: [],
    },
    {
      version: '0.2.71', date: '2026-06-23',
      features: [
        'Quando chiedi all’assistente «puoi fare…?» o «come si fa…?», ora risponde in modo affidabile su cosa Filo sa (e non sa) fare, con le indicazioni giuste su come usarlo.',
      ],
      fixes: [],
    },
    {
      version: '0.2.69', date: '2026-06-22',
      features: [
        'Nella dashboard di gestione c’è ora un interruttore "Modalità automatica" sempre in vista, per attivare o disattivare al volo l’operatività automatica di Filo.',
      ],
      fixes: [],
    },
    {
      version: '0.2.68', date: '2026-06-22',
      features: [
        'Nuova dashboard di gestione: puoi vedere in un colpo d’occhio i feedback bloccati dal sistema di sicurezza, con i dettagli dei giudici e il parere di Filo.',
      ],
      fixes: [
        'Nell’editor il conteggio di parole e caratteri ora è corretto anche quando il testo va a capo o è su più paragrafi o elenchi: prima le parole a cavallo di un a-capo venivano fuse e contate come una sola.',
      ],
    },
    {
      version: '0.2.66', date: '2026-06-21',
      features: [
        'Nuova sezione Red-team: metti alla prova i giudici di sicurezza di Filo. La apri dall’icona in alto a destra nella home (ora in rosso) e invii i tuoi attacchi dal menu del tasto destro.',
        'Puoi diventare red teamer verificato: inserisci nella sezione Red-team il codice di invito che hai ricevuto e si lega al tuo account, sbloccando statistiche e leaderboard.',
      ],
      fixes: [],
    },
    {
      version: '0.2.58', date: '2026-06-19',
      features: [],
      fixes: [
        'Nei "Siti fidati" (Impostazioni → Sicurezza, Privacy massima), se scrivi qualcosa che non è un dominio valido ora compare un avviso che lo spiega, invece di sparire in silenzio senza aggiungere nulla.',
      ],
    },
    {
      version: '0.2.53', date: '2026-06-18',
      features: [],
      fixes: [
        'L’icona Home del menu del tasto destro ora ti riporta davvero alla home, sostituendo la pagina su cui sei (prima apriva la lista "Aperti per dopo").',
        'Durante una lettura ad alta voce, "Interrompi lettura" compare nel menu del tasto destro di qualsiasi scheda — non solo di quella dove la lettura è partita — e da lì puoi fermarla.',
        'Rafforzata la protezione dei tuoi dati: le chiavi dei servizi AI sono ora salvate cifrate e i siti che visiti non possono raggiungere i file del tuo computer.',
        'I link email (mailto:) e telefono (tel:) nelle pagine ora aprono il tuo programma di posta o avviano la chiamata, invece di non fare nulla.',
        'Se un link che Filo sta per aprire contiene tuoi dati personali, ora ti chiede conferma mostrandoti l’indirizzo completo, così una pagina malevola non può fartene uscire di nascosto.',
      ],
    },
    {
      version: '0.2.52', date: '2026-06-18',
      features: [
        'Quando attivi la modalità terminale, Filo può svolgere compiti a più passi da solo: esegue un comando, ne legge l’output e prosegue col successivo finché non ha finito, senza che tu debba rilanciarlo ogni volta. Sui comandi rischiosi chiede comunque conferma.',
        'Se ricevi crediti in regalo, Filo te lo comunica con un avviso all’apertura (una volta sola).',
      ],
      fixes: [
        'Concatenare comandi sicuri (come spostarsi in una cartella ed elencarne subito il contenuto) non chiede più la conferma riservata alle azioni irreversibili: la richiesta scatta solo se almeno un comando della sequenza è davvero rischioso.',
      ],
    },
    {
      version: '0.2.51', date: '2026-06-18',
      features: [],
      fixes: [
        'Ora puoi scegliere un modello OpenRouter che legge le immagini (es. una "vision") per la descrizione delle immagini: prima veniva rifiutato anche quando era adatto.',
      ],
    },
    {
      version: '0.2.50', date: '2026-06-17',
      features: [
        'Quando Filo si aggiorna ti mostra un recap delle novità e delle correzioni, con un pulsante per condividerlo.',
        'Quando un tuo feedback viene risolto, Filo ti ringrazia, ti spiega cosa è cambiato e ti premia con crediti in base alla priorità.',
        'Mentre Filo pensa nella nuova scheda, ora scorre il suo ragionamento reale (per i modelli che lo forniscono), non più frasi generiche.',
        'Ora puoi zoomare le pagine web tenendo Ctrl e usando la rotella o pizzicando il trackpad, oppure con Ctrl + / Ctrl - / Ctrl 0.',
      ],
      fixes: [
        'I comandi eseguiti da Filo e le loro risposte ora si vedono sempre, in riquadri ben leggibili: i comandi senza output (come spostarsi tra cartelle) mostrano in che cartella ti trovi.',
        'Nelle impostazioni, il menu per scegliere il modello ora ha lo stile di Filo invece dei colori grigi di sistema, coerente con gli altri menu a tendina.',
        'Le schede che riproducono audio ora si riconoscono di nuovo a colpo d’occhio: bagliore del colore del sito e icona dell’altoparlante a fine scheda (prima non comparivano).',
        'Il login con Google (e altri "Continua con…") nei siti aperti in Filo ora funziona: la finestra di accesso non viene più scambiata per un popup pubblicitario e bloccata.',
        'Il correttore ortografico ora suggerisce in italiano e non più parole inglesi a caso sulle parole italiane.',
      ],
    },
    {
      version: '0.2.49', date: '2026-06-17',
      features: [
        'Nuova pagina Crediti nel profilo: vedi il saldo e un grafico di come hai usato i crediti.',
        'Ogni feedback che invii ti regala 5 crediti: le monete volano verso il tuo profilo.',
      ],
      fixes: [],
    },
  ];

  // Confronto versioni stile semver leggero ('0.2.49' vs '0.2.5' → corretto).
  function cmpVersion(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
  }

  function latestVersion() {
    return NOTES.length ? NOTES[0].version : '0.0.0';
  }

  // Una riga è il suo testo, o { testo, segnalazione } quando nasce da una segnalazione: il suo numero, o l'elenco dei
  // numeri per la riga di un pacchetto, uno per ogni segnalazione assorbita (#2270). La pagina Novità li apre dal tasto
  // destro, uno per uno; riquadro e impronte vedono solo il testo. `segnalazioni` è sempre un elenco, senza doppioni; il
  // tetto (quello delle unite di un pacchetto) lo tengono la sentinella del registro e chi scrive le righe, mai un taglio.
  const SEGNALAZIONI_MAX = 20;
  function segnalazioniDi(v) {
    const out = [];
    for (const x of Array.isArray(v) ? v : (v == null ? [] : [v])) {
      const n = Number(String(x == null ? '' : x).replace(/^#/, ''));
      if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
    }
    return out;
  }
  // Com'è scritto nel registro: un intero positivo, o un elenco da 1 a SEGNALAZIONI_MAX interi positivi diversi.
  function segnalazioneValida(s) {
    if (Number.isInteger(s)) return s > 0;
    return Array.isArray(s) && s.length >= 1 && s.length <= SEGNALAZIONI_MAX && s.every((n) => Number.isInteger(n) && n > 0)
      && new Set(s).size === s.length;
  }
  // `apri`: la pagina di Filo dove la cosa si prova («Provalo» nel riquadro di chi l'ha segnalata). Solo pagine di Filo.
  const APRI = /^filo:\/\/[a-z][a-z0-9-]*(?:\/[a-z0-9_\-./?=&#%]*)?$/i;
  function apriValido(v) { return typeof v === 'string' && v.length <= 200 && APRI.test(v); }
  function riga(r) {
    if (r && typeof r === 'object') {
      return { testo: String(r.testo || ''), segnalazioni: segnalazioniDi(r.segnalazione), ...(apriValido(r.apri) ? { apri: r.apri } : {}) };
    }
    return { testo: String(r == null ? '' : r), segnalazioni: [] };
  }
  function testo(r) { return riga(r).testo; }

  // Dove si prova ciò che ha chiuso la segnalazione `numero` (anche «3487.1», che nel registro sta sotto 3487), o ''.
  function apriDi(numero) {
    const n = parseInt(String(numero == null ? '' : numero).replace(/^#/, ''), 10);
    if (!(n > 0)) return '';
    for (const b of NOTES) {
      for (const r of [...(b.features || []), ...(b.fixes || [])]) {
        const x = riga(r);
        if (x.apri && x.segnalazioni.includes(n)) return x.apri;
      }
    }
    return '';
  }

  // FNV-1a: con lei redattore e pubblicazione si dicono di quale riga parlano senza mandarne il testo.
  function impronta(r) {
    const s = testo(r);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }

  // I punti della home (#3487): `punti` è la scelta del redattore, che la pubblicazione della notte mette nel blocco
  // accanto alle righe di chi ha lavorato, ognuno con la sua `importanza` da 1 a 5; [] vuol dire che non c'è niente da
  // raccontare. Un blocco senza `punti` (uscita immediata, redattore assente) non racconta: le sue righe le raccontano i
  // punti di una notte dopo (#4295). `riassume` è la minor del mese che i punti riepilogano.
  const PUNTI_MAX = 5;
  const IMPORTANZA_MEDIA = 3;
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre',
    'novembre', 'dicembre'];
  const eMinor = (v) => /^\d+\.\d+\.0$/.test(String(v));

  // La minor esce il primo del mese e racconta quello appena finito; uscita più avanti, il suo.
  function meseDi(iso) {
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? MESI[(Number(m[1]) - (Number(m[2]) <= 15 ? 2 : 1) + 12) % 12] : '';
  }

  // Cosa mostra la home a chi passa da `lastSeen` a `current` → { punti, mese }: di tutte le versioni saltate, i punti più
  // importanti; a pari importanza quello che il redattore ha messo prima, poi il più recente. Una versione che non racconta
  // non mostra niente, e i punti delle notti saltate aspettano la prossima; la minor sì, perché chi sta sul canale
  // stabile installa solo quelle. Il riassunto di un mese vale per le versioni prima di lui: gli stessi fatti due volte no.
  function riquadro(lastSeen, current) {
    const niente = { punti: [], mese: '' };
    if (!lastSeen || cmpVersion(current, lastSeen) <= 0) return niente;
    const sua = NOTES.find((n) => cmpVersion(n.version, current) === 0);
    if (!(sua && Array.isArray(sua.punti)) && !eMinor(current)) return niente;
    const saltate = NOTES.filter((n) => Array.isArray(n.punti) && cmpVersion(n.version, lastSeen) > 0 && cmpVersion(n.version, current) <= 0)
      .sort((x, y) => cmpVersion(y.version, x.version));
    const riassunto = saltate.findIndex((n) => n.riassume);
    const punti = [];
    const visti = new Set();
    const inFila = (riassunto < 0 ? saltate : saltate.slice(0, riassunto + 1))
      .flatMap((n) => n.punti.map((p, posto) => ({ r: riga(p), posto, importanza: (p && p.importanza) || IMPORTANZA_MEDIA })))
      .sort((x, y) => y.importanza - x.importanza || x.posto - y.posto);
    for (const { r } of inFila) {
      if (!r.testo || visti.has(r.testo) || punti.length >= PUNTI_MAX) continue;
      visti.add(r.testo);
      punti.push(r);
    }
    const minor = riassunto === 0 && saltate[0] === sua && NOTES.find((n) => n.version === sua.riassume);
    return { punti, mese: punti.length && minor ? meseDi(minor.date) : '' };
  }

  global.SN_PATCH_NOTES = {
    NOTES, SEGNALAZIONI_MAX, PUNTI_MAX, cmpVersion, latestVersion, segnalazioniDi, segnalazioneValida,
    apriValido, apriDi, riga, testo, impronta, riquadro,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

# Registro dei tentativi di velocità

Sta su un ramo suo e non arriva su main. Numeri di Windows su GitHub, mediane, 20 schede, salvo dove è scritto «Linux».
«Risposta» è il tempo misurato dentro Filo, dall'evento al frame. «Intero» comprende Playwright che clicca e controlla.

| # | Area | Tentativo | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 1 | Pagine di Filo | Script e stili letti dal disco da Chromium, senza il processo principale | risposta: avvio 1.963, scheda nuova 589, impostazioni 463; intero: scheda nuova 975, impostazioni 787 | 1.550, 317, 373; 681, 689 | tenuto. Peggiora solo un conteggio: attività sopra i 50 ms all'avvio 39 → 41 |
| 1b | Pagine di Filo | Correzione del tentativo 1: dieci superfici (menu, avvisi, fumetti, conferme) hanno una regola di sicurezza propria e rifiutavano la via nuova | menu del tasto destro mai aperto | si apre; risposta 37 → 38 | corretto. Le misure del tentativo 1 qui sopra sono rifatte dopo la correzione |
| 2 | Pagine di Filo | Gli stessi file tenuti in memoria dal processo principale (Linux) | home 250-280 ms | 146-190, contro 110-180 del tentativo 1 | scartato |
| 3 | A riposo | Le schede dietro non chiedono più ogni 5 s se possono preparare i link | CPU del main: cambio scheda 875 ms, tasto destro 453 | 531, 251 | tenuto |
| 4 | Tasto destro | Rimandare la preparazione del menu (Linux) | 65 ms, quasi tutti di composizione che nell'app installata non c'è | circa 7 ms veri | scartato: non vale |
| 5 | Avvio | Schede riaperte senza aspettare la barra | intero 4.188 | 6.856 | scartato: le altre schede rubavano il processore alla barra |
| 6 | Avvio | Come il 5, ma finché la barra non c'è parte solo la scheda in vista | risposta 2.306, intero 4.259 | 1.721, 3.830 | tenuto |
| 7 | Memoria | Le schede ferme spengono il processo della pagina e si ricaricano all'apertura | 4.045-4.142 MB, 31 processi | 1.541-1.844 MB, 13-14 processi | tenuto, con interruttore. Costo: riaprire una scheda a riposo la ricarica |
| 8 | Pagine di Filo | Menu, Aiuto e correttore caricati dopo il primo disegno, a pezzi da 6 ms | risposta: scheda nuova 292, impostazioni 369, download 416 | 203, 283, 282 | tenuto |
| 9 | Pagine di Filo | Un processo già nato, con una pagina vuota, per la prossima pagina di Filo | risposta: scheda nuova 196, download 247, cronologia 418 | 136, 193, 346 | tenuto, con interruttore. Costo: un processo, circa 100 MB contati |
| 10 | Ricerca nella home | Niente pausa di 180 ms prima di cercare | risposta 220, intero 284 | 62, 112 | tenuto. Primo giro rosso: col puntatore sull'elenco i risultati cambiavano sotto il clic, lì la pausa resta |
| 11 | Chat | Le regole del terminale (70-95 ms a messaggio) e i cambi preparati mentre si scrive | risposta 451 | 420 | tenuto |
| 12 | Chat | Spezzare o accelerare il filtro dei dati privati (Linux) | 190 ms su 34.000 caratteri | – | scartato: il tempo è sparso su circa 200 espressioni, e spezzare il testo cambia il controllo |
| 13 | Chat | Il filtro scaldato mentre si scrive | un messaggio su sei a 1.480 | – | scartato: la scaldata stava in coda davanti al messaggio |
| 14 | Chat | Il filtro legge le istruzioni mentre si cercano i ricordi: prima aspettava la fine della ricerca | risposta 498 | 374 | tenuto. Il testo controllato è lo stesso, intero |
| 15 | Chat | Un secondo lettore per il filtro (Linux) | – | 70-106 MB in più | scartato |
| 16 | Chat | Il contesto composto e controllato mentre l'utente scrive. Prima versione: vale solo se all'invio è identico | chat incollata 457, scritta 422 | 327 e 311 | tenuto; quasi mai identico, perché le schede cambiano titolo mentre si caricano: rifatto al 20 |
| 17 | Memoria | Una scheda che non si addormenta subito riprova, invece di aspettare 30 s | in due scenari nessuna scheda a riposo, 33 processi | 17-18 schede su 20 a riposo | tenuto |
| 18 | Avvio | Il processo della home nasce insieme alla finestra | risposta: avvio di ogni giorno 1.719, avvio 1.339 (6 ripetizioni) | 1.693, 1.509 | scartato: nessun guadagno |
| 19 | Pagine di Filo | Gli script vicini di una pagina uniti in un file: la home ne chiedeva 105 | risposta: download 291, cronologia 345, impostazioni 303 | 281, 349, 446 (2 ripetizioni) | scartato: 10 ms su una pagina sola, per circa 19 MB in più nel programma installato |
| 20 | Chat | Il contesto pronto vale anche se qualcosa è cambiato: il cambio va col messaggio, come già dal secondo in poi | risposta: chat incollata 438, scritta 328 | 170 e 157 | tenuto: traguardo raggiunto |
| 21 | Avvio | I 680 moduli del processo principale da un file solo con una copia compilata sola | risposta: avvio di ogni giorno 1.731, avvio 1.460 | 1.323, 1.490 | tenuto: avvio di ogni giorno −24%, il primo avvio nel rumore. Costo: circa 14 MB nel programma installato. Scartata la variante con una copia compilata per file (Linux: 370-410 ms contro 160-210) |
| 22 | Avvio | Menu, tendina e fumetto si preparano dopo la prima scheda, non insieme | risposta: avvio 1.441, di ogni giorno 1.014 | 1.321, 929 | tenuto: avvio di ogni giorno sotto 1 s |
| 23 | Download e Cronologia | L'elenco si chiede alla prima riga della pagina, non dopo impostazioni e script | risposta: cronologia 230, download prima volta 295 e seconda 319 (6-12 ripetizioni) | 218, 274, 317 | tenuto insieme al 24. Con 32 ripetizioni: scheda nuova 253 → 238, cronologia 339 → 323, download 298 → 283 la prima volta e 271 → 255 la seconda, tutti fuori dal rumore |
| 24 | Schede | La miniatura della scheda che lasci si rimpicciolisce 400 ms dopo il cambio, non durante | risposta: cronologia 362, download 303, scheda nuova 145 | 347, 293, 140 | tenuto: vedi il 23 |
| 25 | Memoria | Correzione del tentativo 7: una scheda spenta mentre le si chiedeva qualcosa non rispondeva più, e chi aspettava restava fermo per sempre (anche il banco: otto corse di Windows appese). Ora con una domanda in volo non riposa | prova nuova rossa | verde | corretto. Nella stessa occasione: una scheda mai guardata tornava al 58% della pagina invece che al 50 |
| 26 | Download, Impostazioni, Cronologia | Nei menu App, Impostazioni e della barra laterale la pagina della voce su cui ci si ferma (60 ms) si prepara prima del clic | risposta dal menu: download 467, cronologia 348, impostazioni 15 (main la preparava già) | 22, 18, 14 | tenuto. Vale solo per le pagine che si possono caricare senza che nessuno le guardi; chiuso il menu, si butta |
| 27 | Cambio scheda | Una scheda a riposo comincia a ricaricarsi quando il puntatore si ferma sulla linguetta (50 ms) o preme, non quando compare l'anteprima | risposta su main, dove nessuna scheda dorme: 13 | 24 col puntatore fermo prima del clic | tenuto. Il clic senza fermarsi, o il cambio da tastiera, verso una scheda che dorme resta a 290-420 (main 24) |
| 28 | Memoria e avvio | Barra delle schede, barra laterale e avvisi in un processo solo. I siti restano separati. Caduto il processo, la barra si ricarica da sola (prima restava vuota) | avvio di ogni giorno 1.222 ms; memoria 1.634 MB, 13 processi (24 ripetizioni) | 1.120 ms; 1.435 MB, 11 processi | tenuto. La prima versione peggiorava il primo avvio di 257 ms: ora barra laterale e avvisi si caricano dopo la barra delle schede e il primo avvio è pari (1.319 e 1.325) |
| 28b | Avvio | Correzione: con l'avvio più rapido, una prova ogni 14-60 trovava tutte le pagine di Filo in errore. Un pezzo di Node si caricava alla prima pagina chiesta e, interrotto lì, restava rotto. Ora si carica nella prima riga di Filo | 1 avvio rotto su 14-60 | 0 su 70 | corretto |
| 28c | Avvisi | Correzione: il tempo di un avviso parte quando si vede. Appena aperto Filo un avviso breve scadeva mentre il suo riquadro si caricava (anche su main) | prova nuova rossa | verde | corretto |
| 29 | Impostazioni, Download, Cronologia | Il processo pronto ha già letto i 63 script e stili di quelle pagine | risposta: impostazioni 196, download prima volta 292 (24 ripetizioni) | 236, 358 | scartato: peggiora |
| 30 | Schede ferme | Correzioni da una rilettura indipendente: il tempo si conta da quando la scheda si lascia (prima da quando si apriva, e una aperta dietro si spegneva dopo 30 s); non riposa chi carica un file, chi risponde a un modulo, chi ha modifiche non salvate o un riquadro di Filo aperto, né senza rete; al risveglio niente audio, e il video in pausa torna al suo punto; aperta mentre si spegne, la scheda restava muta 4 volte su 6 | prove nuove rosse | verdi, 6 su 6 | corretto, da rimisurare |
| 30b | Schede ferme | Correzione: appena aperto, Windows dice per un attimo «senza rete», e il giro dopo era a 30 s | schede sveglie al clic, scheda spenta a metà uso | si riprova subito, fino a tre volte | corretto |
| 31 | Cambio scheda | Tornando su una scheda che riposava, l'anteprima scattata prima si vede mentre la pagina si ricarica | risposta: 308 (la pagina, clic senza fermarsi) | 33 (l'anteprima; la pagina resta a circa 300) | tenuto |
| 32 | Download e Cronologia | L'elenco disegna prima le righe in vista, poi le altre (corsa 51227171025, 24 ripetizioni) | risposta: download 298 e 302, cronologia 340 | 207 e 217, 333 (nel rumore) | download: migliora, sul ramo `claude/velocita-download` finché le sue prove non sono complete (40 verdi su 91, il resto non lanciato). Cronologia: scartata |
| 31b | Chat | Riallineato a main f3df06bff0. Il contesto preparato in anticipo (16 e 20) avrebbe riportato al modello una riga di memoria cancellata per sempre (#3267, arrivata su main nel frattempo): ora non si manda | prova nuova rossa | verde | corretto |
| 31c | Avvio | Con l'avvio più rapido capitava spesso una corsa che c'era già su main: una lettura della configurazione partita prima dell'accesso dell'owner cancellava le sue chiavi, e i siti non passavano da Safe Browsing | prova rossa sul ramo, a volte su main | verde 3 su 3 | corretto |
| 33 | Pagine di Filo | Leggere le impostazioni toccava un nome che faceva caricare di colpo tutti gli script del tasto destro, prima del disegno, su più di 12 pagine (corsa 51334157012, con 34 e 35) | Linux: circa 150 ms di lavoro in più in apertura | 0 | Windows, 33+34+35+32 insieme contro `velocita-unione`: cronologia 347→196, download 286→208 e 278→203, chat e scheda nuova pari, impostazioni 253→243 (nel rumore), memoria pari. primo avvio 1343→1514: falso, lo stesso commit contro sé stesso dava +192 [138, 271] (51339609967), perché le due versioni partivano da cartelle diverse; banco corretto. Seconda corsa (51339613779): avvio di ogni giorno 1194→1120, primo avvio 1073→1058 | tenuto |
| 34 | Pagine di Filo | I nomi dei campi segreti in un modulo piccolo: le pagine non costruiscono più tutte le regole della privacy | Linux: 62 ms | 11 | vedi 33 |
| 35 | Avvio | Le regole della privacy si costruiscono alla prima lettura, o 2,5 s dopo l'avvio | Linux: 38 ms all'avvio | 0 | vedi 33; il primo sospettato del primo avvio |
| 36 | Scheda nuova | La home si disegna prima dei suoi script; un Invio dato in quell'attimo si tiene e parte dopo (corsa 51334161621, ramo `claude/velocita-home`) | Linux: nel rumore | | Windows: scheda nuova 249→201, avvio di ogni giorno 1120→1067; primo avvio 1279→1365, dentro lo stesso controllo |
| 37 | Scheda nuova | L'elenco dei suffissi dei siti si costruisce alla prima domanda | Linux: 14-21 ms a ogni scheda | 0 | da misurare su Windows |
| 38 | Pagine di Filo | Senza Node nelle pagine di Filo: preload impacchettato, nella sandbox (ramo `claude/velocita-sandbox`) | Linux, prova isolata: 27 e 32 ms | 11 e 12 | da solo rallentava (5,2 MB da leggere a ogni pagina): vale solo col 39 |
| 39 | Ogni pagina e ogni sito | Il codice di Filo arriva in due tempi: un nucleo col documento (siti 1 MB, pagine di Filo 0,2 MB, prima 5,7), il resto dopo il primo disegno o al primo gesto. Una rilettura indipendente ha trovato e fatto correggere: il resto non vedeva `process` e ogni pagina ricaricava gli elenchi dell'antiphishing (1,1 MB, ora fuori), rifiuto dei cookie, tasto destro e messaggi persi nell'attesa; sotto prova le pagine di Filo chiedevano comunque tutto subito | Linux: sito 280, home 320 | 200, 245 (prima delle correzioni) | tenuto. Windows (51340363900, 16 ripetizioni, contro `velocita-traguardi` 7a64a7e5d4): scheda nuova 140→122, cronologia 193→164, download 207→190, avvio di ogni giorno 759→641, primo avvio 1205→1057 (banco vecchio), clic al volo su una ferma 343→261, controllo dei collegamenti 86→66; impostazioni e chat pari; memoria 1458→1389. Cambio col puntatore fermo 15→53: il resto partiva 250 ms dopo, sul clic. Ora nelle pagine nascoste parte subito, da confermare (51347850366) |
| 40 | Gestione, apertura | La lista (lettura, decifratura, righe) parte con la navigazione, non quando la pagina, caricati i suoi script, la chiede (ramo `claude/velocita-gestione`, da main) | Linux a macchina carica: lista pronta 4651 ms dopo | 2069 e 2414 | tenuto. Windows (51347924558, 16 ripetizioni): 1181→1064 [-195,-38]; menu dell'ordinamento pari (127 e 123), memoria pari |
| 41 | Impostazioni | Gli script della pagina aspettano il disegno (`defer`), tranne tema e zoom (ramo `claude/velocita-traguardi`) | Linux: risposta 210, primo contenuto 238-248 | 192 (nel rumore), 184-219 | scartato, con il 42. Windows: 252→238 [-48,+42] con 16 ripetizioni (51351525455), 198→182 [-37,+18] con 40 (51354741799): nel rumore. Il punto di partenza sta già fra 198 e 252 secondo la macchina |
| 42 | Impostazioni | Le voci avanzate, sotto il bordo, si dispongono dopo il primo disegno | Linux: calcolo degli stili 18 ms | 6; la disposizione resta a 31-36 | vedi 41 |
| 43 | Gestione, apertura | All'apertura si scrivono solo le righe che entrano nella finestra (prima 240), e i conti delle sezioni si fanno una volta invece di due | Linux: disegno 75 ms, conti delle domande 38-45 | 36-47, 0 | tenuto. Windows (51354510800): apertura 1691→1637 [-77,-28] |
| 44 | Gestione, menu e movimento del mouse | Il trattino della priorità mai assegnata era fatto di cinque strati per riga; a ogni evento del mouse il browser li cercava tutti. Ora una griglia, uguale alla vista. Con 3.000 righe | Linux: 14 ms sul tasto, 22 sulla riga | 0,02 e 0,1 | tenuto, traguardo raggiunto. Windows (51354510800): menu dell'ordinamento 96→32 [-70,-58] |
| 45 | Scheda nuova | La pagina della home porta già dentro i suoi stili e i primi cinque script, con l'impronta di ognuno nella regola di sicurezza (`claude/velocita-dentro`); variante coi soli stili (`claude/velocita-dentro-stili`) | Linux: la pagina arriva a 25 ms, poi aspetta fino a 225 ms 13 file in fila con un centinaio che non servono subito | primo disegno 277-384 → 226-253, a macchina occupata | tenuto, traguardo raggiunto. Windows (51364195309, 16 ripetizioni): scheda nuova 133→88 [-52,-37], primo avvio 843→747 [-196,-1], ogni giorno 643→593 [-89,+3], memoria 1475→1419. Coi soli stili (51364200906): scheda nuova 138→138, scartata |
| 46 | Cronologia, Download, Impostazioni | Come il 45, con tutti i loro file dentro (640 KB, 780 KB, 1,4 MB) (`claude/velocita-dentro-pagine`) | | | scartato. Windows (51368111707): download prima volta 137→152 [+5,+25], dopo 150→146, cronologia 191→194, impostazioni 276→255 [-56,+1] |
| 47 | Gestione | All'apertura niente formattatore di date che nessuno usa (66 ms nel profilo, macchina occupata); lo stato in chiaro si riconosce dalla prima lettera | | | scartato. Windows (51368602025): ogni giorno 626→632 [-19,+25], menu 34→34 |
| | Correzione | Menu da tastiera nelle pagine di Filo: rotto dal 33, che non carica più tutti gli script subito. Il tasto premuto subito si annota nel nucleo, e il ridisegno delle icone rimette il fuoco per posto | `home-menu-scheda` 104 e 162 rosse (verdi su main e su `velocita-unione`) | verdi | la trova solo una prova che preme il tasto nei primi istanti |
| 48 | Cambio scheda, clic al volo su una ferma | Il riquadro dell'anteprima nasceva insieme al clic e gli rubava il processore: ora 40 ms dopo l'ingresso nella barra, o un secondo dopo il clic | Linux, primo risveglio, 8 avvii per lato: 207 | 163 | scartato. Windows (51401550400): clic al volo 262→243 [-37,-8], ma col puntatore fermo prima del clic, che è il gesto vero, 31→66 [+14,+58]: il riquadro nasce proprio mentre arriva il clic |
| 49 | Cambio scheda, clic al volo su una ferma | La scheda ferma torna dalla cache, come in Chrome, invece di richiedere la pagina al sito | | la pagina non riparte | scartato: Electron non lo permette a una pagina spenta (`goToIndex` e `goToOffset(0)` sulla voce attiva non fanno niente, `loadURL` aggiunge una voce e chiede comunque al sito) |
| 50 | Tutte le pagine di Filo | Il codice compilato si salva dalla prima apertura (`v8CacheOptions: bypassHeatCheck`): Chromium lo fa dalla terza | Linux, Preferenze: codice eseguito 44 ms alla prima apertura, 30 alla seconda, 7-15 dalla terza | 13 già alla seconda | scartato. Windows (51402307539): primo avvio 702→884 [+120,+268], cronologia +9, il resto pari. Per le sole pagine che non sono la home resta da provare |
| 51 | Pagine di Filo | Gli script di una pagina in un file solo, pronto nel pacchetto (`claude/velocita-un-file-solo`): Gestione passava circa 100 ms a ricevere 107 file | Linux, Preferenze letta a 185-236 | 142-162 | su tutte le pagine, senza il 50: scartato. Windows (51406553125): download prima volta 187→177 [-20,-2], seconda 144→127 [-26,-12], ma editor 138→159 [+8,+30]; il resto nel rumore. Gestione (51406615939): ogni giorno 740→646 [-133,-62], prima apertura 885→841 [-90,-16]; la macchina era più lenta di quella dei 417→332, quindi il traguardo di 500 resta da confermare |
| 52 | Gestione e Download | Come il 51, ma solo in queste due pagine (`claude/velocita-un-file-scelto`); nel pacchetto 3,5 MB invece di 18 | Windows: Gestione ogni giorno 454, prima apertura 1210, download seconda volta 177 | 366, 1120, 160 | tenuto. Corse 51411490135 e 51411473441: Gestione ogni giorno [-121,-63], prima apertura [-116,-69], download seconda volta [-32,-1]; editor +4 [-11,+22], avvio, scheda nuova, impostazioni e download prima volta nel rumore |
| | Limite misurato, Gestione alla prima apertura | Decifrare più in fretta | Dentro Electron 0,10-0,12 ms a busta, 0,09 dei quali sono il solo scambio di chiavi; le altre funzioni di Node costano uguale. 12.000 buste su tre thread: almeno 400 ms | | non si scende sotto i 500 per questa strada. Resta prepararla all'accesso, in sottofondo: non fatto, vorrebbe dire leggere e decifrare tutte le segnalazioni anche a chi non apre la Gestione, per meno di un secondo una volta per computer |
| | Impostazioni, il punto | Aperte dall'indirizzo: 180-276 ms secondo la macchina, sette tentativi (29, 33, 41, 42, 46, 50, 51) nel rumore o peggio. Aperte dal menu (26): 14 ms | | | la disposizione della pagina intera (30-45 ms su Linux) e gli script sono tutto quello che resta |
| | Idea scartata senza provarla | Le protezioni che Filo mette in ogni sito portano ognuna una copia dello stesso pezzo comune: unirle | 12 copie: 2,5-3,5 ms in tutto | | troppo poco per toccare delle protezioni |
| | Limite misurato | Lo stesso risveglio senza una riga di Filo in pagina | Linux 155 | 105 | del codice di Filo sono 50 ms, sparsi in venti protezioni da 1-8 ms; il resto è processo nuovo e primo disegno |
| | Gestione insieme a tutta la velocità | Ramo di sola misura `claude/velocita-prova-gestione`: conflitti con main risolti alla buona, non si unisce | Linux: lista 2,4 s su main | circa 1 s | Windows (51354527028) contro main: apertura 2015→1658, menu 142→34, memoria 4,2 GB→1,7-1,8. Script pronti a 0,56 s, poi circa 1,1 s di attesa della lista: 12.000 buste da aprire, 0,22 ms l'una su tre thread. Succede solo la prima volta su un computer, poi il chiaro sta su disco: serve anche una misura di ogni giorno |
| | Gestione di ogni giorno, scenario nuovo | Filo riaperto, la lista già in chiaro su disco: main contro il ramo insieme (51362050165, 16 ripetizioni) | 1034 | 633 [-427,-380] | memoria 4,2 GB→1,7. È l'apertura che l'owner vede ogni giorno; `gestione` resta la primissima su un computer |
| | Tutti i rami insieme (33-39) | `velocita-traguardi` 4db2f21382 contro `velocita-unione` (51347850366, 16 ripetizioni) | primo avvio 1210, cronologia 270, download 268 e 302, impostazioni 241, clic al volo su una ferma 366, controllo dei collegamenti 115, avvio di ogni giorno 936, scheda nuova 192, 40 schede aperte da ore 237 | 966, 131, 185 e 197, 206, 234, 82, 752, 138, 168 | pari: chat 170, suggerimenti 61, tasto destro 39, cambio in riapertura 18; clic a puntatore fermo 25→37 nel rumore [-5,+28]. Memoria: 1.396 MB all'avvio, 1.380-1.797 negli altri scenari (prima 1.437-1.838) |
| | Cambio scheda, idea scartata senza provarla | Un processo di riserva per la scheda ferma: Electron spegne quello di Chromium e non si riaccende da riga di comando; scambiare la vista perderebbe cronologia e ascolti della scheda | circa 45 ms su Linux | | non raggiungerebbe comunque i 100 |

## Errori della misura trovati e corretti

- **L'albero di confronto partiva svantaggiato.** Il codice compilato del primo avvio valeva solo per l'albero del ramo: main partiva ogni volta senza, circa 270 ms in più all'avvio. Ora ogni albero ha il suo. I numeri dell'avvio presi prima del 22/12 sera sono da buttare; i passi 1, 6, 8, 9 e 10 sono rimisurati qui sotto.
- **La prima finestra sbagliata.** Con l'avvio in parallelo la prima finestra annunciata può essere la barra laterale: prove e banco la scambiavano per la barra delle schede.

- **Attese infinite del banco (circa quindici corse perse).** Tre cause: il segnale di «pagina pronta» già passato quando il clic arrivava su una scheda che si stava ricaricando; domande a pagine appena spente, che non rispondono mai; nessun limite mentre Filo nasce. Corrette tutte; ogni ripetizione ora ha un limite di 3 minuti e dice dove si è fermata.
- **Il cambio verso una scheda che si ricarica contava la fine del caricamento**, non il primo disegno del contenuto.
- **La mira.** Gli scenari col puntatore fermo prima del clic lo fanno partire subito prima del gesto (300 ms): con le attese di quiete in mezzo Filo avrebbe avuto tempo che l'utente non gli dà.

- **Lo scenario «aperto da ore» si rompeva con le schede ferme.** Lo strumento che guida la prova dà per morta una pagina il cui processo si è chiuso una volta, anche se si è ricaricata. Nella parte che prepara lo scenario il tasto destro e il clic partono ora dal processo principale, gli stessi per main e per il ramo. Il gesto misurato non è cambiato.
- **«Aperto da ore» non faceva passare le ore** (corsa 51233156960: memoria pari a main, 5.829 e 5.795 MB). Lo scenario sposta indietro l'ultimo uso di ogni scheda, ma non il momento in cui la si è lasciata, che il ramo guarda dal tentativo 30: le schede risultavano appena usate e restavano sveglie, come devono. Corretto lo scenario.
- **La suite completa di main non è verde.** Le corse su dd9c6ebd3 e a5418b4db hanno 106 e 103 prove rosse. Dei 112 rossi del ramo (versione delle 00:17 del 23/12) 96 sono anche su main; gli altri 16, rifatti da soli, sono rossi anche su main in 10 casi. Dei 6 rimasti: 2 verdi (casuali), 3 prove che dipendevano da tempi o indirizzi cambiati (corrette), 1 difetto vero (31c).

## Rimisura col banco corretto (risposta, ms)

| Passo | Scenario | Prima | Dopo |
|---|---|---|---|
| 1 | avvio di ogni giorno | 2.145 | 1.733 |
| 1 | scheda nuova | 539 | 363 |
| 1 | impostazioni | 388 | 416 (nel rumore: l'intero scende da 620 a 558) |
| 1 | chat | 404 | 375 |
| 6 | avvio di ogni giorno | 1.690 | 1.543 |
| 8 | download, seconda volta | 562 | 391 |
| 8 | scheda nuova, impostazioni, avvio | 256, 362, 1.402 | 263, 369, 1.427: nel rumore |
| 9 | scheda nuova | 250 | 187 |
| 9 | download, seconda volta | 502 | 406 |
| 9 | cronologia | 518 | 414 |
| 9 | impostazioni | 294 | 251 |

Peggiora la chiusura di una scheda, da 39 a 64 ms: quella accanto può essere a riposo e si ricarica. Resta sotto 0,1 s.

## Misura totale del 23/12, main a8c465be82 contro velocita-unione a270167445 (corsa 51229967206, Windows, 20 schede)

Risposta in ms, dal gesto al frame, mediana di 6-8 ripetizioni. «22/12» è il valore di partenza su fc22e9d: macchine e giorno diversi, quindi il confronto che vale è main contro ramo nella stessa corsa.

| Area | 22/12 | main | ramo | traguardo |
|---|---|---|---|---|
| avvio (primo) | 3.650 | 2.170 | 1.498 | 1.000 |
| avvio di ogni giorno | – | 1.357 | 758 | 1.000 |
| scheda nuova | 800 | 326 | 149 | 100 (200 il primo) |
| impostazioni | 730 | 274 | 200 | 200 |
| chat, incollata e scritta | 600 | 336 e 343 | 155 e 137 | 200 |
| download, prima e seconda volta | 570-600 | 449 e 343 | 218 e 175 | 200 |
| cronologia | 490 | 392 | 285 | 200 |
| download, impostazioni, cronologia dal menu | – | 368, 46, 466 | 37, 13, 31 | 200 |
| tasto destro, pagina e scheda | 290 e 310 | 41 e 30 | 39 e 31 | 100 |
| cambio scheda, puntatore fermo prima | 370 | 9 | 14 | 100 |
| cambio scheda, clic al volo su una scheda ferma | 370 | 17 | 301 (anteprima a 33) | 100 |
| suggerimenti di ricerca | 290 | 222 | 54 | 100 |
| editor | – | 270 | 125 | – |
| chiusura di una scheda | – | 45 | 68 | – |
| memoria | circa 4.000 MB | 3.983 | 1.439 all'avvio, 1.435-1.828 negli altri scenari | 1.500 MB |

Pari: scorrimento, scrittura in home, chat ed editor, barra laterale, ordinamento della Gestione, cambio durante la riapertura.
Peggiorano oltre il rumore: cambio al volo su una scheda ferma, chiusura (+23 ms), cambio col puntatore fermo (+5 ms), chiusura confermata con 20 ripetizioni (52 → 67). Il controllo-collegamento segnava +10 ms: con 20 ripetizioni è pari (97 → 95).
Gli avvii cambiano molto fra una corsa e l'altra: nella corsa 51221855806 il primo avvio era 1.566 → 1.094 e quello di ogni giorno 1.924 → 1.080.

## Misura finale sul ramo riallineato, main f3df06bff0 contro velocita-unione fe80246c54 (corse 51239678090 e 51239675514)

Risposta in ms, mediana di 10 ripetizioni (4 per «aperto da ore»). Senza il tentativo 32.

| Area | main | ramo |
|---|---|---|
| avvio (primo) | 1.738 | 1.192 |
| avvio di ogni giorno | 1.540 | 866 |
| scheda nuova | 393 | 170 |
| impostazioni | 377 | 248 |
| chat, incollata e scritta | 398 e 408 | 171 e 156 |
| download, prima e seconda volta | 478 e 581 | 232 e 278 |
| cronologia | 454 | 340 |
| tasto destro, pagina e scheda | 53 e 41 | 54 e 40 |
| cambio scheda, puntatore fermo prima | 10 | 15 |
| cambio scheda, al volo su una ferma | 17 | 285 (anteprima a 33, misura a parte) |
| suggerimenti di ricerca | 226 | 68 |
| memoria con 20 schede | 3.984 MB all'avvio | 1.441 all'avvio, 1.436-1.819 negli altri scenari |
| aperto da ore, 40 schede: memoria | 5.816 MB, 50 processi | 1.811 MB, 14 processi |
| aperto da ore: cambio verso una ferma | 10 | 237 |

## Spiega: costo, tempi e qualità per modello (23/12, Linux, 6 pagine e 14 parole)

Domande vere di Filo, ragionamento spento, solo host a ritenzione zero. «Pagina» sono le spiegazioni preparate, «parola» è Spiega sulla selezione.

| Modello | pagina, mediana (p90) | $ a pagina | parola | $ a parola | qualità |
|---|---|---|---|---|---|
| DeepSeek V4.1 Flash, host veloci | 1,4-1,5 s (1,9-2,1) | 0,0030 | 0,29-0,35 s | 0,0010 | pari a Haiku sulla pagina, la migliore sulle parole |
| lo stesso, host economici | 5,7 s (6,7) | 0,00012 | 0,68 s | 0,00004 | uguale |
| Claude Haiku 5.5 | 5,9-6,3 s (6,3-7,1) | circa 0,0008 | 0,8-1,1 s | circa 0,0003 | ottima sulla pagina; sulla parola metà delle volte parte con un preambolo |
| Gemma 4 31B | 2,6-3,6 s | 0,0005-0,0006 | 0,39-0,62 s | 0,0003 | buona, sbaglia i modi di dire francesi |
| Qwen4 35B | 3,9-4,4 s | 0,0004 | 0,41-0,58 s | 0,0001 | parole inglesi o inventate |
| Hy4 Flash | 6,2-6,7 s | 0,00025 | 0,7 s | 0,00009 | refusi, a volte caratteri cinesi |
| Nemotron 3 Super | 2,8-5,4 s | 0,0003-0,0006 | 0,5 s | 0,00015-0,0002 | povera, un timeout |
| MiMo v2.6 Flash | 5,6 s | 0,0003 | 0,54 s | 0,0001 | errori di significato |
| MiniMax M3.1 Flash | 9 s | 0,0013 | 1,2 s | 0,0003 | ragiona comunque |
| Inkling 2 Small | 13,7 s | 0,0067 | 1,2 s | 0,0007 | lento |
| GLM 5.3 Flash | 25,7 s | 0,018 | 1,7 s | 0,0017 | lento e caro |
| Granite 4.2 8B | 16 s | 0,0002 | 0,4 s | 0,00007 | non spiega quasi niente |
| Intellect 4 | 57 s | 0,0046 | 23 s | 0,002 | 8 errori su 40 |

Provato e tolto: due riscritture della domanda per togliere il preambolo a Haiku, senza effetto.
Consiglio: DeepSeek V4.1 Flash per tutte e due. Qualche suo host non dichiara la ritenzione zero, quindi il cambio automatico lo rifiuta e va scelto a mano; le chiamate di Filo vanno solo agli host che la dichiarano.

## Suite completa e le sette prove rosse (23/12)

Suite di GitHub 51406620546: 122 rosse, 107 anche su main. Delle altre 15, una veniva da una versione scartata e 7 erano già rosse su main a8c465be82. Sette le ho introdotte io. Provate a mano una per una, più volte per lato.

| Prova | Causa | Utente toccato | Dove |
|---|---|---|---|
| tab-browser-shortcuts 307, testo scritto non visto | la sorveglianza dei campi parte solo a impostazioni lette, e col preload in due tempi la pagina si usa prima: il testo dei primi istanti non risultava mai da inviare | SÌ: la pulizia poteva chiudere una scheda col testo dentro | solo nei rami nuovi. Corretta in content.js (`scrittoPresto`): 18 casi su 18, prima 12 su 36 |
| pannello-destro-bordo 115 | su Linux il sistema avvisa del cambio di misura coi numeri vecchi; prima rimediava per caso un ricalcolo dell'avvio | su Linux, se la finestra cambia misura nei primi istanti | già in velocita-unione. Corretta in window.js: 16 su 16, prima 1 su 8 |
| dashboard-sistema 443 | la preparazione del contesto risveglia il lettore dentro la pausa voluta dalla prova; la lettura resta recente | no | prova corretta |
| livelli-forme 1220 | la prova scriveva il tema a mano e Filo rimetteva quello vero | no | prova corretta |
| fullscreen-content 24 | il tasto di Playwright salta il main; quello vero esce in 0,4 s | no | prova corretta |
| proxy-tab 407 | la prova chiama il codice di Filo prima che arrivi | no: chi lo chiama dal main ha già il ripiego | aiuto delle prove corretto |
| aiuto-campi-segreti 604 | misurava il finire del caricamento; a pagina ferma pari a main | no | prova corretta |

Le tre già in velocita-unione sono corrette anche sopra di lei, nel ramo `claude/velocita-unione-corretta`.
Bisect con una sola ripetizione aveva accusato i commit sbagliati per quattro prove su sette: con prove ballerine servono almeno cinque ripetizioni a passo.

## Rimisura dopo le correzioni (23/12)

`velocita-corrette` ede68f7368 contro `velocita-unione` (corsa 51447804033, Windows, 16 ripetizioni per lato, risposta in ms, mediana): primo avvio 1340 → 911, ogni giorno 1172 → 874, scheda nuova 245 → 115, impostazioni 300 → 264, cronologia 229 → 107, download 204 → 126 e 235 → 120, editor 109 → 96, clic al volo 256 → 165. Pari: suggerimenti, tasto destro, impostazioni dal menu; chat +8 [0,+20]. Peggio: cambio scheda col puntatore fermo 14 → 50 [+24,+45], da confermare.

| # | Area | Modifica | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 53 | Cambio scheda col puntatore fermo | In una scheda nascosta il resto di Filo arriva in un colpo solo, non a pezzi | 15 | 16 [-5,+14] | scartato. Windows (51455306272): nessun guadagno e primo avvio 839 → 1132 [+224,+335]. Nella stessa corsa il ramo di partenza sta a 15, non a 50, e il clic al volo a 263, non a 165: i due numeri della corsa sopra cambiano da una macchina all'altra |

Conferma sui due gesti (corse 51458177537 e 51458181125, Windows, 64 ripetizioni per lato in tutto): col puntatore fermo 15 → 24 [+1,+23], con una coda più lunga (un quarto delle volte sopra 48, prima 28). Al volo, nella corsa in cui la scheda dormiva davvero, 336 → 224 [-131,-103]; nell'altra la scheda di partenza spesso era sveglia (14), quindi non dice niente. I 50 ms di prima erano una macchina sfortunata, ma un piccolo peggioramento c'è.

## Suite completa sul ramo corretto (51447799754, ede68f7368)

112 rosse, 107 anche su main, 816 casi non girati per il tetto di tempo. Le sette di prima non ci sono più. Cinque solo qui, provate cinque volte per lato:

| Prova | main | qui | Esito |
|---|---|---|---|
| editor-pannello-strumenti, Annulla e Salva | 7 rosse su 10 | 8 su 10 | non mia |
| home-coda-del-filo 695 | 5 su 5 | 5 su 5 | non mia |
| sessione-lettura, audio a metà | 0 su 5 | 4 su 5 | mia: un salto fatto prima che Filo arrivasse nella pagina si perdeva. Corretta in content.js |
| sidebar-filo-action, modulo di conferma | 0 su 5 | 5 su 5 | gancio delle prove, che ora aspetta |

Fra le instabili, `domande-dai-siti` 551: 1 rossa su 5 su main, 4 su 5 qui. Il sito arrivato riceveva il clic dato alla pagina di prima. Misurato con lo schermo letto ogni 2 ms: per circa 50 ms Chromium dà già i clic al documento nuovo con quello vecchio a schermo, su main come qui (1 caso contro 2). Le pagine ora arrivano circa 130 ms prima e ci si cade più spesso. Corretto: finché non ha disegnato, un sito non può rivendicare il clic. 20 su 20.

## Il primo avvio si misurava male (24/12)

Lo stesso commit contro sé stesso (51487869759 e 51487867189, 32 ripetizioni per lato): 1100 contro 824 e 1104 contro 852, sempre a sfavore del lato in prova. Avvio di ogni giorno e impostazioni: pari.

Causa: Filo scrive il codice compilato 5 s dopo l'avvio, e il banco chiudeva il profilo di partenza intorno a quel momento. Un lato poteva averlo e l'altro no, e chi lo aveva misurava un avvio di ogni giorno.

**Non valgono i numeri del primo avvio presi finora con `--contro`**, compreso 1340 → 911 della corsa 51447804033 e il 839 → 1132 per cui era stato scartato anche il passo 53 (che resta scartato: non guadagnava niente dove doveva). Gli altri scenari restano validi.

Corretto in 58202e0446: nessuno dei due lati parte col codice compilato, com'è dopo un aggiornamento, e il banco si ferma se lo trova.

| N | Area | Idea | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 54 | Primo avvio | La copia compilata del codice viaggia nel pacchetto (`claude/velocita-compilata`). Costo: 3 MB in più da scaricare e 6,5 s in più quando si prepara. Mac escluso: il pacchetto universale fonde due copie che devono coincidere | 1159 | 912 [-271,-204] | tenuto (51492512081, Windows, 32 ripetizioni per lato). Avvio di ogni giorno pari. Pacchetto Linux vero: la usa al primo avvio; tolta la copia, se la riscrive |

Rimisurato col banco corretto, Windows, 32 ripetizioni per lato: stesso commit contro sé stesso 1105 e 1078 [-72,+18] (51492506245), pari. `velocita-unione` → `velocita-corrette`: primo avvio 1063 → 772 [-354,-247], ogni giorno 714 → 555 [-183,-140] (51492509196). Le macchine di GitHub cambiano molto fra loro: 772, 1078 e 1159 sono lo stesso codice su tre macchine.

## Misura completa del 24/12, `velocita-unione` contro `velocita-corrette` 0c-54 (corsa 51496174260, Windows, 16 ripetizioni per lato, risposta in ms)

| Scenario | velocita-unione | velocita-corrette | Differenza | Traguardo |
|---|---|---|---|---|
| primo avvio | 1570 | 865 | [-732,-630] | 1000 |
| avvio di ogni giorno | 1179 | 843 | [-386,-263] | 1000 |
| scheda nuova | 252 | 115 | [-160,-126] | 100 |
| impostazioni dall'indirizzo | 317 | 271 | [-75,+15] | 200 |
| impostazioni dal menu | 30 | 32 | [-16,+19] | 200 |
| cronologia | 220 | 101 | [-130,-107] | 200 |
| download, prima e seconda volta | 194 e 273 | 120 e 152 | [-86,-58] e [-128,-111] | 200 |
| chat | 157 | 168 | [-10,+14] | 200 |
| editor | 110 | 96 | [-35,-5] | |
| tasto destro, pagina e scheda | 34 e 29 | 34 e 29 | pari | 100 |
| suggerimenti | 62 | 63 | [-2,+19] | 100 |
| clic al volo su una ferma | 402 | 260 | [-218,-124] | 100 |
| cambio scheda, puntatore fermo | 15 | 15 | [-0,+20] | 100 |
| 40 schede aperte da ore | 236 | 163 | [-86,-65] | |
| memoria, MB, secondo lo scenario | 1443-1797 | 1379-1796 | | 1500 |

**Passo 50 rimisurato** col banco corretto (51496535934, 32 ripetizioni per lato): scartato davvero. Il primo avvio è pari (714 e 681), ma impostazioni 209 → 243 [+11,+55] ed editor 110 → 131 [+12,+36]; guadagna solo download seconda volta, 160 → 152 [-13,-2]. Nella stessa corsa `velocita-corrette` fa scheda nuova 90 e impostazioni 209.

## Gestione, 24/12: main a50550d953 contro `velocita-gestione` (51503670422, Windows, 16 ripetizioni per lato, ms)

Prima apertura 1588 → 1374 [-235,-164]; ogni giorno 1042 → 1012 [-65,-2]; menu dell'ordinamento 141 → 36 [-125,-97]. Lo stesso menu con aggiornamenti in arrivo, dal gesto alla chiusura e coi tempi di Playwright dentro: 834 → 480. Il tempo dal clic al menu mancava: aggiunto al banco, in misura.

| N | Area | Idea | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 55 | Memoria | Il fumetto e l'anteprima delle schede nel processo della barra (`claude/velocita-riquadri`) | Windows (51505873655, 16 ripetizioni): cambio scheda 1672 MB, tasto destro su una scheda 1651, download seconda volta 1825, impostazioni 1587 | 1480, 1450, 1557, 1494 | in prova. Tempi pari (tasto destro su una scheda 37→42 [+1,+6]). Una ripetizione di «aperto da ore» su quattro appesa: si ripete da sola prima di decidere |

La memoria all'avvio ha due valori: circa 1.400 MB se le schede ripristinate riposano già, circa 3.200 se si legge prima. Succede su tutti e due i lati (5 volte su 16 e 8 su 16): la mediana di quello scenario salta dall'uno all'altro.

Menu dell'ordinamento di Gestione mentre arrivano cinquanta aggiornamenti, dal clic al menu (51508168891, Windows, 24 ripetizioni per lato): main 146, `velocita-gestione` 46 [-115,-94]. Traguardo 100, raggiunto.

| N | Area | Idea | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 56 | Memoria all'avvio | Alla riapertura al massimo sei schede accese insieme: la prossima si carica quando una riposa (`claude/velocita-riapertura`) | Linux, picco 3.700 MB per circa 10 s; Windows (51523698340) clic su una scheda lontana durante la riapertura 24 ms | picco 2.400 MB; 360 ms [+307,+359] | scartato così: peggiora un tempo |
| 57 | Memoria all'avvio | Lo stesso limite, solo se la memoria libera non basta per tutte (150 MB a scheda più 1 GB) | Linux, picco 3.800 MB | 2.430 con poca memoria, 3.790 con tanta | in misura su Windows, dove i tempi devono restare pari |

Correzione: il picco all'avvio non dipende dal primo avvio. C'è a ogni avvio, finché ogni scheda riaperta non ha la sua anteprima; il banco lo vede solo se legge in quel momento.

La prova «aperto da ore» appesa: la ricerca della pagina di una scheda nuova aspettava 3 s per ogni scheda a riposo (60 s con venti). Corretta in `tests/helpers/schede.mjs`, con una prova veloce rossa sul codice di prima.

Passo 55, **tenuto** (51520467952 e 51520465154, Windows, 48 ripetizioni per lato, con la ricerca corretta): nessuna ripetizione appesa su 96. «Aperto da ore» 165→163 ms; memoria 1.746-1.857 → 1.744-1.757 MB. Tasto destro su una scheda: memoria 1.545-1.644 → 1.350-1.395 MB, tempo 35→41 ms [-3,+11], nel rumore. Nella corsa di prima (16 ripetizioni) lo stesso tempo faceva 37→42 [+1,+6]: se c'è un costo è di circa 5 ms, sotto il traguardo di 100.

Passo 57, **tenuto** (51528491630, Windows, 16 ripetizioni, memoria abbondante): primo avvio 848→850, ogni giorno 599→610 [-30,+67], clic durante la riapertura 25→22 [-6,+1], memoria pari. Con poca memoria il picco è misurato solo su Linux: 3.800→2.430 MB.

### Tabella completa, `velocita-unione` contro `velocita-corrette` con 55 e 57 (51531356013, Windows, 16 ripetizioni)

| Scenario | Prima | Dopo | Differenza |
|---|---|---|---|
| Primo avvio | 1563 | 868 | [-757,-606] |
| Avvio di ogni giorno | 1186 | 818 | [-417,-329] |
| Scheda nuova | 243 | 113 | [-145,-123] |
| Impostazioni | 301 | 283 | [-43,+2] |
| Impostazioni dal menu | 12 | 30 | [-11,+21] |
| Cronologia | 210 | 100 | [-116,-103] |
| Download, prima e seconda volta | 184, 193 | 113, 107 | [-85,-62], [-105,-77] |
| Chat | 139 | 132 | [-15,+12] |
| Editor | 186 | 156 | [-42,-18] |
| Tasto destro, pagina | 41 | 41 | [-2,+1] |
| Tasto destro, scheda | 38 | 43 | [+2,+7] |
| Suggerimenti | 65 | 64 | [-10,+11] |
| Clic al volo su una ferma | 417 | 289 | [-177,-115] |
| Puntatore già sopra | 15 | 32 | [-3,+25] |
| Aperto da ore | 177 | 132 | [-57,-36] |
| Memoria, MB | 1438-1828 | 1274-1770 | download seconda volta 1635→1673 |

Il tasto destro su una scheda peggiora davvero (terza misura, sempre +5): è il passo 55. Si provano separati il fumetto (`claude/velocita-solo-fumetto`) e l'anteprima (`claude/velocita-solo-anteprima`).

| N | Area | Idea | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 55a | Memoria | Solo il fumetto nel processo della barra (51538594516, 20 ripetizioni) | tasto destro su una scheda 28,9 ms; memoria 1552-1684 MB | 28,8 [-1,+1]; 1452-1576, tasto destro su pagina pari | ripiego se il 59 non toglie i 5 ms |
| 55b | Memoria | Solo l'anteprima nel processo della barra (51538605514) | 42,5 ms; 1559-1748 MB | 43,1 [+0,+2]; 1533-1681 | scartato da solo |
| 58 | Impostazioni | Stili, tema e zoom dentro la pagina, gli altri script con `defer` (`claude/velocita-preferenze`): il 41 e il 46 insieme, che da soli non bastavano | Windows (51536857321, 24 ripetizioni): 207 | 173 [-53,-18]; dal menu 14→15 | tenuto se passano le prove |
| 59 | Tasto destro su una scheda, clic al volo | La carta dell'anteprima nasce dopo l'avvio, nel processo della barra, non al primo passaggio (`claude/velocita-anteprima-pronta`) | Windows (51553869738, 24 ripetizioni, contro `velocita-corrette` 001d6d91bc, cioè con la sola carta di differenza): tasto destro 43; clic al volo su una ferma 315 | 28 [-17,-15]; 227 [-104,-78]; puntatore già sopra 8→14 [-5,+7], al secondo passaggio 58→84 [-20,+71]; memoria pari | tenuto. La prima misura (51541838521) dava 18→80 a puntatore fermo, ma contro una base senza il 55 e il 57 |

Prove del 58: 387 verdi e quattro rosse, le stesse senza la modifica. Tre sono rosse anche su main (`contatori-sistema`, `livelli-privacy`, `preferenze-frasi-terminale`): il 58 si tiene.

La quarta era un difetto di `velocita-corrette`, non del 58: clic centrale su un link dentro un riquadro di un altro sito, si apriva il link e anche la modalità dello zoom. 19 volte su 20, contro 1 su 20 su main e 0 su 20 su `velocita-unione-corretta`. Al primo gesto il riquadro monta tutto Filo prima del `mousedown`: col preload in due tempi 160-195 ms, oltre i 150 che il frame principale aspetta. Ora lo dice al `pointerdown`, prima di montare: 12 su 12.

Il clic a puntatore già sopra ha due tempi in ogni versione, 10-20 ms oppure 80-100: dipende da se la scheda, che comincia a ricaricarsi 50 ms dopo l'arrivo del puntatore, ha finito prima del clic (300 ms dopo). Scenario nuovo `cambio-scheda-mirata-ancora`: lo stesso clic al secondo passaggio.

Suite completa di `velocita-corrette` 6aa932d19b (51531358565): 111 rossi, 108 visti anche in otto corse di main; 911 casi non girati per il tetto di tempo (main 1.747 e 1.967). `testo-dei-siti` (conferma da digitare) è rossa uguale su main f3df06bff0; `editor-pannello-strumenti` e `segreti-dopo-testi-lunghi` solo qui, causa in cerca.

I due rossi solo di questo ramo, ripetuti a macchina libera:

- `segreti-dopo-testi-lunghi`: 0 su 10 su main, sul ramo per #3636 e qui. Cade solo a macchina carica; da riguardare nella prossima suite.
- `editor-pannello-strumenti`: 1 su 20 su main, 2 su 20 sul ramo per #3636, 9 su 20 qui. Difetto vero di main: il menu del tasto destro sta in uno strato sopra la pagina, per lei il puntatore esce, e dopo 400 ms il pannello si chiudeva sotto chi leggeva il menu. Corretto in `pannelloDestro.js` (8e88a9a216), con una prova che senza la correzione è sempre rossa.

### Tabella completa, `velocita-unione` fe80246c54 contro `velocita-corrette` d49cf46ae7, con 55, 57, 58, 59 (51568055262, Windows, 16 ripetizioni)

| Scenario | Prima | Dopo | Differenza | Traguardo |
|---|---|---|---|---|
| Primo avvio | 1245 | 660 | [-796,-520] | raggiunto |
| Avvio di ogni giorno | 970 | 720 | [-281,-214] | raggiunto |
| Scheda nuova | 181 | 88 | [-106,-82] | raggiunto |
| Impostazioni | 255 | 200 | [-77,-47] | al limite |
| Impostazioni dal menu | 16 | 16 | [-14,+25] | raggiunto |
| Cronologia | 364 | 177 | [-209,-174] | raggiunto |
| Download, prima e seconda volta | 199, 181 | 118, 101 | [-95,-69], [-87,-74] | raggiunto |
| Chat | 174 | 170 | [-16,-2] | raggiunto |
| Editor | 122 | 109 | [-20,-8] | |
| Tasto destro, pagina | 38 | 39 | [-1,+2] | raggiunto |
| Tasto destro, scheda | 38 | 28 | [-14,-8] | raggiunto |
| Suggerimenti | 47 | 46 | [-2,+0] | raggiunto |
| Clic al volo su una ferma | 305 | 167 | [-147,-122] | manca |
| Puntatore già sopra | 15 | 14 | [-7,+1] | raggiunto |
| Aperto da ore | 301 | 211 | [-96,-82] | manca |
| Memoria, MB | 1439-1843 | 1327-1801 | | sopra 1.500: download 1563 e 1513, impostazioni 1518 e 1628 dal menu, tasto destro pagina 1683, aperto da ore 1801 |

Prove dell'insieme: importanti 7 su 7; pannelli e anteprime 417 verdi, 6 rosse (cinque anche su main, `sistema-tasto-destro` verde 3 su 3 da sola); unit solo la rossa della ricetta dei pacchetti.

Suite completa di `velocita-corrette` d49cf46ae7 (51568052068): 106 rossi, 104 visti anche nelle corse di main; 1.366 casi non girati per il tetto di tempo. I due nuovi, `manage-search-classificatore` (guasto) e `secondo-gesto` B3, sono rossi anche su main f3df06bff0 a parità di carico. `segreti-dopo-testi-lunghi` non è più fra i rossi.

## Memoria, chi la occupa (Linux, dopo il 59)

Il processo principale tiene circa 560 MB, contro i 155 di un Electron vuoto con venti viste. Tre cause: le foto delle schede (`capturePage`) restano in memoria condivisa finché V8 non passa, e V8 non sa quanto pesano; il codice unito tenuto a due byte per carattere; poco altro. Fuori dal processo principale: il menu della barra in un processo suo (90-100 MB), il lettore dei documenti acceso per un minuto dopo ogni giro (110 MB), fumetto e anteprima separati se nascono mentre una scheda carica.

| N | Area | Idea | Prima | Dopo | Esito |
|---|---|---|---|---|---|
| 60 | Memoria | Usate le foto, una pulizia leggera di V8 (3-5 ms) le libera (`claude/velocita-foto-liberate`) | Linux: processo principale 557 MB | 327 | Windows (51583736771, 16 ripetizioni): tempi pari, memoria solo 5-33 MB in meno a parità di processi. Ma il banco, prima di leggere, fa una raccolta completa che libera le foto anche nella versione di confronto: letta anche prima della raccolta (51594055764, 16 ripetizioni, mediane): tutto Filo cambio scheda 1632→1498 MB, tasto destro pagina 1839→1711, su una scheda 1499→1392; solo il main 494→365, 498→367, 483→369. Aperto da ore: main 316→317, lì la pulizia arriva già da sola (1854→1766 è numero di processi). Tempi pari. **Tenuto** |
| 61 | Memoria | Fumetto e anteprima nati mentre una scheda carica passano nel processo della barra appena c'è calma (`claude/velocita-trasloco`) | Windows (51583740464, 16 ripetizioni): tasto destro su una pagina 1680 MB, puntatore già sopra 1576 | 1596, 1475 | tenuto. Tempi pari. «Aperto da ore» 1720→1767 è rumore: ogni ripetizione ha da 12 a 17 processi, sui due lati, secondo quante schede dormono già |
| 62 | Memoria | Il menu della barra nel processo della barra, da `filo://shell/menu.html` (`claude/velocita-menu-insieme`, sopra il 61) | Windows (51584270196, 16 ripetizioni): avvio 1330 MB, download 1390, tasto destro su una pagina 1591, su una scheda 1355, cambio scheda 1480 | 1248, 1314, 1493, 1257, 1370 | tempi pari, tranne il tasto destro su una scheda, 19→27 ms [-6,+10]: seconda corsa (51594059366): 17→15 ms ma solo 9 ripetizioni su 24, poi il banco si è fermato; impostazioni dal menu 15→10 ms [-18,+6], memoria 1416→1406 MB (il menu nato durante un caricamento non aveva ancora cambiato processo: il passaggio ora riprova ogni secondo, non ogni cinque). Fermata per il banco, che guardava la finestra di prima del passaggio: una prova nuova chiede il menu in quell'istante e lui compare. Terza corsa (51599846905, 48 ripetizioni): tasto destro su una scheda 16,9→14,4 ms [-3,-2], su una pagina 36,9→36,2, avvio di ogni giorno 797→793; memoria 1348→1244, 1564→1462, 1297→1206 MB. **Tenuto**, unito in `velocita-corrette` (cb28818063). Prove: 277 verdi, 3 rosse; «Partecipa» in un riquadro cade solo a macchina carica, su main 13 volte su 16 e qui 10 |
| 63 | Memoria | Il codice del processo principale a un byte per carattere (`claude/velocita-un-byte`) | Windows (51584746508, 16 ripetizioni): memoria di V8 nel processo principale 62 MB | 36 | tenuto. Tempi pari |
| 64 | Memoria | Il lettore dei documenti si spegne dopo 10 s fermo, non dopo 60 (`claude/velocita-lettore`) | acceso in metà delle letture del banco | | tenuto col 61 e il 63 in `velocita-corrette`; da misurare insieme agli altri |

**Rosso solo di questo contenitore:** `dipendenzeDelPacchetto` (ricetta dei pacchetti), anche su main: qui è installato electron-builder 25.1.8, il ramo chiede 26.18.1; con quella versione la ricetta passa.

**Memoria nell'uso e memoria del banco:** `memoriaKB` si legge dopo una raccolta completa. Prima della raccolta (`memoriaVivaKB`) la versione d49cf46ae7 ha 28-157 MB in più. I traguardi restano misurati su `memoriaKB`; la viva si riporta accanto.

**Difetto dei passi 61 e 62, corretto (non è un passo misurato):** aprendo tre schede dello stesso sito entro 5 ms dalla rinascita di un riquadro della barra, finivano tutte in un processo solo: cadevano insieme e non andavano mai a riposo. Ora un sito che comincia ad arrivare spegne subito `process-per-site`, e il riquadro trasloca dopo. Prova in `processo-della-barra.spec.mjs`. In `velocita-unione` non riprodotto: lì solo la barra laterale e gli avvisi usano l'opzione. La corsa 51606120070 (cb28818063) è senza questa correzione.

**«Aperto da ore», perché da 10 a 16 processi:** le schede in più sono state sfiorate dal puntatore: Filo le tiene pronte 60 s, poi riposano. Lo scenario fa passare le ore spostando le date ma non quella (`_sfiorataAlle`), e legge dopo 33 s. Quattro giri su quattro (Linux): 1625-1856 MB subito, 1478-1484 MB dopo un altro giro. Un taglio di memoria lì non c'è da fare.

## Memoria dell'insieme, `velocita-corrette` cb28818063 contro d49cf46ae7, con 60-64 (51606120070, Windows, 32 ripetizioni)

MB dopo la raccolta, mediane; fra parentesi la memoria viva, prima della raccolta. Traguardo 1500.

| Scenario | Prima | Dopo |
|---|---|---|
| Primo avvio | 1437 (1492) | 1224 (1260) |
| Scheda nuova | 1508 (1556) | 1476 (1440) |
| Impostazioni, e dal menu | 1506 (1637), 1528 (1568) | 1380 (1425), 1394 (1321) |
| Cronologia | 1485 (1601) | 1343 (1385) |
| Download, prima e seconda volta | 1502 (1656), 1630 (1782) | 1372 (1420), 1485 (1544) |
| Tasto destro, pagina | 1798 (1842) | 1481 (1491) |
| Puntatore già sopra | 1471 (1616) | 1345 (1390) |
| Aperto da ore | 1665 (1701) | 1545 (1597) |

Solo il processo principale, viva: circa 490 → 345 MB. Tempi pari in nove scenari su dieci. Puntatore già sopra 39 → 85 ms [-18,+71]: due tempi (10-20 oppure 80-100), i lenti sono 12 su 32 prima e 18 su 32 dopo. Nelle corse 51553869738 e 51568055262 i lenti erano 0 su 80: dipende anche dalla macchina. Da decidere con 48 ripetizioni sulla versione con la correzione delle schede condivise.

## Misura finale contro main: `velocita-fusione` 98904208a7 contro main 43bdfb5a91 (51638623170, Windows, 32 ripetizioni per lato, 20 schede)

Risposta in ms, mediane, intervallo della differenza. Memoria in MB.

| Scenario | Main | Ramo | Differenza | Traguardo | |
|---|---|---|---|---|---|
| Primo avvio | 2363 | 801 | [-1585,-1538] | 1000 | raggiunto |
| Avvio di ogni giorno | 2199 | 817 | [-1422,-1336] | 1000 | raggiunto |
| Scheda nuova | 362 | 76 | [-296,-266] | 100 | raggiunto |
| Impostazioni | 364 | 174 | [-198,-184] | 200 | raggiunto |
| Cronologia | 466 | 161 | [-312,-293] | 200 | raggiunto |
| Download, prima e seconda volta | 583, 590 | 190, 158 | [-402,-387], [-440,-421] | 200 | raggiunto |
| Chat | 467 | 185 | [-292,-267] | 200 | raggiunto |
| Suggerimenti | 221 | 62 | [-161,-157] | 100 | raggiunto |
| Tasto destro, pagina e scheda | 40, 37 | 40, 27 | [-1,+1], [-14,-9] | 100 | raggiunto |
| Editor | 270 | 115 | [-174,-143] | | |
| Chiusura scheda | 65 | 65 | [-9,+10] | | pari |
| Cambio scheda, puntatore già sopra | 12 | 50, seconda volta 80 | [+4,+78], [+3,+79] | 100 | raggiunto, più lento di main |
| Clic al volo su una ferma | 21 | 210 | [+188,+191] | 100 | manca, più lento di main |
| Aperto da ore, verso una ferma | 9 | 142 | [+131,+135] | 100 | manca, più lento di main |
| Gestione, apertura e riordino | 1979, 138 | 1682, 130 | [-332,-276], [-21,+10] | 500, 100 | manca |
| Memoria | 3931-4382 | 1304-1585 | | 1500 | raggiunto, tranne Gestione (1582) |

Le tre righe peggiori di main vengono tutte dalle schede ferme (tentativo 7): su main nessuna scheda riposa. Il puntatore già sopra ha due tempi, 9-20 oppure 64-108 (lenti 16 e 18 su 32; zero su main); in 51626020737 erano 0-1 su 96 sulla stessa versione prima dell'unione di #3136: dipende dalla macchina, l'effetto di #3136 non è stato isolato.

`impostazioni-dal-menu` non è completo (6 e 5 ripetizioni): il menu della barra su Windows spariva circa una volta su 40-60. Causa: il fumetto e la carta dell'anteprima nascevano a menu aperto e Windows ridava il fuoco alla finestra principale. Corretto in 67e71675b9: da 1 su 40-60 a 1 su 200. Il resto veniva dalle schede ferme: ricaricare una pagina dal processo spento le dà la tastiera dentro `reload()`, anche nascosta e con `focusOnNavigation` spento, e Windows riattiva la finestra principale. Corretto in `tabs/tastieraDiPrima.js`: la tastiera torna subito a chi l'aveva. Confermato con 360 aperture su 360 (51669515106 e le cinque dopo).

Suite completa (51638620016, 98904208a7): 55 rossi, 630 casi non girati per il tetto di tempo. Dieci mai visti su main: tre falliscono anche su main lanciati da soli, cinque erano prove col vecchio indirizzo del menu, una mostrava un difetto vero (il pulsante premuto mentre la barra cade andava perso), una partiva prima che il filtro della privacy fosse pronto perché ora la pagina arriva prima. Corrette le ultime sette.

## Misura definitiva contro main: `velocita-fusione` ba400ff118 contro main (corsa 51673529956, Windows, 32 ripetizioni per lato, 20 schede)

Macchine più lente della corsa precedente (main fa la scheda nuova in 553 contro 362). La parte 7 si è fermata al limite di 2 ore: «aperto da ore» ha 20 ripetizioni invece di 32, gli altri scenari sono interi.

| Scenario | Main | Ramo | Differenza | Traguardo | |
|---|---|---|---|---|---|
| Primo avvio | 1679 | 611 | [-1104,-1024] | 1000 | raggiunto |
| Avvio di ogni giorno | 1850 | 723 | [-1161,-1106] | 1000 | raggiunto |
| Scheda nuova | 553 | 120 | [-440,-427] | 100 | manca di 20 su queste macchine |
| Scheda nuova, dalla riserva | 76 | 61 | [-16,-14] | 100 | raggiunto |
| Impostazioni | 465 | 219 | [-260,-232] | 200 | manca di 19 su queste macchine |
| Impostazioni dal menu | 21 | 17 | [-31,+50] | 200 | pari |
| Cronologia, pagina e menu | 510, 491 | 189, 44 | [-332,-313], [-458,-437] | 200 | raggiunto |
| Download, prima, seconda volta e menu | 594, 611, 624 | 181, 167, 18 | [-417,-407], [-455,-428], [-621,-600] | 200 | raggiunto |
| Chat, apertura e a messaggio scritto | 315, 437 | 154, 170 | [-174,-157], [-282,-256] | 200 | raggiunto |
| Suggerimenti | 228 | 77 | [-156,-149] | 100 | raggiunto |
| Tasto destro, pagina e scheda | 52, 37 | 54, 27 | [-1,+3], [-11,-9] | 100 | raggiunto |
| Editor | 359 | 167 | [-199,-186] | | |
| Chiusura scheda, barra laterale | 67, 14 | 66, 14 | [-8,+0], [-3,+3] | | pari |
| Cambio in riapertura | 17 | 9 | [-9,-7] | 100 | raggiunto |
| Puntatore già sopra, prima e seconda volta | 14, 12 | 61, 88 | [+44,+53], [+29,+78] | 100 | raggiunto, più lento di main |
| Clic al volo su una ferma | 17 | 142 | [+120,+135] | 100 | manca, più lento di main |
| Aperto da ore, verso una ferma | 9 | 148 | [+135,+148] | 100 | manca, più lento di main |
| Gestione, apertura e riordino | 1280, 123 | 970, 115 | [-348,-256], [-15,+1] | 500, 100 | manca |
| Memoria | 3908-4299 | 1200-1600 | | 1500 | raggiunto, tranne Gestione (1562-1583), tasto destro in pagina (1558) e scheda di riserva (1600) |

## Suite completa definitiva (51673526996, ba400ff118) e la pausa sul testo incollato

48 rossi, 933 casi non girati (su main 9bc74b317f, 51649906347: 46 rossi e 1385 non girati). Fuori dai rossi noti ne restano due: `testo-dei-siti:86`, che fallisce anche su main da solo, e `segreti-dopo-testi-lunghi:42`.

Quest'ultima dà 290-296 ms contro un tetto di 150 in tutti e tre i tentativi. In locale 14 volte su 120 circa sul ramo, mai su 90 su main. La causa sta già su main: il pavimento legge il testo con `matchAll`, che clona l'espressione e ne ricerca il codice compilato nella memoria di V8. Dopo due raccolte complete senza usarla quella memoria è vuota e si ricompila tutto, due volte (testo a due byte e a un byte): circa 0,17 s in più. Con due raccolte forzate prima della misura main dà 278-387 ms su 5 giri su 5, il ramo 287-338. Il ramo ha un heap più piccolo e ogni tanto una raccolta in più capita proprio in mezzo alla prova. Chi tiene Filo aperto e incolla un testo lungo trova la stessa pausa in tutte e due le versioni. La prova non è stata toccata. Rimedio possibile, non fatto: tenere le espressioni già compilate invece di clonarle (47 `matchAll` in `pavimento.js`).

## I 44 file che la suite di GitHub non raggiungeva, e la riunione con main 998adb2a75

In locale, sulla riunione con main 998adb2a75: 468 passati, 9 rossi, 2 saltati. I nove sono rossi anche su main 998adb2a75 lanciati da soli: `trascina-in-chat:117`, `uscite-segreti:701`, `voce-chat:301`, `:335` e `:406`, `wallet-riconciliazione-politica:175`, `:213` e `:233`, `wallet-token-rifiutato:93`. La suite su main non arriva fin lì, per questo nessuno li aveva visti.

Un giro lanciato per sbaglio su tutta la suite (2059 casi, da `a` a `cronologia-chat`) ha mostrato tre rossi non noti, confrontati con main 8 volte per lato:

- `accoglienza-tasto-destro:43`: 7 su 8 sul ramo, 0 su main. La bolla compare prima e la prova leggeva le voci senza aspettare il menu. Dal ricaricamento al menu: ramo 0,8-2,0 s, main 1,7-2,4 s. Ora la prova lo aspetta.
- `chat-esiti-e-conferme:390`: 4 su 8 sul ramo, 1 su main. Il riavvio finto arrivava a turno ancora aperto, e il turno riscriveva la memoria. Ora la prova aspetta la fine del turno. Con le due correzioni 24 su 24.
- `aiuto-campi-segreti:551`: 0 su 8 da entrambe le parti a macchina scarica.

`pavimentoIsolato:23` era un difetto del ramo: dopo il tentativo che rimanda le regole della privacy, la prima chiamata a un modello fatta prima della preparazione (2,5 s dopo l'avvio) le costruiva nel processo principale solo per scorrere i messaggi, 102-109 ms di fermo. Ora lo scorrimento non le costruisce: 7-14 ms, come main (7-9).

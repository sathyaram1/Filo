// L'elenco unico delle impostazioni (#3072): nome, spiegazione, tipo, valori ammessi, e se la partenza si cambia da remoto.
// Ogni foglia di DEFAULT_SETTINGS sta qui; `protetta` la esclude dal canale delle partenze (serve una release).
// Sentinelle in tests/unit/elencoImpostazioni.test.mjs.

(function (global) {
  'use strict';

  const C = global.SN_CONST;
  const limiti = ([min, max]) => ({ min, max });

  const siNo = (spiega) => ({ spiega, tipo: 'si_no' });
  const scelta = (spiega, valori) => ({ spiega, tipo: 'scelta', valori: Object.freeze([...valori]) });
  const numero = (spiega, lim, passo = 1, altro = {}) => ({ spiega, tipo: 'numero', ...lim, passo, ...altro });
  const siti = (spiega) => ({ spiega, tipo: 'siti' });
  const chiusa = (campo) => (perche, voci) => Object.fromEntries(Object.entries(voci)
    .map(([k, v]) => [k, { ...(typeof v === 'string' ? { spiega: v } : v), [campo]: perche }]));
  // Tre modi di restare fuori dal canale: protegge l'utente, non è una partenza da scegliere, aspetta un controllo suo.
  const protette = chiusa('protetta');
  const fuori = chiusa('fuori');
  const seguito = chiusa('seguito');

  const TONI = Object.keys(global.SN_PREF.TONI_ETICHETTE);
  const TASTIERA = global.SN_TASTIERA_SCHERMO;
  const SUONERIA = global.SN_SUONERIA_TEMPI.LIMITI;
  const CENTRO = global.SN_AVVISI_CENTRO.LIMITI;
  const RETE = global.SN_RETE_MIGLIORE.LIMITI;
  const fra = ({ min, max }) => ({ min, max });
  const MS = 50;
  const DIFESA = 'Fa parte delle difese di chi usa Filo.';
  const PERMESSO = 'È un permesso: decide cosa Filo può fare sul computer.';
  const USCITA = 'Decide cosa esce dal computer.';
  const SEGRETI = 'Riguarda password, indirizzi e carte di chi usa Filo.';
  const SPESA = 'Tocca i soldi di chi usa Filo.';
  const PERSONALE = 'È una cosa di quella persona o di quel computer: una partenza uguale per tutti non ha senso.';
  const MODELLI = 'Si cambia già nella scheda Modelli predefiniti.';
  const CONTI = 'Serve ai conti di Filo: nessuno la sceglie.';
  const INTERNA = 'È un appunto di Filo, non una scelta.';

  const coloriTab = () => Object.fromEntries(global.SN_TAB_COLOR.IDENTITY_PARAM_META
    .map((m) => [`tabColor.${m.key}`, numero(`${m.comment.split('. ')[0].replace(/\.$/, '')}.`, fra(m), m.step)]));

  const GRUPPI = [
    { nome: 'Aspetto', voci: {
      theme: scelta('Colori chiari, scuri, o come quelli del computer.', ['system', 'light', 'dark']),
      textScale: scelta('Quanto è grande il testo delle pagine di Filo.', [0.9, 1, 1.1, 1.25, 1.5]),
      ...seguito('Ha tanti colori e misure insieme: serve un controllo suo.', {
        themeTokens: { nome: 'colori, caratteri e misure', spiega: 'Ogni colore, carattere e misura dell\'aspetto di Filo.' },
      }),
      ...coloriTab(),
      'caroselloSfondo.ogni': scelta('Ogni quanto cambia lo sfondo della home quando gira fra più immagini.', global.SN_SFONDO_HOME.OGNI.map((o) => o.id)),
      ...fuori(PERSONALE, { 'caroselloSfondo.immagini': 'Le immagini fra cui gira lo sfondo della home.' }),
    } },
    { nome: 'Home', voci: {
      showHomeMessage: siNo('All\'apertura della home Filo scrive la prima riga.'),
      'filoParla.downloadOgniMin': scelta('Ogni quanti minuti Filo dice a che punto è un download lungo.', C.FILO_PARLA_DOWNLOAD_MIN),
      'homeSistema.ora': siNo('L\'ora fra le icone del computer nella home.'),
      'homeSistema.batteria': siNo('La batteria fra le icone del computer nella home.'),
      'homeSistema.rete': siNo('La rete fra le icone del computer nella home.'),
      'homeSistema.bluetooth': siNo('Il Bluetooth fra le icone del computer nella home.'),
      'homeSistema.volume': siNo('Il volume fra le icone del computer nella home.'),
      bluetoothSondaggio: scelta('Quanto spesso Filo cerca i dispositivi vicini con la home aperta.', Object.values(C.SONDAGGIO_BT)),
      bluetoothSondaggioFuori: scelta('Quanto spesso Filo cerca i dispositivi vicini con la home chiusa.', Object.values(C.SONDAGGIO_BT)),
      bluetoothAccesi: scelta('Cosa fa Filo quando un dispositivo conosciuto si accende.', Object.values(C.ACCESI_BT)),
      'reteMigliore.attivo': siNo('Quando la rete Wi-Fi in uso va male, Filo passa da solo a una conosciuta che va meglio.'),
      'reteMigliore.attesaS': numero('Da quanti secondi la rete va male quando Filo ne sceglie un\'altra.', limiti(RETE.attesaS), 5),
      'reteMigliore.attesaChiamataS': numero('In chiamata, da quanti secondi non risponde più niente quando Filo cambia rete.', limiti(RETE.attesaChiamataS)),
      'reteMigliore.storico': siNo('Filo ricorda sul computer come va ogni rete Wi-Fi: velocità, risposte e cadute, per ora del giorno.'),
      ...protette(USCITA, {
        batteriaSuggerimenti: 'Nell\'app Batteria un modello propone come farla durare, dai programmi e dai siti che consumano.',
      }),
      ...fuori(PERSONALE, {
        bluetoothPreferiti: 'I dispositivi Bluetooth messi fra i preferiti.',
        bluetoothNomi: { nome: 'nomi dei dispositivi Bluetooth', spiega: 'I nomi dati a mano ai dispositivi Bluetooth.' },
        wifiNomi: { nome: 'nomi delle reti Wi-Fi', spiega: 'I nomi dati a mano alle reti Wi-Fi.' },
        wifiEscluse: { nome: 'reti a cui Filo non passa da solo', spiega: 'Le reti Wi-Fi conosciute che il cambio automatico non sceglie mai.' },
        bluetoothAccesiPer: { nome: 'scelta per ogni dispositivo Bluetooth', spiega: 'Cosa fa Filo quando si accende un dispositivo preciso.' },
        paroleBarra: { nome: 'parole imparate dalla barra della home', spiega: 'Le parole che la barra della home ha imparato da come si cerca.' },
      }),
    } },
    { nome: 'Riflessione', voci: {
      'riflessione.ora': { spiega: 'Dopo che ora può partire la riflessione, alla prima pausa.', tipo: 'ora' },
      'riflessione.pausaMin': numero('Da quanti minuti il computer è fermo quando la riflessione comincia.', limiti(global.SN_RIFLESSIONE.LIMITI.pausaMin)),
      'riflessione.batteriaMin': numero('Senza corrente, sotto quale percentuale di batteria la riflessione aspetta.', limiti(global.SN_RIFLESSIONE.LIMITI.batteriaMin), 5),
      ...protette(SPESA, {
        'riflessione.acceso': 'Una volta al giorno un modello rilegge la giornata, e ogni lettura si paga.',
        'riflessione.spesaMax': 'Quanto può spendere al massimo una riflessione.',
      }),
      ...seguito('Ogni argomento ha il suo interruttore: serve un controllo suo.', {
        'riflessione.argomenti': { nome: 'argomenti della riflessione', spiega: 'Cosa guarda la riflessione, argomento per argomento.' },
      }),
    } },
    { nome: 'Salute del computer', voci: {
      'salute.acceso': siNo('Filo guarda il computer e propone di sistemarlo, al massimo una volta al mese (circa 0,02 $ a proposta).'),
      'salute.windows': siNo('Su Windows, nella proposta ci sono anche gli aggiornamenti di Windows.'),
      'salute.driver': siNo('Su Windows, nella proposta ci sono anche i driver più nuovi, da Windows Update o dal sito NVIDIA.'),
      'salute.daTogliere': siNo('Su Windows, nella proposta ci sono anche i programmi mai aperti che arrivano con la pubblicità.'),
      'salute.bios': siNo('Su Windows, Filo propone a parte un BIOS più nuovo. Non lo aggiorna mai senza quel sì.'),
      'salute.ogniGiorni': numero('Ogni quanti giorni Filo riguarda il computer, mentre non lo usi. Guardare è gratis.', limiti(global.SN_SALUTE.LIMITI.ogniGiorni)),
      'salute.spazio': siNo('A computer fermo e in corrente Filo legge il disco, cerca copie e cose dimenticate, e dice se lo spazio cala.'),
      'salute.aggiornamenti': siNo('Filo dice se un aggiornamento di Windows non riesce da più di una settimana.'),
      'salute.programmi': siNo('Filo dice se un programma nuovo parte da solo, o se uno tolto o spento è tornato.'),
      'salute.password': siNo('Filo dice se un file, dal nome, contiene password e sta dove lo legge chiunque. Il file non lo apre.'),
      ...protette(SPESA, {
        'salute.ricerca': 'Un modello guarda le cartelle grosse dei programmi che nessuna regola spiega, e ogni chiamata si paga.',
        'salute.spesaMax': 'Quanto può spendere al mese la ricerca sulle cartelle che non si spiegano.',
      }),
    } },
    { nome: 'Riavvio del computer', voci: {
      'riavvioPc.acceso': siNo('Il riavvio che un aggiornamento di Windows aspetta: Filo lo fa a PC fermo e senza programmi aperti.'),
      'riavvioPc.minuti': numero('Da quanti minuti il PC è fermo quando Filo lo riavvia.', limiti(global.SN_RIAVVIO_PC.LIMITI.minuti), 5),
      'riavvioPc.soloAvviso': siNo('Filo dice nella home che il riavvio aspetta, e non lo fa mai da solo.'),
    } },
    { nome: 'Schede e barre', voci: {
      'tabPreview.enabled': siNo('Passando il mouse su una scheda compare una carta con la sua immagine.'),
      'tabPreview.size': scelta('Quanto è grande la carta di una scheda.', ['piccola', 'media', 'grande']),
      'tabPreview.ritardoMs': numero('Millisecondi col mouse fermo prima che la carta compaia.', limiti(C.ANTEPRIMA_SCHEDE_LIMITI.ritardoMs), MS),
      scriviNellaFila: scelta('Quando si scrive nello spazio vuoto a destra del «+»: Invio apre una scheda nuova.', C.SCRIVI_FILA_MODI),
      'scriviOvunque.acceso': siNo('Chi scrive fuori da una casella vede comparire in basso la barra per chiedere a Filo.'),
      'scriviOvunque.siti': siti('Siti dove la barra per chiedere a Filo non compare scrivendo.'),
      'scriviOvunque.pausaMs': numero('Millisecondi senza scrivere dopo cui la barra può comparire su un sito che usa i tasti.', limiti(global.SN_SCRIVI_OVUNQUE.LIMITI.pausaMs), 100),
      'ctrlTab.modo': scelta('Dove porta il tasto che passa da una scheda all\'altra.', C.CTRL_TAB_MODI),
      'ctrlTab.elencoMs': numero('Millisecondi col tasto premuto prima che compaia l\'elenco delle schede.', limiti(C.CTRL_TAB_LIMITI.elencoMs), MS),
      ...protette(PERMESSO, {
        'schedeAperte.leggere': 'Dalla chat Filo può leggere le schede aperte e guidarle, la posta di Gmail compresa.',
        'posta.sottofondo': 'Filo legge da solo le mail nuove di Gmail, ne tiene un riassunto e avvisa nella home.',
      }),
      'posta.parallelo': numero('Quante mail Filo legge insieme in sottofondo.', limiti(C.POSTA_LIMITI.parallelo)),
      'autoArchive.enabled': siNo('Filo mette in ordine da sé le schede lasciate aperte.'),
      'autoArchive.onIdle': siNo('Il riordino parte quando il computer resta fermo.'),
      'autoArchive.idleHours': numero('Ore senza usare Filo prima che il riordino parta.', { min: 1, max: 168 }),
      'autoArchive.onClose': siNo('Il riordino parte alla riapertura di Filo.'),
      'riassuntoSchede.enabled': siNo('Filo tiene un riassunto delle schede che si chiudono.'),
      'barraLaterale.spinta': siNo('Spingendo il mouse sul bordo sinistro si apre la barra laterale.'),
      'barraLaterale.attesaMs': numero('Millisecondi sul bordo prima che la barra si apra.', limiti(C.BARRA_LATERALE_LIMITI.attesaMs), MS),
      'barraLaterale.uscitaMs': numero('Millisecondi dopo che il mouse esce prima che la barra si chiuda.', limiti(C.BARRA_LATERALE_LIMITI.uscitaMs), MS),
      'barraLaterale.striscia': siNo('Vicino al bordo sinistro, o quando Filo ha risposto, esce un pezzo di carta: un clic apre la barra.'),
      'barraLaterale.cartellino': siNo('Un cartellino mostra dove sta la barra la prima volta che apri un sito. Riacceso, riparte.'),
      'barraLaterale.sporge': numero('Pixel di carta che escono dal bordo sinistro quando il mouse è vicino.', limiti(C.BARRA_LATERALE_LIMITI.sporge)),
      'barraLaterale.da': numero('Quanto vicino al bordo sinistro deve arrivare il mouse perché la carta esca, in percento della larghezza.', limiti(C.BARRA_LATERALE_LIMITI.da), 1),
      'barraLaterale.schede': siNo('A schermo intero le schede compaiono dal bordo alto.'),
      'barraLaterale.bloccata': siNo('La barra resta aperta accanto alla pagina.'),
      'pannelloDestro.spinta': siNo('Spingendo il mouse sul bordo destro si apre il pannello degli strumenti.'),
      'pannelloDestro.attesaMs': numero('Millisecondi sul bordo prima che il pannello si apra.', limiti(C.BARRA_LATERALE_LIMITI.attesaMs), MS),
      'pannelloDestro.uscitaMs': numero('Millisecondi dopo che il mouse esce prima che il pannello si chiuda.', limiti(C.BARRA_LATERALE_LIMITI.uscitaMs), MS),
      'pannelloDestro.striscia': siNo('Vicino al bordo destro esce un pezzo di carta: un clic, o il mouse fermo lì, apre il pannello.'),
      'pannelloDestro.cartellino': siNo('Un cartellino mostra dove sta il pannello, finché non lo apri una volta. Riacceso, riparte.'),
      'pannelloDestro.sporge': numero('Pixel di carta che escono dal bordo quando il mouse è vicino.', limiti(C.PANNELLO_DESTRO_LIMITI.sporge)),
      'pannelloDestro.da': numero('A che punto della larghezza deve arrivare il mouse perché la carta esca, in percento.', limiti(C.PANNELLO_DESTRO_LIMITI.da), 5),
      'pannelloDestro.bloccato': siNo('Il pannello resta aperto accanto alla pagina. La barra delle foto ha il suo lucchetto, a parte.'),
      'avvisoSchermoPieno.durataMs': numero('Millisecondi in cui resta l\'avviso che un sito è a schermo intero.', limiti(C.AVVISO_SCHERMO_PIENO_LIMITI.durataMs), 500),
      'zoomPagina.riquadroMs': numero('Millisecondi in cui resta in vista la percentuale dello zoom.', limiti(C.ZOOM_PAGINA_LIMITI.riquadroMs), 500),
      ...protette(USCITA, {
        'schedePagine.giudizio': 'Un modello riconosce le schede pubblicitarie che un sito apre a un clic.',
      }),
    } },
    { nome: 'Tasto destro e tastiera', voci: {
      'menuIcone.icona': numero('Grandezza in pixel delle icone del tasto destro.', limiti(C.MENU_ICONE_LIMITI.icona)),
      'menuIcone.colonne': numero('Quante icone stanno in una riga del tasto destro.', limiti(C.MENU_ICONE_LIMITI.colonne)),
      'menuIcone.nome': scelta('Quando si vede la riga col nome dell\'icona.', C.MENU_ICONE_NOME),
      'menuIcone.chiusura': scelta('Se dopo il clic il tasto destro si chiude subito o mostra prima la conferma.', C.MENU_ICONE_CHIUSURA),
      'menuIcone.ordineUso': siNo('Le icone del tasto destro usate di più si avvicinano al puntatore.'),
      'menuIcone.anteprima': siNo('Passando su un\'icona del tasto destro la pagina mostra cosa farebbe.'),
      'menuIcone.anteprimaMs': numero('Millisecondi su un\'icona del tasto destro prima dell\'anteprima.', limiti(C.MENU_ICONE_LIMITI.anteprimaMs), MS),
      'menuNelloStrato.righeSelezione': numero('Quante righe separano il tasto destro dal testo selezionato.', limiti(C.RIGHE_SELEZIONE_LIMITI)),
      'menuDelSito.siti': siti('Siti dove il tasto destro apre il menu del sito e non quello di Filo.'),
      'tastieraSchermo.disposizione': scelta('In che ordine sono i tasti della tastiera su schermo.', TASTIERA.DISPOSIZIONI),
      'tastieraSchermo.tasto': numero('Grandezza in pixel dei tasti della tastiera su schermo.', fra(TASTIERA.TASTO)),
      'tastieraSchermo.opacita': numero('Quanto copre la tastiera su schermo, in percento.', fra(TASTIERA.OPACITA), 5),
      'doppioTocco.sogliaMs': numero('Millisecondi entro cui due tocchi della stessa lettera contano come uno doppio.', limiti(global.SN_DOPPIO_TOCCO.SOGLIA_LIMITI), MS),
      'doppioCtrl.acceso': siNo('Due tocchi di Ctrl mostrano le lettere delle azioni di Filo.'),
      'doppioCtrl.sogliaMs': numero('Millisecondi entro cui due tocchi di Ctrl contano come uno doppio.', limiti(global.SN_DOPPIO_CTRL.SOGLIA_LIMITI), MS),
      ...seguito('È una lista di abbinamenti: serve un controllo suo.', {
        'doppioTocco.lettere': 'Cosa apre ogni lettera toccata due volte nella home.',
        'doppioCtrl.lettere': 'Quale azione ha ogni lettera del doppio Ctrl.',
        scorciatoie: { nome: 'scorciatoie delle azioni di Filo', spiega: 'I tasti di ogni azione di Filo.' },
        combinazioni: { nome: 'combinazioni di tasti delle icone del tasto destro', spiega: 'I tasti che usano un\'icona del tasto destro sull\'elemento sotto il puntatore.' },
      }),
    } },
    { nome: 'Avvisi e suoni', voci: {
      'notifications.durationSec': numero('Secondi in cui resta un avviso. Con 0 resta finché non lo chiudi.', { min: 0, max: 120 }),
      'notifications.breviSec': numero('Secondi in cui resta una conferma breve. Vuoto: in proporzione agli avvisi.', { min: 0, max: 120 }, 0.5, { vuoto: true }),
      'notifications.pulsanteSec': numero('Secondi in cui resta un avviso con un pulsante. Vuoto: in proporzione agli avvisi.', { min: 0, max: 120 }, 0.5, { vuoto: true }),
      'notifications.soundEnabled': siNo('Un avviso fa anche un suono.'),
      'notifications.sound': scelta('Quale suono fa un avviso.', TONI),
      'notifications.soundVolume': numero('Quanto è forte il suono degli avvisi, in percento.', { min: 0, max: 100 }, 5),
      'avvisiCentro.batteria': siNo('La carica compare al centro dello schermo quando scende, e quando si attacca o si stacca la spina.'),
      'avvisiCentro.dispositivi': siNo('Un dispositivo Bluetooth che si collega, si stacca o si sta scaricando compare al centro dello schermo.'),
      'avvisiCentro.rete': siNo('La rete che cade, torna o cambia compare al centro dello schermo.'),
      'avvisiCentro.download': siNo('Un download lungo che finisce con Filo dietro compare al centro dello schermo.'),
      'avvisiCentro.avvisoWindows': siNo('Al 10% di carica avvisa anche Windows, con un riquadro da chiudere.'),
      'avvisiCentro.suono': siNo('La carica che arriva al 10 e al 6% fa anche un suono, come la spina staccata sotto il 10%.'),
      'avvisiCentro.suonoVolume': numero('Quanto è forte il suono della carica bassa, in percento.', limiti(CENTRO.suonoVolume), 10),
      'avvisiCentro.ogniUno': numero('Da quale carica in giù l\'avviso esce a ogni punto. Con 0 mai.', limiti(CENTRO.ogniUno)),
      'avvisiCentro.opacita': numero('Quanto sono pieni gli avvisi al centro, in percento di quelli di serie.', limiti(CENTRO.opacita), 5),
      'avvisiCentro.comparsaMs': numero('Millisecondi in cui un avviso al centro compare.', limiti(CENTRO.comparsaMs), 50),
      'avvisiCentro.restaMs': numero('Millisecondi in cui resta un avviso al centro senza testo.', limiti(CENTRO.restaMs), 100),
      'avvisiCentro.restaTestoMs': numero('Millisecondi in cui resta un avviso al centro con un testo.', limiti(CENTRO.restaTestoMs), 100),
      'avvisiCentro.svanisceMs': numero('Millisecondi in cui un avviso al centro svanisce.', limiti(CENTRO.svanisceMs), 100),
      'avvisiCentro.altezza': numero('A che altezza compare un avviso al centro, in percento dello schermo dall\'alto.', limiti(CENTRO.altezza)),
      'avvisiCentro.grandezza': numero('Quanto è grande un avviso al centro, in percento.', limiti(CENTRO.grandezza), 5),
      ...seguito('È una lista di numeri: serve un controllo suo.', {
        'avvisiCentro.soglie': { nome: 'cariche a cui avvisa la batteria', spiega: 'A quali cariche la batteria del computer compare al centro dello schermo.' },
      }),
      ...fuori(PERSONALE, {
        avvisiCentroZittiti: { nome: 'dispositivi che non avvisano', spiega: 'I dispositivi Bluetooth zittiti negli avvisi al centro dello schermo.' },
      }),
      timerRingtone: scelta('Quale suono fanno timer e sveglie.', TONI),
      timerRingtoneVolume: numero('Quanto è forte la suoneria di timer e sveglie, in percento.', { min: 0, max: 100 }, 5),
      'suoneriaDurata.minuti': numero('Per quanti minuti suonano un timer o una sveglia.', limiti(SUONERIA.minuti)),
      'suoneriaDurata.bipMinuti': numero('Per quanti minuti, dopo la suoneria, resta un bip ogni tanto.', limiti(SUONERIA.bipMinuti)),
      'costoModelli.soglia': numero('Da quante volte il costo del modello predefinito Filo avvisa. Con 0 non avvisa.', { min: 0, max: 1000 }),
    } },
    { nome: 'Voce e dettatura', voci: {
      'tts.rate': numero('Quanto va veloce la lettura ad alta voce.', { min: 0.5, max: 2 }, 0.1),
      'tts.pitch': numero('Quanto è acuta la lettura ad alta voce.', { min: 0, max: 2 }, 0.1),
      'tts.modelVoice': { spiega: 'La voce naturale che legge. Vuoto: la sceglie Filo.', tipo: 'voce' },
      'dictation.autoSend': siNo('Quello che si detta in una chat parte da solo.'),
      'dictation.silenceSec': numero('Secondi di silenzio dopo cui il microfono si chiude.', limiti(C.DICTATION_LIMITS.silenceSec), 0.5),
      'dictation.cancelSec': numero('Secondi per fermare un messaggio dettato prima che parta.', limiti(C.DICTATION_LIMITS.cancelSec), 0.5),
      'dictation.ripulisci': siNo('Filo toglie ripetizioni ed esitazioni da quello che si detta.'),
      'dictation.lungoSec': numero('Secondi di silenzio dopo cui «Detta» si chiude.', limiti(C.DICTATION_LIMITS.lungoSec), 10),
      'dictation.suonoFine': siNo('Un suono quando Filo smette di ascoltare da solo.'),
      ...fuori(PERSONALE, { 'tts.voice': 'La voce del computer usata quando quella naturale manca.' }),
    } },
    { nome: 'Lettore audio', voci: {
      'lettoreAudio.attivo': siNo('Un audio aperto in Filo va nel lettore con l\'onda del suono e il testo.'),
      'lettoreAudio.partenza': scelta('Quali audio partono da soli appena aperti.', ['musica', 'sempre', 'mai']),
      'lettoreAudio.coda': siNo('Finito un brano parte il prossimo della cartella.'),
      'lettoreAudio.pausaConAltri': siNo('La musica si ferma quando in Filo parte un altro suono.'),
      ...protette(USCITA, { 'lettoreAudio.trascriviDaSolo': 'Il parlato di un audio aperto va a un modello senza chiedere.' }),
      ...fuori(PERSONALE, { 'lettoreAudio.spente': 'Le proposte del lettore audio che una persona non vuole più.' }),
    } },
    { nome: 'Correttore', voci: {
      'featureFlags.spellcheck': siNo('Filo segna gli errori mentre si scrive.'),
      'featureFlags.spellcheckContext': siNo('Filo suggerisce frasi migliori mentre si scrive.'),
      'correttore.modelloErrori': siNo('Gli errori li ricontrolla anche un modello.'),
      'correttore.ripetizioni': siNo('Filo segna una parola ripetuta troppo vicino.'),
      'correttore.pausaRapidoMs': numero('Millisecondi di pausa prima di cercare gli errori.', { min: C.CORRETTORE_TEMPI.pausaRapidoMs.min, max: C.CORRETTORE_TEMPI.pausaRapidoMs.max }, MS),
      'correttore.ogniRapidoMs': numero('Ogni quanti millisecondi Filo cerca gli errori se non ci si ferma mai.', { min: C.CORRETTORE_TEMPI.ogniRapidoMs.min, max: C.CORRETTORE_TEMPI.ogniRapidoMs.max }, 500),
      'correttore.pausaRagionatoMs': numero('Millisecondi di pausa prima di cercare i suggerimenti.', { min: C.CORRETTORE_TEMPI.pausaRagionatoMs.min, max: C.CORRETTORE_TEMPI.pausaRagionatoMs.max }, 500),
      'correttore.automatica': siNo('Gli errori sicuri si correggono da soli a fine parola.'),
      'correttore.accettiPerImparare': numero('Dopo quante volte una correzione scelta diventa automatica.', { min: C.CORRETTORE_SOGLIE.accettiPerImparare.min, max: C.CORRETTORE_SOGLIE.accettiPerImparare.max }),
      'correttore.annulliPerImparare': numero('Dopo quante volte una correzione annullata non torna più.', { min: C.CORRETTORE_SOGLIE.annulliPerImparare.min, max: C.CORRETTORE_SOGLIE.annulliPerImparare.max }),
      'correttore.riscrittePerImparare': numero('Dopo quante volte una parola riscritta uguale non è più segnata.', { min: C.CORRETTORE_SOGLIE.riscrittePerImparare.min, max: C.CORRETTORE_SOGLIE.riscrittePerImparare.max }),
      'correttore.segnaposti': siNo('Filo propone cosa mettere al posto di «xxx» o «data».'),
      'correttore.segnapostiWeb': siNo('Per riempire un segnaposto Filo cerca anche sul web.'),
    } },
    { nome: 'Nelle pagine', voci: {
      'featureFlags.help': siNo('L\'Aiuto risponde alle domande sulla pagina aperta.'),
      'aiutoCommenti.enabled': siNo('L\'Aiuto legge anche i commenti della pagina.'),
      'commentiTutti.modo': scelta('Come Filo legge tutti i commenti di una pagina quando glieli chiedi.', Object.values(C.COMMENTI_TUTTI)),
      'creaImmagini.enabled': siNo('Filo può creare immagini in chat.'),
      'spiegaAnticipata.enabled': siNo('Filo prepara la spiegazione appena si seleziona un testo.'),
      'precarico.visibili': siNo('Filo prepara i link in vista, così si aprono subito.'),
      'lettoreVideo.attivo': siNo('I video del computer e i link a un file video si aprono nel lettore di Filo.'),
      'lettoreVideo.riprendi': siNo('Un video riaperto riparte da dove si era rimasti.'),
      'lettoreVideo.figurine': siNo('Filo prepara prima le figurine della barra del video.'),
      'lettoreVideo.proposte.ripeti': siNo('Nei video Filo propone di ripetere il pezzo su cui si torna.'),
      'lettoreVideo.proposte.salvaPezzo': siNo('Nei video Filo propone di salvare il pezzo segnato.'),
      'lettoreVideo.proposte.tieniCopia': siNo('Nei video lunghi aperti da un link Filo propone di tenerne una copia.'),
      'precarico.paginaPronta': scelta('Quando Filo apre già, di nascosto, la pagina del link sotto il mouse.', ['spina', 'sempre', 'mai']),
      'traduzionePagina.nascoste': scelta('Quando si traducono le parti chiuse di una pagina.', Object.values(C.NASCOSTE_TRADUZIONE)),
      'descriviImmagini.enabled': siNo('Filo descrive gli screenshot e le immagini copiate.'),
      'rifiutoModello.enabled': siNo('Sotto un rifiuto una riga dice di chi è il limite e offre «Segnala».'),
      'foto.proponiLimite': siNo('Sotto una foto aperta Filo propone di ridurla al limite di peso del sito.'),
      'foto.proponiRaddrizza': siNo('Sotto una foto che pende Filo propone di raddrizzarla.'),
      'foto.proponiBordi': siNo('Sotto una foto con una cornice di un colore solo Filo propone di tagliarla.'),
      'foto.proponiSchiarisci': siNo('Sotto una foto scura Filo propone di schiarirla.'),
      ...protette(USCITA, {
        'foto.proponiDati': 'Filo cerca i dati personali nelle foto e propone di coprirli; alcune foto le legge un modello.',
      }),
      'testoDeiCampi.attivo': siNo('Il testo scritto in un sito torna se la pagina si ricarica o si chiude.'),
      'testoDeiCampi.giorni': scelta('Per quanti giorni Filo tiene quel testo.', global.SN_TESTO_CAMPI.GIORNI),
      'propostaEmail.attiva': siNo('Nel campo email di un sito Filo propone quella dell\'account.'),
      ...protette(SEGRETI, {
        'compilazione.password': 'Nei campi di accesso dei siti Filo propone le password salvate.',
        'compilazione.indirizzi': 'Nei moduli dei siti Filo propone gli indirizzi salvati.',
        'compilazione.carte': 'Nei pagamenti dei siti Filo propone le carte salvate.',
        'compilazione.salva': 'Dopo un accesso, un indirizzo o un pagamento Filo chiede se salvare i dati nuovi.',
        'compilazione.porta': 'Finché non hai password salvate, nei campi di accesso Filo propone di portarle dal browser che usavi.',
      }),
      'osserva.attesaMs': numero('Millisecondi che Filo aspetta dopo l\'ultimo messaggio di una scheda osservata.', limiti(C.OSSERVA_LIMITI.attesaMs), 100),
      'osserva.turniOra': numero('Quante volte in un\'ora Filo risponde a una scheda osservata.', limiti(C.OSSERVA_LIMITI.turniOra)),
      'ricercaFilo.pausaMs': numero('Millisecondi di pausa prima che la ricerca nella chat porti al risultato.', limiti(C.RICERCA_FILO_LIMITI.pausaMs), 100),
      'scaricamenti.riprendiDaSoli': siNo('Un download interrotto riparte da solo, dal punto in cui era se il sito lo permette.'),
      'fogli.inFilo': siNo('I fogli di calcolo e i CSV si aprono in Filo come tabella.'),
      'documenti.apriQui': siNo('I documenti Word e LibreOffice si aprono in Filo, non nel loro programma.'),
      'documenti.apriScaricati': siNo('Un documento Word o LibreOffice appena scaricato si apre da solo in Filo.'),
      ...protette(SEGRETI, { 'documenti.ricordaDati': 'Filo ricorda i dati scritti nei moduli Word e li propone nei prossimi.' }),
      ...fuori(PERSONALE, { 'documenti.proposteNo': 'Le proposte rifiutate nei documenti Word e LibreOffice.' }),
      blocklist: siti('Siti dove Filo non fa niente.'),
    } },
    { nome: 'File di testo e di codice', voci: {
      ...protette(USCITA, { 'lettore.spiega': 'Quando un modello legge l\'inizio di un file aperto e dice cos\'è.' }),
      ...protette(SEGRETI, { 'lettore.password': 'Nei file aperti le password e le chiavi sono coperte da puntini.' }),
      'lettore.aggiusta': siNo('Se una modifica rompe un file, Filo propone come aggiustarlo.'),
      'lettore.spazio': siNo('Filo propone di togliere lo spazio in fondo a un valore incollato.'),
      'lettore.segui': siNo('Un log aperto resta sull\'ultima riga mentre cresce.'),
      'lettore.markdown': siNo('I Markdown si aprono come pagina.'),
      'lettore.tabella': siNo('I CSV aperti dall\'Editor si vedono come tabella.'),
      'lettore.voci': siNo('I JSON si aprono a voci.'),
      'lettore.log': siNo('I log si aprono dal fondo, in sola lettura.'),
    } },
    { nome: 'App File', voci: {
      'appFile.attiva': siNo('L\'app File della home mostra le cartelle del computer; spenta, le apre il suo programma.'),
      'appFile.cercaScrivendo': siNo('Nell\'app File le parole scritte nella barra cercano anche i file del computer.'),
      'appFile.miniature': siNo('Nell\'app File una cartella piena di foto o video si apre con le miniature.'),
      'appFile.nomi': siNo('L\'app File propone un nome ai file che si chiamano come «scan_00231».'),
      'appFile.clicAllarga': siNo('Nella colonna dell\'app File un clic su un file la allarga a tutta scheda.'),
    } },
    { nome: 'Archivi', voci: {
      'archivi.inFilo': siNo('Un archivio .zip, .7z o .rar si apre in Filo invece che col suo programma.'),
      'archivi.leggiDentro': siNo('Filo legge sul computer i documenti dentro un archivio aperto, per cercarci e rispondere.'),
    } },
    { nome: 'Aggiornamenti', voci: {
      'aggiornamenti.installa': scelta('Quando si installa una versione nuova.', ['avvio', 'chiusura']),
      'aggiornamenti.ogniOre': scelta('Ogni quante ore Filo cerca una versione nuova.', C.AGGIORNAMENTI_ORE),
      'aggiornamenti.fermoMinuti': scelta('Da quanti minuti il computer dev\'essere fermo prima che Filo si aggiorni e si riapra da sé.', C.AGGIORNAMENTI_FERMO_MINUTI),
      'aggiornamenti.canale': scelta('Quali versioni nuove prende Filo.', ['veloce', 'stabile']),
      ...protette(DIFESA, { 'aggiornamenti.automatici': 'Filo installa da sé le versioni nuove.' }),
    } },
    { nome: 'Permessi e autonomia', voci: {
      ...protette('Decide quanto Filo fa da solo.', {
        'autonomia.livello': { nome: 'livello di autonomia', spiega: 'Quanto Filo fa senza chiedere.' },
        'consiglioAutonomia.attivo': 'Filo propone un livello diverso a chi conferma tutto.',
        agentStyle: 'Istruzioni scritte dalla persona per la chat.',
      }),
      ...protette(PERMESSO, {
        'terminal.enabled': 'Filo può usare il terminale.',
        'terminal.shell': 'Quale terminale usa Filo.',
        'altreApp.enabled': 'Filo può usare gli altri programmi del computer.',
        'altreApp.applicazioni': { nome: 'cosa può fare Filo in ogni programma', spiega: 'Il permesso dato a ogni programma del computer.' },
        'documenti.cartelle': 'Le cartelle dove Filo cerca i documenti.',
        'nomiSensati.scaricamenti': 'Filo dà un nome leggibile ai file scaricati.',
        'editorCodice.predefinito': 'I file di codice del computer si aprono con Filo.',
        'editorCodice.md': 'Anche i Markdown del computer si aprono con Filo.',
        'editorCodice.json': 'Anche i JSON del computer si aprono con Filo.',
        'editorCodice.csv': 'Anche i CSV del computer si aprono con Filo.',
        'editorCodice.log': 'Anche i log del computer si aprono con Filo.',
        'editorCodice.txt': 'Anche i file di testo del computer si aprono con Filo.',
        'strumentiSviluppo.enabled': 'Sui siti si aprono gli strumenti per sviluppatori.',
        letturaPagineAccessi: 'Se le pagine che Filo apre da sé hanno gli accessi della persona.',
      }),
      ...protette(USCITA, {
        'schermo.guarda': 'Filo può guardare lo schermo.',
        'schermo.fotoAllAssistente': 'La chat riceve una foto delle pagine di Filo.',
        'propostaEmail.incognito': 'L\'email dell\'account è proposta anche in incognito.',
        'pagineAlModello.enabled': 'La chat riceve i titoli delle pagine visitate.',
        'corsiaVeloce.bozza': 'Il messaggio che si scrive nella home va a un modello a ogni pausa, prima dell\'invio.',
        'ricordi.soglia': 'Quanto Filo deve essere sicuro per dare alla chat una vecchia conversazione.',
        'ricordi.massimo': 'Quante vecchie conversazioni entrano da sole in un messaggio.',
        'contatori.attivi': 'Filo manda contatori anonimi di quali funzioni si usano.',
        'feedbackRilettura.enabled': 'Una segnalazione si rilegge prima di partire.',
      }),
    } },
    { nome: 'Sicurezza', voci: protette(DIFESA, {
      'security.protectIpLeak': 'I siti non vedono l\'indirizzo del computer nella rete di casa.',
      'security.blockPopups': 'Le finestre che un sito apre da solo restano chiuse.',
      'security.cronologiaAppunti': 'Filo tiene la cronologia di ciò che si copia.',
      appuntiDa: 'Da dove si riempie la cronologia degli appunti: tutti i programmi o solo Filo.',
      'security.popupConsentiti': 'I siti che possono aprire finestre.',
      'security.riquadriNascosti': 'I riquadri che una persona ha nascosto nei siti.',
      'security.safeBrowse.enabled': 'Filo avvisa prima di aprire un sito pericoloso.',
      'security.safeBrowse.safeBrowsingKey': 'La chiave del servizio che conosce i siti pericolosi.',
      'security.safeBrowse.networkSignals': 'Filo controlla età e certificato di un sito.',
      'security.safeBrowse.llmJudge': 'Un modello giudica i siti sospetti.',
      'security.safeBrowse.sandbox': 'Un link sospetto si apre in una finestra isolata.',
      'security.safeBrowse.trustedSites': 'I siti su cui Filo non avvisa.',
      'security.cookies.mode': 'Quali cookie Filo tiene e quali butta.',
      'security.cookies.trustedSites': 'I siti che restano con l\'accesso fatto.',
      'security.cookies.bannerSites': 'I siti dove il banner dei cookie resta in vista.',
      'security.cookies.loggedSites': 'I siti dove è stato fatto l\'accesso.',
      'security.cookies.embedSites': 'I contenuti incorporati che possono usare i cookie.',
      'security.cookies.bozza': { nome: 'testo a metà dei siti fidati', spiega: INTERNA },
      'security.cookies.dimenticaDopoMin': 'Dopo quanti minuti Filo dimentica un sito lasciato.',
      'security.fingerprint.mode': 'Quanto Filo confonde chi prova a riconoscere il computer.',
      'security.adblock.enabled': 'Filo blocca pubblicità e tracker.',
      'security.adblock.eccezioni': 'I siti dove la pubblicità passa.',
      'security.adSkip.enabled': 'Filo salta le pubblicità dei video.',
      'security.youtubeAds.enabled': 'Filo blocca le pubblicità di YouTube.',
      'security.siteBlock.enabled': 'Filo non apre i siti bloccati.',
      'security.siteBlock.useAdblockLists': 'Filo blocca anche i siti delle liste pubbliche.',
      'security.siteBlock.blacklist': 'I siti bloccati a mano.',
      'security.siteBlock.righeScartate': { nome: 'righe scartate dei siti bloccati', spiega: INTERNA },
      'security.siteBlock.categorie': 'I tipi di sito bloccati.',
      'security.siteBlock.categorieSpente': 'I tipi di sito bloccati e poi spenti.',
      'security.siteBlock.categorieElenchi': { nome: 'riconoscimento dei tipi di sito', spiega: INTERNA },
      'security.siteBlock.categoriePagine': 'Filo riconosce le pagine dei tipi bloccati anche in altri siti.',
      'security.downloads.confirmExecutables': 'Filo chiede prima di scaricare un programma.',
      'security.downloads.trustedSites': 'I siti da cui un programma si scarica senza chiedere.',
      'security.downloads.righeScartate': { nome: 'righe scartate dei siti fidati per i programmi', spiega: INTERNA },
      'security.pagineDelicate.siti': 'I siti dove Filo chiede sempre prima di agire.',
      'security.pagineDelicate.righeScartate': { nome: 'righe scartate dei siti delicati', spiega: INTERNA },
      'security.pagineDelicate.nonDelicati': 'I siti che la persona ha tolto dai delicati.',
      'security.privacy.livello': 'Quando Filo manda una pagina a un modello senza chiedere.',
      'security.privacy.incognito': 'La stessa scelta, nelle finestre in incognito.',
      'security.privacy.chiedi': 'Gli argomenti su cui Filo chiede prima di mandare la pagina.',
      'security.privacy.sitiAnticipo': 'I siti dove Filo prepara le cose in anticipo.',
      'security.privacy.righeScartate': { nome: 'righe scartate dei siti in anticipo', spiega: INTERNA },
      'security.riquadriRotti.modello': 'Un modello riconosce i contenuti incorporati che non funzionano.',
      'security.autoFeedback': 'Filo segnala da sé i problemi di sicurezza che trova.',
      'proxy.datacenter': 'L\'indirizzo del proxy economico.',
      'proxy.residential': 'L\'indirizzo del proxy residenziale.',
      'proxy.bypass': 'I siti che non passano dal proxy.',
      'proxy.defaultCountry': 'Da quale paese parte il proxy.',
      'proxy.lastCountry': { nome: 'ultimo paese del proxy', spiega: INTERNA },
    }) },
    { nome: 'Modelli e spesa', voci: {
      ...protette(SPESA, {
        monthlyLimitEur: 'Quanto si può spendere in un mese con la propria chiave.',
        'acquistiPagina.tettoPerAcquisto': 'Quanto può costare al massimo un acquisto fatto da Filo.',
        'acquistiPagina.venditori': 'I siti dove la persona ha già comprato con Filo.',
        apiKeys: { nome: 'chiavi dei servizi', spiega: 'Le chiavi personali dei servizi.' },
        'apiKeys.openrouter': 'La chiave personale dei modelli.',
        'apiKeys.tavily': 'La chiave personale della ricerca sul web.',
        'creaImmagini.quattroProposte': 'Uno sfondo da creare arriva in quattro proposte: costa quattro volte tanto.',
        ownKeyAllProviders: 'Con la chiave propria valgono anche i fornitori che Filo esclude.',
      }),
      ...fuori(MODELLI, {
        useDefaultModels: 'Filo usa i modelli scelti in Modelli predefiniti.',
        openWeightsOnly: 'Filo usa solo modelli a pesi aperti.',
        provider: 'Il servizio da cui arrivano i modelli.',
        ordineHost: 'Quale fornitore di un modello viene prima.',
        models: { nome: 'modello di ogni funzione', spiega: 'Quale modello usa ogni funzione.' },
        modelliScelti: { nome: 'modelli scelti dalla persona', spiega: 'I modelli che una persona ha scelto al posto dei predefiniti.' },
        modelRegistry: { nome: 'registro dei modelli', spiega: 'I soprannomi dei modelli.' },
        contestoFilo: { nome: 'memoria della chat', spiega: 'Quanto la chat tiene davanti di quello che si è detto.' },
        lunghezzaRisposte: { nome: 'lunghezza delle risposte', spiega: 'Quanto può essere lunga una risposta.' },
        'corsiaVeloce.soglia': 'Quanto Filo deve essere sicuro per agire senza passare dal modello grande.',
      }),
      ...fuori(CONTI, {
        pricing: { nome: 'prezzi dei modelli', spiega: 'Quanto costa ogni modello.' },
        usdToEur: { nome: 'cambio fra dollaro ed euro', spiega: 'Quanti euro vale un dollaro.' },
        defaultModelTests: { nome: 'prove dei modelli', spiega: 'Le prove fatte sui modelli predefiniti.' },
      }),
    } },
  ];

  const VOCI = {};
  for (const g of GRUPPI) for (const [k, v] of Object.entries(g.voci)) VOCI[k] = Object.freeze({ ...v, percorso: k, gruppo: g.nome });
  Object.freeze(VOCI);

  const proprio = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // La voce di un percorso, anche quando l'elenco nomina solo il ramo che lo contiene («models» per «models.chat»).
  function voce(percorso) {
    let k = String(percorso || '');
    while (k) {
      if (proprio(VOCI, k)) return VOCI[k];
      const punto = k.lastIndexOf('.');
      if (punto < 0) return null;
      k = k.slice(0, punto);
    }
    return null;
  }

  function nome(percorso) {
    const v = voce(percorso);
    if (v && v.nome) return v.nome;
    const c = global.SN_CAMBI && global.SN_CAMBI.voce(percorso);
    return (c && c.nome) || String(percorso || '');
  }

  // Le voci di cui il canale può portare la partenza: né protette, né fuori, né lasciate a un seguito.
  function aperta(percorso) {
    const k = String(percorso || '');
    const v = proprio(VOCI, k) ? VOCI[k] : null;
    return !!v && !!v.tipo && !v.protetta && !v.fuori && !v.seguito;
  }
  const APERTE = Object.freeze(Object.keys(VOCI).filter(aperta));

  function partenzaDelCodice(percorso) {
    return String(percorso).split('.').reduce((o, k) => (o == null ? undefined : o[k]), C.DEFAULT_SETTINGS);
  }

  const no = (perche) => ({ ok: false, perche });
  const TETTO_SITI = 500;

  // Il valore arriva da fuori: si accetta com'è o si scarta, mai aggiustato (chi l'ha scritto deve saperlo).
  function valida(percorso, valore) {
    const v = voce(percorso);
    if (!v) return no('Filo non conosce questa impostazione.');
    if (v.protetta) return no(`${v.protetta} La partenza si cambia solo con una versione nuova di Filo.`);
    if (!aperta(percorso)) return no(v.fuori || v.seguito || 'Questa partenza non si cambia da qui.');
    if (v.tipo === 'si_no') return typeof valore === 'boolean' ? { ok: true, valore } : no('Può essere solo sì o no.');
    if (v.tipo === 'scelta') {
      return v.valori.includes(valore) ? { ok: true, valore } : no(`Può essere solo ${v.valori.map((x) => leggibile(percorso, x)).join(', ')}.`);
    }
    if (v.tipo === 'numero') {
      if (valore === null && v.vuoto) return { ok: true, valore: null };
      if (typeof valore !== 'number' || !Number.isFinite(valore)) return no('Serve un numero.');
      if (valore < v.min || valore > v.max) return no(`Va da ${scritto(v.min)} a ${scritto(v.max)}.`);
      if (Number.isInteger(v.passo) && !Number.isInteger(valore)) return no('Serve un numero intero.');
      return { ok: true, valore };
    }
    if (v.tipo === 'ora') {
      return typeof valore === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valore) ? { ok: true, valore } : no('Serve un\'ora, come 22:00.');
    }
    if (v.tipo === 'voce') {
      const T = global.SN_TTS_VOICES;
      return valore === '' || (typeof valore === 'string' && !!T && T.isKnownVoice(valore)) ? { ok: true, valore } : no('Filo non conosce questa voce.');
    }
    if (v.tipo === 'siti') {
      if (!Array.isArray(valore) || valore.some((x) => typeof x !== 'string')) return no('Serve un elenco di siti.');
      if (valore.length > TETTO_SITI) return no(`Sono ${valore.length} siti: il massimo è ${TETTO_SITI}.`);
      const N = global.SN_NOMI_SITO;
      // Un nome senza punto o con spazi la pulizia lo lascia com'è: non esclude nessun sito, quindi è un errore di battitura.
      const buoni = N && valore.every((x) => /^[^\s/:@]+\.[^\s/:@.]+$/.test(x) && x.length < 254) ? N.ripulisciElenco(valore) : null;
      return buoni && buoni.length === valore.length && buoni.every((x, i) => x === valore[i]) ? { ok: true, valore: buoni } : no('Uno dei siti non è scritto bene.');
    }
    return no('Questa partenza non si cambia da qui.');
  }

  const scritto = (n) => String(n).replace('.', ',');

  // Cosa vale quando non c'è scritto niente, dove «niente» direbbe il falso.
  const VUOTE = Object.freeze({
    themeTokens: 'quelli di serie', scorciatoie: 'quelle di serie', combinazioni: 'nessuna', bluetoothAccesiPer: 'come per gli altri dispositivi',
    'altreApp.applicazioni': 'chiede la prima volta', models: 'i modelli predefiniti',
    contestoFilo: 'come i predefiniti', lunghezzaRisposte: 'come i predefiniti',
    'riflessione.argomenti': 'tutti', avvisiCentroZittiti: 'nessuno', wifiEscluse: 'nessuna',
  });
  const vuoto = (x) => x == null || x === '' || (typeof x === 'object' && Object.values(x).every(vuoto));

  function leggibile(percorso, valore) {
    const v = voce(percorso);
    if (v && v.tipo === 'siti') return Array.isArray(valore) && valore.length ? valore.join(', ') : 'nessuno';
    if (percorso === 'autonomia.livello' && global.SN_AUTONOMIA) return global.SN_AUTONOMIA.infoLivello(valore).nome;
    const K = global.SN_CAMBI;
    const c = K && K.voce(percorso);
    if (c && (c.valore || c.valori)) return String(K.valore(percorso, valore));
    if (vuoto(valore)) return VUOTE[percorso] || 'niente';
    if (Array.isArray(valore)) return valore.map(c && c.leggibile ? c.leggibile : (x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
    if (typeof valore === 'object') return `${Object.keys(valore).length} voci`;
    return c ? String(K.valore(percorso, valore)) : scritto(valore);
  }

  global.SN_ELENCO_IMPOSTAZIONI = {
    GRUPPI: Object.freeze(GRUPPI.map((g) => Object.freeze({ nome: g.nome, voci: Object.freeze(Object.keys(g.voci)) }))),
    VOCI,
    APERTE,
    voce,
    nome,
    aperta,
    valida,
    leggibile,
    partenzaDelCodice,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

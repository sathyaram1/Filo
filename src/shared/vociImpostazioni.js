// Le voci delle pagine delle impostazioni, una fonte sola (#949): per ogni controllo il percorso che scrive.
// Da qui la pagina sa cosa salva e riallinea, e la chat sa leggere (LEGGI_IMPOSTAZIONI) e cambiare ogni voce.
// Regole: tests/unit/vociImpostazioni.test.mjs (ogni controllo della pagina ha la sua voce e la sua chiave).

(function (global) {
  'use strict';

  // `campi`: id del controllo → percorso nelle impostazioni. `gruppi`: le sezioni che la pagina costruisce
  // da codice, con il percorso jolly delle loro voci. `altrove`: le sezioni che la pagina costruisce da dati
  // tenuti fuori dalle impostazioni (vedi ALTROVE). `fuori`: i controlli che non scrivono un'impostazione,
  // col perché. `messaggi`: ogni altro canale che la pagina usa → lo strumento della chat che fa lo stesso,
  // o il perché non serve.
  const PAGINE = {
    preferences: {
      titolo: 'Preferenze',
      campi: {
        theme: 'theme',
        textScale: 'textScale',
        showHomeMessage: 'showHomeMessage',
        homeSisOra: 'homeSistema.ora',
        homeSisBatteria: 'homeSistema.batteria',
        homeSisRete: 'homeSistema.rete',
        homeSisBluetooth: 'homeSistema.bluetooth',
        homeSisVolume: 'homeSistema.volume',
        tabPreviewEnabled: 'tabPreview.enabled',
        tabPreviewSize: 'tabPreview.size',
        ctrlTabModo: 'ctrlTab.modo',
        lettoreAttivo: 'lettoreAudio.attivo',
        lettorePartenza: 'lettoreAudio.partenza',
        lettoreCoda: 'lettoreAudio.coda',
        lettorePausa: 'lettoreAudio.pausaConAltri',
        lettoreTrascrivi: 'lettoreAudio.trascriviDaSolo',
        lettoreProponiTrascrivi: 'lettoreAudio.spente',
        lettoreProponiRipeti: 'lettoreAudio.spente',
        autoArchiveEnabled: 'autoArchive.enabled',
        autoArchiveOnClose: 'autoArchive.onClose',
        autoArchiveIdleHours: 'autoArchive.idleHours',
        riassuntoSchede: 'riassuntoSchede.enabled',
        pagineAlModello: 'pagineAlModello.enabled',
        agentStylePreset: 'agentStyle',
        agentStyleText: 'agentStyle',
        ttsModelVoice: 'tts.modelVoice',
        ttsModelVoiceCustom: 'tts.modelVoice',
        ttsRate: 'tts.rate',
        ttsPitch: 'tts.pitch',
        ttsVoice: 'tts.voice',
        notifDuration: 'notifications.durationSec',
        notifSoundEnabled: 'notifications.soundEnabled',
        notifSound: 'notifications.sound',
        notifSoundVolume: 'notifications.soundVolume',
        centroBatteria: 'avvisiCentro.batteria',
        centroDispositivi: 'avvisiCentro.dispositivi',
        centroRete: 'avvisiCentro.rete',
        centroDownload: 'avvisiCentro.download',
        centroAvvisoWindows: 'avvisiCentro.avvisoWindows',
        centroSuono: 'avvisiCentro.suono',
        centroSuonoVolume: 'avvisiCentro.suonoVolume',
        centroSoglie: 'avvisiCentro.soglie',
        centroOgniUno: 'avvisiCentro.ogniUno',
        centroOpacita: 'avvisiCentro.opacita',
        centroComparsaMs: 'avvisiCentro.comparsaMs',
        centroRestaMs: 'avvisiCentro.restaMs',
        centroRestaTestoMs: 'avvisiCentro.restaTestoMs',
        centroSvanisceMs: 'avvisiCentro.svanisceMs',
        centroAltezza: 'avvisiCentro.altezza',
        centroGrandezza: 'avvisiCentro.grandezza',
        reteDaSola: 'reteMigliore.attivo',
        reteAttesa: 'reteMigliore.attesaS',
        reteAttesaChiamata: 'reteMigliore.attesaChiamataS',
        reteStorico: 'reteMigliore.storico',
        dictationAutoSend: 'dictation.autoSend',
        dictationSilence: 'dictation.silenceSec',
        dictationCancel: 'dictation.cancelSec',
        dictationRipulisci: 'dictation.ripulisci',
        dictationLungo: 'dictation.lungoSec',
        dictationSuono: 'dictation.suonoFine',
        timerRingtone: 'timerRingtone',
        timerRingtoneVolume: 'timerRingtoneVolume',
        suoneriaMinuti: 'suoneriaDurata.minuti',
        suoneriaBipMinuti: 'suoneriaDurata.bipMinuti',
        notifBreviSec: 'notifications.breviSec',
        notifPulsanteSec: 'notifications.pulsanteSec',
        terminalEnabled: 'terminal.enabled',
        schermoGuarda: 'schermo.guarda',
        schermoFotoAssistente: 'schermo.fotoAllAssistente',
        fogliInFilo: 'fogli.inFilo',
        terminalShell: 'terminal.shell',
        nomiSensatiScaricamenti: 'nomiSensati.scaricamenti',
        scaricamentiRiprendi: 'scaricamenti.riprendiDaSoli',
        archiviInFilo: 'archivi.inFilo',
        archiviLeggiDentro: 'archivi.leggiDentro',
        schedeLeggere: 'schedeAperte.leggere',
        postaSottofondo: 'posta.sottofondo',
        postaParallelo: 'posta.parallelo',
        altreAppEnabled: 'altreApp.enabled',
        barraSpinta: 'barraLaterale.spinta',
        barraStriscia: 'barraLaterale.striscia',
        barraCartellino: 'barraLaterale.cartellino',
        barraSporge: 'barraLaterale.sporge',
        barraDa: 'barraLaterale.da',
        barraSchede: 'barraLaterale.schede',
        barraAttesa: 'barraLaterale.attesaMs',
        barraUscita: 'barraLaterale.uscitaMs',
        barraBloccata: 'barraLaterale.bloccata',
        menuIconeIcona: 'menuIcone.icona',
        menuIconeColonne: 'menuIcone.colonne',
        menuIconeNome: 'menuIcone.nome',
        menuIconeChiusura: 'menuIcone.chiusura',
        menuIconeOrdineUso: 'menuIcone.ordineUso',
        menuIconeAnteprimaAccesa: 'menuIcone.anteprima',
        menuIconeAnteprima: 'menuIcone.anteprimaMs',
        tastieraDisposizione: 'tastieraSchermo.disposizione',
        tastieraTasto: 'tastieraSchermo.tasto',
        tastieraOpacita: 'tastieraSchermo.opacita',
        pannelloSpinta: 'pannelloDestro.spinta',
        pannelloStriscia: 'pannelloDestro.striscia',
        pannelloCartellino: 'pannelloDestro.cartellino',
        pannelloSporge: 'pannelloDestro.sporge',
        pannelloDa: 'pannelloDestro.da',
        pannelloBloccato: 'pannelloDestro.bloccato',
        pannelloAttesa: 'pannelloDestro.attesaMs',
        pannelloUscita: 'pannelloDestro.uscitaMs',
        avvisoSchermoPienoDurata: 'avvisoSchermoPieno.durataMs',
        zoomRiquadroDurata: 'zoomPagina.riquadroMs',
        osservaAttesa: 'osserva.attesaMs',
        osservaTurniOra: 'osserva.turniOra',
        aggiornamentiAutomatici: 'aggiornamenti.automatici',
        aggiornamentiInstalla: 'aggiornamenti.installa',
        aggiornamentiOgniOre: 'aggiornamenti.ogniOre',
        aggiornamentiFermoMinuti: 'aggiornamenti.fermoMinuti',
        aggiornamentiCanale: 'aggiornamenti.canale',
        propostaEmailAttiva: 'propostaEmail.attiva',
        propostaEmailIncognito: 'propostaEmail.incognito',
        compilaPassword: 'compilazione.password',
        compilaIndirizzi: 'compilazione.indirizzi',
        compilaCarte: 'compilazione.carte',
        compilaSalva: 'compilazione.salva',
        compilaPorta: 'compilazione.porta',
        testoCampiAttivo: 'testoDeiCampi.attivo',
        testoCampiGiorni: 'testoDeiCampi.giorni',
        documentiApriQui: 'documenti.apriQui',
        documentiApriScaricati: 'documenti.apriScaricati',
        documentiRicordaDati: 'documenti.ricordaDati',
        contestoGiorni: 'contestoFilo.giorni',
        contestoToken: 'contestoFilo.token',
        contestoSoglia: 'contestoFilo.soglia',
        contestoEsito: 'contestoFilo.esito',
        contestoBudget: 'contestoFilo.budget',
        contestoMemoria: 'contestoFilo.memoria',
        contestoIndice: 'contestoFilo.indice',
        contestoCache: 'contestoFilo.cache',
        lunghezzaConversazioni: 'lunghezzaRisposte.conversazioni',
        lunghezzaTesti: 'lunghezzaRisposte.testi',
        lunghezzaBrevi: 'lunghezzaRisposte.brevi',
        corsiaSoglia: 'corsiaVeloce.soglia',
        corsiaBozza: 'corsiaVeloce.bozza',
        ricordiSoglia: 'ricordi.soglia',
        ricordiMassimo: 'ricordi.massimo',
        spiegaAnticipata: 'spiegaAnticipata.enabled',
        precaricoVisibili: 'precarico.visibili',
        videoAttivo: 'lettoreVideo.attivo',
        videoRiprendi: 'lettoreVideo.riprendi',
        videoFigurine: 'lettoreVideo.figurine',
        videoProponiRipeti: 'lettoreVideo.proposte.ripeti',
        videoProponiPezzo: 'lettoreVideo.proposte.salvaPezzo',
        videoProponiCopia: 'lettoreVideo.proposte.tieniCopia',
        precaricoPagina: 'precarico.paginaPronta',
        schedePagineGiudizio: 'schedePagine.giudizio',
        feedbackRilettura: 'feedbackRilettura.enabled',
        menuRigheSelezione: 'menuNelloStrato.righeSelezione',
        traduzioneNascoste: 'traduzionePagina.nascoste',
        letturaPagineAccessi: 'letturaPagineAccessi',
        commentiTutti: 'commentiTutti.modo',
        batteriaSuggerimenti: 'batteriaSuggerimenti',
        appFileAttiva: 'appFile.attiva',
        appFileCerca: 'appFile.cercaScrivendo',
        appFileMiniature: 'appFile.miniature',
        appFileNomi: 'appFile.nomi',
        appFileClic: 'appFile.clicAllarga',
        bluetoothSondaggio: 'bluetoothSondaggio',
        bluetoothSondaggioFuori: 'bluetoothSondaggioFuori',
        bluetoothAccesi: 'bluetoothAccesi',
        filoParlaDownload: 'filoParla.downloadOgniMin',
        dimenticaSitoDopo: 'security.cookies.dimenticaDopoMin',
        descriviImmagini: 'descriviImmagini.enabled',
        creaImmagini: 'creaImmagini.enabled',
        sfondoQuattro: 'creaImmagini.quattroProposte',
        sfondoHomeOgni: 'caroselloSfondo.ogni',
        rifiutoModello: 'rifiutoModello.enabled',
        fotoDati: 'foto.proponiDati',
        fotoLimite: 'foto.proponiLimite',
        fotoRaddrizza: 'foto.proponiRaddrizza',
        fotoBordi: 'foto.proponiBordi',
        fotoSchiarisci: 'foto.proponiSchiarisci',
        contatoriAttivi: 'contatori.attivi',
        aiutoAcceso: 'featureFlags.help',
        aiutoCommenti: 'aiutoCommenti.enabled',
        strumentiSviluppo: 'strumentiSviluppo.enabled',
        editorCodicePredefinito: 'editorCodice.predefinito',
        editorCodiceMd: 'editorCodice.md',
        editorCodiceJson: 'editorCodice.json',
        editorCodiceCsv: 'editorCodice.csv',
        editorCodiceLog: 'editorCodice.log',
        editorCodiceTxt: 'editorCodice.txt',
        lettoreSpiega: 'lettore.spiega',
        lettorePassword: 'lettore.password',
        lettoreAggiusta: 'lettore.aggiusta',
        lettoreSpazio: 'lettore.spazio',
        lettoreSegui: 'lettore.segui',
        lettoreMarkdown: 'lettore.markdown',
        lettoreTabella: 'lettore.tabella',
        lettoreVoci: 'lettore.voci',
        lettoreLog: 'lettore.log',
        correttoreAcceso: 'featureFlags.spellcheck',
        correttoreSuggerimenti: 'featureFlags.spellcheckContext',
        correttoreModello: 'correttore.modelloErrori',
        correttoreRipetizioni: 'correttore.ripetizioni',
        correttoreSegnaposti: 'correttore.segnaposti',
        correttoreSegnapostiWeb: 'correttore.segnapostiWeb',
        correttorePausaRapido: 'correttore.pausaRapidoMs',
        correttoreOgniRapido: 'correttore.ogniRapidoMs',
        correttorePausaRagionato: 'correttore.pausaRagionatoMs',
        correttoreAutomatica: 'correttore.automatica',
        correttoreAccetti: 'correttore.accettiPerImparare',
        correttoreAnnulli: 'correttore.annulliPerImparare',
        correttoreRiscritte: 'correttore.riscrittePerImparare',
        doppioToccoSoglia: 'doppioTocco.sogliaMs',
        doppioCtrlAcceso: 'doppioCtrl.acceso',
        doppioCtrlSoglia: 'doppioCtrl.sogliaMs',
        ricercaFiloPausa: 'ricercaFilo.pausaMs',
        riflessioneAccesa: 'riflessione.acceso',
        riflessioneOra: 'riflessione.ora',
        riflessionePausa: 'riflessione.pausaMin',
        riflessioneBatteria: 'riflessione.batteriaMin',
        riflessioneSpesa: 'riflessione.spesaMax',
        saluteAccesa: 'salute.acceso',
        saluteWindows: 'salute.windows',
        saluteDriver: 'salute.driver',
        saluteDaTogliere: 'salute.daTogliere',
        saluteBios: 'salute.bios',
        saluteGiorni: 'salute.ogniGiorni',
        saluteSpazio: 'salute.spazio',
        saluteAggiornamenti: 'salute.aggiornamenti',
        saluteProgrammi: 'salute.programmi',
        salutePassword: 'salute.password',
        saluteRicerca: 'salute.ricerca',
        saluteSpesa: 'salute.spesaMax',
        riavvioAcceso: 'riavvioPc.acceso',
        riavvioMinuti: 'riavvioPc.minuti',
        riavvioSoloAvviso: 'riavvioPc.soloAvviso',
        tabPreviewRitardo: 'tabPreview.ritardoMs',
        ctrlTabElenco: 'ctrlTab.elencoMs',
        scriviNellaFila: 'scriviNellaFila',
        scriviOvunqueAcceso: 'scriviOvunque.acceso',
        scriviOvunquePausa: 'scriviOvunque.pausaMs',
      },
      gruppi: {
        tokenCode: 'themeTokens.*', iconeMovimento: 'themeTokens.*', schedeAspetto: 'themeTokens.*', tabColorCode: 'tabColor.*', documentiCartelle: 'documenti.cartelle', menuDelSitoSiti: 'menuDelSito.siti',
        scriviOvunqueSiti: 'scriviOvunque.siti',
        bluetoothPreferiti: 'bluetoothPreferiti', avvisiCentroZittiti: 'avvisiCentroZittiti',
        scorciatoieFilo: 'scorciatoie.*',
        'sec-scorciatoie': 'combinazioni',
        doppioToccoLettere: 'doppioTocco.lettere',
        riflessioneArgomenti: 'riflessione.argomenti.*',
        paroleBarra: 'paroleBarra.*',
        autonomia: 'autonomia.livello',
        altreAppElenco: 'altreApp.applicazioni',
      },
      altrove: { documentiCercate: 'cartelleCercate', fidatiMittenti: 'mittentiFidati', fidatiSiti: 'sitiFidati' },
      fuori: {
        fidatiMittenteNuovo: 'aggiunge un indirizzo ai mittenti fidati, che non stanno nelle impostazioni: dalla chat è posta(fidati_di)',
        postaFiltro: 'cerca fra le mail lette mostrate nella pagina: non salva niente',
        fidatiSitoNuovo: 'aggiunge un sito ai siti fidati, che non stanno nelle impostazioni: dalla chat è posta(fidati_di)',
        scriviOvunqueNuovo: 'il sito da aggiungere: si salva con «Aggiungi», in scriviOvunque.siti',
        doppioToccoNuova: 'la lettera di una nuova assegnazione: si salva con «Aggiungi» insieme a dove porta, in doppioTocco.lettere',
        doppioToccoDove: 'dove porta la nuova lettera: si salva con «Aggiungi» insieme alla lettera, in doppioTocco.lettere',
        sfondoHomeFile: 'il file scelto per lo sfondo della home: diventa il token themeTokens.home.sfondo, che dalla chat si mette con un\'immagine allegata',
        sfondoHomeParole: 'la richiesta di uno sfondo a parole: parte con Invio e fa la stessa cosa della chat, con le azioni sulle immagini',
      },
      messaggi: {
        RETE_DA_SOLA: 'legge se questo computer dà a Filo le reti in vista, per nascondere il cambio automatico dove non può funzionare e per dire se su Windows manca il permesso: non salva niente',
        SISTEMA_APRI_IMPOSTAZIONI: 'apre le impostazioni di Windows sul permesso della posizione, che serve a leggere le reti vicine: dalla chat lo spiega la risposta sulla rete',
        AVVISI_CENTRO_VOCI: 'legge quali avvisi al centro dello schermo questo computer può dare, per nascondere gli altri: non salva niente',
        AVVISI_CENTRO_ESEMPIO: 'mostra un avviso d’esempio col valore del cursore: dalla chat l’esempio compare da sé dopo il cambio',
        SFONDO_HOME_IMPOSTA: 'IMPOSTA_ESTETICA',
        SFONDO_A_PAROLE: 'IMMAGINI_WEB',
        SFONDO_CAROSELLO: 'CAROSELLO',
        DOCUMENTI_STATO: 'CERCA_DOCUMENTI',
        DOCUMENTI_DIMENTICA: 'IMPOSTA_PREFERENZA',
        DOCUMENTI_SCEGLI_CARTELLA: 'apre la finestra del sistema per scegliere una cartella: dalla chat la cartella si dice col suo percorso (cartelle_documenti)',
        DOCUMENTI_APERTI_STATO: 'mostra ciò che resta sul computer dei documenti Word aperti (modifiche, dati dei moduli, firme) e ne toglie o rimette una voce: sono dati dell’utente, non un’impostazione, e la chat gli apre la pagina lì',
        FILO_GET_ONBOARDING: 'rilegge le interviste di benvenuto passate per mostrarle: non è un valore da cambiare',
        DEFAULT_MODELS_PUBLIC: 'legge i valori predefiniti dei tetti della chat e delle risposte per mostrarli accanto ai campi: non salva niente',
        FILO_STIMA_SOGLIA: 'legge listino e modelli per stimare costo e attesa accanto alla soglia di compattazione, al budget di un messaggio e al tetto di un esito: non salva niente',
        STIMA_COSTO_FUNZIONE: 'legge costo e attesa del modello che crea le immagini e di quello della corsia veloce, da mostrare accanto alle loro caselle: non salva niente',
        FILO_RESTART_ONBOARDING: 'PULSANTE_PREFERENZE',
        FILO_ONBOARDING_TOGLI: 'toglie per sempre un’intervista conservata: per una sola la chat non ha un’azione (tutte insieme vanno con memoria(cancella_tutto), che vuole «conferma»), e gli apre la pagina lì',
        RESET_SETTINGS: 'PULSANTE_PREFERENZE',
        TTS_SYNTH: 'PULSANTE_PREFERENZE',
        TTS_VOICES: 'legge le voci installate per riempire il menu: non salva niente',
        POSTA: 'la memoria della posta: vederla è posta(memoria), leggere altre mail posta(vecchie); togliere una mail, cancellare tutto e riaccendere un tipo di avviso li fa l’utente da qui, e la chat gli apre la pagina lì',
        FIDUCIA_VISTA: 'ELENCA_FIDATI',
        FIDUCIA_PREPARA: 'SEGNA_FIDATO',
        FIDUCIA_AGGIUNGI: 'SEGNA_FIDATO',
        FIDUCIA_TOGLI: 'TOGLI_FIDATO',
        TERMINALE_FIDATI: 'legge gli autori a cui hai dato fiducia nel terminale per mostrarli: non salva niente',
        TERMINALE_TOGLI_FIDATO: 'toglie la fiducia a un autore del terminale: la fiducia nasce e si toglie fuori dalla chat, che apre la pagina lì',
        OPEN_URL: 'apre una pagina collegata: non salva niente',
        SALUTE_COMPUTER: 'SALUTE_COMPUTER',
        FILO_RIFLESSIONE: 'legge i titoli degli argomenti della riflessione per disegnarne gli interruttori: non salva niente',
        STIMA_COSTO_FUNZIONE: 'legge la stima del costo della riflessione col modello scelto, da mostrare accanto al tetto: non è un valore da cambiare',
        SISTEMA_COMANDA: 'legge i dispositivi Bluetooth abbinati per scrivere il nome accanto all’indirizzo dei preferiti: non cambia niente',
        REGISTRA_TASTI: 'lascia arrivare alla pagina i tasti premuti mentre si registra una scorciatoia: dalla chat la combinazione si scrive (scorciatoia)',
        USI_ICONE_AZZERA: 'PULSANTE_PREFERENZE',
        CONTATORI_EVENTO: 'conta per i contatori anonimi cosa si rimette di serie (#1471): non salva niente e non legge impostazioni',
        TESTO_CAMPI_STATO: 'conta i testi dei campi conservati per scriverlo sul tasto che li cancella: non salva niente',
        TESTO_CAMPI_ELENCO: 'legge i testi dei campi conservati per mostrarli nell’elenco: non salva niente',
        TESTO_CAMPI_TOGLI: 'toglie per sempre un testo conservato: per uno solo la chat non ha un’azione (tutti insieme li toglie spegnere la voce), e gli apre la pagina lì',
        TESTO_CAMPI_RIMETTI: 'l’annullo di «Togli» sulla riga appena tolta: rimette il testo che la pagina ha ancora in mano, non un valore da scegliere',
        TESTO_CAMPI_CANCELLA: 'cancella per sempre i testi dei campi conservati, e cancellare per sempre lo fa solo l’utente: la chat gli apre la pagina lì (spegnere la voce li toglie già)',
        ALTRE_APP_STATO: 'legge a che punto è il componente delle altre applicazioni per mostrarlo: non salva niente',
        ALTRE_APP_REINSTALLA: 'pulsante che fa un’azione (reinstalla il componente): dalla chat lo stesso si ottiene spegnendo e riaccendendo altre_applicazioni',
        ALTRE_APP_PERMESSO: 'apre il pannello del sistema dove si concede un permesso a Filo: è il sistema che lo chiede, non un valore da cambiare',
        ALTRE_APP_APERTE: 'legge quali applicazioni hanno una finestra aperta per metterle nell’elenco da scegliere: non salva niente (dalla chat: computer(usa) senza finestra)',
      },
    },
    security: {
      titolo: 'Sicurezza',
      campi: {
        'sec-protect-ip': 'security.protectIpLeak',
        'sec-block-popups': 'security.blockPopups',
        'sec-adblock': 'security.adblock.enabled',
        'sec-adskip': 'security.adSkip.enabled',
        'sec-ytads': 'security.youtubeAds.enabled',
        'sec-siteblock': 'security.siteBlock.enabled',
        'sec-siteblock-lists': 'security.siteBlock.useAdblockLists',
        'sec-siteblock-blacklist': 'security.siteBlock.blacklist',
        'sec-cat-input': 'security.siteBlock.categorie',
        'sec-cat-pagine': 'security.siteBlock.categoriePagine',
        'sec-dl-exe': 'security.downloads.confirmExecutables',
        'sec-dl-trusted': 'security.downloads.trustedSites',
        'sec-safebrowse': 'security.safeBrowse.enabled',
        'sec-safebrowse-network': 'security.safeBrowse.networkSignals',
        'sec-safebrowse-llm': 'security.safeBrowse.llmJudge',
        'sec-safebrowse-sandbox': 'security.safeBrowse.sandbox',
        'sec-delicate-sites': 'security.pagineDelicate.siti',
        'privacy-livello-anticipo': 'security.privacy.livello',
        'privacy-livello-delicate': 'security.privacy.livello',
        'privacy-livello-sempre': 'security.privacy.livello',
        'privacy-incognito': 'security.privacy.incognito',
        'privacy-siti-anticipo': 'security.privacy.sitiAnticipo',
        'sec-auto-feedback': 'security.autoFeedback',
        'sec-riquadri-modello': 'security.riquadriRotti.modello',
        'cookie-mode-manual': 'security.cookies.mode',
        'cookie-mode-default': 'security.cookies.mode',
        'cookie-mode-privacy': 'security.cookies.mode',
        'cookie-wl-input': 'security.cookies.trustedSites',
        'fp-mode-off': 'security.fingerprint.mode',
        'fp-mode-default': 'security.fingerprint.mode',
        'fp-mode-privacy': 'security.fingerprint.mode',
        'sec-tetto-acquisto': 'acquistiPagina.tettoPerAcquisto',
        'sec-clip-tieni': 'security.cronologiaAppunti',
        'sec-clip-scelta': 'appuntiDa',
      },
      gruppi: { 'sec-cookies-banners': 'security.cookies.bannerSites', 'sec-delicate-campi': 'security.pagineDelicate.nonDelicati', 'privacy-chiedi': 'security.privacy.chiedi', 'sec-cookies-accessi': 'security.cookies.loggedSites', 'sec-cookies-riquadri': 'security.cookies.embedSites', 'sec-safebrowse-fidati': 'security.safeBrowse.trustedSites', 'sec-cat-list': 'security.siteBlock.categorie', 'sec-popup-consentiti': 'security.popupConsentiti', 'sec-adblock-eccezioni': 'security.adblock.eccezioni', 'sec-riquadri-nascosti': 'security.riquadriNascosti', 'sec-venditori': 'acquistiPagina.venditori' },
      altrove: { 'sec-perm-list': 'permessiSiti' },
      fuori: {
        'sec-clip-search': 'cerca fra le voci della cronologia appunti mostrate nella pagina: non è un valore da salvare',
        'sec-wipe-identity': 'sceglie se «Cancella tutti i dati di Filo» porta via anche il posto in Filo: vale per quella conferma, non è un valore da salvare',
        'sec-wipe-word': 'la parola «conferma» che sblocca «Cancella tutti i dati di Filo»: la scrive l’utente, non è un valore da salvare',
        'sec-export-keys': 'sceglie se l’archivio esportato porta anche le chiavi API: vale per quell’esportazione, non è un valore da salvare',
        'sec-wipe-export-keys': 'la stessa scelta di «Includi le chiavi» dentro la conferma di «Cancella tutti i dati di Filo»: vale per quell’esportazione, non è un valore da salvare',
      },
      messaggi: {
        PERMESSI_SITI_GET: 'LEGGI_IMPOSTAZIONI',
        PERMESSI_SITI_TOGLI: 'TOGLI_PERMESSO_SITO',
        FILO_PAGINE_CONTA: 'CANCELLA_PAGINE',
        FILO_PAGINE_CANCELLA: 'CANCELLA_PAGINE',
        CACHE_SVUOTA: 'SVUOTA_CACHE',
        COOKIES_SITES: 'mostra i siti dove Filo ha già rifiutato i banner, da passare all’elenco dei banner visibili',
        PAGINE_DELICATE_CAMPI: 'mostra i siti dove Filo ha visto un campo password o carta; toglierne uno è l’elenco siti_non_delicati',
        SAFEBROWSE_GIUDIZIO_STATO: 'mostra se il giudizio AI dei siti è fermo per il limite di spesa del mese: si cambia col limite, nelle Opzioni',
        SITI_FIDATI_IMPOSTA: 'IMPOSTA_PREFERENZA',
        PROXY_STATUS: 'mostra se la connessione da un altro paese è configurata: non è un valore da cambiare qui',
        STIMA_COSTO_FUNZIONE: 'legge la stima del costo del riconoscimento delle pagine col modello scelto, da mostrare accanto all’opzione: non è un valore da cambiare',
        DOWNLOADS_LIST: 'legge i siti da cui sono scesi programmi, per proporre il sito preciso a chi scrive una piattaforma fra i programmi fidati: non è un valore da cambiare',
        EXPORT_DATA: 'PULSANTE_PREFERENZE',
        IMPORT_DATA_PREVIEW: 'PULSANTE_PREFERENZE',
        IMPORT_DATA_APPLY: 'PULSANTE_PREFERENZE',
        CANCELLA_TUTTI_I_DATI: 'pulsante che fa un’azione (cancella tutti i dati di Filo con la parola scritta): resta nella pagina, la chat ci porta con scheda(apri) e non cancella',
        CANCELLA_TUTTI_I_DATI_STATO: 'dice alla conferma di «Cancella tutti i dati di Filo» se c’è un posto in Filo da tenere: non è un valore da cambiare',
        GET_CLIPBOARD_HISTORY: 'la cronologia appunti è un dato dell’utente (anche password copiate), non un’impostazione: si legge nella pagina',
        REMOVE_CLIPBOARD_ENTRY: 'TOGLI_APPUNTI',
        RESTORE_CLIPBOARD_ENTRY: 'RIMETTI_APPUNTI',
        CLEAR_CLIPBOARD_HISTORY: 'TOGLI_APPUNTI',
        RIMETTI_APPUNTO: 'pulsante che fa un’azione (rimette negli appunti una voce della cronologia): resta nella pagina',
      },
    },
    options: {
      titolo: 'Modelli',
      campi: {
        useDefaultModels: 'useDefaultModels',
        openWeightsOnly: 'openWeightsOnly',
        ownKeyAllProviders: 'ownKeyAllProviders',
        ordineHost: 'ordineHost',
        apiKey: 'apiKeys.openrouter',
        apiKeyTavily: 'apiKeys.tavily',
        monthlyLimit: 'monthlyLimitEur',
        costWarnRatio: 'costoModelli.soglia',
      },
      gruppi: {},
      fuori: {
        aggiungiScelta: 'sceglie quale funzione aggiungere all\'elenco delle cambiate: il modello si salva dalla riga che apre, in modelliScelti',
      },
      altrove: { modelsGrid: 'modelliFunzioni', defaultModelsList: 'registroModelli' },
      messaggi: {
        DEFAULT_MODELS_PUBLIC: 'legge i modelli predefiniti condivisi per mostrarli: non salva niente',
        IN_PAUSA_STATO: 'legge quali app sono in pausa per nascondere le loro funzioni dall\'elenco: non salva niente',
        GET_COSTS: 'legge la spesa del mese per mostrarla: non salva niente',
        STIMA_COSTO_MODELLI: 'legge listino, token medi e i modelli che ragionano sempre, per le note accanto ai modelli: non salva niente',
        HOST_VELOCITA: 'legge i tempi misurati degli host di ogni modello, per la riga accanto ai modelli: non salva niente',
        TEST_DEFAULT_MODEL: 'prova di un modello: non salva niente',
        TEST_PROVIDER: 'prova della chiave: non salva niente',
      },
    },
    altro: {
      titolo: 'Altro',
      campi: {
        blocklist: 'blocklist',
        spellcheckErrori: 'featureFlags.spellcheck',
        spellcheckSuggerimenti: 'featureFlags.spellcheckContext',
        spellcheckAutomatica: 'correttore.automatica',
        spellcheckSegnaposti: 'correttore.segnaposti',
      },
      gruppi: {},
      fuori: {},
    },
  };

  // Le voci tenute fuori dalle impostazioni: chi le tiene (il main) le passa a righePerModello in `altrove`,
  // già scritte come righe da leggere.
  const ALTROVE = {
    permessiSiti: {
      nome: 'permessi dei siti (risposte ricordate)',
      come: 'impostazioni(togli_permesso) per toglierne una',
      parole: 'permessi permesso microfono fotocamera appunti posizione notifiche schermi presenza strumenti rete file cartelle consentito negato',
    },
    mittentiFidati: {
      nome: 'mittenti fidati (posta letta dalla scheda di Gmail)',
      come: 'posta(fidati_di) per aggiungerne uno, posta(non_fidarti) per toglierlo',
      parole: 'mittenti mittente fidati fidato fiducia posta mail email indirizzi gmail inviati',
    },
    sitiFidati: {
      nome: 'siti fidati (pagine lette dalle schede aperte)',
      come: 'posta(fidati_di) per aggiungerne uno, posta(non_fidarti) per toglierlo',
      parole: 'siti sito fidati fidato fiducia pagine schede lettura',
    },
    // #1346 — «che modello usi per la chat?»: il modello che ogni funzione usa adesso, e da dove viene.
    modelliFunzioni: {
      nome: 'modello che usa ogni funzione adesso',
      come: 'impostazioni(imposta) chiave modello_funzione, valore "<funzione>: <modello>" per cambiarne una',
      chiave: 'modello_funzione',
      parole: 'modello modelli usi usa funzione funzioni chat traduzione traduzioni riassunto riassunti spiega llm ia intelligenza scelto predefinito',
    },
    // #1346 — il registro: i soprannomi che si possono scrivere e il modello vero dietro ognuno.
    registroModelli: {
      nome: 'registro dei modelli (soprannome → modello vero)',
      come: 'i soprannomi si usano nella chiave modello_funzione',
      parole: 'registro soprannomi soprannome nickname modelli disponibili quali modelli economico economici veloce kimi deepseek gemma qwen',
    },
    // #947.3 — le cartelle fuori elenco in cui l'utente ha cercato: l'indice ne tiene i documenti già letti.
    cartelleCercate: {
      nome: 'cartelle dei documenti dove hai cercato una volta (Filo tiene i documenti già letti)',
      come: 'impostazioni(imposta) chiave cartelle_documenti, valore "togli <cartella>" per fargliele dimenticare',
      parole: 'cartelle cartella documenti ricerca cercato cercata indice archivio letti dimentica',
    },
  };

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function dentro(o, percorso) {
    return String(percorso).split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);
  }
  function jolly(percorso) {
    return String(percorso).endsWith('.*');
  }
  // Le voci di un percorso jolly: i token estetici, i sei parametri del colore delle tab, le quattro scorciatoie di Filo.
  function espandi(percorso) {
    if (!jolly(percorso)) return [percorso];
    const base = percorso.slice(0, -2);
    if (base === 'themeTokens') {
      const T = global.SN_THEME_TOKENS;
      return T && T.names ? T.names().map((n) => `themeTokens.${n}`) : [];
    }
    if (base === 'scorciatoie') {
      if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
      const T = global.SN_TASTI;
      return T && T.AZIONI_FILO ? T.AZIONI_FILO.map((a) => `scorciatoie.${a.id}`) : [];
    }
    if (base === 'tabColor') {
      const TC = global.SN_TAB_COLOR;
      return TC && Array.isArray(TC.IDENTITY_PARAM_META) ? TC.IDENTITY_PARAM_META.map((m) => `tabColor.${m.key}`) : [];
    }
    // Gli argomenti della riflessione, ognuno col suo interruttore; le parole imparate sono una riga sola, l'elenco.
    if (base === 'riflessione.argomenti') {
      return Object.keys((global.SN_CAMBI && global.SN_CAMBI.VOCI) || {}).filter((k) => k.startsWith(`${base}.`) && !jolly(k));
    }
    if (base === 'paroleBarra') return ['paroleBarra'];
    return [];
  }

  function campi(pagina) {
    return { ...((PAGINE[pagina] && PAGINE[pagina].campi) || {}) };
  }

  function leggi(settings, percorso) {
    const v = dentro(settings, percorso);
    if (v !== undefined && v !== null) return v;
    const C = global.SN_CONST;
    const d = C && C.DEFAULT_SETTINGS ? dentro(C.DEFAULT_SETTINGS, percorso) : undefined;
    return d === undefined ? v : d;
  }

  // ── Le voci per la chat ────────────────────────────────────────────────────
  // Le shell di ogni sistema: quelle valide qui le dice la parte dell'utente, perché le voci sono uguali per tutti.
  const SHELL_AMMESSE = '"powershell" | "cmd" | "bash" | "sh" (quelle valide su questo computer le dice IL COMPUTER DELL\'UTENTE)';
  // Come la chat la cambia: la chiave di impostazioni(imposta) coi valori ammessi, o il token di impostazioni(aspetto).
  function chiaveDi(percorso) {
    const P = global.SN_PREF;
    // Una voce letta altrove che si cambia con una chiave (il modello di una funzione) porta i valori ammessi di quella.
    const altrove = has(ALTROVE, percorso) ? ALTROVE[percorso] : null;
    if (altrove && !(altrove.chiave && P && P.setterDellaChiave && P.setterDellaChiave(altrove.chiave))) {
      return { come: altrove.come, chiave: '', conferma: false, ammessi: '' };
    }
    if (percorso.startsWith('themeTokens.')) return { come: `impostazioni(aspetto) token ${percorso.slice(12)}`, chiave: '', conferma: false, ammessi: '' };
    const s = altrove ? P.setterDellaChiave(altrove.chiave) : (P && P.setterDi ? P.setterDi(percorso) : null);
    if (!s) return { come: '', chiave: '', conferma: false, ammessi: '' };
    const aiuto = typeof s.aiuto === 'function' ? s.aiuto({ shellPref: SHELL_AMMESSE }) : s.aiuto;
    return { come: `chiave ${s.keys[0]}`, chiave: s.keys[0], conferma: s.costo >= 2, ammessi: String(aiuto || '') };
  }
  function minuscola(s) {
    return s.charAt(0).toLowerCase() + s.slice(1);
  }
  function nomeDi(percorso) {
    if (has(ALTROVE, percorso)) return ALTROVE[percorso].nome;
    // SN_CAMBI non ha il livello (autonomia.* sta fra le sue escluse): il nome è quello della sezione di Preferenze (#1117).
    if (percorso === 'autonomia.livello') return 'livello di autonomia (Autonomia di Filo)';
    if (percorso === 'paroleBarra') return 'parole imparate per la ricerca e i comandi della home';
    if (percorso.startsWith('themeTokens.')) {
      const T = global.SN_THEME_TOKENS;
      const t = T && T.get ? T.get(percorso.slice(12)) : null;
      return `aspetto, ${t && t.label ? minuscola(t.label) : percorso.slice(12)}`;
    }
    const K = global.SN_CAMBI;
    const v = K && K.voce ? K.voce(percorso === 'altreApp.applicazioni' ? `${percorso}.*` : percorso) : null;
    return v && v.nome ? v.nome : percorso;
  }

  // Ogni voce leggibile: quelle delle pagine, nell'ordine della pagina, poi quelle che la chat cambia
  // senza che stiano in una di queste pagine.
  function voci() {
    const out = [];
    const visti = new Set();
    const aggiungi = (percorso, pagina) => {
      if (visti.has(percorso)) return;
      visti.add(percorso);
      // Una voce che non può ancora funzionare (setter con `nascosta()` vera) non si legge, come non si cambia.
      const P = global.SN_PREF;
      const s = P && P.setterDi ? P.setterDi(percorso) : null;
      if (s && typeof s.nascosta === 'function' && s.nascosta()) return;
      const k = chiaveDi(percorso);
      out.push({
        percorso,
        pagina,
        titolo: pagina ? PAGINE[pagina].titolo : 'Altre impostazioni',
        nome: nomeDi(percorso),
        ...k,
      });
    };
    for (const [pagina, def] of Object.entries(PAGINE)) {
      for (const p of [...Object.values(def.campi), ...Object.values(def.gruppi || {}), ...Object.values(def.altrove || {})]) {
        for (const q of espandi(p)) aggiungi(q, pagina);
      }
    }
    const P = global.SN_PREF;
    // Un jolly senza foglie da elencare (il modello di ogni funzione) lo legge la sua voce in ALTROVE, non una riga sua.
    for (const s of (P && P.PREF_SETTERS) || []) for (const p of s.scrive || []) for (const q of espandi(p)) aggiungi(q, null);
    return out;
  }

  const NON_CERCARE = new Set(['come', 'cosa', 'che', 'con', 'per', 'sono', 'quale', 'quali', 'impostato', 'impostata',
    'impostati', 'impostate', 'impostazione', 'impostazioni', 'attivo', 'attiva', 'attivi', 'acceso', 'accesa', 'spento',
    'spenta', 'adesso', 'filo', 'mio', 'mia', 'miei', 'mie', 'hai', 'dimmi', 'della', 'delle', 'dello', 'degli', 'dei',
    'del', 'nel', 'nella', 'una', 'uno', 'gli', 'le', 'il', 'la', 'di', 'da']);
  // Il pezzo eliso non è una parola da cercare: «com'è», «dell'anteprima» cercherebbero «com» e «dell».
  function senzaElisioni(s) {
    return String(s || '').replace(/\p{L}+['’](?=\p{L})/gu, ' ');
  }
  function piano(s) {
    return senzaElisioni(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[_.\-'’«»"?!,;:()]/g, ' ');
  }
  function radice(w) {
    return w.length > 5 ? w.slice(0, w.length - 2) : w;
  }
  // La stessa parola al singolare o al plurale: cambia solo la vocale finale («posto», «posti»). PURA.
  function stessaParola(a, b) {
    return a === b || (a.length > 3 && a.length === b.length && a.slice(0, -1) === b.slice(0, -1) && /[aeiou]$/.test(a) && /[aeiou]$/.test(b));
  }
  // Una parola cercata dentro un testo piano, la regola unica di Preferenze e Gestione. Corta o in cifre vale solo
  // intera: «a» starebbe dentro tutto. PURA.
  function combacia(testo, parola) {
    const intere = () => testo.split(/\s+/);
    if (parola.length < 3 || /^\d+$/.test(parola)) return intere().includes(parola);
    return testo.includes(radice(parola)) || intere().some((x) => stessaParola(x, parola));
  }
  function sinonimi(percorso) {
    const P = global.SN_PREF;
    // «deck builder», «correttore»: i nomi con cui le persone dicono una funzione trovano anche il suo modello (#1602).
    if (percorso === 'modelliFunzioni' && P && P.nomiDetti) return `${ALTROVE[percorso].parole} ${P.nomiDetti().join(' ')}`;
    if (has(ALTROVE, percorso)) return ALTROVE[percorso].parole;
    const s = P && P.setterDi ? P.setterDi(percorso) : null;
    return s ? s.keys.join(' ') : '';
  }
  // Un sito di un elenco come lo legge una persona: münchen.de, non la forma «xn--» con cui si salva.
  function sitoLeggibile(x) {
    const N = global.SN_NOMI_SITO;
    return N && N.leggibile ? N.leggibile(x) : x;
  }
  // Le parole della ricerca che possono essere un sito («facebook», «facebook.com», «münchen.de»).
  function paroleSito(cerca) {
    return senzaElisioni(cerca).toLowerCase().split(/[\s,;«»"'’?!()]+/)
      .map((w) => w.replace(/^(?:[a-z]+:\/\/)?(?:www\.)?/, '').replace(/[/.:]+$/, ''))
      .filter((w) => w.length >= 3 && !NON_CERCARE.has(w));
  }
  function sitoCombacia(x, siti) {
    const a = String(x).toLowerCase();
    const b = sitoLeggibile(a);
    return siti.some((w) => a.includes(w) || b.includes(w));
  }
  // Una voce combacia per nome, o perché il suo elenco contiene il sito cercato («ho bloccato facebook.com?»).
  function cercaVoci(tutte, cerca, settings) {
    const parole = piano(cerca).split(/\s+/).filter((w) => w.length >= 3 && !NON_CERCARE.has(w));
    if (!parole.length) return tutte;
    const siti = paroleSito(cerca);
    const dominio = siti.some((w) => /[^.]\.[^.\d]{2,}$/.test(w));
    return tutte.filter((v) => {
      const testo = piano(`${v.nome} ${v.come} ${v.percorso} ${v.titolo} ${sinonimi(v.percorso)}`);
      if (parole.some((w) => combacia(testo, w))) return true;
      const lista = settings ? leggi(settings, v.percorso) : null;
      if (!Array.isArray(lista)) return false;
      // Cercato un sito con la sua estensione, ogni elenco di siti torna: anche per poter dire «non c'è».
      return dominio || lista.some((x) => typeof x === 'string' && sitoCombacia(x, siti));
    });
  }

  // Il valore come lo legge una persona. I segreti non escono mai.
  const MAX_ELENCO = 100;
  // Il modello di una funzione com'è adesso, l'unico conto per la lettura, la conferma e la risposta dopo un cambio:
  // `modelli` sono le catene in uso, `scelti` quelle scelte sopra i Modelli predefiniti (modelliInUso nel main). Un
  // modello ritirato si legge col suo sostituto, quello che parte davvero (SN_CONST.parseModelRefs).
  function modelloAdesso(azione, { modelli, scelti, predefiniti, settings } = {}) {
    const C = global.SN_CONST;
    // Una funzione che parte col modello della chat si racconta con quello (SN_CONST.funzioneDelModello).
    const di = C && C.funzioneDelModello && settings ? C.funzioneDelModello(settings, azione) : azione;
    const raw = String((modelli && modelli[di]) || '');
    const refs = C && C.parseModelRefs ? C.parseModelRefs(raw) : raw.split(',').map((x) => x.trim()).filter(Boolean);
    const da = !predefiniti ? 'nella tua configurazione' : (scelti && has(scelti, di) ? 'scelto da te sopra i Modelli predefiniti' : 'dai Modelli predefiniti');
    return { refs, da: di === azione ? da : `quello della chat, ${da}` };
  }
  function partiLeggibili(azione, inUso) {
    const { refs, da } = modelloAdesso(azione, inUso);
    if (!refs.length) return { testo: 'nessuno', da: inUso.predefiniti ? 'i Modelli predefiniti non ne danno uno' : '' };
    return { testo: `${refs[0]}${refs.length > 1 ? `, ripiego ${refs.slice(1).join(', ')}` : ''}`, da };
  }
  const conDa = (p) => (p.da ? `${p.testo} (${p.da})` : p.testo);
  function modelloLeggibile(azione, inUso = {}) {
    return conDa(partiLeggibili(azione, inUso));
  }
  // Più funzioni insieme (una famiglia): quelle col modello uguale in un gruppo solo, ognuna col suo nome, perché
  // il modello della prima non vale per tutte. Il «da dove» uguale per tutte si dice una volta, in fondo.
  function modelliLeggibili(azioni, inUso = {}, nomi = []) {
    const parti = (azioni || []).map((a) => partiLeggibili(a, inUso));
    if (!parti.length) return '';
    const unDa = new Set(parti.map((p) => p.da)).size === 1;
    const gruppi = new Map();
    parti.forEach((p, i) => {
      const t = unDa ? p.testo : conDa(p);
      if (!gruppi.has(t)) gruppi.set(t, []);
      gruppi.get(t).push(nomi[i] || azioni[i]);
    });
    const corpo = gruppi.size === 1 ? [...gruppi.keys()][0] : [...gruppi].map(([t, n]) => `${n.join(', ')}: ${t}`).join('; ');
    return unDa ? conDa({ testo: corpo, da: parti[0].da }) : corpo;
  }
  function valoreLeggibile(percorso, settings, { tema = 'light', sistema = '', cerca = '' } = {}) {
    const v = leggi(settings, percorso);
    if (has(ALTROVE, percorso) && !Array.isArray(v)) return 'non letto';
    if (percorso.startsWith('themeTokens.')) {
      const T = global.SN_THEME_TOKENS;
      const nome = percorso.slice(12);
      const over = (settings && settings.themeTokens) || {};
      const eff = T && T.effectiveValue ? T.effectiveValue(nome, over, tema) : v;
      const t = T && T.get ? T.get(nome) : null;
      const cat = t && t.category && has(over, t.category) && T.get(t.category);
      const da = has(over, nome) ? 'personalizzato' : (cat ? `segue ${minuscola(cat.label)}` : 'predefinito');
      return `${eff == null ? 'predefinito' : eff} (${da})`;
    }
    // Il livello che vale davvero, col nome e la frase che mostra Preferenze: uno salvato che non si sceglie vale il predefinito.
    if (percorso === 'autonomia.livello' && global.SN_AUTONOMIA) {
      const A = global.SN_AUTONOMIA;
      const info = A.infoLivello(A.livelloAttivo(v));
      return `${info.nome} (id ${info.id}): ${info.frase}`;
    }
    // #1007 — le scelte per applicazione, coi nomi delle tendine; le altre chiedono la prima volta.
    if (percorso === 'altreApp.applicazioni' && global.SN_APP_PERMESSE) {
      const AP = global.SN_APP_PERMESSE;
      const l = AP.scelte(settings).map((x) => `${x.nome} → ${AP.ETICHETTE[x.stato].toLowerCase()}`);
      return l.length ? `${l.join(', ')}; le altre chiedono la prima volta` : 'nessuna scelta: ogni applicazione chiede la prima volta';
    }
    if (percorso === 'paroleBarra') {
      const l = Object.keys(v && typeof v === 'object' ? v : {});
      return l.length ? `${l.slice(0, MAX_ELENCO).join(', ')}${l.length > MAX_ELENCO ? ` e altre ${l.length - MAX_ELENCO}` : ''}` : 'nessuna';
    }
    const K = global.SN_CAMBI;
    const voce = K && K.voce ? K.voce(percorso) : null;
    if (voce && voce.segreto) return v ? 'inserita (il valore non si mostra)' : 'non inserita';
    if (Array.isArray(v)) {
      const tutti = v.filter((x) => typeof x === 'string' && x.trim());
      if (!tutti.length) return 'elenco vuoto';
      // I siti cercati vengono per primi: oltre il tetto restano visibili, ed è questo che promette la nota.
      const siti = paroleSito(cerca);
      const cercati = siti.length ? tutti.filter((x) => sitoCombacia(x, siti)) : [];
      // Un elenco che non è di siti (le categorie della privacy) si legge col nome che gli dà la sua voce.
      const leggi = voce && typeof voce.leggibile === 'function' ? voce.leggibile : sitoLeggibile;
      const l = cercati.concat(tutti.filter((x) => !cercati.includes(x))).map(leggi);
      const altri = l.length > MAX_ELENCO ? ` e altri ${l.length - MAX_ELENCO} (chiedi con una parola del sito per vederli)` : '';
      const trovati = cercati.length ? `, con la ricerca: ${cercati.map(sitoLeggibile).join(', ')}` : '';
      return `${l.length} ${l.length === 1 ? 'voce' : 'voci'}${trovati ? `${trovati}; elenco` : ''}: ${l.slice(0, MAX_ELENCO).join(', ')}${altri}`;
    }
    if (voce && voce.testo) return String(v || '').trim() ? `«${String(v).trim()}»` : 'nessuno';
    // Una scorciatoia di Filo vuota è quella di serie: si dice quale, coi tasti di chi chiede (#842).
    if (percorso.startsWith('scorciatoie.') && global.SN_TASTI) {
      const T = global.SN_TASTI;
      const a = T.AZIONI_FILO.find((x) => `scorciatoie.${x.id}` === percorso);
      if (a) return typeof v === 'string' && v ? T.etichettaFilo(v, sistema || undefined) : `${T.etichettaFilo(a.serie, sistema || undefined)} (di serie)`;
    }
    if (percorso === 'combinazioni') {
      if (!global.SN_COMBINAZIONI && typeof require === 'function') { require('./tasti.js'); require('./disposizioneIcone.js'); require('./combinazioni.js'); }
      const l = global.SN_COMBINAZIONI ? global.SN_COMBINAZIONI.lista(v, sistema || undefined) : [];
      return l.map((c) => `${c.nome}: ${c.etichetta}`).join('; ') || 'nessuna';
    }
    if (percorso === 'terminal.shell' && sistema && sistema !== 'win32' && !['bash', 'sh'].includes(v)) return 'shell di sistema (sh)';
    if (percorso === 'aggiornamenti.installa') {
      const A = global.SN_AGGIORNAMENTI;
      const altrove = A && A.sceltaNonVale ? A.sceltaNonVale() : null;
      if (altrove) return `non vale qui (${altrove})`;
    }
    if (K && K.valore) return K.valore(percorso, v);
    return typeof v === 'boolean' ? (v ? 'sì' : 'no') : String(v == null ? 'nessuno' : v);
  }

  // Le righe che LEGGI_IMPOSTAZIONI restituisce al modello, divise per pagina.
  function selezione(impostazioni, cerca, altrove) {
    const settings = { ...(impostazioni || {}) };
    for (const k of Object.keys(ALTROVE)) if (Array.isArray((altrove || {})[k])) settings[k] = altrove[k];
    const tutte = voci();
    let scelte = cercaVoci(tutte, cerca, settings);
    // Il modello di una funzione si cambia solo con un nome del registro: chi legge l'uno riceve anche l'altro (#1804.2).
    if (scelte.some((v) => v.percorso === 'modelliFunzioni') && !scelte.some((v) => v.percorso === 'registroModelli')) {
      scelte = tutte.filter((v) => scelte.includes(v) || v.percorso === 'registroModelli');
    }
    const nessuna = !!String(cerca || '').trim() && !scelte.length;
    if (nessuna) scelte = tutte;
    return { settings, tutte, scelte, nessuna };
  }
  // I percorsi che una lettura con `cerca` mostrerà: chi deve preparare un dato solo se serve (i prezzi del registro) lo
  // chiede qui, con la stessa ricerca delle righe.
  function percorsiTrovati(impostazioni, { cerca = '', altrove = {} } = {}) {
    return selezione(impostazioni, cerca, altrove).scelte.map((v) => v.percorso);
  }

  function righePerModello(impostazioni, { cerca = '', tema = 'light', sistema = '', altrove = {} } = {}) {
    const { settings, tutte, scelte, nessuna } = selezione(impostazioni, cerca, altrove);
    const righe = [];
    let titolo = null;
    for (const v of scelte) {
      if (v.titolo !== titolo) {
        titolo = v.titolo;
        righe.push(v.pagina ? `${titolo} (pagina)` : `${titolo} (si cambiano dalla chat o dalle loro pagine)`);
      }
      // I valori ammessi stanno qui e non nello strumento (SPEC-CONTESTO § Gli strumenti): li porta una lettura mirata,
      // non l'elenco intero, che resterebbe lungo quanto la descrizione di prima.
      const ammessi = v.ammessi && !nessuna && scelte.length < tutte.length ? `; valori: ${v.ammessi}` : '';
      const chiave = v.come ? ` [${v.come}${ammessi}${v.conferma ? ', chiede conferma' : ''}]` : '';
      righe.push(`- ${v.nome}: ${valoreLeggibile(v.percorso, settings, { tema, sistema, cerca: nessuna ? '' : cerca })}${chiave}`);
    }
    return { righe, trovate: nessuna ? 0 : scelte.length, totale: tutte.length };
  }

  // ── Le pagine aperte seguono un cambio arrivato da altrove (la chat, un'altra scheda) ──
  // `salta(id)`: i campi che l'utente sta toccando. `elenco(id, valore)`: come la pagina scrive un elenco.
  function riallineaPagina(pagina, settings, { doc = global.document, salta = () => false, elenco = null } = {}) {
    const def = PAGINE[pagina];
    const cambiati = [];
    if (!def || !settings || !doc) return cambiati;
    for (const [id, percorso] of Object.entries(def.campi)) {
      const el = doc.getElementById(id);
      if (!el || salta(id, percorso, el)) continue;
      const v = leggi(settings, percorso);
      if (el.type === 'checkbox') {
        if (el.checked !== !!v) { el.checked = !!v; cambiati.push(id); }
      } else if (el.type === 'radio') {
        if (el.value === String(v) && !el.checked) { el.checked = true; cambiati.push(id); }
      } else {
        const testo = Array.isArray(v) ? (elenco ? elenco(id, v) : v.join('\n')) : String(v == null ? '' : v);
        if (el.tagName === 'SELECT' && ![...el.options].some((o) => o.value === testo)) continue;
        if (el.value !== testo) { el.value = testo; cambiati.push(id); }
      }
    }
    return cambiati;
  }

  global.SN_VOCI_IMPOSTAZIONI = {
    PAGINE, ALTROVE, campi, leggi, nomeDi, espandi, voci, cercaVoci, combacia, stessaParola, NON_CERCARE, valoreLeggibile, modelloAdesso, modelloLeggibile, modelliLeggibili, righePerModello, percorsiTrovati, riallineaPagina,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

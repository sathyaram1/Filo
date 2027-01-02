// Importa i moduli background e shared nell'ordine corretto.
// Lo shim chrome.* dev'essere già caricato prima di questo file (lo fa main.js).

const path = require('node:path');

const SHARED = path.join(__dirname, '..', '..', 'shared');
const SVC = __dirname;

// Prima dei moduli condivisi: chi fra loro legge un indirizzo delle prove lo riceve da qui (#1540).
require('../variabiliDiProva');
require(path.join(SHARED, 'fusibiliDelPacchetto.js')); // #1540 — la fila dei fusibili del pacchetto (dati puri)
// La politica sui modelli (#1520): constants.js la riespone, il server la incorpora col bake.
require(path.join(SHARED, 'politicaModelli.js'));
require(path.join(SHARED, 'modelli.js'));
require(path.join(SHARED, 'constants.js'));
// I prompt (#631): SN_CONST.PROMPTS caricherebbe i file alla prima lettura; qui subito, così un file rotto ferma l'avvio.
// Le parti (#3520) prima di chi le compone.
require(path.join(SHARED, 'promptsSelezione.js'));
require(path.join(SHARED, 'promptsImmaginiVoce.js'));
require(path.join(SHARED, 'promptsAiuto.js'));
require(path.join(SHARED, 'promptsAiutoEditor.js'));
require(path.join(SHARED, 'promptsAiutoTurno.js'));
require(path.join(SHARED, 'promptsCorrettore.js'));
require(path.join(SHARED, 'promptsPercorsi.js'));
require(path.join(SHARED, 'promptsChat.js'));
require(path.join(SHARED, 'promptsChatContesto.js'));
require(path.join(SHARED, 'promptsHome.js'));
require(path.join(SHARED, 'promptsMazzi.js'));
require(path.join(SHARED, 'prompts.js'));
// #593 — la porta unica da cui passa il contenuto esterno (pagina, ricerca
// web, percorsi di altri) prima di entrare in un prompt. Va PRIMA di chi la
// usa: pathsSafety in lettura, i prompt di prompts.js a ogni chiamata.
require(path.join(SHARED, 'contenutoEsterno.js'));
// Il marchio della UI di Filo dentro le pagine web: serve ai content script,
// ma sta fra i moduli condivisi e segue l'ordine di tutti gli altri.
require(path.join(SHARED, 'filoUi.js'));
require(path.join(SHARED, 'fontGenerico.js')); // #1342 — carattere scelto → famiglia generica, per i riquadri sui siti
require(path.join(SHARED, 'messages.js'));
require(path.join(SHARED, 'i18n.js'));
// Cronologia appunti: la chiave di una voce e i testi delle sue azioni, uguali
// per il menu "Incolla", la pagina della Sicurezza e chi la tiene su disco (#256).
require(path.join(SHARED, 'clipboardHistory.js'));
require(path.join(SHARED, 'entitaHtml.js'));
require(path.join(SHARED, 'formeAppunti.js')); // #2557 — le forme di una copia e quale prende un campo
// Come si CHIAMA una scorciatoia sulla macchina di chi legge (Ctrl o Cmd):
// serve a chiunque disegni un'etichetta, quindi sta in alto.
require(path.join(SHARED, 'tasti.js'));
// Nomi, disegni e indirizzi delle app che stanno sia nella home sia nella barra: prima di chi li legge.
require(path.join(SHARED, 'appDiFilo.js'));
// Dove sta ogni icona globale (riga, «Altro…», barra laterale): la legge la barra, la scrive il main.
require(path.join(SHARED, 'disposizioneIcone.js'));
require(path.join(SHARED, 'postoInBarra.js'));
require(path.join(SHARED, 'ordineIcone.js')); // #2556 — l'ordine dall'uso del tasto destro
require(path.join(SHARED, 'combinazioni.js')); // #2556 — i tasti dati alle icone: DOPO tasti e disposizioneIcone
require(path.join(SHARED, 'appEsterne.js')); // #482.1 — le app che una pagina può aprire dopo un sì
require(path.join(SHARED, 'grigliaApp.js')); // #4298 — i posti di una griglia di app: home e barra destra (logica pura)
require(path.join(SHARED, 'pannelliApp.js')); // #1433 — il pannello di destra delle app: cataloghi e mosse (logica pura)
require(path.join(SHARED, 'fotoModifiche.js')); // #3489 — le modifiche a una foto come dati: i passi salvati e il nome della copia
require(path.join(SHARED, 'datiPersonali.js')); // #3489 — dove stanno i dati personali in una foto: tipi noti e riquadri
require(path.join(SHARED, 'limiteFile.js')); // #3489 — il peso massimo e i formati scritti accanto al campo di un sito
require(path.join(SHARED, 'linguaggiCodice.js')); // #1435 — i tipi dei file di codice: vista codice e associazioni
require(path.join(SHARED, 'foglioLettura.js')); // #3495 — quali file apre il lettore dei fogli (li legge la sua pagina)
// "Il cursore è in un campo di testo?": la regola che decide se Ctrl/Cmd+Z
// annulla o torna indietro. La barra dei menu la manda a valutare nelle pagine
// (src/main/menu.js), i content script la chiamano direttamente.
require(path.join(SHARED, 'campoTesto.js'));
require(path.join(SHARED, 'testoScritto.js')); // #2378.4 — quando un testo è arrivato al sito, e i caratteri che non si vedono
require(path.join(SHARED, 'schedeInChat.js')); // #2085 — la forma delle schede lasciate in una chat
require(path.join(SHARED, 'timeFormat.js'));
require(path.join(SHARED, 'numeri.js')); // #1261 — importi, dimensioni e durate in italiano: PRIMA di chi li scrive
require(path.join(SHARED, 'suoneriaTempi.js')); // #1267 — fasi della suoneria che si calma: per il guardiano delle sveglie e le preferenze
require(path.join(SHARED, 'modelCaps.js'));
require(path.join(SHARED, 'ordineHost.js')); // #1371 — il tempo atteso per modello e host, e l'ordine che ne esce (logica pura)
// Va PRIMA dell'editor delle catene, che da qui prende l'elenco delle funzioni impostabili.
require(path.join(SHARED, 'modelUsage.js'));
require(path.join(SHARED, 'profiloLeggero.js')); // #3148 — il profilo della modalità leggera, dopo le azioni
require(path.join(SHARED, 'immaginiModelli.js')); // #3497 — i modelli di partenza per creare immagini, prima di chi fonde la configurazione
require(path.join(SHARED, 'sfondoHome.js')); // #3498 — lo sfondo della home chiesto a parole: misure, tetti, carosello (logica pura)
require(path.join(SHARED, 'contatoriLettura.js')); // #3801 — le forme di usi, errori e spesa, le stesse che legge il server: prima dei contatori
require(path.join(SHARED, 'contatoriGiornalieri.js')); // #969 — i contatori giornalieri: elenchi chiusi e forma del documento
require(path.join(SHARED, 'contatoriFinestra.js')); // #1470 — i contatori della finestra, dopo quelli che ne danno gli errori
require(path.join(SHARED, 'contatoriSicurezza.js')); // #1474 — i contatori della sicurezza, dopo quelli che ne danno le funzioni
require(path.join(SHARED, 'contatoriHomePagina.js')); // #1473 — i contatori della home e degli automatismi, dopo quelli che ne danno i passi
require(path.join(SHARED, 'contatoriStrade.js')); // #1468 — i contatori delle strade, dopo i tasti che ne danno indietro e avanti
require(path.join(SHARED, 'contatoriGuardiano.js')); // #4508 — i contatori del guardiano, dopo quelli che ne danno tipi, livelli, costi e fasce
require(path.join(SHARED, 'contatoriTempi.js')); // #3181 — i tempi di risposta per elemento, dopo i contatori dell'ora
require(path.join(SHARED, 'contatoriServizio.js')); // #1472 — i contatori del servizio, dopo quelli che ne danno funzioni e tetti
require(path.join(SHARED, 'gestiContati.js')); // #1471 — i gesti contati: segno dei trascinamenti, nome letto su un'icona
// Elenco delle funzioni impostabili + le loro etichette: serve al main per
// chiamare una funzione scoperta con lo STESSO nome che l'utente legge nelle
// Opzioni (il messaggio d'errore gli dice di andare lì). Il modulo tocca il DOM
// solo dentro le funzioni di rendering, mai al caricamento.
require(path.join(SHARED, 'modelChainEditor.js'));
require(path.join(SHARED, 'storage.js'));
require(path.join(SHARED, 'themeTokens.js'));
require(path.join(SHARED, 'tabColor.js'));
require(path.join(SHARED, 'tabTriage.js')); // §2.1 — candidati/dedup riordino schede (logica pura)
require(path.join(SHARED, 'downloadTabs.js')); // #412/#441 — schede usa e getta dei download (logica pura)
require(path.join(SHARED, 'piattaformeCondivise.js')); // #1427 — chi ospita i file di chiunque (prima di stessoSito)
require(path.join(SHARED, 'stessoSito.js')); // #876 — «stesso sito» e Public Suffix List: prima di eseguibili e preferences
require(path.join(SHARED, 'dominiGoogle.js')); // #1123 — i domini di Google sono un accesso solo (dopo stessoSito)
require(path.join(SHARED, 'youtubeNocookie.js')); // #755 — gli embed di YouTube verso youtube-nocookie.com
require(path.join(SHARED, 'precarico.js')); // #1985 — quali link si precaricano e quando (dopo stessoSito)
require(path.join(SHARED, 'accessoFisso.js')); // #1808 — la password dell'accesso fisso, per la pulizia delle schede
require(path.join(SHARED, 'nomiSito.js')); // #590 — quando un dominio scritto a mano è valido, e come si legge (prima di eseguibili)
require(path.join(SHARED, 'scriviOvunque.js')); // #4303 — dove non si apre la barra di chi scrive (dopo nomiSito, prima di preferences)
require(path.join(SHARED, 'fiducia.js')); // #534 — mittenti e siti fidati (dopo nomiSito)
require(path.join(SHARED, 'categorieSiti.js')); // #984 — le categorie di siti bloccate a parole (prima di preferences)
require(path.join(SHARED, 'riquadriNascosti.js')); // #576.2 — i riquadri nascosti per sito (prima di preferences e cambi)
require(path.join(SHARED, 'restanoAperte.js')); // #1695 — perché una scheda resta aperta dopo una chiusura in blocco
require(path.join(SHARED, 'pagineDelicate.js')); // #1004 — cosa una pagina è: posta, banca, sanità, con un campo password
require(path.join(SHARED, 'livelliPrivacy.js')); // #1589 — quanto parte da solo verso i modelli, la regola unica
require(path.join(SHARED, 'eseguibili.js')); // #588 — quali file il sistema ESEGUE (logica pura)
require(path.join(SHARED, 'scaricamentiAvanzamento.js')); // #1287 — velocità e tempo che resta di uno scaricamento (logica pura)
require(path.join(SHARED, 'nomiFile.js')); // #950 — nome sensato ai file dell'utente (logica pura)
require(path.join(SHARED, 'cercaInArchivio.js')); // #3496 — come si confrontano le parole cercate in un archivio
// #585 — pulizia e incapsulamento dei percorsi condivisi. Va PRIMA di paths.js
// (che la usa in scrittura) e di handlers.js (che la usa in lettura).
require(path.join(SHARED, 'pathsSafety.js'));
require(path.join(SHARED, 'paths.js'));
// Va PRIMA di filoMemory, che gli passa lo stato letto dallo storage.
require(path.join(SHARED, 'onboarding.js'));
require(path.join(SHARED, 'quaderno.js')); // #872 — fonti delle memorie e righe tolte (logica pura), prima di filoMemory
require(path.join(SHARED, 'memorie.js')); // #1565 — indice delle memorie per argomento e riordino (logica pura), prima di filoMemory
require(path.join(SHARED, 'filoMemory.js'));
// Ora, batteria, rete e Bluetooth a parole: lo legge filoState per lo STATO, e la home per le sue voci.
require(path.join(SHARED, 'sistema.js'));
require(path.join(SHARED, 'avvisiCentro.js')); // #4306 — gli avvisi al centro: soglie, pesi, coda (logica pura)
require(path.join(SHARED, 'reteMigliore.js')); // #4309 — quando e verso quale rete Wi-Fi si passa, e lo storico (logica pura)
require(path.join(SHARED, 'batteria.js')); // #2407 — quanto dura, la curva, chi consuma (logica pura)
require(path.join(SHARED, 'pila.js')); // #4318 — la pila disegnata, il colore e la frase
require(path.join(SHARED, 'filoState.js'));
require(path.join(SHARED, 'azioniScaricamento.js')); // #2817 — azioni e stati di un file scaricato: li legge carteHome
require(path.join(SHARED, 'carteHome.js')); // #870 — carte della home: catalogo e mosse (logica pura)
require(path.join(SHARED, 'aspettoSchede.js')); // #4472 — icona, colore e nome di una scheda (logica pura, dopo carteHome: il resto lo carica da sé)
require(path.join(SHARED, 'doppioTocco.js')); // #2372 — lettere col doppio tocco nella home (logica pura, dopo carteHome)
require(path.join(SHARED, 'doppioCtrl.js')); // #2377 — il doppio Ctrl e le sue lettere (logica pura, dopo carteHome)
require(path.join(SHARED, 'paroleBarra.js')); // #3450 — le parole imparate dalla barra della home (logica pura)
require(path.join(SHARED, 'riflessione.js')); // #3450 — quando parte la riflessione, cosa può, quanto spende (logica pura)
require(path.join(SHARED, 'saluteComputer.js')); // #4268 — la salute del computer: cosa può entrare nel piano, e le frasi coi numeri (logica pura)
require(path.join(SHARED, 'saluteSistema.js')); // #4269 — la parte che chiede l'amministratore: Windows, driver, programmi, BIOS (logica pura)
require(path.join(SHARED, 'riavvioPc.js')); // #4308 — quando si può riavviare il computer, e le frasi (logica pura)
require(path.join(SHARED, 'compitiRicorrenti.js')); // #3452 — i compiti ricorrenti: cadenze, novità, tetto, certezza di un bonus (logica pura)
require(path.join(SHARED, 'registrazione.js')); // #2373 — la registrazione dello schermo: tracce, file, disco (logica pura)
require(path.join(SHARED, 'tastieraSchermo.js')); // #1982 — la tastiera su schermo: tasti, misure, impostazioni (logica pura)
require(path.join(SHARED, 'barraSiti.js')); // #1803 — barra dei siti della nuova scheda: voci e mosse (logica pura)
// #525 — archivio delle chat con Filo: titoli, tipi, ricerca (logica pura).
// Va PRIMA di services/filoChats.js, che ci si appoggia per scrivere.
require(path.join(SHARED, 'filoMarkdown.js'));  // #418 — come si legge una risposta di Filo: lo chiede rispostaA per un passo citato
require(path.join(SHARED, 'rispostaA.js'));  // #1620 — la risposta a un messaggio preciso: riferimento e citazione
require(path.join(SHARED, 'esitoAzione.js'));  // #1294 — com'è andata ogni azione, per l'archivio delle chat
require(path.join(SHARED, 'righeFermate.js'));  // #4501 — cosa non ha fatto un'azione fermata dal guardiano
require(path.join(SHARED, 'righeAttivita.js'));  // #1294 — le parole del diario, uguali in diretta e nella chat riaperta
require(path.join(SHARED, 'chatArchive.js'));
require(path.join(SHARED, 'filoEventi.js'));  // #866 — forma degli eventi del filo: prima di services/ilFilo.js
require(path.join(SHARED, 'filoAccaduti.js'));  // #1561 — cosa di azioni, sistema ed editor entra nel filo (logica pura)
require(path.join(SHARED, 'filoApp.js'));  // #974 — le chat delle app come righe ripiegate del filo (logica pura)
require(path.join(SHARED, 'filoCoda.js'));  // #869 — la home come coda del filo: righe, pezzi, ricerca (logica pura)
require(path.join(SHARED, 'filoFinestraModello.js'));  // le misure della finestra del modello, esposte da filoContesto
require(path.join(SHARED, 'paroleDellUtente.js'));  // #3497 — quali messaggi ha scritto l'utente, per le uscite
require(path.join(SHARED, 'filoContesto.js'));  // #868 — il tratto del filo che la chat ha davanti (logica pura)
require(path.join(SHARED, 'immaginePrincipale.js'));  // #2371 — l'immagine della pagina che cercano Aiuto e chat
require(path.join(SHARED, 'commentiPagina.js'));  // #3018 — i commenti caricati della pagina, per l'Aiuto
require(path.join(SHARED, 'commentiRaccolta.js'));  // #3063 — la raccolta di tutti i commenti: DOPO commentiPagina.js
require(path.join(SHARED, 'filoTrattoVivo.js'));  // #1562 — il CONTESTO dell'utente fotografato e quello che succede fra i messaggi (logica pura)
require(path.join(SHARED, 'filoCompattazione.js'));  // #1563 — la compattazione del filo a livelli (logica pura)
require(path.join(SHARED, 'lunghezzaRisposte.js'));  // #1097.3 — il tetto delle risposte dei modelli per famiglia di funzioni
require(path.join(SHARED, 'dashboardRefresh.js'));
require(path.join(SHARED, 'manutenzioneRegole.js')); // #2825 — le regole dell'interruttore, le stesse del server
require(path.join(SHARED, 'manutenzione.js')); // #2825 — la sola lettura del server: prima di feedback, che la chiede
require(path.join(SHARED, 'feedback.js'));
require(path.join(SHARED, 'feedbackAttachTypes.js'));
require(path.join(SHARED, 'allegatiSegnalazione.js')); // #1668 — gli allegati di una segnalazione mandata dalla chat
require(path.join(SHARED, 'feedbackL0.js')); // #1403 — la rilettura del feedback prima dell'invio
require(path.join(SHARED, 'feedbackMine.js')); // #678 — il registro dei feedback mandati da questa installazione
require(path.join(SHARED, 'feedbackLive.js')); // confronto versioni + fusione per l'aggiornamento continuo della dashboard
require(path.join(SHARED, 'feedbackTransitions.js')); // DATI della macchina a stati (fonte unica)
require(path.join(SHARED, 'ambiti.js')); // #1153 — operazioni e ambiti dei biglietti (fonte unica, incorporata dal server); prima di domande per le etichette
require(path.join(SHARED, 'domande.js')); // #1149 — azioni delle domande all'owner come dati (fonte unica, incorporata dal server)
require(path.join(SHARED, 'mittenti.js')); // #1162 — classe del mittente, solo statistica (fonte unica, incorporata dal server)
require(path.join(SHARED, 'feedbackAndamento.js')); // #3115 — forma delle fotografie del giorno, che il main filtra
require(path.join(SHARED, 'feedbackStatus.js')); // prima di manageReview: vocabolario stati (consuma i dati qui sopra)
require(path.join(SHARED, 'feedbackAttese.js')); // #903 — «aspetta #N»: prima di manageReview, che ne fa una sezione
require(path.join(SHARED, 'filaQuanto.js')); // #3034 — quanto manca in fila: la risposta del server ripulita per Gestione
require(path.join(SHARED, 'memoGestione.js')); // #3413 — prima di manageReview, che lo usa
require(path.join(SHARED, 'righeRidotte.js')); // #3413 — la riga leggera che la lista della Gestione riceve
require(path.join(SHARED, 'manageReview.js'));
require(path.join(SHARED, 'appGestione.js')); // #4302 — le app di Gestione scritte da un modello: dati che entrano, dati che escono
require(path.join(SHARED, 'manageSearch.js')); // #1118 — la ricerca fra i feedback: il classificatore gira nel main
require(path.join(SHARED, 'feedbackClientIdHash.js')); // prima di feedbackPublicView: l'impronta della scheda (#583)
require(path.join(SHARED, 'feedbackPublicView.js')); // dopo manageReview: lo usa
require(path.join(SHARED, 'testoDeiCampi.js')); // #2378 — le durate del testo dei campi: PRIMA di preferences, che le offre alla chat
require(path.join(SHARED, 'appPermesse.js')); // #1007 — quali applicazioni Filo può guardare e usare: PRIMA di preferences
// #3523 — le voci di preferences.js, un file per area: PRIMA di lui, che le unisce. Comuni ed elenchi servono agli altri.
require(path.join(SHARED, 'preferenzeComuni.js'));
require(path.join(SHARED, 'preferenzeElenchi.js'));
require(path.join(SHARED, 'preferenzeAspetto.js'));
require(path.join(SHARED, 'preferenzeAutonomia.js'));
require(path.join(SHARED, 'preferenzeAvvisiCentro.js'));
require(path.join(SHARED, 'preferenzeBluetooth.js'));
require(path.join(SHARED, 'preferenzeBordi.js'));
require(path.join(SHARED, 'preferenzeCampi.js'));
require(path.join(SHARED, 'preferenzeCartelle.js'));
require(path.join(SHARED, 'preferenzeCategorie.js'));
require(path.join(SHARED, 'preferenzeChat.js'));
require(path.join(SHARED, 'preferenzeLettore.js')); // #3493 — le voci del lettore dei file: PRIMA di preferenzeComputer, che le unisce alle sue
require(path.join(SHARED, 'preferenzeComputer.js'));
require(path.join(SHARED, 'preferenzeCorrettore.js'));
require(path.join(SHARED, 'preferenzeLettoreAudio.js'));
require(path.join(SHARED, 'preferenzeModelli.js'));
require(path.join(SHARED, 'preferenzePagine.js'));
require(path.join(SHARED, 'preferenzePrivacy.js'));
require(path.join(SHARED, 'preferenzeRete.js'));
require(path.join(SHARED, 'preferenzeSchede.js'));
require(path.join(SHARED, 'preferenzeSicurezza.js'));
require(path.join(SHARED, 'preferenzeSiti.js'));
require(path.join(SHARED, 'preferenzeSuoni.js'));
require(path.join(SHARED, 'preferenzeTasti.js'));
require(path.join(SHARED, 'preferenzeVoce.js'));
require(path.join(SHARED, 'preferences.js'));
require(path.join(SHARED, 'calendarEvent.js')); // evento proposto in chat → .ics per il calendario del computer
require(path.join(SHARED, 'cmdClassify.js')); // #2493 — carica da sé le sue parti (cmdBase, cmdGit…), nel loro ordine
require(path.join(SHARED, 'targetClassify.js')); // #780 — il livello di un gesto sulle altre applicazioni, dal bersaglio
require(path.join(SHARED, 'indirizziIp.js')); // #1528 — come si legge un IPv6: PRIMA di urlNav, che lo usa
require(path.join(SHARED, 'urlNav.js'));  // #398 — testo→indirizzo (normalizeUrl/looksLikeAddress), condiviso main+dashboard
require(path.join(SHARED, 'verbiDiCambio.js')); // #2678.19 — i verbi di cambio: PRIMA di guardianoStatico, che li usa
require(path.join(SHARED, 'formeChiave.js')); // #3154 — le forme delle chiavi: PRIMA di guardianoStatico, che le usa
require(path.join(SHARED, 'guardianoStatico.js')); // #810 — forme dei segreti: prima della porta delle uscite
require(path.join(SHARED, 'campiSegreti.js')); // #810.7 — campi che non vanno al modello: il main li cerca anche nei riquadri
require(path.join(SHARED, 'indirizziDelComando.js')); // #2293 — gli indirizzi di un comando: prima della porta delle uscite
require(path.join(SHARED, 'contestoAzioni.js')); // #3784 — cosa le azioni hanno portato nel contesto: PRIMA di urlExfil, che lo usa
require(path.join(SHARED, 'urlExfil.js'));
require(path.join(SHARED, 'scritturaAltraApp.js')); // #783 — da dove viene il testo che Filo scrive in un'altra applicazione
require(path.join(SHARED, 'riservatiNelTesto.js')); // #1589.8 — le password scritte a mano: correttore e pavimento
require(path.join(SHARED, 'spiegaPassword.js')); // #2678.11 — quando le parole dopo il nome della password la spiegano
require(path.join(SHARED, 'nomiDiChiave.js')); // #2695.15 — dal nome di un campo se il valore è una password o un segreto
require(path.join(SHARED, 'etichetteMaiuscole.js')); // #1834 — «Codice Abbonamento» e «Event code»: li dice comuni il dizionario
require(path.join(SHARED, 'etichetteSegrete.js')); // #3183 — i nomi della password e del CVV: prima del pavimento
require(path.join(SHARED, 'tabelleSegrete.js')); // #2668 — le tabelle e i CSV con una colonna di password: prima del pavimento
require(path.join(SHARED, 'pavimento.js')); // #1589 — cosa non esce mai verso un modello, a nessun livello (dopo guardianoStatico)
require(path.join(SHARED, 'sitiComuni.js')); // #553 — gli indirizzi che il modello può scrivere a memoria
require(path.join(SHARED, 'sitiNoti.js')); // #4023 — il sito dalle prime lettere o da un nome scritto male (dopo sitiComuni)
require(path.join(SHARED, 'fontiCitate.js')); // #2383 — le fonti citate nelle risposte, controllate (dopo sitiComuni)
require(path.join(SHARED, 'immaginiRisposta.js')); // #2272 — le immagini nelle risposte, controllate (dopo fontiCitate)
require(path.join(SHARED, 'rifiutoModello.js')); // #2923 — il rifiuto del modello e la sua uscita (dopo urlNav)
require(path.join(SHARED, 'rispostaAPezzi.js')); // #1167.2 — la risposta scritta in più giri, senza ripetizioni
require(path.join(SHARED, 'netError.js'));  // #327 — pagina d'errore di rete (tabs.js + filo://error)
require(path.join(SHARED, 'chatErrors.js'));  // #360 — errore tecnico → frase per l'utente in chat
require(path.join(SHARED, 'codaAdattiva.js'));  // #1118 — lavori in parallelo che rallentano ai 429: prima del cancello dei modelli
require(path.join(SHARED, 'limiteSettimanale.js')); // #3148 — percentuale, azzeramento e modalità leggera (prima di wallet)
require(path.join(SHARED, 'ingressoLibero.js')); // #3148 — il posto chiesto senza invito e la lista d'attesa
require(path.join(SHARED, 'wallet.js'));      // #598 — chiave personale e propria: 402, ripiego, inviti
require(path.join(SHARED, 'manopoleLimite.js')); // #3148 — manopole dell'owner in config/credits, limiti del server
require(path.join(SHARED, 'stimaCosto.js'));  // #819 — quanto costa un uso tipico di una funzione con un modello
// #652 — una manopola numerica: controllo del numero e frase di rifiuto. La
// parte pura serve anche al main, che rifiuta gli stessi valori della pagina.
require(path.join(SHARED, 'campoNumero.js'));
// Come partono le sessioni delle routine: stesse regole in pagina e nel main.
require(path.join(SHARED, 'routineSessioni.js'));
require(path.join(SHARED, 'routineCrediti.js'));  // #1356 — i numeri dell'owner sui crediti: stesse regole in pagina e nel main
require(path.join(SHARED, 'routineChiavi.js'));  // #1926 — le parole d'ordine del server: stesse regole in pagina, nel main e nello script
require(path.join(SHARED, 'storicoGiri.js'));  // #1926 — i totali dei giri di verifica: stesse regole in pagina e nello script
require(path.join(SHARED, 'routineChiusura.js'));  // #1926 — la domanda di fine sessione delle routine: in pagina, nel main e nello script
require(path.join(SHARED, 'manutentoreOrdine.js'));  // #1926 — l'ordine del manutentore: in pagina, nel main e nello script
require(path.join(SHARED, 'routineModelli.js'));  // #1193 — modello e sforzo per fase: stesse regole in pagina e nel main
require(path.join(SHARED, 'consegna.js'));  // #2506 — cosa parte dopo la consegna, per classe: stesse regole in pagina, main e server
require(path.join(SHARED, 'spesaGiudici.js'));  // #1515 — tetto di spesa dei giudici: stesse regole in pagina e nel main
require(path.join(SHARED, 'compiti.js'));  // #1196 — i compiti delle routine: stesse regole in pagina, nel main e nello script
require(path.join(SHARED, 'ricorrenti.js'));  // #1153 — cadenza dei compiti ricorrenti (fonte unica, incorporata dal server)
require(path.join(SHARED, 'calcMarkers.js'));  // #724.1 — calcolatrice dei marker [[calc:]]: la chat li risolve nel main
// #711 — cosa dichiara un'immagine sulla propria origine, letto dai suoi byte.
// Usa node:crypto per verificare le firme: vive solo dove Node c'è (main).
require(path.join(SHARED, 'provenienzaImmagine.js'));
require(path.join(SHARED, 'misureImmagine.js'));  // le misure di PNG e JPEG dai byte: impronta, marchi e foto doppie leggono da qui
require(path.join(SHARED, 'marchiInvisibili.js'));  // #889 — i marchi aperti nei pixel: li legge il thread di provenienzaIsolata
require(path.join(SHARED, 'streamingJson.js'));  // #420 — estrae il campo "text" mentre il JSON di risposta arriva in streaming
// #530 — la regola «Filo può fare X?» come dati: prima del registro, che le passa gli ingressi.
require(path.join(SHARED, 'autonomia.js'));
require(path.join(SHARED, 'consiglioAutonomia.js'));  // #811 — il consiglio a chi conferma tutto al volo: rifà la regola di autonomia.js
require(path.join(SHARED, 'traduzioneDellaPagina.js'));  // #504 — le risposte della pagina sulla traduzione: chat, Aiuto e pagina
require(path.join(SHARED, 'agirePagina.js'));  // #575 — acquisti, invii, accessi e credenziali nelle pagine: prima del registro
require(path.join(SHARED, 'destinatari.js'));  // #2187 — a quante persone va un invio: prima del registro
require(path.join(SHARED, 'riquadroAltraApp.js'));  // #781 — costo e riquadro di computer(usa): prima del registro
// Il registro delle azioni, un pezzo per area (#3521): prima di chi li unisce, nell'ordine in cui si servono.
require(path.join(SHARED, 'actionLevelsComuni.js'));
require(path.join(SHARED, 'actionLevelsSiti.js'));
require(path.join(SHARED, 'actionLevelsFile.js'));
require(path.join(SHARED, 'actionLevelsTempo.js'));
require(path.join(SHARED, 'actionLevelsMemoria.js'));
require(path.join(SHARED, 'actionLevelsImpostazioni.js'));
require(path.join(SHARED, 'actionLevelsSchede.js'));
require(path.join(SHARED, 'actionLevelsPosta.js'));
require(path.join(SHARED, 'actionLevelsTerminale.js'));
require(path.join(SHARED, 'actionLevelsHome.js'));
require(path.join(SHARED, 'actionLevelsSistema.js'));
require(path.join(SHARED, 'actionLevelsTurno.js'));
require(path.join(SHARED, 'actionLevels.js'));
require(path.join(SHARED, 'azioniPerModello.js'));  // come un'azione torna al modello: «voce N» e testi salvati recintati (#592.4)
require(path.join(SHARED, 'actionTools.js'));  // le azioni come strumenti del modello (tool calling nativo)
require(path.join(SHARED, 'guardiano.js'));  // #4500 — cosa vede il guardiano di indirizzi e ricordi, e come si legge la sua risposta
require(path.join(SHARED, 'corsiaVeloce.js'));  // #1376 — il catalogo delle intenzioni della corsia veloce della chat
require(path.join(SHARED, 'domandeTurno.js'));  // #3269 — cosa serve a un turno, chiesto sul solo messaggio dell'utente
require(path.join(SHARED, 'postaMemoria.js'));  // #535 — la memoria della posta: voci, provenienza, ricerca (logica pura)
require(path.join(SHARED, 'postaNotifiche.js'));  // #535 — gli avvisi nati da una mail (dopo guardianoStatico e postaMemoria)
require(path.join(SHARED, 'postaCoda.js'));  // #535 — la coda del giro: parallelo, riprove, contatore (logica pura)
require(path.join(SHARED, 'postaCompito.js'));  // #535 — le istruzioni e il perimetro del compito che legge una mail (dopo actionTools)
require(path.join(SHARED, 'pageRestyle.js'));
require(path.join(SHARED, 'osservaScheda.js'));  // #2876 — la scheda osservata: righe nuove, orologi, cornice (logica pura)
require(path.join(SHARED, 'osservaChat.js'));  // #2984 — le app di messaggi osservate chat per chat (logica pura)
require(path.join(SHARED, 'zoomPagina.js'));  // zoom della pagina: passo, limiti, livello↔percentuale (una regola sola per tasti e chat)
require(path.join(SHARED, 'pagineFilo.js'));  // i nomi delle pagine di Filo per host: prima di cambi.js
require(path.join(SHARED, 'cambi.js'));  // #867 — i cambi di stato come eventi del filo: frasi, confronto, annullo (logica pura)
require(path.join(SHARED, 'impostazioniGestioneModelli.js'));  // #2249 — le voci di Impostazioni predefinite: prima di chi le raccoglie
require(path.join(SHARED, 'versioniRitirate.js'));  // #2120 — le versioni ritirate: numeri, controlli e voce per la chat dell'owner
require(path.join(SHARED, 'impostazioniGestione.js'));  // #2249 — le impostazioni di Gestione che la chat dell'owner legge e cambia
require(path.join(SHARED, 'configModelli.js'));  // #3305 — la configurazione dei modelli che non arriva: motivi e frase
require(path.join(SHARED, 'firestoreValori.js'));  // #3305 — i valori dei documenti Firestore, per l'app e la pubblicazione
require(path.join(SHARED, 'vociImpostazioni.js'));  // #949 — le voci delle pagine delle impostazioni: cosa legge e cambia la chat
require(path.join(SHARED, 'registroPerChat.js'));  // #1602 — il registro dei modelli come lo legge la chat
require(path.join(SHARED, 'ttsChunk.js'));
require(path.join(SHARED, 'ttsCache.js'));
require(path.join(SHARED, 'ttsVoices.js'));
require(path.join(SHARED, 'pulsantiPreferenze.js'));  // #1619 — i pulsanti delle Preferenze chiesti in chat
require(path.join(SHARED, 'elencoImpostazioni.js'));  // #3072 — ogni impostazione: tipo, valori, se la partenza cambia da remoto (dopo cambi e ttsVoices)
require(path.join(SHARED, 'partenze.js'));  // #3072 — codice, owner, scelta dell'utente: chi vince (logica pura)
require(path.join(SHARED, 'dictationSegmenter.js'));
require(path.join(SHARED, 'trascriviMedia.js'));  // #1815 — pezzi e tetti della trascrizione di un audio intero
require(path.join(SHARED, 'lettoreAudio.js'));  // #3492 — il lettore audio: formati, musica o parlato, frasi, coda (logica pura)
require(path.join(SHARED, 'lettoreVideo.js'));  // #3491 — il lettore dei file video: ripresa, proposte, strumenti, comandi della chat
// Solo nei test: l'app non ha modelli scritti nel codice.
if (process.env.NODE_ENV === 'test') {
  try { require(path.join(__dirname, '..', '..', '..', 'tests', 'fixtures', 'testModels.js')); } catch (e) { console.warn('[loader] testModels non caricato:', e.message); }
}
require(path.join(SHARED, 'patchNotes.js'));
require(path.join(SHARED, 'novita.js'));  // #1956 — la pagina Novità: versioni uscite e filtro (logica pura)
require(path.join(SHARED, 'capabilities.js'));
require(path.join(SHARED, 'serviziEsterni.js'));  // #849 — i servizi esterni che Filo contatta, come dati
// Documenti di trasparenza (generati da transparency/*.md): servono all'agente
// per rispondere quando l'utente chiede conto di una scelta. Il gemello
// transparencyUi.js NON si carica qui: è codice di pagina, tocca il DOM.
require(path.join(SHARED, 'transparency.js'));
require(path.join(SHARED, 'segnalazioneAnonima.js'));  // #1669 — chi è l'utente non entra nelle segnalazioni scritte da Filo
require(path.join(SHARED, 'lamentele.js'));  // chi dice che una funzione non gli va, e quale: gli attrezzi glieli dà autoFeedback
require(path.join(SHARED, 'propostaSegnalazione.js'));  // #360 — dipende da segnalazioneAnonima
require(path.join(SHARED, 'autoFeedback.js'));  // F4 — dipende da capabilities e da propostaSegnalazione
require(path.join(SHARED, 'novitaInArrivo.js'));  // #3487 — cosa porta la versione uscita e non installata; dipende da patchNotes
require(path.join(SHARED, 'feedbackPublicKey.js'));
require(path.join(SHARED, 'feedbackCrypto.js'));
require(path.join(SHARED, 'feedbackImage.js'));
require(path.join(SHARED, 'spellLanguages.js'));
require(path.join(SHARED, 'decks.js'));
require(path.join(SHARED, 'deckModifiche.js')); // #977 — annulla e rifai sui mazzi (dipende da SN_DECKS)
require(path.join(SHARED, 'deckStats.js'));    // dipende da SN_DECKS (tipoOf)
require(path.join(SHARED, 'scryfallQuery.js'));
require(path.join(SHARED, 'deckOpinions.js')); // pareri/auto-tag (logica pura)
require(path.join(SHARED, 'deckImportExport.js')); // parser rigido testo↔carte (logica pura)
require(path.join(SHARED, 'deckChat.js'));     // chat per mazzo: cosa si conserva (logica pura)
require(path.join(SHARED, 'riferimentiChat.js')); // #1381.1 — i riferimenti trascinati, per il titolo di una conversazione che ne ha
require(path.join(SHARED, 'composizioneChat.js')); // #1700.1 — la forma di un messaggio della home, per i seguiti in attesa
require(path.join(SHARED, 'chatPura.js'));     // #1381 — la Chat pura: conversazioni e cosa vede ogni modello (logica pura)
require(path.join(SHARED, 'scacchissimi.js')); // #1378 — i modelli sfidabili nel gioco e la forma di una richiesta (logica pura)
require(path.join(SHARED, 'editorStore.js'));   // collezione file editor (logica pura)
require(path.join(SHARED, 'editorVersions.js')); // storico/punti di ripristino (logica pura)
require(path.join(SHARED, 'editorNotes.js'));   // appunti di Filo dentro i file editor (dipende dai due sopra)
require(path.join(SHARED, 'editorSummary.js')); // riassunto per file + estrazione testo (logica pura, #379.5)
require(path.join(SVC, 'providers', 'openrouter.js'));
require(path.join(SVC, 'providers', 'index.js'));
require(path.join(SVC, 'modelGate.js')); // l'unica strada verso i fornitori: limite, costo, chi ha servito (#591)
require(path.join(SVC, 'feedbackOutbox.js')); // #341 — coda invio feedback offline (dipende da SN_FEEDBACK + SN_STORAGE)
require(path.join(SVC, 'costTracker.js'));
require(path.join(SVC, 'savedPages.js'));
require(path.join(SVC, 'historyStore.js'));
require(path.join(SVC, 'velocitaHost.js')); // #1371 — «Più veloce» coi tempi della cronologia, chiesto da modelGate a ogni chiamata
require(path.join(SVC, 'cacheSiti.js'));  // #825.1 — la cache dei siti cancellati, per archivio e filo
require(path.join(SVC, 'archivedTabs.js'));
require(path.join(SVC, 'segnalazioniMie.js')); // #986 — la copia locale delle segnalazioni mandate da qui
require(path.join(SVC, 'ilFilo.js'));     // #866 — la linea del tempo: l'unico che legge e scrive il suo file
require(path.join(SVC, 'filoChats.js'));  // #525 — dipende da SN_CHAT_ARCHIVE e SN_IL_FILO
require(path.join(SVC, 'conversazioniApp.js'));  // #974 — dipende da SN_FILO_APP, SN_IL_FILO e SN_FILO_CHATS
require(path.join(SVC, 'deckStore.js'));   // dipende da SN_DECKS (shared/decks.js)
require(path.join(SVC, 'scryfall.js'));    // dipende da SN_SCRYFALL_Q (shared/scryfallQuery.js)
require(path.join(SVC, 'deckOpinions.js')); // dipende da SN_DECK_OPINIONS + SN_SCRYFALL_Q
require(path.join(SVC, 'deckChats.js'));   // dipende da SN_DECK_CHAT + SN_DECK_STORE
require(path.join(SVC, 'aiCache.js'));
require(path.join(SVC, 'pathsCollector.js'));
require(path.join(SVC, 'llmsTxt.js'));
require(path.join(SVC, 'webSearch.js'));
require(path.join(SVC, 'fxRates.js'));
require(path.join(SVC, 'statoSistema.js')); // batteria, rete, Bluetooth del computer: SN_SISTEMA_MAIN per lo STATO
require(path.join(SVC, 'comandiSistema.js')); // #874 volume, Bluetooth e Wi-Fi a comando: SN_COMANDI_SISTEMA
require(path.join(SVC, 'safebrowse', 'index.js'));
require(path.join(SVC, 'pagineDelicate.js')); // #1004 — i siti che hanno mostrato un campo password o carta, per la sessione
require(path.join(SVC, 'geoBlock.js'));
require(path.join(SVC, 'geoBlockClassifier.js'));
require(path.join(SVC, 'geoBlockRules.js'));

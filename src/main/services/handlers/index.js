// I domini dei messaggi del main, elenco nato da handlers.js: ognuno registra i suoi tipi con on(tipo, fn).
// Ognuno si carica al suo turno, come prima della divisione: l'ordine è quello di registrazione, e un tipo
// registrato due volte ferma l'avvio (on() in handlers.js).
const DOMINI = [
  () => require('./nav'),
  () => require('./barra'),
  () => require('./stratoMenu'), // #1054 — il menu del tasto destro nello strato sopra la scheda
  () => require('./riquadri'), // #1509.1 — i riquadri di Filo su un sito nello strato sopra la scheda
  () => require('./tabs'),
  () => require('./fiducia'), // #534 — mittenti e siti fidati nelle Preferenze
  () => require('./storage'),
  () => require('./pages'),
  () => require('./ai'),
  () => require('./dettatura'), // #4313 — il suono di quando l'ascolto si chiude da solo
  () => require('./filo'),
  () => require('./auth'),
  () => require('./partenze'), // #3072 — le partenze delle impostazioni che l'owner cambia per tutti
  () => require('./segnalazioniRisolte'), // #583 — le proprie segnalazioni chiuse, dette una volta alla home
  () => require('./wallet'), // #598 — chiave personale, inviti, limite della settimana
  () => require('./contatori'), // #969 — i contatori giornalieri anonimi
  () => require('./statistiche'), // #3115 — le fotografie del giorno delle Statistiche feedback
  () => require('./board'),
  () => require('./decks'),
  () => require('./scryfall'),
  () => require('./safebrowse'),
  () => require('./adSkip'), // #737 — pubblicità dei video da saltare
  () => require('./propostaEmail'), // #1124 — l'email dell'account nei campi di accesso dei siti
  () => require('./credenziali'), // #1762 — password, indirizzi e carte salvati
  () => require('./testoDeiCampi'), // #2378 — il testo scritto nei campi dei siti che non si perde
  () => require('./precarico'), // #1985 — se i link a schermo si possono precaricare adesso
  () => require('./schedeGiudizio'), // #3254 — il modello che giudica le schede aperte dalle pagine
  () => require('./menuDelSito'), // #975 — il menu che un sito si disegna da sé
  () => require('./filoSpento'), // #843 — Filo spento o riacceso su un sito dal tasto destro
  () => require('./eccezioniSiti'), // #1813 — pubblicità, finestre, sito bloccato e riquadri nascosti per sito
  () => require('./redteam'),
  () => require('./inPausa'), // #1592 — Bacheca e Mazzi in pausa per chi non è owner
  () => require('./versioniRitirate'), // #2120 — le versioni di Filo che l'owner ritira da Gestione
  () => require('./parolaOwner'), // #2070 — la parola d'ordine che «Discutiamone» copia
  () => require('./domandePassi'), // #1972 — i link dei passi dell'owner nel browser del computer
  () => require('./misc'),
  () => require('./file'), // #950 — nome sensato ai file dell'utente
  () => require('./trascini'), // #2300 — il contenuto dei trascinamenti interni, dietro un gettone
  () => require('./barraSiti'), // #1803 — la barra dei siti della nuova scheda
  () => require('./chatPura'), // #1381 — la Chat pura: conversazioni isolate coi modelli scelti
  () => require('./scacchissimi'), // #1378 — le chiamate del gioco ai modelli, dal cancello di Filo
  () => require('./altreApp'), // #779 — il componente che fa agire Filo sulle altre applicazioni
  () => require('./sfondoHome'), // #2649 — l'immagine di sfondo della home scelta nelle Preferenze
  () => require('./fileCodice'), // #1435 — i file del computer aperti nella vista codice dell'Editor
  () => require('./foglio'), // #3495 — i fogli di calcolo aperti nel lettore
  () => require('./doppioClic'), // #4487 — quali tipi di file si aprono con Filo, e la proposta di diventarne il programma
  () => require('./documento'), // #3494 — i documenti Word e LibreOffice aperti in Filo
  () => require('./contenuto'), // #3496 — gli archivi e i file che Filo non mostra
  () => require('./foto'), // #2347 — la foto da ritoccare aperta dal tasto destro, dietro un gettone
  () => require('./lettoreAudio'), // #3492 — il lettore di musica e parlato, e chi lo comanda da altrove
  () => require('./lettoreVideo'), // #3491 — il lettore dei file video: memoria, copia di lavoro, ciò che esce
  () => require('./riflessione'), // #3450 — la barra della home nel filo, e le risposte alla riga della riflessione
  () => require('./compitiRicorrenti'), // #3452 — la pagina Ricorrenti e la chat di avvio del cerca bonus
  () => require('./posta'), // #535 — la posta letta in sottofondo: colonna della home e memoria
  () => require('./salute'), // #4268 — la salute del computer: il messaggio della home e la voce nelle Preferenze
  () => require('./riavvioPc'), // #4308 — il riavvio che un aggiornamento di Windows aspetta: la carta della home
];

module.exports = function registraDomini(on, handlerCtx) {
  for (const dominio of DOMINI) dominio()(on, handlerCtx);
};

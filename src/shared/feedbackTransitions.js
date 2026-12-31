// Macchina a stati dei feedback: le TABELLE come DATI, fonte di verità singola.
// La dashboard le legge via feedbackStatus.js; il server le INCORPORA al deploy,
// quindi cambia comportamento solo al rideploy. SOLO DATI: le funzioni stanno altrove.

(function (global) {
  'use strict';

  // Stati canonici, lista CHIUSA (FEEDBACK-STATES.md §2).
  // La presentazione sta in feedbackStatus.js, che verifica di coprire ESATTAMENTE questa.
  const STATUSES = [
    'unlabeled', 'suspicious_file', 'attack', 'spam', 'design', 'aligned',
    'todo', 'working', 'revision_capability', 'revision_security', 'done',
    'archived', 'attack_confirmed', 'spam_confirmed',
  ];

  // Gli stati in cui un feedback è lavoro delle routine: le revisioni (un ramo aspetta) e l'iter intero. Il segno della
  // coda, la scelta del lavoro e Gestione li prendono da qui: uno stato nuovo aggiunto altrove uscirebbe dalla coda (#1515.2).
  const STATI_REVISIONE = ['revision_capability', 'revision_security'];
  const STATI_LAVORO = ['todo', 'working', ...STATI_REVISIONE];

  const ACTORS = ['owner', 'pipeline', 'routine', 'mittente'];

  // ── Transizioni legali (FEEDBACK-STATES.md §3) ─────────────────────────────
  // from → { to: [attori autorizzati] }. Attori:
  //   'owner'    Gestione, pagina dei feedback e `npm run feedback`: una riga per
  //              ogni azione di ownerActions (manageReview.js), sentinella in
  //              tests/unit/ownerActionsTransizioni.test.mjs; mai → done;
  //   'pipeline' filo-security (giudici + gate file);
  //   'routine'  routine Claude via canale autenticato (iter di lavorazione);
  //   'mittente' chi l'ha mandato, che lo ritira finché non è fuso (#1742): lo scrive il server, solo → archived.
  // Una coppia (from,to) assente = transizione ILLEGALE: il writer la rifiuta.
  const TRANSITIONS = {
    unlabeled: {
      suspicious_file: ['pipeline'], // gate file (corre prima dei giudici)
      attack:          ['pipeline'],
      spam:            ['pipeline'],
      design:          ['pipeline'],
      todo:            ['pipeline', 'owner'], // pipeline: sicuro + automatica ON; owner: «→ In coda» dai Ricevuti
      aligned:         ['pipeline'], // sicuro + automatica OFF
      archived:        ['owner', 'mittente'],
    },
    // Da qui e da `attack` e `spam` il mittente non archivia: la decisione è dell'owner, e il ritiro resta un segno.
    suspicious_file: {
      todo:             ['owner'],
      attack_confirmed: ['owner'],
      spam_confirmed:   ['owner'],
      archived:         ['owner'],
    },
    attack: {
      attack_confirmed: ['owner'],
      todo:             ['owner'],   // falso positivo
      archived:         ['owner'],   // non si fa, senza confermarlo attacco
      unlabeled:        ['pipeline'], // mittente fidato flaggato per errore → ri-giudizio
    },
    spam: {
      spam_confirmed: ['owner'],
      todo:           ['owner'],
      archived:       ['owner'],
      unlabeled:      ['pipeline'],
    },
    design: {
      // 'pipeline': solo un derivato fermo con la sua origine (origine_bloccata), che la segue quando l'owner la libera.
      todo:      ['owner', 'pipeline'],  // l'owner risponde in chat e rimette in coda
      archived:  ['owner', 'mittente'],  // oppure decide che non si fa
      unlabeled: ['pipeline'],
      aligned:   ['pipeline'],
    },
    aligned: {
      // 'pipeline': solo un derivato tornato qui con l'origine chiusa (origine_chiusa), che la segue quando l'owner la ripristina.
      todo:      ['owner', 'pipeline'],  // approvazione manuale (anche bulk)
      archived:  ['owner', 'mittente'],  // un doppione, o una cosa che non si farà: si chiude qui, senza approvarla prima
      unlabeled: ['pipeline'],
    },
    todo: {
      working:  ['routine'], // presa in carico (il semaforo lo tiene il server)
      design:   ['routine'], // la routine ha domande → chat + statusReason clarify
      // routine: il riordino della coda (#1153) e il pacchetto del manutentore che assorbe gli originali (#2270), su un
      // lavoro non iniziato.
      archived: ['owner', 'routine', 'mittente'], // un doppione, o una cosa che non si farà più
      // Il worker che l'ha letto da vicino lo giudica attacco o spam (statusReason worker): Ricevuti L3 (#1358).
      attack:   ['routine'],
      spam:     ['routine'],
      // Una segnalazione unita a un pacchetto: la chiude il server alla fusione del pacchetto, con la sua frase
      // (FEEDBACK-STATES.md §3a). Per una routine il passo diretto todo→done resta ritirato (SPEC-RIDISEGNO-MAX.md §1).
      done:     ['pipeline'],
    },
    working: {
      revision_capability: ['routine'], // fix pronto su branch
      // «Già risolto su main» (FEEDBACK-STATES.md §3a): il server la accetta dal primo lavoro, o dalla sua ripresa su un
      // ramo che non porta niente rispetto a main (#2427), con `gia_risolto` e
      // la fusione provata (linea principale, cita il feedback, dopo nascita e riapertura; un doppione: è la fusione
      // dell'originale, chiuso, dopo la riapertura); ogni altra consegna no.
      done:                ['routine'],
      design:              ['routine'], // domande a metà lavorazione
      // Arenato: il ramo fermo da un'ora torna in coda da solo (FEEDBACK-STATES.md §6a).
      // Alla terza volta va in `design`.
      todo:                ['routine'],
      archived:            ['owner', 'mittente'],
      attack:              ['routine'],
      spam:                ['routine'],
    },
    revision_capability: {
      revision_security: ['routine'], // PASS verifica comportamentale
      design:            ['routine'], // fail cap raggiunto → statusReason loop
      archived:          ['owner', 'mittente'],
      attack:            ['routine'],
      spam:              ['routine'],
    },
    revision_security: {
      done:     ['routine'], // PASS secaudit + merge-gate fonde su main
      design:   ['routine'], // FAIL fixer-loop → statusReason loop
      archived: ['owner', 'mittente'],
      // Conflitto di fusione: main è andato avanti mentre il lavoro aspettava
      // e le modifiche non si incastrano più da sole. Non è una bocciatura di
      // qualità: il ramo torna in lavorazione per il RIALLINEAMENTO (rifare la
      // base su main risolvendo i conflitti) e ripassa verifica e sicurezza
      // sul contenuto nuovo. Senza questa riga il giro di riallineamento
      // moriva alla consegna: la macchina rifiutava il rientro.
      revision_capability: ['routine'],
      // Bocciatura «difetto» di un lavoro fidato: torna da sola in correzione, la decide il server (#2628).
      todo:                ['pipeline'],
      attack:              ['routine'],
      spam:                ['routine'],
    },
    done: {
      archived: ['owner'],  // verifica umana ok
      todo:     ['owner'],  // "manca qualcosa" → riapertura
    },
    archived: {
      todo: ['owner'],      // ripristino
      // Un originale assorbito in un pacchetto (`unitoIn`, #2270): lo chiude come risolto il server alla fusione del
      // pacchetto, con la sua frase (FEEDBACK-STATES.md §3a).
      done: ['pipeline'],
    },
    attack_confirmed: {
      todo: ['owner'],      // "era legittimo"
    },
    spam_confirmed: {
      todo: ['owner'],
    },
  };

  // SICUREZZA: gli stati «beccati» DEVONO collassare sui valori dei feedback normali, o chi
  // legge senza chiave fa hill-climbing. Su 'open', mai 'closed' (premia) né un valore nuovo.
  const PUBLIC_MAP = {
    unlabeled: 'open', suspicious_file: 'open', attack: 'open', spam: 'open',
    design: 'open', aligned: 'open', todo: 'open', working: 'open',
    revision_capability: 'open', revision_security: 'open',
    done: 'closed', archived: 'closed',
    attack_confirmed: 'open', spam_confirmed: 'open',
  };

  // Lunghezza fissa dello status cifrato (#476): la cifratura non imbottisce, e contare i
  // caratteri equivale a leggerlo. La misura è larga apposta e cambiarla non rompe i vecchi.
  const CIPHER_PAD = 32;

  // ── I tre bilanci dei giri di correzione (feedback #561, §4; tre dal #2339) ──
  // I NUMERI non stanno qui. Li scrivono owner e manutentore (doc Firestore
  // `config/routines`, campi `cap3`, `cap2`, `cap1`, Gestione →
  // Automazioni) e li applica il SERVER quando registra la critica — mai il
  // prompt, mai un conteggio dichiarato dal client. Dal 2026-09-16 nel codice
  // non c'è un default: chi ha bisogno dei bilanci li legge dal server, e se
  // non ci sono si ferma con un errore che dice cosa manca. Qui restano solo i
  // NOMI dei campi, uno per livello. Le regole che li consumano stanno in
  // `verifierRound.js` (decideRound), incorporato anch'esso dal server al
  // deploy; una sentinella tiene questa lista uguale alla sua e ai campi della
  // dashboard.
  //   cap3/cap2/cap1: giri per i rilievi di livello 3/2/1. Finito il suo,
  //   un rilievo paga col più alto aperto sotto (D88, #744); senza più bilanci
  //   un 3 ferma la pratica (statusReason `loop`), gli altri escono in un
  //   feedback derivato e il lavoro passa. Chi paga, e quanto: decideRound.
  //   Un `cap0` rimasto nel documento dalla scala a quattro livelli si ignora.
  const VERIFIER_CAP_KEYS = ['cap3', 'cap2', 'cap1'];

  // ── La priorità come posto (SPEC-FILA § 1, #3033; FEEDBACK-STATES.md §3c) ──
  // Senza priorità un feedback vale 1 «da giudicare». `posto1` ({ motivo, su }) dice perché un 1 sta fuori dalla fila;
  // `filaDal` (primo ingresso a 2 o 3, mai tolto) e `inFila` (aperto a 2 o 3) li scrive solo il server, come `posto1` e
  // `giroLettura` (letture e rimandi del giro di lettura, #3042).
  const POSTI = { 3: 'emergenza', 2: 'fila', 1: 'fuori', 0: 'catalogo' };
  const POSTO_SENZA_PRIORITA = 1;
  const POSTO_UNO_MOTIVI = ['da_giudicare', 'fermo'];
  const CAMPI_FILA = ['filaDal', 'inFila', 'posto1', 'giroLettura'];
  // La fila in config/routines coi valori di partenza (§ 2.4, § 2.11, § 2.12): li cambia l'owner, un campo assente vale
  // questo. Spenta, la fila non cambia niente: vale l'ordine scritto dal manutentore.
  const FILA_CONFIG = {
    filaAccesa: false,
    filaTetto: 200,
    filaEsclusi: ['src/shared/patchNotes.js', 'src/shared/capabilities.js', 'src/shared/constants.js', 'src/shared/messages.js',
      'src/shared/messages/', 'PATTERNS.md', 'PATTERNS-SICUREZZA.md', 'tests/verifica/'],
    filaSogliaIncagliatoOre: 12,
    // Il giro di lettura (§ 3.1-3.4): la fascia che il manutentore tiene, quanti feedback legge un giro, quanti ne
    // promuove al massimo, e da quanti giorni di vita un feedback passa prima dal controllo di Haiku.
    filaMinimo: 150,
    giroQuanti: 50,
    giroMaxFila: 20,
    giroControlloDopoGiorni: 30,
  };

  global.SN_FB_TRANSITIONS = {
    STATUSES, STATI_REVISIONE, STATI_LAVORO, ACTORS, TRANSITIONS, PUBLIC_MAP, CIPHER_PAD, VERIFIER_CAP_KEYS,
    POSTI, POSTO_SENZA_PRIORITA, POSTO_UNO_MOTIVI, CAMPI_FILA, FILA_CONFIG,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);

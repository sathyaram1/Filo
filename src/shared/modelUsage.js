// Censimento dei punti in cui Filo usa un modello.
//
// PERCHÉ ESISTE
//   Filo chiama modelli ovunque, spesso senza che si veda: riordina le schede,
//   riassume le pagine, giudica i feedback, decide cosa vale la pena ricordare.
//   Una politica sui modelli che vale solo nei punti di cui ci si ricorda non è
//   una politica: serve l'elenco COMPLETO, e serve che nessun punto prenda il
//   modello da un valore deciso nel codice.
//
//   Questo file è quell'elenco, ed è anche la SORGENTE DI VERITÀ della lista di
//   funzioni mostrata in Opzioni → Modelli (vedi modelChainEditor.js): un punto
//   che non è qui non compare da nessuna parte, quindi non può nascondersi.
//
// COME SI LEGGE UNA VOCE
//   id        identificativo stabile (non riusarlo, non cambiarlo più)
//   label     nome della funzione, per l'utente (italiano, niente nomi di file)
//   area      dove vive, per raggruppare l'elenco
//   from      da dove viene il modello:
//               'user'  → impostazione di chi usa Filo (Opzioni → Modelli)
//               'owner' → impostazione di chi gestisce Filo (Gestione → Modelli
//                         di supporto): i punti che girano sui server di Filo,
//                         e con `action` le funzioni che solo lui usa, sul suo
//                         computer (fuori da Opzioni e Modelli predefiniti, #465)
//               'none'  → questo punto NON usa nessun modello (è scritto qui
//                         apposta: sono i punti che sembrano usarne uno e non
//                         lo fanno, così non si continua a cercarlo)
//               'code'  → il modello è deciso dal codice e nessuno può
//                         cambiarlo. DEVE restare vuoto: è la condizione che il
//                         test `modelUsage.test.mjs` verifica.
//   ref       per 'user' il nome interno della funzione; per 'owner' lo slot
//   action    solo 'owner' che gira nell'app: la funzione che prende lo slot
//   where     dove si imposta, in parole (per l'utente)
//   note      dettaglio opzionale
//
// REGOLA (stesso patto di patchNotes.js e capabilities.js)
//   Ogni volta che aggiungi, sposti o togli un punto in cui Filo usa un modello,
//   aggiorna questo file nello stesso commit. Il test incrocia l'elenco col
//   codice reale e diventa rosso se uno dei due deriva dall'altro.

(function (global) {
  'use strict';

  const A = (global.SN_CONST && global.SN_CONST.ACTIONS) || {};

  // Testo per l'utente: niente percorsi di file.
  const WHERE_USER = 'Opzioni → Modelli';
  const WHERE_OWNER = 'Gestione → Automazioni → Modelli di supporto (riservato a chi gestisce Filo)';

  function user(id, label, area, action, note) {
    return { id, label, area, from: 'user', ref: action, where: WHERE_USER, note: note || '' };
  }
  function owner(id, label, area, slot, note, action) {
    const e = { id, label, area, from: 'owner', ref: slot, where: WHERE_OWNER, note: note || '' };
    if (action) e.action = action;
    return e;
  }
  function none(id, label, area, note) {
    return { id, label, area, from: 'none', ref: '', where: '', note: note || '' };
  }

  // Ordinato per area, così si legge come un indice.
  const ENTRIES = [
    user('explain', 'Spiega la selezione', 'Pagine web', A.EXPLAIN),
    user('explain-deep', 'Approfondisci la selezione', 'Pagine web', A.EXPLAIN_DEEP),
    user('explain-link', 'Spiega un link', 'Pagine web', A.EXPLAIN_LINK),
    user('translate-selection', 'Traduci la selezione', 'Pagine web', A.TRANSLATE_SELECTION),
    user('translate-page', 'Traduci la pagina', 'Pagine web', A.TRANSLATE_PAGE),
    user('edit-text', 'Riscrivi il testo selezionato', 'Pagine web', A.EDIT_TEXT),
    user('describe-image', 'Descrivi un\'immagine', 'Pagine web', A.DESCRIBE_IMAGE,
      'Lo stesso modello legge le finestre che Filo guarda quando glielo chiedi in chat, e sceglie fra le tue foto quando ne cerchi una.'),
    user('transcribe-image', 'Leggi il testo di un\'immagine', 'Pagine web', A.TRANSCRIBE_IMAGE),
    user('photo-data', 'Foto — trova i dati personali da coprire', 'Pagine web', A.PHOTO_DATA,
      'Parte da sola solo col livello di privacy «Tutto in anticipo» e se nella foto ci sono scritte; con gli altri livelli aspetta il tuo clic. Senza un modello suo usa quello che legge il testo delle immagini. Una foto è una chiamata: con cento foto al mese moltiplica per cento la stima qui accanto; la risposta arriva in 2-5 secondi.'),
    user('photo-edit', 'Foto — modifica a parole', 'Pagine web', A.PHOTO_EDIT,
      'La casella sotto la foto: il modello guarda la foto e usa gli stessi strumenti. Senza un modello suo usa quello che legge il testo delle immagini. Una richiesta è una o due chiamate, da 2 a 6 secondi ognuna.'),
    user('spellcheck-semantic', 'Errori del correttore (controllo rapido)', 'Scrittura', A.SPELLCHECK_SEMANTIC),
    user('spellcheck-context', 'Suggerimenti del correttore (controllo ragionato)', 'Scrittura', A.SPELLCHECK_CONTEXT),
    user('transcribe-audio', 'Dettatura dal microfono', 'Scrittura', A.TRANSCRIBE_AUDIO),
    user('dictation-cleanup', 'Dettatura ripulita (esitazioni, nomi, forma del campo)', 'Scrittura', A.DICTATION_CLEANUP,
      'Si spegne in Preferenze → Microfono delle chat; spenta, il testo entra com\'è trascritto.'),
    user('tts', 'Lettura ad alta voce', 'Scrittura', A.TTS),

    user('help', 'Sidebar Aiuto', 'Aiuto', A.HELP),
    user('help-intent-guess', 'Aiuto — sintesi dell\'intento', 'Aiuto', A.HELP_INTENT_GUESS),
    user('help-intent-judge', 'Aiuto — controllo dell\'intento', 'Aiuto', A.HELP_INTENT_JUDGE),
    user('commenti-riassunto', 'Riassunto di tutti i commenti', 'Pagine web', A.COMMENTI_RIASSUNTO,
      'Quando chiedi cosa dicono i commenti di una pagina e sono troppi per leggerli interi, li legge a pezzi e ne riassume temi e obiezioni. Basta un modello piccolo: 1.700 commenti sono circa 90.000 token. Si spegne in Preferenze → Pagine che Filo legge. Vuoto: il modello della chat.'),

    user('filo-chat', 'Chat con Filo', 'Home', A.FILO_CHAT),
    user('filo-dashboard', 'Generazione della home', 'Home', A.FILO_DASHBOARD),
    user('filo-compattazione', 'Compattazione della chat', 'Home', A.FILO_COMPATTAZIONE,
      'Quando la chat ha davanti troppo (70.000 token di serie), riassume il pezzo più vecchio in righe con l\'ora, così le richieste restano sotto la soglia oltre la quale il modello costa cinque volte tanto. Riordina anche la memoria quando chi sei e le preferenze passano il loro tetto. Vuoto: il modello della chat.'),
    user('filo-chat-triage', 'Titolo e tipo di una chat finita', 'Home', A.FILO_CHAT_TRIAGE,
      'Alla chiusura di una chat le dà un titolo breve e decide se era una conversazione da rileggere o solo un comando. Senza, le chat restano in archivio col primo messaggio come titolo, tutte fra le conversazioni.'),
    user('riflessione', 'Riflessione sulla giornata', 'Home', A.RIFLESSIONE,
      'Una volta al giorno, mentre non usi il computer, rilegge la giornata e prepara quello che può (per cominciare, le parole con cui cerchi nella home e che non hanno trovato niente). Merita un modello forte con il ragionamento alto: ogni sera ha un tetto di spesa, che si cambia in Preferenze → Riflessione. Vuoto: il modello della chat.'),
    user('posta', 'Posta', 'Home', A.POSTA_GIRO,
      'Legge in sottofondo ogni mail nuova di Gmail: ne scrive un riassunto e i fatti nella memoria della posta, e ti avvisa se serve. Di solito una chiamata a mail: con 30 mail al giorno, circa 0,30 $ al mese con un modello piccolo e 4 $ con uno medio. Vuoto: il modello che dà il titolo alle chat.'),
    user('compito-ricorrente', 'Compiti ricorrenti', 'Home', A.COMPITO_RICORRENTE,
      'Rifà da solo, ogni giorno, settimana o mese, quello che gli hai chiesto di tenere d\'occhio: cerca sul web, legge le pagine e riporta solo il nuovo. Lo usa anche il cerca bonus, che accetta solo fornitori che non conservano i dati: un modello che si compra solo dal suo produttore lì non parte. Ogni giro ha un tetto di spesa. Vuoto: il modello della chat.'),
    // `facoltativa`: senza modello la funzione è spenta e non ferma niente; il registro di prova non gliene dà uno.
    { ...user('filo-chat-corsia', 'Corsia veloce della chat', 'Home', A.FILO_CHAT_CORSIA,
      'Un classificatore a domande chiuse legge il messaggio mentre il modello della chat pensa: con un comando semplice riconosciuto con sicurezza (tema, zoom, volume, timer, sveglia, un sito scritto per intero) Filo lo esegue subito; con un saluto o una domanda da una frase fa rispondere il modello senza ragionamento. Dice anche se serve una conversazione passata e quante cose chiedi, così nessuna resta indietro. Riceve solo il testo del messaggio, e quello che scrivi nella home o accanto al «+» già prima dell\'invio, a ogni pausa, anche se poi lo cancelli: sono circa cinque letture a messaggio invece di una (si spegne in Preferenze, «Preparati mentre scrivo nella home»). Mille letture costano circa 0,08 $, un terzo di secondo l\'una mentre il modello già lavora. Vuoto: la corsia è spenta e risponde sempre il modello della chat.'),
    facoltativa: true },

    user('tab-triage', 'Riordino automatico delle schede', 'Schede', A.FILO_TAB_TRIAGE),
    user('tab-summary', 'Riassunto di una scheda alla chiusura', 'Schede', A.FILO_TAB_SUMMARY),
    user('archive-embed', 'Indicizzazione delle schede archiviate', 'Schede', A.ARCHIVE_EMBED,
      'Modello di indicizzazione (produce vettori, non parole): senza, la ricerca fra le schede archiviate resta quella per parole.'),
    user('tab-search', 'Ricerca fra le schede archiviate', 'Schede', A.FILO_TAB_SEARCH),

    user('editor-title', 'Editor — titolo del documento', 'Editor', A.EDITOR_TITLE),
    user('editor-summary', 'Editor — riassunto del documento', 'Editor', A.EDITOR_SUMMARY),

    // File dell'utente
    user('file-name', 'Nome sensato a un file', 'File', A.FILE_NAME,
      'Legge l\'inizio del testo o una miniatura del file e propone un nome che dice cosa contiene. Serve un modello che veda le immagini.'),

    // Il computer
    user('bluetooth-device', 'Icona e nome dei dispositivi Bluetooth', 'Home', A.BT_DISPOSITIVO,
      'Una volta per ogni dispositivo abbinato nuovo: dal nome del prodotto e dalla classe dichiarata sceglie l\'icona e un nome che si capisce. Senza modello restano l\'icona della classe e il nome vero.'),
    user('wifi-network', 'Icona e nome delle reti Wi-Fi', 'Home', A.WIFI_RETE,
      'Una volta per ogni rete che l\'app Wi-Fi mostra (le conosciute e le nuove più forti in vista), e una seconda quando l\'hai usata qualche volta: dal nome della rete e da quando la usi sceglie l\'icona (casa, ufficio, hotspot, locale, viaggio) e un nome che si capisce («Casa» per TIM-12345678). Senza modello resta il nome vero.'),
    user('battery-advice', 'Suggerimento della batteria', 'Home', A.BATTERIA_CONSIGLIO,
      'Con l\'app Batteria della home aperta e il computer a batteria, al più ogni 5 minuti: legge cosa consuma, l\'ora e il livello, e decide se vale la pena proporre una mossa (risparmio, chiudere un programma, sospendere una scheda). Senza modello non arriva nessun suggerimento.'),
    user('salute-computer', 'Salute del computer', 'Home', A.SALUTE_COMPUTER,
      'Dopo che Filo ha guardato il computer (al primo avvio, poi ogni pochi giorni) decide se c\'è qualcosa che vale la pena dirti, quali programmi non servono appena accendi, e scrive le due frasi. Riceve pesi, conteggi e nomi di programmi, mai nomi di file. Una chiamata ogni volta che i numeri peggiorano, al più una proposta al mese: con un modello medio circa 0,02 $ a giro, in cinque secondi che non aspetti. Dopo la lettura del disco dice anche cosa sono le cartelle grosse dei programmi che nessuna regola spiega: riceve il loro nome, il peso, l\'ultima modifica, i tipi di file e, se li chiede, quante cartelle hanno dentro e i nomi di quelle tecniche, in due o tre chiamate (circa 0,05-0,15 $ la prima volta, poi di rado), col suo tetto al mese in Preferenze. Vuoto: il modello della chat.'),

    user('prefetch-link-judge', 'Pagine pronte prima del clic: link che fanno un\'azione', 'Pagine web', A.PRECARICO_LINK,
      'A pagina ferma e dopo uno scorrimento legge testo e indirizzo dei link dello stesso sito che hai sullo schermo e dice quali fanno un\'azione (uscire, disdire, aggiungere al carrello): quelli non si scaricano in anticipo. Un giudizio per link, ricordato sul computer. Senza modello i link partono solo quando premi il tasto.'),

    user('page-tab-judge', 'Schede aperte dalle pagine: volute o pubblicità', 'Pagine web', A.SCHEDA_PAGINA,
      'Quando un tuo clic fa aprire alla pagina una scheda di un altro sito, legge sito e titolo della pagina, dove è caduto il clic e l\'indirizzo della scheda, e dice se la volevi o se è pubblicità. La scheda aspetta nascosta al massimo un secondo e mezzo. Un giudizio per coppia di siti, ricordato sul computer. Senza modello la scheda si apre.'),

    user('image-gen', 'Immagini create in chat', 'Home', A.IMAGE_GEN,
      'Disegna l\'immagine che chiedi a Filo in chat. Serve un modello che restituisca immagini; con la chiave di Filo vanno solo quelli dei produttori di sole immagini e quelli a pesi aperti. Senza, Filo dice che non può crearle.'),

    user('chat-pura', 'Chat pura — modello di una conversazione nuova', 'Chat pura', A.CHAT_PURA,
      'Il modello con cui parte una conversazione nuova della Chat pura; nella conversazione lo cambi o ne affianchi altri. Vuoto: il modello della chat.'),

    user('scacchissimi', 'Scacchissimi — modello del gioco', 'Scacchissimi', A.SCACCHISSIMI,
      'Il primo modello proposto quando sfidi un modello nel gioco (lì ne scegli anche un altro), e quello che risponde nella chat del gioco quando giochi contro una persona o contro il computer. Vuoto: il modello della chat.'),

    // Mazzi: col Deck builder in pausa per chi lo usa, le sue funzioni non compaiono (#1592.1, `cancello`).
    { ...user('decks-chat', 'Mazzi — ricerca carte in chat', 'Mazzi', A.DECKS_CHAT), cancello: 'mazzi' },
    { ...user('decks-opinion', 'Mazzi — parere su una carta', 'Mazzi', A.DECKS_OPINION), cancello: 'mazzi' },
    { ...user('decks-autotag', 'Mazzi — etichette automatiche', 'Mazzi', A.DECKS_AUTOTAG), cancello: 'mazzi' },
    { ...user('decks-search-filter', 'Mazzi — filtro dei risultati di ricerca', 'Mazzi', A.DECKS_SEARCH_FILTER), cancello: 'mazzi' },

    user('safebrowse-judge', 'Giudizio sui siti pericolosi', 'Sicurezza', A.SAFEBROWSE_JUDGE),
    { ...user('guardiano', 'Guardiano: azioni, indirizzi e ricordi', 'Sicurezza', A.GUARDIANO,
      'Controlla, prima che partano, le azioni che tolgono, scrivono o escono, gli indirizzi che Filo scrive a memoria e i ricordi: passano solo se li hai chiesti tu. Vede le tue parole e le azioni, non le pagine. Parte da Haiku 5.5 comprato da Anthropic, con il ragionamento basso: senza ragionamento sbaglia molto di più, e un modello diverso non è stato provato. Vuoto: è spenta, e al suo posto Filo chiede a te.'),
    facoltativa: true },
    { ...user('guardiano-script', 'Guardiano degli script', 'Sicurezza', A.GUARDIANO_SCRIPT,
      'Prima che Filo avvii codice scritto da altri, lo legge per intero insieme alla tua richiesta e dice se fa altro. Lavora in parallelo al guardiano, che del codice non sa niente: parte solo se dicono sì tutti e due. Legge fino a 80.000 token. Parte da Haiku 5.5 con il ragionamento basso; un modello diverso non è stato provato. Vuoto: il modello del guardiano. Se manca anche quello, Filo chiede a te.'),
    facoltativa: true },
    user('geoblock-classify', 'Riconoscimento dei blocchi geografici', 'Sicurezza', A.GEOBLOCK_CLASSIFY),
    user('categoria-siti', 'Categorie di siti bloccate: elenco della categoria scritta', 'Sicurezza', A.CATEGORIA_SITI,
      'Quando scrivi una categoria da bloccare che Filo non riconosce dalle parole, dice a quale elenco di siti noto corrisponde.'),
    user('categoria-pagina', 'Categorie di siti bloccate: riconoscimento delle pagine', 'Sicurezza', A.CATEGORIA_PAGINA,
      'Con una categoria bloccata accesa, guarda indirizzo e inizio di una pagina che nessun elenco conosce e dice se è di quella categoria. Una volta per sito.'),
    user('embed-cookie-check', 'Contenuti incorporati rotti dai cookie', 'Sicurezza', A.EMBED_COOKIE_CHECK,
      'Guarda l\'immagine di un riquadro di un altro sito che resta vuoto o chiede di entrare, solo quando le regole non lo riconoscono, e dice se è rotto per i cookie. Serve un modello che veda le immagini.'),

    user('feedback-title', 'Titolo automatico di un feedback', 'Feedback', A.FEEDBACK_TITLE),
    user('feedback-l0', 'Rilettura del feedback prima dell\'invio: testo', 'Feedback', A.FEEDBACK_L0,
      'Cerca nel testo dati sensibili, pezzi incollati per sbaglio e tentativi di ingannare chi esamina i feedback. Parte già mentre scrivi; se non risponde entro 8 secondi il feedback parte lo stesso.'),
    user('feedback-l0-immagini', 'Rilettura del feedback prima dell\'invio: immagini', 'Feedback', A.FEEDBACK_L0_IMMAGINI,
      'Guarda le immagini allegate e lo screenshot in cerca di dati sensibili o di altre schede aperte. Serve un modello che veda le immagini: senza, le immagini non si rileggono.'),
    owner('manage-search', 'Ricerca fra i feedback', 'Feedback', 'manageSearch',
      'Gira sul computer di chi gestisce Filo, con la chiave che usa nel resto di Filo.', A.MANAGE_SEARCH),
    owner('manage-search-classify', 'Classificatore della ricerca fra i feedback', 'Feedback', 'manageSearchClassifier',
      'Legge i feedback in parallelo e dice quali corrispondono alla ricerca; se manca o non risponde, li ordina il modello della ricerca.',
      A.MANAGE_SEARCH_CLASSIFY),
    owner('gestione-app', 'Scrive le app di Gestione', 'Feedback', 'manageApp',
      'Scrive il codice di un\'app di Gestione chiesta a parole: una volta quando nasce e una a ogni modifica. Mai impostato: il modello della chat.', A.GESTIONE_APP),
    owner('gestione-giudizio', 'Classifica i feedback per le app di Gestione', 'Feedback', 'manageGiudizio',
      'Legge ogni feedback una volta e gli dà una categoria, quando un\'app di Gestione lo chiede. Parte da Haiku 5.5 comprato da Anthropic.', A.GESTIONE_GIUDIZIO),

    user('provider-test', 'Prova di un fornitore («Prova» accanto alla chiave)', 'Diagnostica', A.PROVIDER_TEST),

    owner('sanitizer', 'Sanificatore dei feedback', 'Feedback (server)', 'sanitizer'),
    owner('judge1', 'Giudice 1 dei feedback', 'Feedback (server)', 'judge1'),
    owner('judge2', 'Giudice 2 dei feedback', 'Feedback (server)', 'judge2'),
    owner('judge3', 'Giudice 3 dei feedback', 'Feedback (server)', 'judge3'),
    owner('judge-dynamic', 'Giudice dinamico dei feedback', 'Feedback (server)', 'judgeDynamic'),
    owner('judge-design', 'Giudice di design e di emergenze dei feedback', 'Feedback (server)', 'judgeDesign'),
    owner('judge-redteam', 'Giudice degli attacchi (red-team)', 'Feedback (server)', 'judgeRedTeam'),
    owner('judge-summary', 'Riassunto dei feedback fermati dai giudici', 'Feedback (server)', 'summary'),

    // Stanno nell'elenco apposta: senza, si continuerebbe a cercare dove si imposta un modello
    // che non c'è.
    none('cmd-classify', 'Livello di sicurezza di un comando da terminale', 'Sicurezza',
      'Deciso da regole fisse, mai da un modello: un modello convinto a sbagliare eseguirebbe comandi pericolosi.'),
    none('tab-duplicates', 'Riconoscimento delle schede doppie', 'Schede',
      'Confronto esatto degli indirizzi: non serve un modello e il risultato non deve dipendere da uno.'),
    none('page-style-sanitize', 'Controllo dello stile che Filo applica a una pagina', 'Pagine web',
      'Il modello propone lo stile, ma cosa è ammesso lo decidono regole fisse.'),
    none('web-search', 'Ricerca sul web della sidebar Aiuto', 'Aiuto',
      'È un motore di ricerca, non un modello; i risultati vengono poi letti dal modello dell\'Aiuto.'),
  ];

  function list() {
    return ENTRIES.map((e) => ({ ...e }));
  }

  // È la lista che genera la griglia di Opzioni → Modelli: elenco e griglia non possono
  // divergere perché sono la stessa cosa.
  function userActions() {
    return ENTRIES.filter((e) => e.from === 'user' && e.ref).map((e) => e.ref);
  }

  // Le funzioni di un'app nascosta a chi usa Filo. `aperte` è { mazzi: bool, … }; senza, vale SN_APP_APERTE, che
  // riempiono il main (inPausa.js) e la pagina Modelli (IN_PAUSA_STATO). Nasconde solo un `false` detto.
  function funzioniNascoste(aperte) {
    let a = aperte;
    if (a === undefined) {
      try { a = typeof global.SN_APP_APERTE === 'function' ? global.SN_APP_APERTE() : global.SN_APP_APERTE; } catch (_) { a = null; }
    }
    a = a && typeof a === 'object' ? a : {};
    return new Set(ENTRIES.filter((e) => e.from === 'user' && e.ref && e.cancello && a[e.cancello] === false).map((e) => e.ref));
  }

  function ownerSlots() {
    return ENTRIES.filter((e) => e.from === 'owner' && e.ref).map((e) => e.ref);
  }

  // Gli slot come li chiama Gestione → Automazioni, nell'ordine della pagina: li usano la pagina e la chat dell'owner.
  const NOMI_SLOT = Object.freeze({
    sanitizer: 'Sanitizer feedback', judge1: 'Giudice 1', judge2: 'Giudice 2', judge3: 'Giudice 3', judgeDynamic: 'Giudice dinamico',
    judgeDesign: 'Giudice di design', judgeRedTeam: 'Giudice red-team', summary: 'Riassunto',
    manageSearch: 'Ricerca fra i feedback', manageSearchClassifier: 'Classificatore della ricerca',
    manageApp: 'Scrive le app di Gestione', manageGiudizio: 'Classifica i feedback',
  });

  // Le funzioni dell'app che prendono il modello da uno slot di chi gestisce
  // Filo: [{ action, slot }].
  function ownerActions() {
    return ENTRIES.filter((e) => e.from === 'owner' && e.ref && e.action)
      .map((e) => ({ action: e.action, slot: e.ref }));
  }

  function ownerSlotForAction(action) {
    const hit = ownerActions().find((p) => p.action === action);
    return hit ? hit.slot : '';
  }

  // I punti che prendono il modello da un valore deciso nel codice. Deve essere
  // sempre vuoto: è l'invariante di questo censimento.
  function hardcoded() {
    return ENTRIES.filter((e) => e.from === 'code').map((e) => e.id);
  }

  function byArea() {
    const out = [];
    const index = new Map();
    for (const e of ENTRIES) {
      if (!index.has(e.area)) {
        const group = { area: e.area, entries: [] };
        index.set(e.area, group);
        out.push(group);
      }
      index.get(e.area).entries.push({ ...e });
    }
    return out;
  }

  function byId(id) {
    const e = ENTRIES.find((x) => x.id === id);
    return e ? { ...e } : null;
  }

  global.SN_MODEL_USAGE = {
    ENTRIES,
    list,
    byArea,
    byId,
    userActions,
    funzioniNascoste,
    ownerSlots,
    NOMI_SLOT,
    ownerActions,
    ownerSlotForAction,
    hardcoded,
    WHERE_USER,
    WHERE_OWNER,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);

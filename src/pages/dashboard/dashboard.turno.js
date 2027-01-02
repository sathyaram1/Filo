// La home: il turno di chat col modello (runFiloTurn), le etichette d'attesa e il passaggio del filo fra le schede.
// Fetta di dashboard.js: solo dichiarazioni, lo stato e il cablaggio restano lì (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md).

'use strict';

// ===== Invio messaggio =====
// Il ciclo «azione → esito → modello» vive nel main (tool calling nativo):
// cerca, legge, imposta e risponde in un turno solo, e la scheda riceve
// ragionamento, azioni e note mano a mano. Qui non ci sono più rilanci
// automatici con messaggi di spinta: la scheda mostra quello che arriva.
// Cosa dire in riga appena il modello NOMINA un'azione, prima ancora che
// gli argomenti siano arrivati: l'attesa è attrito, e «Cerco sul web…» un
// secondo prima vale più di un'etichetta precisa un secondo dopo.
const START_LABELS = {
  CERCA_WEB: 'Cerco sul web…',
  IMMAGINI_WEB: 'Cerco le immagini…',
  GENERA_IMMAGINE: 'Disegno l\'immagine…',
  CERCA_FOTO: 'Guardo fra le tue foto…',
  CAROSELLO: 'Sistemo il carosello dello sfondo…',
  LEGGI_FILE: 'Leggo un file…',
  LEGGI_DOCUMENTO: 'Leggo il documento…',
  LEGGI_PAGINA: 'Leggo una pagina…',
  ELEMENTI_PAGINA: 'Guardo la pagina…',
  CLICCA: 'Clicco nella pagina…',
  SCRIVI_NELLA_PAGINA: 'Scrivo nel campo…',
  TRASCRIVI_MEDIA: 'Trascrivo l\'audio…',
  RITAGLIA_VIDEO: 'Taglio le clip: le vedi avanzare nei Download…',
  COMANDA_VIDEO: 'Comando il video…',
  VEDI_SCHERMO: 'Guardo lo schermo…',
  CERCA_DOCUMENTI: 'Cerco fra i tuoi documenti…',
  CERCA_SALVATE: 'Cerco fra le pagine salvate…',
  APRI_SALVATA: 'Apro la pagina salvata…',
  TOGLI_SALVATA: 'Cambio «Aperti per dopo»…',
  SCHEDE_CHIUSE: 'Cerco fra le schede chiuse…',
  RIAPRI_SCHEDA: 'Riapro la scheda…',
  RIPRENDI_AUDIO: 'Faccio ripartire la musica…',
  PAUSA_AUDIO: 'Metto in pausa…',
  MOSTRA_SCHEDA: 'Ti porto sulla scheda…',
  BLOCCA_SCHEDA: 'Blocco la scheda…',
  SBLOCCA_SCHEDA: 'Sblocco la scheda…',
  OSSERVA_SCHEDA: 'Cambio l\'osservazione della scheda…',
  SALVA_PER_DOPO: 'Salvo la pagina per dopo…',
  CERCA_IMMAGINE: 'Cerco l\'immagine…',
  LEGGI_TRASPARENZA: 'Rileggo la pagina di trasparenza…',
  CAPACITA_DETTAGLIO: 'Verifico cosa so fare…',
  LEGGI_IMPOSTAZIONI: 'Leggo le tue impostazioni…',
  LEGGI_GESTIONE: 'Leggo le impostazioni di Gestione…',
  IMPOSTA_GESTIONE: 'Cambio un\'impostazione di Gestione…',
  APP_GESTIONE: 'Lavoro alle app di Gestione…',
  LEGGI_MEMORIA: 'Rileggo la memoria…',
  TOGLI_PERMESSO_SITO: 'Tolgo un permesso…',
  ESEGUI_COMANDO: 'Eseguo un comando…',
  TIMER: 'Avvio un timer…',
  SVEGLIA: 'Imposto una sveglia…',
  CANCELLA_SVEGLIA: 'Tolgo una sveglia…',
  MODIFICA_SVEGLIA: 'Sposto una sveglia…',
  COMPITO_RICORRENTE: 'Scrivo un compito ricorrente…',
  SALUTE_COMPUTER: 'Guardo il computer…',
  RIAVVIO_PC: 'Guardo cosa è aperto…',
  NAVIGA: 'Apro una pagina…',
  SALVA_APPUNTO: 'Salvo un appunto…',
  IMPOSTA_PREFERENZA: 'Cambio un\'impostazione…',
  PARTENZA_PER_TUTTI: 'Cambio una partenza per tutti…',
  IMPOSTA_ESTETICA: 'Cambio l\'aspetto…',
  INVIA_FEEDBACK: 'Preparo una segnalazione…',
  RITIRA_FEEDBACK: 'Guardo le tue segnalazioni…',
  RINOMINA_FILE: 'Leggo i file per dar loro un nome…',
  ELIMINA_FILE: 'Guardo i file da togliere…',
  RIMETTI_FILE: 'Guardo nel cestino…',
  SPOSTA_FILE: 'Guardo i file e la cartella…',
  CREA_CARTELLA: 'Creo la cartella…',
  APRI_CARTELLA: 'Cerco la cartella…',
  CARTA_HOME: 'Sistemo le carte della home…',
  BARRA_SITI: 'Sistemo i tuoi siti fra le app della home…',
  VOLUME: 'Cambio il volume…',
  BLUETOOTH: 'Chiedo al Bluetooth…',
  WIFI: 'Chiedo al Wi-Fi…',
  BATTERIA: 'Controllo la batteria…',
  LEGGI_COMPUTER: 'Leggo lo stato di adesso…',
  ORDINA_DESKTOP: 'Sistemo le icone del desktop…',
  BLOCCA_PC: 'Blocco il computer…',
  PROGRAMMA_PREDEFINITO: 'Apro le App predefinite…',
  REGISTRA_SCHERMO: 'Preparo la registrazione…',
  INSTALLA_AGGIORNAMENTO: 'Cerco la versione nuova…',
  PULSANTE_PREFERENZE: 'Uso le Preferenze…',
  CHIUDI_SCHEDE: 'Chiudo le schede…',
  ACCOUNT: 'Sistemo l\'accesso…',
  POSTA_MEMORIA: 'Guardo cosa so della posta…',
  POSTA_VECCHIE: 'Comincio dalle mail più vecchie…',
  POSTA_ELENCO: 'Leggo la posta…',
  POSTA_CERCA: 'Cerco nella posta…',
  POSTA_LEGGI: 'Apro la mail…',
  POSTA_BOZZA: 'Preparo la bozza in Gmail…',
  SEGNA_FIDATO: 'Segno come fidato…',
  TOGLI_FIDATO: 'Tolgo dai fidati…',
  ELENCA_FIDATI: 'Rileggo i fidati…',
  // Gli strumenti generali (SPEC-CONTESTO § Gli strumenti): all'inizio arriva il nome, l'azione dopo con gli argomenti.
  IMPOSTAZIONI: 'Guardo le impostazioni…',
  SCHEDA: 'Mi occupo delle schede…',
  HOME: 'Sistemo la home…',
  PROMEMORIA: 'Preparo un promemoria…',
  FILE: 'Guardo i tuoi file…',
  COMPUTER: 'Chiedo al computer…',
  WEB: 'Cerco sul web…',
  POSTA: 'Guardo la posta…',
  MEMORIA: 'Guardo cosa ricordo…',
  FILO: 'Cerco nel filo…',
  FILO_SU_DI_SE: 'Verifico cosa so fare…',
};
function startLabelFor(type) {
  return START_LABELS[String(type || '').toUpperCase()] || 'Eseguo un\'azione…';
}
// Un'azione che lavora su più cose dice quante ne ha fatte: «3 di 40» al posto di un'attesa al buio, e quale.
const PROGRESS_LABELS = { CERCA_DOCUMENTI: 'Leggo i documenti nuovi…', LEGGI_PAGINA: 'Raccolgo i commenti…', TRASCRIVI_MEDIA: 'Trascrivo l\'audio' };
function progressLabelFor(type, fatti, totali, dettaglio) {
  const base = PROGRESS_LABELS[String(type || '').toUpperCase()] || startLabelFor(type);
  const n = Number(totali);
  const { cifra } = window.SN_NUMERI;
  const conto = n > 1 ? `${base} ${cifra(Math.min(Number(fatti) || 0, n))} di ${cifra(n)}` : base;
  const quale = String(dettaglio || '').trim();
  return quale ? `${conto} · ${quale.length > 60 ? `${quale.slice(0, 59)}…` : quale}` : conto;
}

// Un singolo turno del modello: bolla "sta pensando" + reasoning live, invio
// FILO_CHAT, render della bolla di Filo con le sue azioni e registrazione del
// turno nello storico. Ritorna la risposta grezza per decidere se proseguire.
// `internal: true` per i turni di prosecuzione automatica: il "messaggio
// utente" è un nudge scritto da noi, non una richiesta reale. Il main lo usa
// per non trattarlo come parole dell'utente (#360: una segnalazione proposta
// da Filo non deve citare un nudge interno).
// La conversazione da mandare al modello, senza il messaggio che parte ora.
// Toglie l'ultima voce SOLO se è davvero quel messaggio: dopo un tentativo
// interrotto in fondo c'è la traccia di cosa Filo aveva già fatto, e quella
// deve arrivare al modello.
// La chat di adesso è stata nascosta o cancellata (da qui, a parole o altrove): la scheda non se ne porta dietro niente,
// né la targa né la memoria dei messaggi, che al turno dopo tornerebbero al modello e nel registro delle richieste (#1295).
function lasciaLaChat() {
  // Lasciata mentre qui si rispondeva: le bolle a schermo sono le sue, il filo non le ridisegna (#1685).
  if (chatId) lasciateConRighe.add(chatId);
  chatId = null;
  threadHistory = [];
}
// Ogni nodo di un turno porta la sua conversazione, anche quelli che il filo non riconosce (il blocco di attività, una
// risposta di soli bottoni): cancellata o nascosta, se ne va intera (#1685.2). Cancellata durante il turno, se ne va
// alla fine: si parte dai nodi che c'erano prima (`diPrima`), perché quelli del turno possono essere già tolti.
function segnaIlTurno(chat, diPrima) {
  for (const n of bubblesEl.children) {
    if (diPrima.has(n) || n.dataset.key || n.dataset.chat || 'turno' in n.dataset || n.classList.contains('dash-bubble-attesa')) continue;
    n.dataset.turno = chat;
  }
  if (cancellate.has(chat)) Coda.cancellata(chat);
}

// Il filo è uno fra le schede (#869.2): chi scrive continua la conversazione che la home continua adesso, anche se
// l'ha cominciata un'altra scheda. Restano com'erano la conversazione riaperta apposta da qui e l'accoglienza.
async function prendiIlFilo() {
  if (Accoglienza.isActive() || (chatScelta && chatId === chatScelta)) return;
  let r = null;
  try { r = await send({ type: MSG.FILO_CHAT_CORRENTE }); } catch (_) { return; }
  const id = r && r.ok ? r.id : null;
  if (!id || id === chatId) return;
  const prima = chatId;
  if (!(await adotta(id).catch(() => false))) return;
  if (prima) { try { send({ type: MSG.FILO_CHAT_CLOSE, id: prima, via: 'home' }); } catch (_) {} }
}

function historyWithout(userMessage) {
  const h = threadHistory.slice();
  const last = h[h.length - 1];
  if (last && last.role === 'user' && last.text === userMessage) h.pop();
  return h;
}

// `composizione`: quello che l'utente aveva nella casella, per rimetterlo com'era se il messaggio non può partire.
// `riaggancia`: il reqId di un turno già in corso nel main (#1700.1): niente parte, la diretta e la risposta sono le sue.
async function runFiloTurn({ userMessage, images = [], internal = false, dopoOk = null, daModello = false, daFuori = false, rispostaA = null, activity = null, composizione = null, riaggancia = '' }) {
  // Blocco di attività della domanda (#521): lo crea e lo chiude chi guida
  // la sequenza dei turni (runTurnAndContinue); qui ci si scrive dentro.
  const pending = activity || Att.create(bubblesEl);
  const ownsActivity = !activity;
  const inizioTurno = Date.now();
  // Reasoning VERO in diretta: sottoscrizione filtrata per reqId che il main usa per pushare i
  // thought summary. Se il modello non ragiona non arriva nulla.
  const reasoningReqId = riaggancia || `r${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  // `fase`: cosa la persona vede del turno quando lo ferma (#1463): niente ancora, le azioni, o la risposta che scorre.
  const turno = { reqId: reasoningReqId, fermato: false, attivita: pending, fase: 'prima_del_testo' };
  turno.fermata = new Promise((ok) => { turno.ferma = ok; });
  turnoVivo = turno;
  aggiornaTasto();
  let offReasoning = null;
  if (window.filo?.onReasoning) {
    offReasoning = window.filo.onReasoning((data) => {
      if (data && data.reqId === reasoningReqId && data.text) pending.pushReasoning(data.text);
    });
  }
  // #420 — la bolla si riempie mentre il modello scrive e NON nasce prima del primo carattere:
  // una risposta di sola azione non lascia una bolla vuota. Il ragionamento si richiude da sé.
  let streamBubble = null;
  let streamedText = '';
  // La risposta scritta nei giri di soli bottoni (#1167) resta in testa alla bolla: i giri dopo scrivono sotto.
  let rispostaPrima = '';
  // Lo stesso testo coi marcatori, e le azioni finite del turno con le loro foto: un turno fermato o fallito a metà
  // ridisegna le foto della parte già scritta (#2272).
  let rispostaPrimaGrezza = '';
  const azioniDelTurno = [];
  let giroIniziato = false;
  // Un giro prima ha già scritto: solo allora il modello ha ricevuto l'avviso a cui può rispondere con una nota al sistema.
  let avvisato = false;
  const unisci = (...parti) => self.SN_RISPOSTA_A_PEZZI.unisci(parti);
  // Come il main (turnoChat.js), ma col giro ancora a metà: una ripetizione che sta arrivando non si mostra.
  const inDiretta = (prima, giro) => self.SN_RISPOSTA_A_PEZZI.unisci(
    [prima, avvisato ? self.SN_RISPOSTA_A_PEZZI.senzaNotaAlSistema(giro, { diretta: true }) : giro], { diretta: true });
  // I marcatori di fonti e immagini non si vedono mentre arrivano: li disegna la risposta finale, controllata (#2383, #2272).
  const senzaMarcatori = (t) => {
    const f = globalThis.SN_FONTI_CITATE ? globalThis.SN_FONTI_CITATE.nascondi(t) : String(t || '');
    const i = globalThis.SN_IMMAGINI_RISPOSTA ? globalThis.SN_IMMAGINI_RISPOSTA.nascondi(f) : f;
    return globalThis.SN_RIFIUTO_MODELLO ? globalThis.SN_RIFIUTO_MODELLO.nascondi(i) : i;
  };
  // Coi cambi di riserva il main lo dice nei delta: la nota sulla conversione c'è già mentre scorre (#1260).
  // E come la conversazione scrive «1,879», perché il conto che lo copia lo legga allo stesso modo (#1801.3).
  let cambiStimati = [];
  let numeriScritti = [];
  const testoGrezzoDelGiro = () => (globalThis.SN_CALC
    ? globalThis.SN_CALC.resolveCalcMarkers(streamedText, { streaming: true, cambiStimati, numeriScritti })
    : streamedText);
  const testoDelGiro = () => senzaMarcatori(testoGrezzoDelGiro());
  const bollaDellaRisposta = () => {
    if (!streamBubble) {
      streamBubble = document.createElement('div');
      streamBubble.className = 'dash-bubble dash-bubble-filo dash-bubble-streaming';
      streamBubble.dataset.filoVerdetti = '1';
      bubblesEl.appendChild(streamBubble);
    }
    return streamBubble;
  };
  const followBottomIfNear = () => {
    const nearBottom = bubblesEl.scrollHeight - bubblesEl.scrollTop - bubblesEl.clientHeight < 48;
    if (nearBottom) bubblesEl.scrollTop = bubblesEl.scrollHeight;
  };
  let offAnswer = null;
  if (window.filo?.onAnswer) {
    offAnswer = window.filo.onAnswer((data) => {
      if (!data || data.reqId !== reasoningReqId) return;
      if (data.reset) {
        // Fallback provider a metà: butta ciò che il giro aveva già messo a schermo, non accodare.
        streamedText = '';
        if (streamBubble) scriviInDiretta(streamBubble, rispostaPrima);
        return;
      }
      if (Array.isArray(data.cambiStimati)) cambiStimati = data.cambiStimati;
      if (Array.isArray(data.numeriScritti)) numeriScritti = data.numeriScritti;
      if (!data.delta || turno.fermato) return;
      turno.fase = 'durante_testo';
      if (!giroIniziato) {
        giroIniziato = true;
        pending.answerStarted(); // il ragionamento si richiude, la risposta comincia
      }
      streamedText += data.delta;
      // Il marker del conto si vede già come numero mentre scorre: la
      // risposta finale lo avrà risolto nel main, e le due non devono differire.
      const scritto = inDiretta(rispostaPrima, testoDelGiro());
      if (scritto || streamBubble) scriviInDiretta(bollaDellaRisposta(), scritto);
      followBottomIfNear();
    });
  }
  // Azioni in diretta: il modello ne nomina una → la riga in testa lo dice; il main la esegue
  // → la riga vera con l'esito. Gli id già raccontati qui non si ripetono a fine turno.
  const shown = new Set();
  // Il testo di un giro di soli bottoni resta nella bolla; quello degli altri giri va nel blocco.
  const chiudiGiro = (data) => {
    if (data.risposta) {
      rispostaPrimaGrezza = unisci(rispostaPrimaGrezza, data.text || testoGrezzoDelGiro());
      rispostaPrima = unisci(rispostaPrima, data.text ? senzaMarcatori(data.text) : testoDelGiro());
      scriviInDiretta(bollaDellaRisposta(), rispostaPrima);
    } else {
      const nota = data.text ? senzaMarcatori(data.text) : testoDelGiro();
      if (streamBubble && rispostaPrima) {
        pending.aggiungiNota(self.SN_MARKDOWN?.testo ? self.SN_MARKDOWN.testo(nota) : nota, nota);
        scriviInDiretta(streamBubble, rispostaPrima);
      } else if (streamBubble) {
        if (!streamBubble.querySelector('.dash-bubble-actions')) pending.absorbBubble(streamBubble, nota);
        streamBubble = null;
      }
    }
    if (String(data.text || '').trim()) avvisato = true;
  };
  // La risposta del main può arrivare prima degli ultimi eventi in diretta (viaggiano su code diverse): la diretta si
  // chiude sul segno di fine, che il main manda dietro all'ultimo evento (#1321).
  let fineDellaDiretta = () => {};
  const direttaFinita = new Promise((ok) => { fineDellaDiretta = ok; });
  let offAction = null;
  if (window.filo?.onAction) {
    offAction = window.filo.onAction((data) => {
      if (!data || data.reqId !== reasoningReqId) return;
      if (['start', 'progress', 'done', 'round'].includes(data.kind) && !turno.fermato) turno.fase = 'durante_azioni';
      if (data.kind === 'fine') {
        fineDellaDiretta();
      } else if (data.kind === 'start') {
        pending.working(startLabelFor(data.type), String(data.callId || ''));
      } else if (data.kind === 'ritirata') {
        pending.ritira(String(data.callId || ''));
      } else if (data.kind === 'progress' && data.vivo) {
        pending.comandoVivo(data.callId, data.vivo);
      } else if (data.kind === 'progress') {
        pending.working(progressLabelFor(data.type, data.fatti, data.totali, data.dettaglio));
        if (data.testo) pending.trascritto(data.callId, data.testo);
      } else if (data.kind === 'done') {
        const a = data.action;
        if (a && a._output && data.kept !== false) azioniDelTurno.push(a);
        if (a && Array.isArray(a._cambi)) Cambi.segna(pending.el, a._cambi);
        if (a && data.kept !== false) {
          if (Att.tellActionInActivity(pending, a) && a._callId) shown.add(a._callId);
        } else if (a) {
          // Scartata dal registro: non è successa, ma il nodo che l'aspettava lo deve sapere.
          pending.azioneSenzaRiga(a, { scartata: true });
        }
      } else if (data.kind === 'round') {
        // Dopo lo stop la bolla è di apriTurnoFermato: il testo a metà resta dov'è.
        if (!turno.fermato) chiudiGiro(data);
        streamedText = '';
        giroIniziato = false;
        pending.fineGiro();
      } else if (data.kind === 'seguito') {
        seguitoLetto(String(data.id || ''));
      } else if (data.kind === 'fermato') {
        // #782 — fermato dalla striscia o dalla sua scorciatoia: la stessa cosa del quadrato.
        if (turnoVivo === turno && !turno.fermato) fermaTurno();
      }
    });
  }
  // Un turno fermato può avere ancora un'azione in volo: il seguito della stessa conversazione parte quando è finita,
  // così ne conosce l'esito. Una conversazione nuova, o un'altra riaperta, non aspetta.
  while (chiusuraDi(chatId) && !turno.fermato) await Promise.race([chiusuraDi(chatId), turno.fermata]);
  const msg = {
    type: MSG.FILO_CHAT,
    userMessage,
    // Tutta la conversazione TRANNE il messaggio che parte adesso, non «l'ultima voce e basta»:
    // dopo un turno interrotto in fondo c'è quello che Filo aveva già fatto, e buttarlo si paga.
    threadHistory: historyWithout(userMessage),
    reasoningReqId,
    internal,
    ...(internal && Array.isArray(dopoOk) ? { dopoOk } : {}),
    ...(daModello ? { daModello: true } : {}),
    ...(daFuori ? { daFuori: true } : {}),
    ...(composizione && composizione.incollati && composizione.incollati.length ? { incollati: composizione.incollati } : {}),
    // La risposta di Filo che il messaggio cita (#1620): il main ne ritrova il posto nel filo.
    ...(rispostaA ? { rispostaA } : {}),
    // #974.1 — la conversazione di un'altra app riaperta qui: il modello ne ha davanti la riga a ogni età.
    inVista: [...appInVista],
    // #2085 — le schede lasciate nel campo: il main ne legge le pagine.
    ...(composizione && composizione.schede && composizione.schede.length ? { schede: composizione.schede } : {}),
    // La cartella aperta in File e i file scelti: nomi, mai contenuti.
    ...(composizione && composizione.cartella ? { cartella: composizione.cartella } : {}),
    // #525 — la chat si archivia nel main, mentre la si fa.
    chatId: ensureChatId(),
  };
  if (images.length) {
    msg.image = images[0]; // retrocompatibilità (provider mono-immagine)
    msg.images = images;
  }
  const inviato = turno.fermato
    ? Promise.resolve({ ok: true, stopped: true, actions: [] })
    : send(riaggancia ? { type: MSG.FILO_CHAT_RIAGGANCIA, reqId: riaggancia } : msg).then((r) => (r && r.diretta && offAction ? direttaFinita.then(() => r) : r));
  if (!turno.fermato) for (const s of seguiti) if (s.turno !== turno) affidaAlTurno(s, turno);
  const fineDiretta = (r) => {
    if (turnoVivo === turno) turnoVivo = null;
    // Il main dice quali seguiti ha letto anche a fine turno: vale se l'annuncio in diretta non è arrivato.
    for (const id of (Array.isArray(r?.seguitiLetti) ? r.seguitiLetti : [])) seguitoLetto(String(id));
    pending.fineDiretta();
    // Anche quelle arrivate senza evento in diretta (o con un guasto dopo): il segno non dipende dalla diretta.
    for (const a of (Array.isArray(r?.actions) ? r.actions : [])) {
      if (a && Array.isArray(a._cambi)) Cambi.segna(pending.el, a._cambi);
    }
    if (offReasoning) { try { offReasoning(); } catch (_) {} }
    if (offAnswer) { try { offAnswer(); } catch (_) {} }
    if (offAction) { try { offAction(); } catch (_) {} }
  };
  // Fermato: la chat torna dell'utente adesso, non quando l'azione in volo finisce. Il main la lascia finire e il
  // suo esito arriva nel blocco, che si chiude allora (patterns/il-filo-dell-attesa.md).
  const r = await Promise.race([inviato, turno.fermata]);
  if (turno.fermato) {
    const chiusa = apriTurnoFermato({
      pending, streamBubble, streamedText: inDiretta(rispostaPrima, testoDelGiro()),
      grezzo: inDiretta(rispostaPrimaGrezza, testoGrezzoDelGiro()), azioni: azioniDelTurno,
    });
    turno.voce = chiusa.entry;
    const chiusura = inviato.then((rr) => { fineDiretta(rr); chiudiTurnoFermato(rr, chiusa, { pending, shown, chat: msg.chatId }); return rr; });
    return { ok: true, stopped: true, actions: [], _notaFermato: chiusa.nota, _chiusura: chiusura, _chat: msg.chatId };
  }
  fineDiretta(r);
  if (!r?.ok) {
    // Il ragionamento già arrivato resta leggibile anche sotto un errore:
    // aiuta a capire cosa stava tentando. Senza niente dentro, il blocco sparisce.
    // La parte di risposta scritta coi bottoni era arrivata (#1167): resta nella bolla coi suoi bottoni, e l'errore
    // dice sotto che il lavoro dopo non è riuscito. Il testo a metà del giro fallito invece se ne va.
    if (rispostaPrima && streamBubble) {
      streamBubble.classList.remove('dash-bubble-streaming');
      const conFoto = giaScrittaConFoto(rispostaPrimaGrezza, azioniDelTurno);
      if (conFoto) setBubbleText(streamBubble, conFoto.text, true, conFoto.fonti, conFoto.immagini);
      else setBubbleText(streamBubble, rispostaPrima, true);
      Att.renderActions(streamBubble, Array.isArray(r?.actions) ? r.actions : [], { onAck: chiudiConversazione, activity: pending, shown, chat: msg.chatId });
      streamBubble = null;
    }
    pending.endTurn();
    if (ownsActivity) pending.finish();
    // Le azioni fatte PRIMA del guasto sono successe davvero: restano nello
    // storico, così un «Riprova» riparte sapendo che quel timer c'è già
    // invece di avviarne un secondo.
    if (!cancellate.has(msg.chatId) && (rispostaPrima || (Array.isArray(r?.actions) && r.actions.length))) {
      threadHistory.push({
        role: 'filo', text: rispostaPrima, actions: Array.isArray(r?.actions) ? r.actions : [], interrotto: true,
        ...(Array.isArray(r?.linkDaConfermare) && r.linkDaConfermare.length ? { linkDaConfermare: r.linkDaConfermare } : {}),
      });
    }
    // Un turno fallito non lascia a schermo il testo parziale del tentativo.
    if (streamBubble) { streamBubble.remove(); streamBubble = null; }
    // Chi non ha una chiave scrive alla chat l'invito che ha ricevuto: lo riscatta lei, invece di mandarlo a ricopiarlo (#664).
    const invito = r?.code === 'NO_API_KEY' && !internal && !daModello ? await riscattaDallaChat(userMessage) : null;
    if (invito && invito.ok) {
      bubblesEl.appendChild(makeBubble({ role: 'filo', text: invito.message }));
      bubblesEl.scrollTop = bubblesEl.scrollHeight;
      return r;
    }
    const err = makeBubble({ role: 'filo', text: (invito && invito.message) || r?.error || 'Errore.' });
    if (!invito && r?.error) err._errore = String(r.error).trim();
    // #3305 — una parola dell'errore porta il perché al passaggio (la configurazione dei modelli non arrivata).
    if (!invito && r?.spiega && self.SN_SPIEGAZIONI?.testoCon) err.replaceChildren(self.SN_SPIEGAZIONI.testoCon(document, r.error, r.spiega));
    // #360 — la bolla d'errore dice "riprova": darglielo da fare a mano
    // (riscrivere la domanda) è attrito inutile. Il tasto rimanda LO STESSO
    // messaggio, come il "Riprova" della pagina d'errore di una scheda.
    const row = document.createElement('div');
    row.className = 'dash-bubble-actions';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'dash-action-btn';
    retry.textContent = '↻ Riprova';
    retry.title = 'Rimanda lo stesso messaggio';
    const riprova = () => retryTurn(err, { userMessage, images, internal, ...(dopoOk ? { dopoOk } : {}), ...(rispostaA ? { rispostaA } : {}), composizione }, Boolean(r?.configAssente));
    retry.addEventListener('click', riprova);
    err._riprova = riprova;
    // #598 — senza nessuna chiave «Riprova» non porta da nessuna parte: la
    // strada è la pagina dell'uso, e sta qui sotto, non in un menu. Lo stesso
    // quando il servizio ha rifiutato la chiave (#629): è lì che si cambia.
    // Il main dice se è un rifiuto della chiave (un 403 di moderazione non
    // lo è: lì quella pagina non c'entra); per le risposte senza quel campo vale
    // lo status.
    const W = window.SN_WALLET;
    const keyRefused = r && 'keyRefused' in r ? Boolean(r.keyRefused) : Boolean(W && W.isKeyRefusalStatus(r?.status));
    // Dove si rimedia lo dice chi conosce i codici, non un elenco di casi
    // scritto qui: un ostacolo nuovo restava col solo «Riprova», che finché
    // l'ostacolo c'è rimanda sempre la stessa risposta (#663).
    const CE = window.SN_CHAT_ERRORS;
    const pagina = CE?.rimedioPagina ? CE.rimedioPagina({ code: r?.code, keyRefused, maxTokens: r?.maxTokens, finishReason: r?.finishReason, reason: r?.reason, configAssente: r?.configAssente, audio: r?.audio }) : null;
    // Il tasto in evidenza è quello che toglie l'ostacolo (#828.1): finché c'è, «Riprova» rimanda lo stesso messaggio
    // allo stesso muro, e resta accanto per dopo, quando l'ostacolo è tolto.
    // #1596 — finestra piena anche dopo i tagli: lo stesso messaggio, qui, sbatte di nuovo contro lo stesso limite; in
    // una chat nuova no. Il messaggio torna nella casella com'era, davanti alla bozza, da accorciare o mandare; una
    // volta sola, o un secondo clic lo raddoppia.
    if (r?.code === 'CONTESTO_PIENO' && !internal && !daModello) {
      const nuova = document.createElement('button');
      nuova.type = 'button';
      nuova.className = 'dash-action-btn dash-action-btn-primary';
      nuova.textContent = 'Chat nuova';
      nuova.title = 'Ricomincia in una chat nuova col messaggio già scritto';
      nuova.addEventListener('click', () => {
        if (nuova.disabled) return;
        nuova.disabled = true;
        const bozza = inputEl.value;
        chiudiConversazione();
        inputEl.value = bozza;
        rimettiNellaCasella([composizione || { scritto: String(userMessage || ''), immagini: images, file: [], percorsi: new Map() }]);
      });
      row.appendChild(nuova);
    } else if (pagina) {
      const via = document.createElement('button');
      via.type = 'button';
      via.className = 'dash-action-btn dash-action-btn-primary';
      // L'audio vietato (#3492) si libera da qui e la domanda riparte; ogni altro rimedio è una pagina.
      const tasto = pagina.audio ? window.SN_POPUP.tastoDelRimedio(pagina, riprova) : { ...pagina, fa: () => chrome.tabs.create({ url: pagina.url }) };
      via.textContent = tasto.label;
      via.title = tasto.title;
      via.addEventListener('click', () => tasto.fa());
      row.appendChild(via);
    } else {
      retry.classList.add('dash-action-btn-primary');
    }
    row.appendChild(retry);
    if (r?.code === 'NO_API_KEY') err.dataset.senzaChiave = '1';
    // Arrivata la chiave, una domanda vera riparte da sola (#1692.1); un codice d'invito scritto in chat non è una domanda.
    if (r?.code === 'NO_API_KEY' && !invito) err._riprovaConLaChiave = riprova;
    // #524 — durante l'accoglienza il solo "Riprova" è un vicolo cieco: se il
    // modello non risponde (rete assente, provider giù, limite raggiunto) alla
    // home non ci si arriva più. L'uscita sta qui, accanto, dove l'utente
    // guarda.
    if (Accoglienza.isActive()) row.appendChild(Accoglienza.makeSkipOnboardingBtn('Salta e vai alla home'));
    err.appendChild(row);
    bubblesEl.appendChild(err);
  } else {
    // La risposta finale (r.text) è autorevole: riconcilia la bolla in streaming. Senza testo ma
    // con azioni la bolla non esiste e si cade nel ramo «solo azioni».
    let filoBubble;
    // La nota che il main ha fatto diventare risposta esce dal blocco: la frase sta nella bolla e basta.
    if (r.notaRisposta) pending.dropNote(r.notaRisposta);
    if (streamBubble) {
      streamBubble.classList.remove('dash-bubble-streaming');
      if (r.text || (Array.isArray(r.immagini) && r.immagini.length)) {
        // #418 — a fine turno il testo grezzo dello streaming diventa la risposta formattata.
        setBubbleText(streamBubble, r.text || '', true, r.fonti, r.immagini);
        filoBubble = streamBubble;
      } else {
        // Il testo si è svuotato (es. reset non recuperato): niente bolla vuota.
        streamBubble.remove();
        filoBubble = makeBubble({ role: 'filo', text: '' });
        bubblesEl.appendChild(filoBubble);
      }
    } else {
      // Il testo uguale all'ultima nota (formato vecchio) non resta anche nel blocco.
      if (r.text && !r.notaRisposta) pending.dropNote(r.text);
      filoBubble = makeBubble({ role: 'filo', text: r.text || '', markdown: true, fonti: r.fonti, immagini: r.immagini });
      bubblesEl.appendChild(filoBubble);
    }
    // #159 — risposta fresca: le impostazioni a livello 2 aprono il loro popup
    // di conferma da sole (autoConfirm). Solo qui (nuova risposta), mai in
    // replay storico.
    Att.renderActions(filoBubble, r.actions || [], { onAck: chiudiConversazione, autoConfirm: true, activity: pending, shown, chat: msg.chatId });
    offriRiprovaImmagine(filoBubble, r.actions || []);
    if (r.uscitaRifiuto) uscitaDelRifiuto(filoBubble, r.uscitaRifiuto);
    if (r.inArrivo) aggiornamentoInArrivo(filoBubble, r.inArrivo);
    // L'ora della risposta nell'archivio: le righe nate dopo il turno la cercano, come nella chat riaperta (#1835.1).
    if (typeof r.ts === 'string' && r.ts) filoBubble.dataset.ts = r.ts;
    // Un turno di sole azioni raccontate nel blocco (un timer avviato, e
    // niente da dire) non lascia una bolla vuota sotto.
    if (!(r.text || '').trim() && !filoBubble.querySelector('.dash-bubble-actions, .filo-galleria') && !(filoBubble.textContent || '').trim()) {
      filoBubble.remove();
    }
    // #629 — la chiave OpenRouter dell'utente è stata rifiutata e ha
    // risposto la chiave personale (quella di Filo): una riga discreta
    // sotto la risposta, non un errore: la risposta è arrivata.
    if (r.keyFallback && window.SN_WALLET) {
      const note = document.createElement('div');
      note.className = 'dash-bubble-note';
      note.dataset.keyFallback = String(r.keyFallback.status || '');
      note.textContent = window.SN_WALLET.ownKeyFallbackLine(r.keyFallback.status);
      bubblesEl.appendChild(note);
      diciRigaRipiego(note);
    }
    // Il ragionamento del turno entra nello storico del thread insieme al
    // messaggio. Il testo resta con la conversazione; i blocchi strutturati
    // del fornitore (reasoningDetails) tornano al modello al turno dopo,
    // così riprende da dove aveva lasciato.
    const turn = pending.endTurn();
    if (ownsActivity) pending.finish();
    const entry = { role: 'filo', text: r.text || '', actions: r.actions || [] };
    if (turn.text) { entry.reasoning = turn.text; entry.reasoningMs = turn.ms; }
    if (Array.isArray(r.reasoningDetails) && r.reasoningDetails.length) entry.reasoningDetails = r.reasoningDetails;
    if (Array.isArray(r.notes) && r.notes.length) entry.notes = r.notes;
    if (Array.isArray(r.letti) && r.letti.length) entry.letti = r.letti;
    if (Array.isArray(r.linkDaConfermare) && r.linkDaConfermare.length) entry.linkDaConfermare = r.linkDaConfermare;
    if (Array.isArray(r.fonti) && r.fonti.length) entry.fonti = r.fonti;
    if (Array.isArray(r.immagini) && r.immagini.length) entry.immagini = r.immagini;
    // Cancellata mentre Filo rispondeva: la risposta non entra nella conversazione che comincia dopo (#1685.2).
    if (!cancellate.has(msg.chatId)) threadHistory.push(entry);
    Term.applyCommandCwd(r.actions);
    // Chi guida la sequenza deve poter assorbire questa bolla nel blocco se
    // il turno non era l'ultimo.
    r._bubble = filoBubble;
  }
  // Portata dal turno a un punto del filo (filo(vai), #3031), la home resta lì: tornare giù disfarebbe la richiesta.
  if (!saltatoDopo(inizioTurno)) bubblesEl.scrollTop = bubblesEl.scrollHeight;
  return r;
}

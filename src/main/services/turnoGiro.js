// Il ciclo azione-esito di un turno della chat (#3520): una chiamata al modello, le azioni che chiede, gli esiti che
// tornano, i seguiti dell'utente e i rifiuti, finché risponde. Legge e riempie T: le sue regole in turnoChat.js.

const PageRead = require('./pageRead');
const GiroAzioni = require('./giroAzioni');
const Corsia = require('./corsiaVeloce');
const { ACTIONS } = globalThis.SN_CONST;
const Calc = globalThis.SN_CALC;
const { contaSe } = require('./handlersComuni');
const { ricordaLettoInChat } = require('./porteUscita');
const { segnaFonteLetta, executeFiloAction } = require('./autonomiaFonti');
const PerimetroCompiti = require('./perimetroCompiti');
const {
  esitoNonDisponibile, SOLLECITO_DOPO_RIFIUTO, giroDiSoliBottoni, RISPOSTA_FRA_LE_NOTE, RESTA_ALTRO, unisciTesti, ARGOMENTI_TAGLIATI,
  observationsForPrompt, LEGACY_CONTINUE_NUDGE, toolResultText,
} = require('./osservazioniPerModello');
const { handleAIRequest } = require('./chiamateModello');
const { appendToChatArchive } = require('./archivioChat');
const SeguitiInAttesa = require('./seguitiInAttesa');
const { releaseOnboardingResume, togliTurno, NOTA_SEGUITO } = require('./turniInCorso');
const { finestreDeiModelli, letturaRipartita } = require('./turnoFinestra');
const { archiviaGiaFatto, confermaDaEsito, senzaNote } = require('./turnoChiusura');

async function eseguiGiri(T) {
  const {
    userMessage, reasoningReqId, internal, chatId, sender, turnoDellUtente, onbActive, volo, turno, conto, corsia, inizioTurno,
    canPush, push, onReasoning, onText, onToolCall, idChiamate, cambiStimati, modelloChat, modelloPrimo, testoDellEsito,
    esitiNelTetto, accoglienza, attesePrimaDelModello, schedeViste, threadMessages, azioniViste, provenienza, fontiLette, compito,
    registraNelCompito, conversazioneScheda, resiCoda, Tools, tools, payloadBase, stimaRichiesta, compattaSeServe, renderedActions,
    capRilettura, riletture, pagineLette, pagineNellaFinestra, contoLetture, stringiDopoRifiuto, senzaFotoDopoRifiuto,
    fotoTurno, comando, famiglie, ripresa, indiceDomanda,
  } = T;

  // IL GIRO: il modello chiama le azioni, il main le esegue e gli rimanda gli esiti, finché
  // risponde senza chiamare: quello è il testo. La rete contro i loop è il budget del turno, i token che le sue richieste
  // mandano in tutto, non un numero di giri (SPEC-CONTESTO § Gli esiti degli strumenti).
  let tokenDelTurno = 0;
  const budgetDelTurno = () => (T.tettiChat ? T.tettiChat.budget : globalThis.SN_FILO_CONTESTO.TETTI_DI_SERIE.budget);
  const rawActions = ripresa ? ripresa.rawActions : [];
  // Gli indirizzi scritti dal modello e rifiutati, che il modello non ha poi trovato altrove (#553): a fine turno
  // restano sotto la risposta come bottone da confermare, senza popup.
  const lasciati = new Map();
  const notes = [];
  // Le note scritte aspettando un esito, per indice: non diventano risposta per quanto lunghe (giroAzioni.notaDiLavoro).
  const noteDiLavoro = new Set();
  // I testi dei giri di soli bottoni, in ordine: aprono la risposta (#1167). Una nota scritta prima dell'ultimo di
  // loro non diventa risposta a giro finale muto.
  const risposta = [];
  let noteAllaRisposta = 0;
  // Quante note erano già scritte all'ultimo «non disponibile»: quelle lo
  // davano per fatto, una nota successiva è scritta sapendolo (#771).
  let noteAlRifiuto = -1;
  let sollecitato = false;
  let r = null;
  let textReply = '';
  let reasoningDetails = [];
  let costEur = 0;
  // Un giro qualunque del turno servito dalla chiave personale dopo il rifiuto
  // della propria (#629): la scheda lo dice una volta, sotto la risposta.
  let keyFallback = null;
  // Resta vero solo se il modello ha chiamato azioni fino al budget senza mai
  // rispondere: allora l'utente deve saperlo, non ricevere l'ultima nota di
  // lavoro spacciata per risposta.
  let exhausted = true;
  // I giri con azioni: i «passi» della frase che dice che Filo si è fermato senza risposta.
  let passi = ripresa ? ripresa.passi : 0;
  const proposte = ripresa ? ripresa.proposte : GiroAzioni.proposteInAttesa(globalThis.SN_ACTION_LEVELS.firmaModifica);
  // I seguiti (#1296) entrano prima di ogni chiamata al modello, dopo gli esiti del passo prima: sono parole
  // dell'utente come la domanda, e lo sanno le uscite (#810, #530, #868.6), l'archivio e la scheda.
  const seguitiLetti = [];
  // I seguiti letti che hanno già avuto un giro dopo un passo con azioni: quelli oltre aspettano ancora la risposta.
  let seguitiConGiro = 0;
  // Le chiavi nel filo dei seguiti: il turno li rimanda dentro il suo giro, e il tratto non li ripete.
  const seguitiNelFilo = [];
  const leggiSeguiti = async () => {
    for (const s of turno.seguiti.splice(0)) {
      turno.letti.add(s.id);
      SeguitiInAttesa.letto(s.id);
      famiglie.seguito(s.testo);
      seguitiLetti.push(s.id);
      threadMessages.push({ role: 'user', content: `${s.testo}\n\n${NOTA_SEGUITO}` });
      T.paroleUtente = `${T.paroleUtente}\n${s.testo}`;
      // Un indirizzo scritto nel seguito l'ha dato l'utente: la lettura e il collegamento della risposta non chiedono (#1296.2).
      PageRead.annotaLink(provenienza, s.testo);
      T.richiesta = `${T.richiesta}\n${s.testo}`;
      T.domandaDiAdesso = T.domandaDiAdesso ? `${T.domandaDiAdesso}\n${s.testo}` : s.testo;
      push('filo:action', { kind: 'seguito', id: s.id });
      if (!chatId) continue;
      try {
        const dopo = await appendToChatArchive(chatId, { role: 'user', text: s.testo, seguito: true });
        const ultimo = dopo && Array.isArray(dopo.messages) ? dopo.messages[dopo.messages.length - 1] : null;
        if (ultimo && ultimo.role === 'user') seguitiNelFilo.push(`${chatId}|${ultimo.ts}`);
      } catch (e) { console.warn('[Filo] seguito non archiviato', e?.message || e); }
    }
  };
  // archiviaGiaFatto la legge anche quando un giro fallisce, prima della consegna in fondo.
  T.risposta = risposta;
  let fermato = false;
  let riparti = false;
  // Il turno com'è andato, da rimandare uguale ai turni dopo (contestoFilo.ricordaGiro): l'ultimo giro che chiude da sé
  // non entra fra i messaggi, e il formato vecchio non è un giro di strumenti.
  let giroChiusura = null;
  let giroReplicabile = true;
  // La risposta si è fermata al tetto di lunghezza (#1097.3): lo si dice, e «Continua» la riprende.
  let interrotta = false;
  // Il tetto ha tagliato i dati di un'azione: la risposta lo dice con la sua frase, che il modello rilegge (#1302).
  let azioneTagliata = false;
  let tettoPassi = false;
  // Il primo giro che risponde porta nella cronologia anche l'attesa prima del modello: chi aspetta la vive (#1097.1).
  let tempiPrima = { preparazioneMs: Date.now() - inizioTurno, ...(attesePrimaDelModello || {}) };
  try {
    for (let round = 1; ; round++) {
      if (turno.fermato) { fermato = true; break; }
      // Un comando già riconosciuto parte prima di leggere i seguiti: li legge il turno che riparte, con la preparazione.
      if (turno.seguiti.length && !comando.preso()) await leggiSeguiti();
      await compattaSeServe(round);
      if (pagineLette.length) await pagineNellaFinestra();
      // Un giro che sforerebbe il budget non parte: il turno finisce col «Continua», che riparte con un budget nuovo.
      const prossima = comando.preso() ? 0 : T.filo && T.tettiChat ? T.ultimaStima : await stimaRichiesta();
      if (!globalThis.SN_FILO_CONTESTO.giroNelBudget({ spesi: tokenDelTurno, prossima, budget: budgetDelTurno(), primo: round === 1 })) break;
      tokenDelTurno += Math.max(globalThis.SN_FILO_CONTESTO.GIRO_MIN, prossima || 0);
      if (Calc) T.numeriScritti = Calc.numeriDellaConversazione(T.paroleUtente, [...conversazioneScheda, ...threadMessages]);
      // La scheda scrive la riga del ripiego sotto la risposta: niente avviso in più (#662).
      const giro = (o = {}) => handleAIRequest({
        action: ACTIONS.FILO_CHAT,
        payload: { ...payloadBase, threadMessages },
        origin: 'filo:chat', conSeguito: true,
        onReasoning, onText, onToolCall, tools, signal: turno.ctrl.signal, tempiPrima, ...o,
      });
      const KW = global.SN_WALLET_MAIN;
      const conRipiego = (o) => (KW && KW.conRipiegoDetto ? KW.conRipiegoDetto(() => giro(o)) : giro(o));
      T.scrittoNelGiro = '';
      try {
        r = await (round === 1 && corsia && (comando.preso() || !turno.seguiti.length)
          ? Corsia.gareggia(corsia, conRipiego, { onReasoning, onText, onToolCall, signal: turno.ctrl.signal })
          : conRipiego());
        // La finestra del modello che ha servito l'ultimo giro la guarda turnoFinestra.js.
        T.r = r;
        // Finito il giro, il suo testo è risposta o nota di lavoro: lo tiene `risposta` o `notes`.
        T.scrittoNelGiro = '';
      } catch (e) {
        if (turno.fermato) { fermato = true; break; }
        if (await senzaFotoDopoRifiuto(e)) { conto.recupero('senza_foto'); round--; continue; }
        if (await stringiDopoRifiuto(e)) {
          contaSe('adattamento', ACTIONS.FILO_CHAT, (e && e.model) || modelloPrimo, 'contesto_stretto');
          conto.recupero('contesto_stretto');
          round--;
          continue;
        }
        // #1596 — più niente da accorciare: la frase dice cosa può fare l'utente, non «cambia modello».
        if (e && e.code !== 'TETTO_RISPOSTA' && globalThis.SN_FILO_CONTESTO.troppoLungo(e)) {
          try { e.code = 'CONTESTO_PIENO'; e.letture = contoLetture(); } catch (_) {}
        }
        throw e;
      }
      conto.giro();
      tempiPrima = null;
      if (T.finestraDaRicordare != null) { finestreDeiModelli.set(modelloChat, T.finestraDaRicordare); T.finestraDaRicordare = null; }
      if (r && r.keyFallback) keyFallback = r.keyFallback;
      costEur += Number(r.costEur) || 0;
      let text = String(r.text || '');
      // Un id a ogni chiamata anche se il fornitore non lo manda: la risposta allo strumento deve
      // citare LO STESSO id, e la scheda ci riconosce l'azione già raccontata in diretta.
      const toolCalls = (Array.isArray(r.toolCalls) ? r.toolCalls : [])
        .map((c, i) => ({ ...c, id: String(c.id || '') || `call_${round}_${i}` }));
      let actions = Tools ? Tools.toolCallsToActions(toolCalls).map(idChiamate.assegna) : [];
      // Il tetto ha tagliato gli argomenti di un'azione: il modello lo sa, e il turno si ferma con «Continua» invece di
      // rifare la stessa azione troppo lunga a ogni giro.
      const tagliataInAzione = globalThis.SN_CHAT_ERRORS.troncata(r.finishReason) && actions.some((a) => a._argsError);
      if (tagliataInAzione) for (const a of actions) if (a._argsError) a._argsError = ARGOMENTI_TAGLIATI;
      // Tolleranza per il formato vecchio (JSON nel testo): le azioni passano
      // comunque dal registro invece di finire in chat come JSON grezzo.
      const legacy = (!actions.length && Tools) ? Tools.legacyEnvelope(text) : null;
      if (legacy) {
        conto.recupero('formato_vecchio');
        text = legacy.text;
        // Un id anche a queste: la scheda le riconosce a fine turno senza ripetere la riga.
        actions = legacy.actions.map((a, i) => ({
          ...a, type: String(a.type || '').toUpperCase(), _callId: a._callId || `json_${round}_${i}`,
        }));
      }
      // I conti li fa Filo: il marker diventa il numero QUI, prima di archivio,
      // cronologia del modello e voce, che altrimenti leggerebbero «[[calc: …]]».
      if (Calc) text = Calc.resolveCalcMarkers(text, { cambiStimati, numeriScritti: T.numeriScritti });
      text = senzaNote({ notes, risposta, sollecitato }, text);
      if (!actions.length) {
        // Muto, e l'ultima frase scritta precede un «non disponibile»: la risposta la riscrive il
        // modello sapendolo, una volta, perché quella frase poteva rispondere anche ad altro (#771).
        if (!text.trim() && !sollecitato && noteAlRifiuto >= 0 && notes.length <= noteAlRifiuto) {
          sollecitato = true;
          conto.recupero('sollecito');
          threadMessages.push({ role: 'user', content: SOLLECITO_DOPO_RIFIUTO });
          continue;
        }
        textReply = text;
        reasoningDetails = r.reasoningDetails || [];
        exhausted = false;
        interrotta = globalThis.SN_CHAT_ERRORS.troncata(r.finishReason) ? r.finishReason : false;
        break;
      }
      if (turno.fermato) { fermato = true; break; }
      passi += 1;
      conto.azioni(actions.length);
      const roundRendered = [];
      const results = [];
      // Aperture di pagina e letture di fila partono insieme; il resto in ordine (regole in giroAzioni.js).
      const avvia = (a, { contesto, fonti }) => (a._argsError
        ? Promise.resolve({ executed: false, kept: false, rejected: true, error: a._argsError })
        : executeFiloAction(a, {
          sender, contesto, provenienza, parole: T.paroleUtente, domanda: T.domandaDiAdesso, chatId, fontiLette: fonti, richiesta: T.richiesta, accoglienza, intervista: onbActive, nascostiDellaChat: T.nascostiDellaChat, capRilettura, schedeViste, turnoDellUtente, compito,
          // Le azioni lunghe dicono a che punto sono: la riga d'attesa le conta.
          avanzamento: canPush ? (fatti, totali, dettaglio, testo) => push('filo:action', {
            kind: 'progress', type: String(a.type || '').toUpperCase(), callId: a._callId || '', fatti, totali,
            ...(dettaglio ? { dettaglio: String(dettaglio) } : {}), ...(testo ? { testo: String(testo) } : {}),
          }) : null,
          segnale: turno.ctrl.signal, mostraFoto: fotoTurno.arriva,
        }));
      // Una copia di una proposta in attesa (#2796.1): al modello torna che aspetta già l'OK; in chat e nel diario resta
      // la prima, il nodo aperto in diretta non l'aspetta più, e i contatori l'hanno contata una volta, con la prima.
      const ritira = async (a, res) => {
        rawActions.push(a);
        // Contengono la home con il nome utente: servono solo al gate, non alla chat.
        delete a._perimetro;
        delete a._cartella;
        results.push({ action: a, res, rendered: { ...a } });
        push('filo:action', { kind: 'ritirata', callId: a._callId || '' });
      };
      const dopo = async (a, res) => {
        // La dichiarazione delle uscite è conto del motore: l'esito torna al modello, il nodo del lavoro non l'aspetta.
        if (String(a.type || '').toUpperCase() === globalThis.SN_PERIMETRO.DICHIARA) {
          rawActions.push(a);
          results.push({ action: a, res, rendered: { ...a, ...(res.output ? { _output: res.output } : {}) } });
          push('filo:action', { kind: 'ritirata', callId: a._callId || '' });
          return;
        }
        rawActions.push(a);
        conto.strumento(a.type, globalThis.SN_CONTATORI.esitoStrumento({ argomenti: a._argsError, tagliati: a._argsError === ARGOMENTI_TAGLIATI }, res));
        // Fermata (#810): l'archivio la salva come tale.
        if (res.output && res.output.blocked === 'segreto') a._output = res.output;
        // Il segno del nodo (#1374) si decide qui, prima di togliere il perimetro: la pagina non ha il classificatore dei
        // comandi, e da sola direbbe «Verso l'esterno» anche di un `echo`.
        const natura = globalThis.SN_ACTION_LEVELS.natura(a);
        delete a._perimetro;
        delete a._cartella;
        const rendered = { ...a, _natura: natura };
        delete rendered._argsError;
        // Azione sospesa in attesa di conferma (#146.2): il client renderizza il
        // bottone che apre il popup/box e poi manda MSG.FILO_CONFIRM_ACTION.
        if (res.needsConfirm) rendered._confirm = confermaDaEsito(res);
        if (res.domanda) rendered._domanda = res.domanda;
        if (res.domanda && res.perche) rendered._perche = res.perche;
        // Output di un comando eseguito subito (livello 1) o esito bloccato
        // (terminale spento): il client lo mostra in chat (#146.6).
        if (res.output) rendered._output = res.output;
        // I cambi di stato che l'azione ha lasciato: il segno sulla bolla dell'utente (#867).
        if (Array.isArray(res.cambi) && res.cambi.length) rendered._cambi = res.cambi;
        // L'esito viaggia con l'azione: il diario del lavoro deve poter dire
        // «fatto» o «non riuscito», non solo «l'ha chiamata».
        rendered._executed = !!res.executed;
        // `kept: false` = niente da cliccare in chat, ma nel diario ci va: se Filo fa una cosa
        // l'utente deve vederlo. Un'azione rifiutata dal registro invece non è successa.
        if (!res.rejected) {
          if (!res.kept) rendered._traccia = true;
          renderedActions.push(rendered);
          roundRendered.push(rendered);
        }
        // Un indirizzo rifiutato prima di partire torna al modello, che lo cerca: nel diario non c'è niente da dire (#553).
        if (!res.nonCompare && !res.senzaModulo) push('filo:action', { kind: 'done', action: rendered, kept: !res.rejected, executed: !!res.executed });
        PageRead.annotaAzione(provenienza, rendered);
        const tipoUscita = String(a.type || '').toUpperCase();
        if (tipoUscita === 'NAVIGA' || tipoUscita === 'LEGGI_PAGINA' || tipoUscita === 'TRASCRIVI_MEDIA' || tipoUscita === 'RITAGLIA_VIDEO') {
          const dove = globalThis.SN_ACTION_LEVELS.indirizzoDi(a);
          if (res.nonCompare) lasciati.set(dove, a);
          else if (res.executed) lasciati.clear();
          else if (res.needsConfirm) lasciati.delete(dove);
        }
        results.push({ action: a, res, rendered });
        azioniViste.push(rendered);
        ricordaLettoInChat([rendered]);
        await segnaFonteLetta(chatId, fontiLette, rendered);
        registraNelCompito(rendered);
      };
      // Le letture di un giro valgono dal giro dopo: il modello ha scelto le azioni di questo prima di vederne l'esito.
      await PerimetroCompiti.aggiorna(compito, { sender, contesto: azioniViste, fontiLette });
      // #3269 — quello che l'utente ha chiesto lo dicono le sue parole, lette da chi non ha davanti testo di altri: il
      // comando della corsia dichiara la sua famiglia, per gli altri rispondono le domande sul messaggio.
      const SP = globalThis.SN_PERIMETRO;
      if (r.corsia) SP.daMessaggio(compito, actions.map((a) => SP.classeDi(a).famiglia));
      await famiglie.primaDi(compito, actions);
      const partite =await GiroAzioni.eseguiGiro(actions, {
        contesto: azioniViste, fonti: fontiLette, ...proposte.passi({ avvia, dopo, ritira }), fermo: () => turno.fermato,
        apertura: (a) => !!a && !a._argsError && String(a.type || '').toUpperCase() === 'NAVIGA',
        lettura: (a) => !!a && !a._argsError && globalThis.SN_ACTION_LEVELS.diSolaLettura(a),
      });
      idChiamate.chiudiGiro();
      if (partite.fermato) { fermato = true; break; }
      // #782 — al tetto dei passi nelle altre applicazioni il modello non riparte: decide l'utente, Continua o Basta così.
      if (volo.fuori && volo.fuori.alTetto()) { tettoPassi = true; exhausted = false; break; }
      // Un comando secco riuscito o fermo sulla conferma parla da sé (#1130): niente secondo giro. Solo al primo giro con
      // azioni: dopo una lettura il modello ha ancora da dire cosa ha trovato. L'intervista finisce ogni turno con una battuta.
      // Un seguito (#1296) scritto durante il passo, o letto prima di una chiamata che ha risposto solo con azioni
      // (#2173), vuole un giro dopo l'esito: il turno resta uno. Vale per gli strumenti e per il formato vecchio (#2173.1).
      const seguitoSenzaRisposta = turno.seguiti.length > 0 || seguitiLetti.length > seguitiConGiro;
      // A qualunque giro, uno che ripropone modifiche già in attesa e per il resto rifà letture con lo stesso esito chiude:
      // il testo l'ha scritto sapendo che aspettano l'OK, e richiamarlo non gli darebbe niente di nuovo.
      const senzaNovita = proposte.senzaNovita(results, (x) => toolResultText(x, { risposta: false }));
      const daLeggere = (x) => !!observationsForPrompt([x.rendered]);
      const secco = !seguitoSenzaRisposta && !senzaNovita && passi === 1 && !onbActive && GiroAzioni.parlanoDaSe(results, { testo: text, daLeggere });
      const chiude = !seguitoSenzaRisposta && (senzaNovita || (secco
        && GiroAzioni.chiudeIlTurno(results, { testo: text, messaggio: internal ? '' : userMessage, daLeggere, cose: await comando.cose() })));
      // Riuscito tutto ma non chiude: il messaggio chiede anche altro (#3760).
      const restaAltro = secco && !chiude && !results.some((x) => x.res && x.res.needsConfirm);
      // Il testo scritto in un giro con azioni è una nota di lavoro («cerco il
      // meteo…»), non la risposta: la scheda lo sposta nel blocco di attività.
      // Quello di un giro di soli bottoni, o dell'ultimo, invece resta nella bolla.
      const diRisposta = !!text.trim() && (chiude || giroDiSoliBottoni(results));
      const fraLeNote = !!text.trim() && !diRisposta;
      if (diRisposta) {
        risposta.push(text.trim());
        noteAllaRisposta = notes.length;
        // Scritto dopo aver letto ogni esito: un «non disponibile» precedente non lo smentisce più.
        noteAlRifiuto = -1;
      } else if (text.trim()) {
        if (GiroAzioni.notaDiLavoro(text, results, { daLeggere: (x) => !!observationsForPrompt([x.rendered]) })) noteDiLavoro.add(notes.length);
        notes.push(text.trim());
      }
      if (roundRendered.some(esitoNonDisponibile)) noteAlRifiuto = notes.length;
      push('filo:action', { kind: 'round', text, ...(diRisposta ? { risposta: true } : {}) });
      textReply = diRisposta ? '' : text;
      reasoningDetails = r.reasoningDetails || [];
      if (legacy) giroReplicabile = false;
      if (chiude) {
        giroChiusura = [
          Tools.assistantMessage({ text, toolCalls, reasoningDetails: r.reasoningDetails }),
          ...results.map((x) => Tools.toolMessage(GiroAzioni.perIlModello(x.action), testoDellEsito(x, { risposta: diRisposta }))),
        ];
        exhausted = false;
        interrotta = globalThis.SN_CHAT_ERRORS.troncata(r.finishReason) ? r.finishReason : false;
        break;
      }
      seguitiConGiro = seguitiLetti.length;
      if (legacy) {
        // Formato vecchio: si prosegue se un esito deve tornare e niente attende conferma, o se aspetta un seguito o il
        // resto del messaggio.
        const obs = observationsForPrompt(roundRendered);
        const soloPerSeguito = !obs || roundRendered.some((x) => x._confirm);
        if (soloPerSeguito && !seguitoSenzaRisposta && !restaAltro) { exhausted = false; break; }
        // Per il seguito anche l'esito senza dati torna, con la riga di ogni azione (fatta, in attesa di conferma…).
        const esiti = soloPerSeguito ? results.map((x) => testoDellEsito(x, { risposta: diRisposta })).join('\n\n') : esitiNelTetto(roundRendered);
        threadMessages.push({ role: 'assistant', content: r.text });
        threadMessages.push({ role: 'user', content: `${esiti}\n\n${LEGACY_CONTINUE_NUDGE}${restaAltro ? `\n\n${RESTA_ALTRO}` : ''}${fraLeNote ? `\n\n${RISPOSTA_FRA_LE_NOTE}` : ''}` });
        await fotoTurno.registra(threadMessages.length - 1);
        continue;
      }
      threadMessages.push(Tools.assistantMessage({ text, toolCalls, reasoningDetails: r.reasoningDetails }));
      results.forEach((x, i) => {
        const giro = { risposta: diRisposta };
        const coda = i === results.length - 1 ? `${restaAltro ? ` ${RESTA_ALTRO}` : ''}${fraLeNote ? ` ${RISPOSTA_FRA_LE_NOTE}` : ''}` : '';
        threadMessages.push(Tools.toolMessage(GiroAzioni.perIlModello(x.action), `${testoDellEsito(x, giro)}${coda}`));
        const o = x.res && x.res.output;
        if (o && o.chatRead && o.found && typeof o.transcript === 'string') riletture.push({ x, i: threadMessages.length - 1, giro, coda });
        const tipo = letturaRipartita(x);
        if (tipo) pagineLette.push({ x, i: threadMessages.length - 1, giro, coda, round, ordine: i, tipo });
      });
      // Il comando non chiude il turno (non è riuscito, o c'è altro da dire): il modello non ha niente davanti finché la
      // preparazione saltata non si fa.
      if (comando.preso()) { riparti = true; break; }
      if (tagliataInAzione) { exhausted = false; interrotta = r.finishReason; azioneTagliata = true; break; }
      await fotoTurno.registra(threadMessages.length - 1);
    }
  } catch (e) {
    // Turno fallito: la prenotazione della ripresa si rilascia subito, o nessuna scheda potrà
    // riprendere il turno rimasto a metà finché non scade.
    if (onbActive && !internal) releaseOnboardingResume();
    // Le azioni eseguite prima del guasto sono SUCCESSE davvero: viaggiano con l'errore, così
    // un «Riprova» riparte sapendo cosa era già stato fatto invece di rifarlo.
    try { e.filoActions = renderedActions; } catch (_) {}
    // La risposta scritta coi bottoni era già arrivata: un giro dopo che fallisce non la toglie dalla chat (#1167).
    if (unisciTesti(risposta)) {
      try {
        const v = await archiviaGiaFatto(T);
        if (v && v.linkDaConfermare) e.linkDaConfermare = v.linkDaConfermare;
      } catch (err) { console.warn('[Filo] archivio della risposta prima del guasto:', err?.message || err); }
    }
    throw e;
  } finally {
    if (!riparti) {
      turno.chiuso = !fermato;
      togliTurno(reasoningReqId, turno);
    }
    if (T.filo && typeof T.filo.fissaCoda === 'function') T.filo.fissaCoda(resiCoda);
  }
  if (riparti) {
    volo.ripresa = { messaggi: threadMessages.slice(indiceDomanda + 1), rawActions, renderedActions, proposte, passi, idChiamate, compito, famiglie };
  }

  Object.assign(T, {
    riparti, fermato,textReply, reasoningDetails, costEur, keyFallback, exhausted, passi, rawActions, lasciati, notes, noteAllaRisposta,
    noteDiLavoro, sollecitato, noteAlRifiuto, interrotta, azioneTagliata, tettoPassi, giroChiusura, giroReplicabile, seguitiLetti, seguitiNelFilo,
  });
}

module.exports = { eseguiGiri };

// La finestra del modello in un turno della chat (#3520): quanto pesa la richiesta, le riletture e le pagine da accorciare,
// cosa stringere dopo un rifiuto. Quello che un rifiuto insegna su un modello vale per i turni dopo, in memoria.
// Legge e riempie T, lo stato del turno: le sue regole in turnoChat.js.

const GiroAzioni = require('./giroAzioni');
const FotoPerAssistente = require('./fotoPerAssistente');
const { ACTIONS } = globalThis.SN_CONST;
const FiloChats = globalThis.SN_FILO_CHATS;       // #525 — archivio delle chat con Filo
const { getEffectiveSettings, buildAttemptChain } = require('./impostazioniEffettive');
const { rilettura } = require('./osservazioniPerModello');
const { buildMessages } = require('./chiamateModello');
const { entroIl } = require('./comandoSubito');

// Il tetto in token che il modello della chat ha retto dopo un rifiuto per finestra troppo piccola, per modello.
const finestreDeiModelli = new Map();
// La finestra che il rifiuto di un fornitore ha detto, per modello della chat: misura le riletture dei turni dopo (#868.7).
const finestreNote = new Map();
// Quanto una rilettura aspetta il listino di OpenRouter (con le finestre dei modelli) se non è ancora arrivato.
const ATTESA_LISTINO_MS = 2000;
// I modelli della chat che hanno rifiutato le immagini dei turni passati: da lì in avanti ricevono la nota (#1166).
const modelliSenzaFoto = new Set();
// #1596.1 — le letture riuscite che entrano nella ripartizione della finestra: 'pagina', 'documento' (dal disco o file
// dell'Editor), '' le altre. Il testo è quello che gli esiti mandano al modello, e che `tenuti` accorcia.
function letturaRipartita(x) {
  const o = x && x.res && x.res.output;
  if (!o || typeof o !== 'object') return '';
  const tipo = String((x.action && x.action.type) || '').toUpperCase();
  if (tipo === 'LEGGI_PAGINA') return 'pageRead' in o && o.ok && o.testo ? 'pagina' : '';
  if (tipo === 'LEGGI_DOCUMENTO') return 'documentRead' in o && o.ok && !o.empty && o.text ? 'documento' : '';
  if (tipo === 'LEGGI_FILE') return 'fileRead' in o && o.found && o.text ? 'documento' : '';
  return '';
}
const testoLetto = (o) => String(('pageRead' in o ? o.testo : o.text) || '');

function misuraFinestra(T) {
  const {
    modelloChat, modelloPrimo, tettoRispostaChat, componiFilo, nascostiDi, testoDellEsito, threadMessages, payloadBase, Tools, tools,
    settingsChat, nomeModello,
  } = T;

  // Le pagine di Filo guardate in questo turno, per gli occhi dell'assistente (#2363.1).
  const fotoTurno = FotoPerAssistente.perIlTurno({
    payload: payloadBase,
    ammessa: async () => {
      if (!FotoPerAssistente.accesa(settingsChat) || modelliSenzaFoto.has(modelloChat)) return false;
      try {
        const primo = buildAttemptChain(settingsChat || await getEffectiveSettings(), modelloChat, ACTIONS.FILO_CHAT)[0];
        await entroIl(require('./costoModelli').listino(), ATTESA_LISTINO_MS, null);
        return FotoPerAssistente.leggeImmagini(primo, (settingsChat || {}).modelRegistry);
      } catch (_) { return false; }
    },
  });
  // #868.7 — la finestra del modello che risponde: quella detta da un rifiuto, o quella del listino di OpenRouter (il
  // modello che ha servito il giro, poi il primo della catena). Null se non si sa: vale il tetto in token.
  const finestraNota = async () => {
    const detta = finestreNote.get(modelloChat);
    if (detta) return detta;
    try {
      const Listino = require('./costoModelli');
      await entroIl(Listino.listino(), ATTESA_LISTINO_MS, null);
      return Listino.finestra(T.r && T.r.model) || Listino.finestra(modelloPrimo) || null;
    } catch (_) { return null; }
  };
  // Una rilettura di questo turno sta nella finestra insieme a tutto quello che la richiesta porta già.
  const capRilettura = async () => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const tetto = T.tettiChat ? T.tettiChat.token : FC.TETTI_DI_SERIE.token;
    const esito = T.tettiChat ? T.tettiChat.esito : FC.TETTI_DI_SERIE.esito;
    const finestra = await finestraNota();
    if (!finestra) return FC.capRilettura({ tetto, esito });
    let caratteri = 0;
    try { caratteri = await caratteriRichiesta(); } catch (_) { caratteri = caratteriStrumenti(); }
    return FC.capRilettura({ tetto, esito, finestra, occupati: Math.ceil(caratteri / FC.CARATTERI_PER_TOKEN), risposta: tettoRispostaChat });
  };
  // Le riletture di questo turno fra i messaggi per il modello: { x, i (posto in threadMessages), giro, coda }.
  const riletture = [];
  const lunghezzaDi = (y) => String((threadMessages[y.i] && threadMessages[y.i].content) || '').length;
  // Un rifiuto per finestra arrivato con una rilettura lunga davanti: la rilettura si accorcia quanto dice il rifiuto
  // (senza misure, a metà) e si rilegge da capo, nello stesso giro. Stringere il tratto non basterebbe.
  const stringiRiletture = async (rifiuto, caratteri) => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const lunghe = riletture.filter((y) => lunghezzaDi(y) > FC.RILETTURA_MIN);
    const totale = lunghe.reduce((n, y) => n + lunghezzaDi(y), 0);
    let fuori = 0;
    try { fuori = tools ? JSON.stringify(tools).length : 0; } catch (_) {}
    const resta = lunghe.length
      ? FC.rilettureDopoRifiuto({ ...rifiuto, caratteri, caratteriRiletture: totale, n: lunghe.length, risposta: tettoRispostaChat, fuori })
      : null;
    if (resta == null || resta >= totale) return false;
    let stretta = false;
    for (const y of lunghe) {
      const o = y.x.res.output;
      const cap = Math.max(FC.RILETTURA_MIN, Math.floor(String(o.transcript || '').length * (resta / totale)));
      let chat = null;
      try { chat = await FiloChats.get(o.chatRead); } catch (_) {}
      if (!chat) continue;
      const nuova = rilettura(chat, { da: y.x.action.da, cap });
      if (nuova.transcript.length >= String(o.transcript || '').length) continue;
      delete o.intera;
      Object.assign(o, nuova);
      threadMessages[y.i] = Tools.toolMessage(GiroAzioni.perIlModello(y.x.action),`${testoDellEsito(y.x, y.giro)}${y.coda}`);
      stretta = true;
    }
    return stretta;
  };
  // #1596 — le letture di questo turno fra i messaggi per il modello: { x, i, giro, coda, round, ordine, tipo }. Pagine,
  // documenti dal disco e file dell'Editor (#1596.1) stanno nella stessa ripartizione: quando insieme non stanno nella
  // finestra restano le ultime chieste (nell'ordine delle chiamate), le altre si accorciano o lasciano il rimando, e la
  // risposta lo dice.
  const pagineLette = [];
  const pagineVive = () => pagineLette.filter((p) => p.x.res.output.tenuti !== 0)
    .sort((a, b) => b.round - a.round || a.ordine - b.ordine);
  const caratteriStrumenti = () => { try { return tools ? JSON.stringify(tools).length : 0; } catch (_) { return 0; } };
  // Il peso della richiesta di adesso, messaggi e strumenti: la sola misura di soglia, riletture e finestra.
  const caratteriRichiesta = async () => globalThis.SN_FILO_CONTESTO.caratteriDi(await buildMessages(ACTIONS.FILO_CHAT, { ...payloadBase, threadMessages })) + caratteriStrumenti();
  // `tutte`: i caratteri delle pagine ancora davanti al modello; `altre`: quanto si libera togliendo tutte meno l'ultima
  // chiesta, che ha il posto anche a costo di stringere la conversazione (rileggere una pagina tolta deve riuscire).
  const misuraPagine = () => {
    const vive = pagineVive();
    const tutte = vive.reduce((n, p) => n + lunghezzaDi(p), 0);
    const altre = vive.length > 1 ? tutte - lunghezzaDi(vive[0]) - globalThis.SN_FILO_CONTESTO.PESO_RIMANDO * (vive.length - 1) : 0;
    return { tutte, altre: Math.max(0, altre) };
  };
  const lasciaFuoriPagine = (eccesso) => {
    const vive = pagineVive();
    const tenere = globalThis.SN_FILO_CONTESTO.pagineDaTenere(vive.map(lunghezzaDi), eccesso);
    let stretta = false;
    vive.forEach((p, k) => {
      const prima = lunghezzaDi(p);
      if (tenere[k] >= prima) return;
      const o = p.x.res.output;
      const visibile = Number.isFinite(o.tenuti) ? o.tenuti : testoLetto(o).length;
      const resta = tenere[k] ? visibile - (prima - tenere[k]) : 0;
      // Sotto il minimo un pezzo di pagina non serve al modello: resta il rimando.
      o.tenuti = resta >= globalThis.SN_FILO_CONTESTO.PAGINA_MIN / 2 ? resta : 0;
      threadMessages[p.i] = Tools.toolMessage(GiroAzioni.perIlModello(p.x.action),`${testoDellEsito(p.x, p.giro)}${p.coda}`);
      stretta = true;
    });
    return stretta;
  };
  // Con la finestra nota le pagine si accorciano prima di mandare: niente rifiuto da aspettare. Solo quando basta
  // togliere le altre; se no decide il rifiuto, che stringe prima la conversazione.
  const pagineNellaFinestra = async () => {
    const { altre } = misuraPagine();
    if (!altre) return;
    const finestra = await finestraNota();
    if (!finestra) return;
    const FC = globalThis.SN_FILO_CONTESTO;
    let caratteri = 0;
    try { caratteri = await caratteriRichiesta(); } catch (_) { return; }
    const eccesso = FC.eccessoNellaFinestra({ finestra, caratteri, risposta: tettoRispostaChat, margine: FC.MARGINE_PAGINE });
    if (eccesso > 0 && eccesso <= altre) lasciaFuoriPagine(eccesso);
  };
  // Le letture del turno per la frase sotto la risposta: non quelle rilette poi per intero. Ci sono anche i pezzi arrivati
  // interi (`intera`): la frase conta le pagine, e di una letta a pezzi ne è arrivata una parte (#1596.5).
  const pagineLasciate = () => {
    const origine = (p) => { const o = p.x.res.output; return String(o.url || o.pageRead || o.path || o.documentRead || o.fileRead || ''); };
    const chiave = (p) => `${p.tipo}|${origine(p)}|${Number(p.x.res.output.da) || 0}`;
    const intera = (p) => !Number.isFinite(p.x.res.output.tenuti);
    const intere = new Set(pagineLette.filter(intera).map(chiave));
    return pagineLette.filter((p) => intera(p) || !intere.has(chiave(p)))
      .map((p) => ({
        url: p.tipo === 'pagina' ? (p.x.res.output.url || p.x.res.output.pageRead || '') : '',
        origine: origine(p),
        tipo: p.tipo,
        parziale: p.x.res.output.tenuti > 0,
        ...(intera(p) ? { intera: true } : {}),
      }));
  };
  // #1475.1, #2885 — un file dell'Editor o un documento oltre il tetto di una lettura: lo dice Filo sotto la risposta, non
  // il modello se vuole.
  const fileOltreIlTetto = () => [...new Set(pagineLette
    .filter((p) => p.tipo === 'documento' && !Number.isFinite(p.x.res.output.tenuti))
    .map((p) => globalThis.SN_EDITOR_SUMMARY.notaPezzo(p.x.res.output)).filter(Boolean))];
  const contoLetture = () => ({
    pagine: pagineLette.filter((p) => p.tipo === 'pagina').length,
    documenti: pagineLette.filter((p) => p.tipo === 'documento').length,
  });
  // Il modello della chat rifiuta una richiesta più lunga della sua finestra: il tratto si stringe quanto dice il
  // rifiuto e si rifà lo stesso giro. Il tetto che ha funzionato vale per i turni dopo con quel modello.
  let strette = 0;
  let stretteRiletture = 0;
  T.finestraDaRicordare = null;
  const stringiTratto = async (rifiuto, caratteri, caratteriTratto) => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const perTratto = FC.tettoDopoRifiuto({ ...rifiuto, caratteri, caratteriTratto });
    const fissi = T.tettiChat.fissi || 0;
    if (perTratto == null || perTratto >= FC.tettoDelTratto(T.tettiChat.token, fissi)) return false;
    // Il rifiuto misura il solo tratto; il tetto, che vale per la richiesta intera, ci rimette la parte fissa.
    const token = perTratto + fissi;
    strette++;
    T.tettiChat = { ...T.tettiChat, token };
    try { T.filo = await componiFilo(T.tettiChat); } catch (_) { return false; }
    payloadBase.filoTratto = T.filo.messaggi;
    T.nascostiDellaChat = nascostiDi(T.filo);
    // Si ricorda solo quando a sforare era il tratto: un messaggio enorme o una rilettura lunga di questo turno non
    // devono lasciare un tratto minuscolo ai turni dopo.
    if (caratteriTratto >= caratteri - caratteriTratto) T.finestraDaRicordare = token;
    return true;
  };
  const stringiDopoRifiuto = async (e) => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const rifiuto = FC.rifiutoDaStringere(e);
    if (!rifiuto) return false;
    if (rifiuto.max) finestreNote.set(modelloChat, rifiuto.max);
    let inviati = [];
    try { inviati = await buildMessages(ACTIONS.FILO_CHAT, { ...payloadBase, threadMessages }); } catch (_) {}
    const caratteri = FC.caratteriDi(inviati);
    const conTratto = !!(T.filo && T.tettiChat && Array.isArray(payloadBase.filoTratto)) && strette < 3;
    const caratteriTratto = conTratto ? FC.caratteriDi(payloadBase.filoTratto) : 0;
    const conRiletture = riletture.length > 0 && stretteRiletture < 3;
    const caratteriRiletture = riletture.reduce((n, y) => n + lunghezzaDi(y), 0);
    // #1596 — le pagine del turno sono arrivate dopo una richiesta che ci stava: se togliere quelle oltre l'ultima chiesta
    // basta, si tolgono loro e la conversazione resta. Senza misure si dimezzano. Per ultima si accorcia anche quella.
    const pagine = misuraPagine();
    const eccesso = pagine.tutte ? FC.eccessoDopoRifiuto({ ...rifiuto, caratteri: caratteri + caratteriStrumenti(), risposta: tettoRispostaChat }) : null;
    if (pagine.altre && (eccesso == null || eccesso <= pagine.altre)
      && lasciaFuoriPagine(eccesso ?? Math.min(Math.ceil(pagine.tutte / 2), pagine.altre))) return true;
    const accorciaPagine = () => pagine.tutte > 0 && lasciaFuoriPagine(eccesso ?? Math.ceil(pagine.tutte / 2));
    // Si stringe prima la parte più grossa; se non si stringe più, l'altra.
    const prima = conRiletture && caratteriRiletture >= caratteriTratto ? 'riletture' : 'tratto';
    for (const parte of prima === 'riletture' ? ['riletture', 'tratto'] : ['tratto', 'riletture']) {
      if (parte === 'riletture' && conRiletture && await stringiRiletture(rifiuto, caratteri)) { stretteRiletture++; return true; }
      if (parte === 'tratto' && conTratto && await stringiTratto(rifiuto, caratteri, caratteriTratto)) return true;
    }
    return accorciaPagine() || fotoTurno.lascia();
  };
  // Un modello che non prende immagini (o non tante) rifiutava anche le domande senza: quelle dei turni passati
  // lasciano il posto alla nota e lo stesso giro riparte. Vale per i turni dopo con quel modello (#1166).
  const senzaFotoDopoRifiuto = async (e) => {
    const FC = globalThis.SN_FILO_CONTESTO;
    if (!FC.rifiutaImmagini(e)) return false;
    const conImmagini = (messaggi) => (messaggi || []).some((m) => Array.isArray(m && m.content) && m.content.some((p) => p && p.type === 'image_url'));
    const conFoto = conImmagini(payloadBase.filoTratto);
    // Prima le pagine guardate, che hanno la descrizione. Il modello si segna solo se il rifiuto è suo (non di un ripiego)
    // e non c'erano altre immagini che potesse rifiutare.
    if (fotoTurno.lascia()) {
      if (!conFoto && !conImmagini(threadMessages) && (!e.model || e.model === nomeModello)) modelliSenzaFoto.add(modelloChat);
      return true;
    }
    if (!T.filo || !T.fotoNelTratto || !conFoto) return false;
    T.fotoNelTratto = false;
    modelliSenzaFoto.add(modelloChat);
    try { T.filo = await componiFilo(T.tettiChat); } catch (_) { return false; }
    payloadBase.filoTratto = T.filo.messaggi;
    T.nascostiDellaChat = nascostiDi(T.filo);
    return true;
  };

  Object.assign(T, {
    capRilettura, caratteriRichiesta, riletture, pagineLette, pagineNellaFinestra, pagineLasciate, fileOltreIlTetto, contoLetture,
    stringiDopoRifiuto, senzaFotoDopoRifiuto, fotoTurno,
  });
}

module.exports = { misuraFinestra, finestreDeiModelli, modelliSenzaFoto, letturaRipartita };

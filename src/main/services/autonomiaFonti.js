// Autonomia e fonti: chi ha chiesto un'azione, cosa ha letto la chat, la decisione su conferma o no, executeFiloAction.
// Libreria nata da handlers.js: le regole stanno in tests/unit/autonomia.test.mjs.

const Registro = require('./registroCambi');
const ContestoFilo = require('./contestoFilo');
const Compattazione = require('./compattazioneFilo');
const Storage = globalThis.SN_STORAGE;
const FiloChats = globalThis.SN_FILO_CHATS;       // #525 — archivio delle chat con Filo
const { contaSe, winOf } = require('./handlersComuni');
const {
  cartellaDelComando, displayCwd, pendingConfirmKey, perimetroLettura, segretiCustoditi, shellDeiComandi, testoDellaPagina,
} = require('./porteUscita');
const { daPaginaNonDiFilo } = require('./handlers/origine');
// Questi vivono in moduli che caricano questo: si chiedono al momento della chiamata, non al caricamento.
const eseguiAzioneFilo = (...a) => require('./handlers').eseguiAzioneFilo(...a);

// Le fonti che il compito ha letto: la pagina su cui vive l'assistente e ciò che hanno portato le azioni
// già fatte, turni passati compresi. Le dichiara il registro, mai il modello (#530).
function fontiDelCompito(sender, contesto, fontiLette = null, assistente = false) {
  const fonti = Array.isArray(fontiLette) ? fontiLette.filter(Boolean) : [];
  if (assistente) fonti.push(...fontiDellAiuto(sender));
  const origine = String(sender?.tab?.url || sender?.url || '');
  if (daPaginaNonDiFilo(sender)) {
    let host = '';
    try { host = new URL(origine).hostname; } catch (_) {}
    fonti.push({ classe: 5, campo: 'web', chiave: `sito:${host}`, motivo: 'ho letto una pagina web' });
  }
  const Levels = globalThis.SN_ACTION_LEVELS;
  for (const a of Array.isArray(contesto) ? contesto : []) {
    const f = Levels && Levels.fonteDi(a);
    if (f) fonti.push(f);
  }
  return fonti;
}

// #953 — la segnalazione che Filo scrive e l'owner conferma è sua (fidata, senza giudici) solo se il compito non ha
// letto testo di altri: lo stato dei livelli di autonomia, mai più largo della classe 2; dall'Aiuto di un sito mai.
// Nemmeno da «Segnala» sotto un rifiuto (`delRifiuto`): il motivo del no può averlo dettato una pagina, e la chat dei
// Mazzi e una chat compattata non sanno più dire cosa hanno letto.
function compitoSenzaTestoDiAltri(sender, { contesto = null, fontiLette = null, assistente = false, impostazioni = null, delRifiuto = false } = {}) {
  try {
    if (delRifiuto || daPaginaNonDiFilo(sender)) return false;
    const A = globalThis.SN_AUTONOMIA;
    const aut = (impostazioni && impostazioni.autonomia) || {};
    const attivo = A.livelloAttivo(aut.livello);
    const livello = A.SOGLIA_PULITO[attivo] <= A.SOGLIA_PULITO.default ? attivo : 'default';
    const fonti = fontiDelCompito(sender, contesto, fontiLette, assistente);
    return A.stato({ fonti, livello, spostamenti: aut.fonti, manopole: aut.manopole }).stato === 'pulito';
  } catch (_) { return false; }
}
// L'OK arriva senza il contesto del turno: vale il segno preso quando la proposta è stata mostrata, legato al suo
// testo. Senza segno (scaduto, altra scheda, proposta mai vista) è contaminata.
const segnalazioniPulite = new Map(); // pendingConfirmKey → scade
const SEGNALAZIONE_PULITA_TTL = 24 * 60 * 60 * 1000;
function ricordaSegnalazione(sender, action, pulita) {
  const key = pendingConfirmKey(sender, action);
  segnalazioniPulite.delete(key);
  if (!pulita) return;
  const now = Date.now();
  for (const [k, scade] of segnalazioniPulite) if (scade <= now) segnalazioniPulite.delete(k);
  segnalazioniPulite.set(key, now + SEGNALAZIONE_PULITA_TTL);
}
function segnalazioneConfermataPulita(sender, action) {
  const key = pendingConfirmKey(sender, action);
  const scade = segnalazioniPulite.get(key);
  return !!scade && scade > Date.now();
}

// Chi è l'utente per la rete delle segnalazioni (#1669): l'account Google, il nome che la memoria ricorda e la cartella personale.
async function identitaDellUtente() {
  const nomi = [];
  const email = [];
  try {
    const p = require('../auth/google-auth').getProfile();
    if (p && p.name) nomi.push(p.name);
    if (p && p.email) email.push(p.email);
  } catch (_) {}
  // Le lezioni stanno nei moduli della memoria, in quello che sceglie l'argomento: si leggono tutti.
  try {
    const mem = await globalThis.SN_FILO_MEMORY.getMemory();
    const ricordo = Object.values(mem || {}).filter((t) => typeof t === 'string').join('\n');
    nomi.push(...globalThis.SN_SEGNALAZIONE_ANONIMA.nomiDalRicordo(ricordo));
  } catch (_) {}
  let cartella = '';
  try { cartella = require('node:os').homedir() || ''; } catch (_) {}
  return { nomi, email, cartella };
}
// Riscrive la segnalazione PRIMA del riquadro: l'utente approva il testo che parte, e la richiesta e la conferma la
// riscrivono uguale, così la firma della conferma combacia anche quando il client rimanda il testo del modello.
async function segnalazioneSenzaPersona(action) {
  if (!action || typeof action !== 'object' || String(action.type || '').toUpperCase() !== 'INVIA_FEEDBACK') return action;
  const identita = await identitaDellUtente();
  for (const k of ['testo', 'text', 'messaggio', 'titolo', 'title', 'name']) {
    if (typeof action[k] === 'string') action[k] = globalThis.SN_SEGNALAZIONE_ANONIMA.ripulisci(action[k], identita);
  }
  return action;
}

// Ciò che una chat ha letto resta suo anche fuori dallo storico che la pagina rimanda a ogni turno (riaperta
// dall'archivio, oltre gli ultimi venti messaggi): lo tiene il main, per la sessione e nell'archivio (#530).
const fontiPerChat = new Map();   // chatId → fonti lette dalla chat
const fonteScaduta = (f, chatId) => Compattazione.fonteScaduta(f, ContestoFilo.diIncognito(chatId));
async function fontiDellaChat(chatId) {
  if (!chatId) return [];
  if (!fontiPerChat.has(chatId)) {
    let salvate = [];
    try { const c = FiloChats && await FiloChats.get(chatId); salvate = Array.isArray(c && c.fonti) ? c.fonti : []; } catch (_) {}
    try { await Compattazione.carica(); } catch (_) {}
    if (!fontiPerChat.has(chatId)) fontiPerChat.set(chatId, salvate.filter((f) => !fonteScaduta(f, chatId)));
  }
  return fontiPerChat.get(chatId);
}
// Il tratto si è chiuso: le fonti lette prima escono dalle copie in memoria, sul posto (chi le ha in mano vede lo stesso).
Compattazione.suCompattazione(({ incognito }) => {
  for (const [chatId, fonti] of fontiPerChat) {
    if (ContestoFilo.diIncognito(chatId) !== !!incognito) continue;
    for (let i = fonti.length - 1; i >= 0; i--) if (fonteScaduta(fonti[i], chatId)) fonti.splice(i, 1);
  }
});
// Le risposte di altre conversazioni che il tratto o un ricordo portano non sono una lettura di questa (#1508.1).
async function segnaFonteLetta(chatId, fontiLette, action, { giaVista = false } = {}) {
  const Levels = globalThis.SN_ACTION_LEVELS;
  await segnaFonte(chatId, fontiLette, Levels && Levels.fonteDi(globalThis.SN_PRUDENZA.senzaEreditate(action)), { giaVista });
}
// Ciò che il modello ha davanti quando un turno si apre. Gli esiti di altre conversazioni non diventano letture di questa:
// passano alla risposta con la loro ora, e la prudenza finisce tre giorni dopo di loro (#1508.1, src/shared/prudenza.js).
const altruiDi = new WeakMap();          // azioniViste → (azione → ora)
async function apriLetture(chatId, { filo = null, ripresa = [], nuove = [], coda = [] } = {}) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const azioniViste = [...(filo ? filo.azioni : []), ...ripresa, ...nuove];
  for (const m of coda) {
    if (m && Array.isArray(m.actions)) azioniViste.push(...m.actions);
    const fuori = FC.letturaDaFuori(m);
    if (fuori) azioniViste.push(fuori);
  }
  // Le risposte di altre conversazioni davanti al modello portano quello che avevano letto, anche dopo un riavvio (#1508).
  const dalTratto = FC.trattoComeAzione(filo ? filo.visti : [], { chatCorrente: chatId });
  if (dalTratto) azioniViste.push(dalTratto);
  // Il testo di altri nei blocchi davanti ai messaggi (pagine visitate, nomi di dispositivi, timer), senza un'azione (#2293).
  const dalPreambolo = globalThis.SN_URL_EXFIL.testoDeiSitiComeAzione((filo && filo.daFuori) || []);
  if (dalPreambolo) azioniViste.push(dalPreambolo);
  const altrui = new Map((filo ? filo.altrui : []).map((x) => [x.azione, x.ts]));
  altruiDi.set(azioniViste, altrui);
  const fontiLette = chatId ? await fontiDellaChat(chatId) : [];
  for (const a of azioniViste) if (!altrui.has(a)) await segnaFonteLetta(chatId, fontiLette, a, { giaVista: !nuove.includes(a) });
  return { azioniViste, fontiLette };
}
// Un esito arrivato durante il turno.
async function entraLettura(chatId, { azioniViste, fontiLette }, action) {
  azioniViste.push(action);
  await segnaFonteLetta(chatId, fontiLette, action);
}
// Letta di nuovo, una fonte prende l'ora nuova: la prudenza dura dall'ultima lettura (D-556). `giaVista`: un esito di prima
// ancora davanti al modello, che non è una lettura. Entro un'ora la differenza non conta, e l'archivio non cresce.
const STESSA_LETTURA_MS = 60 * 60 * 1000;
async function segnaFonte(chatId, fontiLette, f, { giaVista = false } = {}) {
  if (!f || !Array.isArray(fontiLette)) return;
  const voce = { classe: f.classe, campo: f.campo || null, chiave: String(f.chiave || ''), motivo: String(f.motivo || ''), ts: new Date().toISOString() };
  const gia = fontiLette.find((x) => x && x.chiave === voce.chiave && x.classe === voce.classe);
  if (gia && (giaVista || Math.abs(Date.now() - Date.parse(gia.ts)) < STESSA_LETTURA_MS)) return;
  if (gia) gia.ts = voce.ts; else fontiLette.push(voce);
  if (chatId && FiloChats && FiloChats.segnaFonti) {
    try { await FiloChats.segnaFonti(chatId, [voce]); } catch (e) { console.warn('[Filo] fonte della chat non archiviata:', e?.message || e); }
  }
}
// La lettura che porta un messaggio con del testo di altri, che parta col turno o resti a scheda chiusa: un'immagine
// l'ha fatta qualcun altro (#1312), così un testo incollato o un suggerimento scritto da un modello (#1840).
function fonteDelMessaggio({ immagini = [], daFuori = false, daModello = false } = {}) {
  if (immagini.length) return { classe: 5, campo: null, chiave: 'chat:immagine', motivo: 'ho guardato un\'immagine che hai incollato' };
  if (daFuori === true) return { classe: 5, campo: null, chiave: 'chat:testo-di-altri', motivo: 'è entrato in chat un testo che non hai scritto tu' };
  if (daModello === true) return { classe: 5, campo: null, chiave: 'chat:suggerimento', motivo: 'hai mandato un suggerimento scritto da un modello' };
  return null;
}

// Ciò che l'Aiuto ha letto (#530) vale per la sua conversazione, come per la chat: il pannello che si apre ne
// comincia una nuova, e così una pagina nuova. Su una pagina di Filo l'indirizzo non sporca, la ricerca sì.
const fontiPerAiuto = new WeakMap();     // webContents → fonti lette dalla conversazione dell'Aiuto aperta lì
const aiutoAscoltato = new WeakSet();
function fontiDellAiuto(sender) {
  const wc = sender && sender.wc;
  return (wc && fontiPerAiuto.get(wc)) || [];
}
function nuovaConversazioneAiuto(sender) {
  const wc = sender && sender.wc;
  if (wc) { fontiPerAiuto.delete(wc); chatAiutoPer.delete(wc); lettureGettoniAiuto.delete(wc); immaginiPerAiuto.delete(wc); }
}
// Le immagini che i messaggi dell'utente hanno già portato al modello nell'Aiuto di quella scheda (#1664.2), come
// impronte: con una segnalazione partono solo queste, non una che compare per la prima volta alla conferma.
const immaginiPerAiuto = new WeakMap();
const impronta = (u) => require('crypto').createHash('sha256').update(u).digest('base64');
function segnaImmaginiNellAiuto(sender, history) {
  const wc = sender && sender.wc;
  if (!wc || !Array.isArray(history)) return;
  for (const m of history) {
    if (!m || m.role !== 'user' || !Array.isArray(m.content)) continue;
    for (const p of m.content) {
      const u = p && p.type === 'image_url' && p.image_url && p.image_url.url;
      if (typeof u !== 'string' || !u.startsWith('data:image/')) continue;
      if (!immaginiPerAiuto.has(wc)) immaginiPerAiuto.set(wc, new Set());
      immaginiPerAiuto.get(wc).add(impronta(u));
    }
  }
}
function immagineDataAllAiuto(sender, dataUrl) {
  const date = sender && sender.wc && immaginiPerAiuto.get(sender.wc);
  return !!date && typeof dataUrl === 'string' && date.has(impronta(dataUrl));
}
function segnaLetturaAiuto(sender, action) {
  const wc = sender && sender.wc;
  segnaFonteAiuto(sender, wc && globalThis.SN_ACTION_LEVELS && globalThis.SN_ACTION_LEVELS.fonteDi(action));
}
// Un testo incollato o trascinato, o un'immagine, mandati nell'Aiuto: lettura come nella chat della home (#1840).
function segnaTestoNellAiuto(sender, { immagini = false } = {}) {
  segnaFonteAiuto(sender, immagini
    ? { classe: 5, campo: null, chiave: 'aiuto:immagine', motivo: 'ho guardato un\'immagine che hai incollato' }
    : { classe: 5, campo: null, chiave: 'aiuto:testo-di-altri', motivo: 'è entrato un testo che non hai scritto tu' });
}
// Una pagina di Filo che l'Aiuto legge vale lettura, salvo quelle che mostrano solo cose di Filo e tue: nomi di file,
// titoli e segnalazioni li scrivono altri, e una pagina nuova parte sporca finché non entra qui (#1840). Sicurezza no:
// mostra gli appunti copiati e i titoli delle pagine visitate.
const PAGINE_DI_FILO_SOLO_TUE = Object.freeze(['preferences', 'options', 'quaderno', 'editor', 'novita', 'credits', 'transparency', 'menu']);
function segnaPaginaDiFiloNellAiuto(sender) {
  const url = String(sender?.tab?.url || sender?.url || '');
  const m = /^filo:\/\/([^/?#]+)/i.exec(url);
  if (!m || PAGINE_DI_FILO_SOLO_TUE.includes(m[1].toLowerCase())) return;
  segnaFonteAiuto(sender, { classe: 5, campo: null, chiave: `${DALLA_PAGINA_DI_FILO}${m[1].toLowerCase()}`, motivo: 'ho letto una pagina di Filo con nomi scritti da altri' });
}
const DALLA_PAGINA_DI_FILO = 'aiuto:pagina-di-filo:';
const dellaPaginaDiFilo = (f) => String(f.chiave).startsWith(DALLA_PAGINA_DI_FILO);
function segnaFonteAiuto(sender, f) {
  const wc = sender && sender.wc;
  if (!wc || !f) return;
  if (!aiutoAscoltato.has(wc)) {
    aiutoAscoltato.add(wc);
    try { wc.on('did-navigate', () => fontiPerAiuto.delete(wc)); } catch (_) {}
  }
  const fonti = fontiPerAiuto.get(wc) || [];
  const voce = { classe: f.classe, campo: f.campo || null, chiave: String(f.chiave || ''), motivo: String(f.motivo || '') };
  if (!fonti.some((x) => x.chiave === voce.chiave && x.classe === voce.classe)) fonti.push(voce);
  fontiPerAiuto.set(wc, fonti);
}

// La classe peggiore che il compito ha letto quando Filo risponde: la risposta la porta nell'archivio, e chi la rilegge
// da un'altra conversazione la eredita (#1508). Gli spostamenti scelti dall'utente valgono come per lo stato.
// `classeLetta`: ciò che ha letto questa conversazione, e `lette` quando. `ereditate`: ciò che le arriva dalle altre, con
// l'ora della lettura vera (#1508.1). `contesto` è l'elenco nato da apriLetture, che sa quali esiti sono di altre.
async function classeLettaDelCompito(sender, { contesto = null, fontiLette = null } = {}) {
  try {
    const A = globalThis.SN_AUTONOMIA;
    let aut = {};
    try { aut = (await Storage.getSettings()).autonomia || {}; } catch (_) {}
    const classeDi = (fonti) => A.stato({ fonti, livello: A.livelloAttivo(aut.livello), spostamenti: aut.fonti, manopole: aut.manopole }).classe;
    const { sue, ereditate } = globalThis.SN_PRUDENZA.dividi(contesto, { altrui: contesto && altruiDi.get(contesto), classeDi: (a) => classeDi([globalThis.SN_ACTION_LEVELS.fonteDi(a)]) });
    const classeLetta = classeDi(fontiDelCompito(sender, sue, fontiLette));
    const note = (Array.isArray(fontiLette) ? fontiLette : []).filter(Boolean);
    const letture = note.map((f) => ({ classe: classeDi([f]), ts: f.ts }));
    // Ciò che la chat non ha segnato con la sua ora vale letto adesso.
    if (!letture.some((l) => l.classe >= classeLetta)) letture.push({ classe: classeLetta });
    return { classeLetta, ...(classeLetta > 1 ? { lette: globalThis.SN_PRUDENZA.unisciLetture(letture) } : {}), ...(ereditate.length ? { ereditate } : {}) };
  } catch (_) { return { classeLetta: 5 }; }
}

// Un documento della cartella Download l'ha scritto qualcun altro: classe 5, non 4 (#530).
function fileScaricato(p) {
  if (!p) return false;
  try {
    return require('./dentroCartella').dentro(require('./downloads').downloadsDir(), p, { stretto: true });
  } catch (_) { return false; }
}

// L'unico punto del main che chiede a SN_AUTONOMIA se un'azione parte (#530). Il guardiano di uscita non
// esiste ancora: i «sì» da costo 2 in su chiedono. `perche` è la frase del popup quando non è ovvio cosa fa chiedere.
// `chiesta` = l'azione viene dalla conversazione, non da una proposta che Filo fa da sé: senza, il costo 4 non parte.
function decisioneAutonomia(ing, { sender = null, contesto = null, fontiLette = null, assistente = false, origine = 'chat', dentroPerimetro = true, chiesta = true, impostazioni = null } = {}) {
  const A = globalThis.SN_AUTONOMIA;
  const aut = (impostazioni && impostazioni.autonomia) || {};
  const livello = A.livelloAttivo(aut.livello);
  const costoDi = (c) => A.costoReale({ costo: c, difesa: ing.difesa, campo: ing.campo, manopole: aut.manopole }) ?? 0;
  const costo = costoDi(ing.costo);
  const lette = fontiDelCompito(sender, contesto, fontiLette, assistente);
  const statoPer = (c, fonti = lette) => A.stato({ fonti: A.fontiPerCosto(fonti, c), livello, spostamenti: aut.fonti, manopole: aut.manopole });
  const st = statoPer(costo);
  const ingressi = {
    livello, stato: st.stato, costo: ing.costo, campo: ing.campo, manopole: aut.manopole,
    difesa: ing.difesa, chiesta: chiesta && ing.chiesta !== false, parola: !!ing.parola, molti: !!ing.molti, origine, dentroPerimetro, guardiano: false,
  };
  const d = A.decideDettaglio(ingressi);
  // L'Aiuto chiuso e riaperto dimentica ciò che ha letto, tranne la pagina su cui sta: quella la rilegge.
  const nuova = d.risposta === 'no' && assistente
    && A.decide({ ...ingressi, stato: statoPer(costo, [...fontiDelCompito(sender), ...fontiDellAiuto(sender).filter(dellaPaginaDiFilo)]).stato }) !== 'no';
  let perche = '';
  if (d.risposta !== 'si' && d.risposta !== 'no') {
    // La lettura è il perché quando, a compito pulito e col guardiano, la risposta sarebbe più larga.
    const daPulito = st.stato === 'contaminato' ? A.decide({ ...ingressi, stato: 'pulito', guardiano: true }) : d.risposta;
    if (ing.segreto) perche = A.fraseSegreto(ing.segreto);
    else if (daPulito !== d.risposta) perche = A.frasePerche(st.fonte);
    else if (d.regola === 'molti') perche = globalThis.SN_DESTINATARI.PERCHE;
    // Una difesa abbassata vuole sempre la parola: il motivo lo dice già l'`avviso` del box, una volta sola.
    else if (d.regola === 'perimetro') perche = ing.perchePerimetro || 'Te lo chiedo perché non me l\'hai chiesto tu: è una mia proposta.';
  }
  // `ingressi` senza livello né stato, con la classe peggiore letta: il consiglio sul livello (#811) rifà la regola a un altro livello.
  const { livello: _l, stato: _s, guardiano: _g, ...perAltroLivello } = ingressi;
  return { ...d, livello, stato: st, perche, nuova, ingressi: { ...perAltroLivello, classe: st.classe }, conCosto:(c) => A.decide({ ...ingressi, costo: c, stato: statoPer(costoDi(c)).stato }) };
}

// Le azioni che l'agente sulla pagina fa da sé nel content script (copia, cerca, condividi) dichiarano solo
// il costo: la risposta è la stessa del dispatch, con la pagina web come fonte letta.
async function decisioneAzionePagina({ costo, campo = 'web', sender = null } = {}) {
  const A = globalThis.SN_AUTONOMIA;
  if (!A.costoValido(costo)) return { risposta: 'no', digita: false, perche: '' };
  let impostazioni = {};
  try { impostazioni = await Storage.getSettings(); } catch (_) {}
  const ing = { costo, campo: A.campoValido(campo) ? campo : null, difesa: false };
  const d = decisioneAutonomia(ing, { sender, assistente: true, impostazioni });
  // I contatori (#1461): la risposta calcolata e, quando chiede, quello che sceglie la persona nel box della pagina.
  const contati = ingressiContati(ing, d, { origine: 'chat', dentroPerimetro: true });
  let conferma = '';
  if (d.risposta === 'si') contaSe('confermaDecisa', 'AZIONE_PAGINA', contati, 'automatica');
  else if (d.risposta === 'no') contaSe('confermaDecisa', 'AZIONE_PAGINA', contati, 'negata');
  else {
    conferma = `pagina:${require('node:crypto').randomBytes(8).toString('hex')}`;
    contaSe('confermaChiesta', conferma, 'AZIONE_PAGINA', contati);
  }
  return {
    risposta: d.risposta, digita: d.digita, perche: d.perche, ...(conferma ? { conferma } : {}),
    ...(d.risposta === 'no' ? { no: fraseNo(ing, d).breve } : {}),
  };
}

// #892.1 — un comando scritto a mano nella home passa dagli stessi livelli di quelli di Filo, giudicato nella cartella
// e con la shell della sessione che lo eseguirà. L'ha scritto la persona: niente di letto sporca il compito.
// Una riga incollata o trascinata l'ha scritta qualcun altro (un sito che dice «scrivi questo in Filo», #892.1):
// vale come testo d'autore ignoto, e con Normale una cancellazione vuole la parola «conferma».
// `daFuori` ha tre valori: true incollata, false scritta a mano, assente quando chi chiede non lo sa. L'OK per
// cancellare vale solo col false dichiarato: una porta nuova che se ne scorda chiede la parola, non un OK (#1909.7).
const FONTE_COMANDO_DA_FUORI = Object.freeze({ classe: 5, campo: null, chiave: 'comando:incollato', motivo: 'il comando l\'hai incollato o trascinato, non scritto tu' });

async function decisioneComandoAMano({ comando, cwd = '', shell = '', daFuori } = {}) {
  const Levels = globalThis.SN_ACTION_LEVELS;
  const cmd = String(comando || '').trim();
  let impostazioni = {};
  try { impostazioni = await Storage.getSettings(); } catch (_) {}
  const action = { type: 'ESEGUI_COMANDO', comando: cmd, _perimetro: Object.assign(perimetroLettura(null, cwd), { shell }) };
  try { action._perimetro.scaricati = require('./downloads').downloadsDir() || ''; } catch (_) {}
  await require('./terminaleFiducia').nelPerimetro(action._perimetro, cmd);
  // Battuto a mano, il comando sono parole dell'utente: un segreto dentro l'ha scritto lui. Incollato no (#1840).
  const contesto = { impostazioni, richiesta: daFuori === true ? '' : cmd, aMano: daFuori === false };
  contesto.uscitaLetta = await require('./pavimentoIsolato').uscitaLetta(action);
  const ing = Levels ? Levels.ingressi(action, contesto) : null;
  if (!cmd || !ing) return { risposta: 'no', digita: false, no: 'Questo comando non lo lancio.' };
  let d = decisioneAutonomia(ing, { impostazioni, fontiLette: daFuori === true ? [FONTE_COMANDO_DA_FUORI] : null });
  // Il terminale della home è la strada «lo fai tu»: una riga incollata che cancella per sempre vuole la parola, non il
  // no che riceverebbe Filo dopo una lettura (#1909, #1840). Un segreto incollato resta un no (regola 'chiesta').
  if (daFuori === true && d.risposta === 'no' && d.regola === 'lettura') {
    d = { ...decisioneAutonomia(ing, { impostazioni, fontiLette: null }), perche: globalThis.SN_AUTONOMIA.frasePerche(FONTE_COMANDO_DA_FUORI) };
  }
  const contati = ingressiContati(ing, d, { origine: 'chat', dentroPerimetro: ing.dentroPerimetro });
  // Il perimetro torna a chi lancia: lì il cestino prima di partire e la fiducia dopo (#1313).
  const perimetro = action._perimetro;
  if (d.risposta === 'no') return { risposta: 'no', digita: false, no: fraseNo(ing, d).breve, contati, perimetro };
  if (d.risposta === 'si') return { risposta: 'si', digita: false, contati, perimetro };
  // Chi incolla una riga da un sito non legge il comando: la domanda dice a parole cosa rischia, con lo stesso perché
  // del riquadro della chat (#2986). Senza un perché, la frase generica.
  let motivo = '';
  try { motivo = Levels.motivoFor(action, contesto); } catch (_) {}
  const C = globalThis.SN_CMD_CLASSIFY;
  if (!motivo && (!C || C.classify(cmd, action._perimetro) >= 3)) motivo = 'questo comando può cancellare o cambiare dei file, oppure Filo non sa dire cosa fa.';
  const dove = Levels.cartellaInFrase(displayCwd(cartellaDelComando(cwd)));
  const parti = [
    daFuori === false ? 'Il comando che hai scritto, nel terminale:\n' : 'Il comando da lanciare nel terminale:\n', { citazione: cmd, nuda: true },
    ...(dove ? ['\nCartella di lavoro:\n', dove] : []),
    ...(Levels.partiDelComando ? Levels.partiDelComando(action) : []),
    ...Levels.percheDelComando(action, motivo),
    ...(d.perche ? [`\n\n${d.perche}`] : []),
  ];
  const avviso = d.digita ? Levels.avvisoDelComando(action) : '';
  return { risposta: d.risposta, digita: d.digita, parti, contati, perimetro, ...(avviso ? { avviso } : {}) };
}

// Il testo di un «no» lo dà SN_AUTONOMIA.fraseNo: breve per il diario, intero per il modello, con la strada che resta.
function fraseNo(ing, decisione) {
  return globalThis.SN_AUTONOMIA.fraseNo({
    regola: decisione.regola, segreto: ing.segreto, dove: ing.dove,
    fonte: decisione.stato && decisione.stato.fonte,
    nuova: !!decisione.nuova,
  });
}

// L'esito di una ricerca fra i documenti chiesta in una cartella di un altro computer (#1499): niente disco, si dice.
function ricercaSuAltroComputer(action) {
  const cosa = String(action.cosa ?? action.query ?? action.testo ?? action.q ?? '').trim();
  const cartella = String(action.cartella ?? '').trim();
  return { cercato: cosa, cartella, risultati: [], cartellaDiRete: cartella };
}

// #1615 — le voci del menu dell'account chieste a parole: le preme la shell della finestra, come un clic, così avvisi
// d'errore e stato del bottone sono quelli del menu. Chi è già dove chiede lo sa dall'esito, e niente si riapre.
const FRASE_ACCESSO = 'Aperta in una scheda la pagina d\'accesso di Google: l\'utente sceglie l\'account, poi la scheda si chiude da sola e torna dov\'era. Se Google non accetta l\'accesso dentro Filo, la pagina si apre nel browser del computer e Filo glielo dice.';
const FRASE_COLLEGA = 'Aperta in una scheda la pagina d\'accesso di Google con l\'email del suo account già scritta: entrando lì, YouTube, Gmail e Drive nelle schede si collegano.';
async function eseguiAccount(action, sender) {
  const cosa = globalThis.SN_ACTION_LEVELS.cosaAccount(action);
  if (!cosa) return { executed: false, kept: false, output: { error: 'operazione dell\'account non riconosciuta: si usa accedi, collega_google o esci' } };
  const win = winOf(sender);
  if (!win || win.isDestroyed()) return { executed: false, kept: false, output: { error: 'nessuna finestra di Filo aperta' } };
  const auth = require('../auth/google-auth');
  const dentro = auth.isSignedIn();
  let googleNelleSchede = false;
  if (dentro) { try { googleNelleSchede = await require('./accessoGoogle').collegatoNelleSchede(); } catch (_) {} }
  const premi = (voce) => { win.webContents.send('shell:menu-action', voce); };
  try {
    if (cosa === 'esci') {
      if (!dentro) return { executed: true, kept: false, output: { gia: 'fuori', frase: 'L\'utente non è dentro nessun account di Filo: non c\'era niente da cui uscire.' } };
      premi('auth-signout');
      // L'uscita la fa la shell: un «accedi» chiesto subito dopo deve già trovarla fatta.
      const scade = Date.now() + 3000;
      while (auth.isSignedIn() && Date.now() < scade) await new Promise((r) => setTimeout(r, 50));
      if (auth.isSignedIn()) return { executed: false, kept: false, output: { error: 'l\'uscita dall\'account non è riuscita' } };
      const google = googleNelleSchede ? ' Google nelle schede resta collegato: per uscire anche da lì si esce dalla pagina di Google.' : '';
      return { executed: true, kept: false, output: { voce: 'esci', frase: `Uscito dall'account di Filo.${google} Per rientrare può chiederlo in chat, o scegliere «Accedi con Google» nel menu dell'account.` } };
    }
    if (!dentro) {
      premi('auth-signin');
      const insieme = cosa === 'collega_google' ? ' Entrando in Filo con Google si collegano insieme anche YouTube, Gmail e Drive nelle schede.' : '';
      return { executed: true, kept: false, output: { voce: 'accedi', frase: `${FRASE_ACCESSO}${insieme}` } };
    }
    if (googleNelleSchede) {
      const frase = cosa === 'accedi'
        ? 'L\'utente è già dentro Filo col suo account Google, e YouTube, Gmail e Drive nelle schede sono collegati: non c\'era niente da fare.'
        : 'YouTube, Gmail e Drive nelle schede sono già collegati al suo account Google: non c\'era niente da fare.';
      return { executed: true, kept: false, output: { gia: cosa === 'accedi' ? 'dentro' : 'collegato', frase } };
    }
    // Dentro Filo ma fuori da Google nelle schede: chi chiede di entrare di solito l'ha visto da YouTube o Gmail scollegati.
    premi('collega-google');
    const prima = cosa === 'accedi' ? 'L\'utente era già dentro Filo, ma YouTube, Gmail e Drive nelle schede non erano collegati. ' : '';
    return { executed: true, kept: false, output: { voce: 'collega_google', frase: `${prima}${FRASE_COLLEGA}` } };
  } catch (_) {
    return { executed: false, kept: false, output: { error: 'il menu dell\'account non ha risposto' } };
  }
}

// Lo zoom chiesto in chat fra le strade dello zoom (#1468): il verso chiesto, o quello del numero rispetto a prima.
function contaZoomDallaChat(esito, verso, win) {
  const Z = globalThis.SN_CONTATORI_STRADE && globalThis.SN_CONTATORI_STRADE.ZOOM;
  if (!Z || !esito) return;
  let v = verso;
  if (!v && Number.isFinite(esito.percentuale)) {
    const prima = Number(esito.prima);
    if (Math.round(esito.percentuale) === 100) v = 'reset';
    else if (Number.isFinite(prima)) v = esito.percentuale > prima ? 'in' : esito.percentuale < prima ? 'out' : '';
  }
  if (Z[v] && dallaChat()) require('./contatoriStrade').misura('azione', Z[v], 'chat', { incognito: !!(win && win._filoIncognito) });
}
// Una pagina di Filo che la chat apre da sola (#1468): la strada della pagina, e quella dell'icona che apre la stessa.
// Prima dell'apertura, perché il tempo in vista parte quando la scheda arriva davanti.
function contaPaginaDallaChat(url, win) {
  const T = globalThis.SN_CONTATORI_STRADE;
  if (!T || !win || !/^filo:/i.test(String(url || '')) || !dallaChat()) return;
  const Strade = require('./contatoriStrade');
  const incognito = !!win._filoIncognito;
  Strade.misura('pagina', url, 'chat', { finestra: win._filoTabs, incognito });
  const azione = T.AZIONE_DELLA_PAGINA[T.paginaDi(url)];
  if (azione) Strade.misura('azione', azione, 'chat', { incognito });
}
// Un tasto della home che usa la porta dell'Aiuto (#1561) è un gesto dell'utente, non la chat.
function dallaChat() {
  const p = Registro.corrente();
  return !p || p.via !== 'interfaccia';
}

async function executeFiloAction(action, opzioni = {}) {
  const raccolti = [];
  // Chi è stato lo dice chi manda (#1561): un tasto della home che usa la porta dell'Aiuto resta un gesto dell'utente.
  const via = ['interfaccia', 'riflessione', 'posta'].includes(opzioni.via) ? opzioni.via : (opzioni.assistente ? 'assistente' : 'chat');
  // `chat`: quello che l'azione fa nascere nel filo (una ricerca) se ne va con la sua chat.
  const chat = typeof opzioni.chatId === 'string' && opzioni.chatId ? opzioni.chatId : '';
  // `segnoAzione`: la porta di volume, Wi-Fi e Bluetooth scrive l'azione da sé, come per i tasti della home.
  const segnoAzione = {};
  // Quello che l'Aiuto fa se ne va con la sua conversazione, come quello della chat con la sua.
  const chatNelFilo = chat || (typeof opzioni.chatNelFilo === 'string' && opzioni.chatNelFilo ? opzioni.chatNelFilo : '')
    || (via === 'assistente' ? chatAiutoDi(opzioni.sender) : '');
  // Da dove viene il file si chiede prima: rinominato, non ha più il percorso chiesto.
  let delFile;
  try { delFile = require('./accaduti').provenienzaDelFile(globalThis.SN_FILO_ACCADUTI.parametriAzione(action)); } catch (_) {}
  // `ricorrente`: un giro di un compito ricorrente (#3452), che nel filo lascia solo quello che ha trovato.
  const ricorrente = opzioni.ricorrente === true;
  const res = await Registro.con({ via, raccolti, segnoAzione, ricorrente, ...(chatNelFilo ? { chat: chatNelFilo } : {}) }, () => require('./riempiRiservati').esegui(action, opzioni, eseguiAzioneFilo, {
    perimetro: async () => require('./usciteDopoUnCodice').completaPerimetro(perimetroLettura(opzioni.sender), await shellDeiComandi()),
    pagina: () => testoDellaPagina(opzioni.sender),
  }));
  // Un «annulla» o Ctrl/Cmd+Z subito dopo disfa quest'azione: i contatori la ricordano coi suoi cambi (#1461).
  if (res && res.executed) contaSe('azioneDiFilo', String((action && action.type) || '').toUpperCase(), raccolti.map((v) => v.id));
  const finale = raccolti.length && res && typeof res === 'object' ? { ...res, cambi: raccolti } : res;
  // Nel registro il clic sulla conferma è dell'utente, e la proposta della segnalazione automatica non è
  // dell'assistente (#2371): `nelFilo` cambia solo chi la riga nomina, non la strada dell'azione.
  const viaNelFilo = opzioni.nelFilo === 'conferma' || opzioni.nelFilo === 'segnalazione' ? opzioni.nelFilo : via;
  // Un ricordo in esame non è ancora successo: nel filo lo scrive chi lo salva (ricordiGuardati.js).
  const inEsame = !!(finale && finale.output && finale.output.inEsame);
  if (!segnoAzione.scritta && !ricorrente && !inEsame) azioneNelFilo(action, finale, { via: viaNelFilo, chatId: chatNelFilo, incognito: require('../shim/storage').inIncognito(), delFile });
  return finale;
}

// Ogni azione di Filo entra nel filo con parametri ed esito (#1561), da qui sola: chat, Aiuto e conferme passano da
// executeFiloAction; le porte dell'Aiuto che non ci passano (ricerca web, documenti, barra) chiamano azioneDellAiuto.
// Non ferma la risposta: il filo la scrive dopo.
function azioneNelFilo(action, res, { via, chatId, incognito, delFile, conversazione = false }) {
  (async () => {
    const Levels = globalThis.SN_ACTION_LEVELS;
    let fatto = '';
    try {
      if (res && res.executed && Levels && Levels.describeDone) {
        fatto = String(Levels.describeDone({ ...action, _output: res.output }) || '').split('\n')[0].trim();
      }
    } catch (_) {}
    let segreti = [];
    try { segreti = await segretiCustoditi(); } catch (_) {}
    await require('./accaduti').azione(action, res, { via, chatId: typeof chatId === 'string' ? chatId : '', fatto, segreti, incognito, delFile, conversazione });
  })().catch((e) => console.warn('[Filo] azione non entrata nel filo:', e?.message || e));
}

// `res` nella forma di executeFiloAction ({ executed, output, error }), come la stessa azione chiesta alla chat.
function azioneDellAiuto(action, res, sender) {
  azioneNelFilo(action, res, { via: 'assistente', chatId: chatAiutoDi(sender), incognito: require('../shim/storage').inIncognito() });
}

// La conversazione dell'Aiuto che una scheda ha aperta (#1561): la scrive il pannello col primo messaggio, e quello che
// l'Aiuto fa lì dentro (azioni, ricerche) porta la sua chat, così se ne va con lei. Una pagina nuova ne apre un'altra.
const chatAiutoPer = new WeakMap();
const chatAiutoAscoltata = new WeakSet();
function segnaChatAiuto(sender, id) {
  const wc = sender && sender.wc;
  if (!wc || typeof id !== 'string' || !id) return;
  if (!chatAiutoAscoltata.has(wc)) {
    chatAiutoAscoltata.add(wc);
    try { wc.on('did-navigate', () => chatAiutoPer.delete(wc)); } catch (_) {}
  }
  chatAiutoPer.set(wc, id);
}
function chatAiutoDi(sender) {
  const wc = sender && sender.wc;
  return (wc && chatAiutoPer.get(wc)) || '';
}

// I cinque ingressi della tabella dei permessi e la risposta calcolata, come li contano i contatori (#1461).
function ingressiContati(ing, decisione, { origine, dentroPerimetro }) {
  return {
    livello: decisione.livello, stato: decisione.stato && decisione.stato.stato, costo: ing.costo,
    perimetro: dentroPerimetro ? 'dentro' : 'fuori', origine, risposta: decisione.risposta,
  };
}
// L'Aiuto rimanda la sua cronologia a ogni turno: un messaggio con delle schede riporta la lettura fatta quando è
// partito, come la chat che la tiene col turno. Si rilegge solo se manca (conversazione nuova, Filo riaperto).
const lettureGettoniAiuto = new WeakMap(); // webContents → indirizzo → lettura

module.exports = {
  fontiDelCompito,
  compitoSenzaTestoDiAltri,
  ricordaSegnalazione,
  segnalazioneConfermataPulita,
  identitaDellUtente,
  segnalazioneSenzaPersona,
  fontiDellaChat,
  apriLetture,
  entraLettura,
  segnaFonte,
  fonteDelMessaggio,
  nuovaConversazioneAiuto,
  segnaLetturaAiuto,
  segnaTestoNellAiuto,
  segnaPaginaDiFiloNellAiuto,
  segnaImmaginiNellAiuto,
  immagineDataAllAiuto,
  classeLettaDelCompito,
  fileScaricato,
  decisioneAutonomia,
  decisioneAzionePagina,
  decisioneComandoAMano,
  fraseNo,
  ricercaSuAltroComputer,
  eseguiAccount,
  contaZoomDallaChat,
  contaPaginaDallaChat,
  dallaChat,
  executeFiloAction,
  azioneNelFilo,
  azioneDellAiuto,
  segnaChatAiuto,
  chatAiutoDi,
  ingressiContati,
  lettureGettoniAiuto,
};

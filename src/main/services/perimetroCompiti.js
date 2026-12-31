// I compiti vivi del perimetro delle uscite (#533): uno per turno della chat (erede del precedente della stessa
// conversazione), uno per sito nell'Aiuto, e il registro su disco per la pagina Sicurezza. La logica sta in
// src/shared/perimetroUscite.js; chi decide è eseguiAzioneFilo. Prove: tests/perimetro-uscite.spec.mjs.

const Storage = globalThis.SN_STORAGE;
const KEY = globalThis.SN_CONST.STORAGE_KEYS.FILO_COMPITI;
const P = () => globalThis.SN_PERIMETRO;
const incognito = () => { try { return require('../shim/storage').inIncognito(); } catch (_) { return false; } };

// Un riassunto pesa poche centinaia di byte: il tetto sta largo, sono settimane d'uso. Oltre, i più vecchi escono.
const CAP_DISCO = 300;
// Un sì nel riquadro può arrivare ore dopo il turno: il compito resta vivo finché la finestra è aperta, entro il tetto.
const CAP_VIVI = 500;
const vivi = new Map();          // id → compito
const ultimoPerChat = new Map(); // chatId → id dell'ultimo compito

function ricorda(c) {
  vivi.delete(c.id);
  vivi.set(c.id, c);
  while (vivi.size > CAP_VIVI) vivi.delete(vivi.keys().next().value);
  if (c.chatId) ultimoPerChat.set(c.chatId, c.id);
  return c;
}

let coda = Promise.resolve();
function salva(c) {
  // Una richiesta che non ha letto niente di altri poteva fare tutto: il registro tiene solo quelle col perimetro.
  if (!c || !c.contaminato) return coda;
  tolti.delete(c.id);
  annuncia();
  if (c.incognito || incognito()) return coda;
  const riga = P().riassunto(c);
  coda = coda.then(async () => {
    const lista = await Storage.getRaw(KEY, []);
    const out = [riga, ...(Array.isArray(lista) ? lista : []).filter((x) => x && x.id !== riga.id)];
    if (out.length > CAP_DISCO) out.length = CAP_DISCO;
    await Storage.setRaw(KEY, out);
  }).catch((e) => console.warn('[Filo] registro dei compiti non salvato:', e?.message || e));
  return coda;
}

function annuncia() {
  try { require('./broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_COMPITI_AGGIORNATI }); } catch (_) {}
}

async function precedente(chatId) {
  if (!chatId) return null;
  const id = ultimoPerChat.get(chatId);
  if (id && vivi.has(id)) return vivi.get(id);
  // Riaperta dopo un riavvio: il perimetro che quella conversazione aveva dichiarato sta nel registro.
  try {
    const lista = await Storage.getRaw(KEY, []);
    return (Array.isArray(lista) ? lista : []).find((x) => x && x.chatId === chatId) || null;
  } catch (_) { return null; }
}

// Il compito di un turno della chat. Il seguito dopo un OK (`interno`) continua il compito di prima: il sì vale ancora.
async function apri({ chatId = '', richiesta = '', interno = false, sempre = null, superficie = 'chat' } = {}) {
  const prec = await precedente(chatId);
  if (interno && prec && vivi.get(prec.id) === prec) return prec;
  return ricorda(diQuestaFinestra(P().erede(prec, { chatId, richiesta, sempre, superficie })));
}

// Un compito nato in incognito non esce dall'incognito: né su disco né nell'elenco di una pagina della finestra normale.
function diQuestaFinestra(c) {
  c.incognito = incognito();
  return c;
}

// La traccia di un'uscita fatta, con la frase del diario: la pagina Sicurezza dice cosa il compito ha fatto davvero.
function uscitaFatta(c, action) {
  if (!c || !action) return;
  const k = P().classeDi(action);
  if (k.classe !== 'uscita') return;
  let cosa = '';
  try { cosa = String(globalThis.SN_ACTION_LEVELS.describeDone(action) || '').split('\n')[0]; } catch (_) {}
  P().azione(c, { type: action.type, famiglia: k.famiglia, esito: 'fatta', cosa });
  salva(c);
}

function perId(id) {
  return typeof id === 'string' && id ? vivi.get(id) || null : null;
}

// L'Aiuto vive dentro il sito che sta leggendo e non ha un passo per dichiarare: il perimetro lo dà la superficie. Da
// un sito il main lascia passare solo aprire una pagina, la segnalazione e spegnere o riaccendere Filo su quel sito
// (azioneAmmessaDa): quelle sono il suo perimetro. Sopra una pagina di Filo, che lascia passare tutto, usare le pagine.
// Il compito è del sito, non della scheda: un sì dato su un sito non passa a quello che la scheda apre dopo.
const PERIMETRO_AIUTO_SITO = Object.freeze(['scheda', 'impostazioni', 'filo_su_di_se']);
const PERIMETRO_AIUTO = Object.freeze(['scheda']);
const perScheda = new WeakMap(); // webContents → { sito, id }
function delloAiuto(sender) {
  const wc = sender && sender.wc;
  if (!wc) return null;
  let sito = '';
  try { sito = new URL(String(sender?.tab?.url || sender?.url || '')).origin; } catch (_) {}
  const gia = perScheda.get(wc);
  if (gia && gia.sito === sito && vivi.has(gia.id)) return vivi.get(gia.id);
  const web = /^https?:/i.test(sito);
  const c = ricorda(diQuestaFinestra(P().nuovo({ superficie: 'aiuto', richiesta: sito, sempre: web ? PERIMETRO_AIUTO_SITO : PERIMETRO_AIUTO })));
  perScheda.set(wc, { sito, id: c.id });
  return c;
}

// Il compito di una pagina nella chat (#2385): le uscite del turno che l'ha scritta (`salvato`), e nessuna se non le ha.
// Senza chat: il messaggio dopo eredita dal suo turno, mai da qui.
function dellaPagina(salvato, titolo) {
  const buone = (v) => (Array.isArray(v) ? v : []).filter((f) => P().DICHIARABILI.includes(f));
  const c = P().nuovo({ richiesta: `Pagina «${titolo}» nella chat`, sempre: salvato && salvato.sempre });
  c.perimetro = buone(salvato && salvato.perimetro);
  c.dalMessaggio = buone(salvato && salvato.dalMessaggio);
  return ricorda(diQuestaFinestra(c));
}

// La contaminazione viene dallo stato di #530 (le fonti lette e la soglia del livello), mai da un elenco suo.
async function aggiorna(c, { sender = null, contesto = null, fontiLette = null, assistente = false } = {}) {
  if (!c) return c;
  try {
    const A = globalThis.SN_AUTONOMIA;
    let aut = {};
    try { aut = (await Storage.getSettings()).autonomia || {}; } catch (_) {}
    const fonti = require('./autonomiaFonti').fontiDelCompito(sender, contesto, fontiLette, assistente);
    const st = A.stato({ fonti, livello: A.livelloAttivo(aut.livello), spostamenti: aut.fonti, manopole: aut.manopole });
    if (st.stato === 'contaminato') {
      const prima = c.contaminato;
      P().contamina(c, st.fonte);
      if (!prima) salva(c);
    }
  } catch (e) { console.warn('[Filo] stato del compito non letto:', e?.message || e); }
  return c;
}

// Il compito che vale per un'azione. Il nome che l'azione si porta dietro apre un permesso: vale solo alla conferma e da
// una pagina di Filo, mai da un sito. Un tasto della home (`via` interfaccia) è un gesto dell'utente, non un compito.
async function compitoPer(action, { compito = null, via = '', assistente = false, sender = null, confirmed = false, contesto = null, fontiLette = null } = {}) {
  if (compito) return compito;
  if (confirmed && action && typeof action._compito === 'string') {
    let diFilo = false;
    try { diFilo = require('./porteUscita').daPaginaDiFilo(sender); } catch (_) {}
    if (diFilo) return perId(action._compito);
  }
  if (assistente && via !== 'interfaccia' && sender && sender.wc) {
    return aggiorna(delloAiuto(sender), { sender, contesto, fontiLette, assistente: true });
  }
  return null;
}

async function recenti(max = 50) {
  let disco = [];
  try { disco = await Storage.getRaw(KEY, []); } catch (_) {}
  const visti = new Set();
  const out = [];
  const qui = incognito();
  const tutti = [...[...vivi.values()].filter((c) => c.contaminato && !tolti.has(c.id) && (!c.incognito || qui)).map((c) => P().riassunto(c)), ...(Array.isArray(disco) ? disco : [])];
  for (const r of tutti.sort((a, b) => (b.ts || 0) - (a.ts || 0))) {
    if (!r || visti.has(r.id)) continue;
    visti.add(r.id);
    out.push(r);
    if (out.length >= max) break;
  }
  return { compiti: out, totale: new Set(tutti.filter(Boolean).map((r) => r.id)).size };
}

// Togliere il registro lo vuole l'utente: i compiti in corso restano a decidere le azioni, ma escono dall'elenco
// finché non fanno qualcosa di nuovo.
const tolti = new Set();
async function svuota() {
  await coda;
  await Storage.setRaw(KEY, []);
  for (const id of vivi.keys()) tolti.add(id);
  annuncia();
  return { ok: true };
}

module.exports = { apri, perId, delloAiuto, dellaPagina, aggiorna, compitoPer, salva, uscitaFatta, recenti, svuota, CAP_DISCO };

// «Salvo la password per questo sito?» (#1762): tiene in memoria quello che l'utente ha appena inviato e lo propone nella
// barra solo quando l'accesso pare riuscito. Si scrive solo al suo sì. Il segreto non entra mai nell'avviso.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

const crypto = require('node:crypto');
const { webFrameMain } = require('electron');
const Righe = require('./proposteCredenziali');
const { cassaforte } = require('./services/cassaforte');
const Email = require('./propostaEmail');

const K = globalThis.SN_CAMPO_CREDENZIALI;
const GENERI = ['accessi', 'indirizzi', 'carte'];
const INTERRUTTORE = { accessi: 'password', indirizzi: 'indirizzi', carte: 'carte' };
// Fra l'invio e la pagina dopo: un sito lento, un secondo passo col codice sul telefono.
const ATTESA_MS = 3 * 60 * 1000;
// Il nome utente del primo passo, per la password che arriva nella pagina dopo.
const UTENTE_MS = 10 * 60 * 1000;
const DURA_S = 30;
const LUNGO_MAX = 10000;

const attese = new Map(); // wc.id → { frame, origine, voci, fino, win }
const utenti = new Map(); // `${wc.id} ${origine}` → { utente, fino }
const proposte = new Map(); // id → { tipo, dati, origine, wc, frame, fino }
const seguite = new WeakSet();
let dettoSenzaPortachiavi = false;

const testo = (v) => (typeof v === 'string' && v.length <= LUNGO_MAX ? v : '');
const nomeDi = globalThis.SN_CSV_PASSWORD.nomeDelSito;
const nodo = (f) => { try { return f.frameTreeNodeId; } catch (_) { return -1; } };

function scadute() {
  const ora = Date.now();
  for (const m of [attese, utenti, proposte]) for (const [k, v] of m) if (v.fino < ora) m.delete(k);
}

async function impostazioni() {
  try { return Righe.opzioni((await globalThis.SN_STORAGE.getSettings()) || {}); } catch (_) { return Righe.opzioni({}); }
}

// La stessa forma qualunque cosa mandi la pagina; null se quel dato non c'è o qui non si salva.
function accesso(a, wc, origine) {
  if (!a || typeof a !== 'object') return null;
  const chiave = `${wc.id} ${origine}`;
  const password = testo(a.password);
  let utente = testo(a.utente).trim();
  if (!password) {
    if (utente) utenti.set(chiave, { utente, fino: Date.now() + UTENTE_MS });
    return null;
  }
  const c = cassaforte();
  // Un cambio di password che non dice di chi: è di chi aveva quella di prima.
  if (!utente && testo(a.attuale)) {
    const suoi = c.accessiPer(origine).filter((x) => x.password === a.attuale);
    if (suoi.length === 1) utente = suoi[0].utente;
  }
  if (!utente) utente = (utenti.get(chiave) || {}).utente || '';
  return { origine, utente, password };
}

function indirizzo(a) {
  if (!a || typeof a !== 'object') return null;
  return Object.fromEntries(K.INDIRIZZO.map((k) => [k, testo(a[k])]));
}

function carta(a, origine) {
  if (!a || typeof a !== 'object' || !Righe.sicura(origine)) return null;
  return { nome: testo(a.nome), numero: testo(a.numero), mese: Number(a.mese) || 0, anno: Number(a.anno) || 0 };
}

async function daContenuto(msg, sender) {
  const wc = sender && sender.wc;
  const frame = sender && sender.frame;
  if (!msg || !wc || !frame || wc.isDestroyed()) return { ok: false };
  scadute();
  if (msg.fase === 'esito') { esito(wc, frame, msg); return { ok: true }; }
  if (msg.fase !== 'inviato') return { ok: false };
  const origine = Righe.origineAmmessa(frame);
  if (!origine || !Email.paginaWeb(sender) || Email.inIncognito(sender)) return { ok: false };
  const o = await impostazioni();
  if (!o.salva || wc.isDestroyed()) return { ok: false };
  const c = cassaforte();
  if (c.escluso(origine)) return { ok: false };
  const voci = { accessi: accesso(msg.accessi, wc, origine), indirizzi: indirizzo(msg.indirizzi), carte: carta(msg.carte, origine) };
  for (const t of GENERI) {
    if (voci[t] && (!o[INTERRUTTORE[t]] || (c.stato().disponibile && !['nuova', 'aggiornata'].includes(c.confronta(t, voci[t]))))) voci[t] = null;
  }
  if (!GENERI.some((t) => voci[t])) return { ok: true };
  attese.set(wc.id, { frame: nodo(frame), origine, voci, fino: Date.now() + ATTESA_MS });
  segui(wc);
  return { ok: true };
}

// La pagina dopo l'invio: le si chiede se il modulo è ancora lì. Vale il frame che l'ha mandato, o la pagina intera.
function segui(wc) {
  if (seguite.has(wc)) return;
  seguite.add(wc);
  const id = wc.id;
  const chiedi = (f) => {
    const a = attese.get(id);
    if (!a || !f) return;
    try { if (f === wc.mainFrame || nodo(f) === a.frame) f.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.CREDENZIALI_ESITO }); } catch (_) {}
  };
  wc.on('dom-ready', () => chiedi(wc.mainFrame));
  wc.on('did-frame-finish-load', (_e, principale, pid, rid) => { if (!principale) chiedi(webFrameMain.fromId(pid, rid)); });
  wc.once('destroyed', () => {
    attese.delete(id);
    for (const k of utenti.keys()) if (k.startsWith(`${id} `)) utenti.delete(k);
  });
}

function esito(wc, frame, msg) {
  const a = attese.get(wc.id);
  if (frame !== wc.mainFrame && !(a && nodo(frame) === a.frame) && ![...proposte.values()].some((p) => p.wc === wc.id && p.frame === nodo(frame))) return;
  // Un sito lento a rispondere: il modulo è ancora lì perché la pagina dopo non è arrivata.
  if (msg.fermo && wc.isLoadingMainFrame()) return;
  const dice = (l, t) => Array.isArray(l) && l.includes(t);
  for (const t of GENERI) {
    // Il modulo è ancora lì, o è tornato: non è andato, e un secondo invio riparte da capo.
    if (dice(msg.tornati, t)) { if (a) a.voci[t] = null; ritira(wc, t); } else if (a && a.voci[t] && dice(msg.andati, t)) {
      proponi(wc, t, a.voci[t], a.origine, nodo(frame));
      a.voci[t] = null;
    }
  }
  if (a && !GENERI.some((t) => a.voci[t])) attese.delete(wc.id);
}

// La domanda ancora senza risposta di un accesso che invece non è riuscito.
function ritira(wc, tipo) {
  for (const [id, p] of proposte) {
    if (p.wc !== wc.id || p.tipo !== tipo) continue;
    proposte.delete(id);
    const win = barra(wc);
    try { if (win) win.webContents.send('shell:toast', { ritira: `credenziali-${tipo}`, opts: { tipo: 'dati_salvati' } }); } catch (_) {}
  }
}

function domanda(tipo, d, origine, nuova) {
  if (tipo === 'accessi') return `${nuova ? 'Salvo' : 'Aggiorno'} la password${d.utente ? ` di ${d.utente}` : ''} per ${nomeDi(origine)}?`;
  if (tipo === 'indirizzi') return `${nuova ? 'Salvo' : 'Aggiorno'} l'indirizzo ${[d.via, d.citta].filter(Boolean).join(', ')}?`;
  return `${nuova ? 'Salvo' : 'Aggiorno'} la carta ${K.circuito(d.numero)} ${Righe.ultime(d.numero)}?`;
}

function barra(wc) {
  const sopra = Email.propostaDi(wc);
  return Email.finestraConLaBarra(sopra && sopra.win);
}

function avvisa(wc, text, opts) {
  const win = barra(wc);
  if (!win || win.isDestroyed()) return;
  try { win.webContents.send('shell:toast', { text, opts: { tipo: 'dati_salvati', ...opts } }); } catch (_) {}
}

function proponi(wc, tipo, dati, origine, frame) {
  const c = cassaforte();
  const s = c.stato();
  if (!s.disponibile) {
    if (dettoSenzaPortachiavi) return;
    dettoSenzaPortachiavi = true;
    avvisa(wc, `Le password qui non si possono salvare. ${s.perche}`, { durationSec: 15, key: 'credenziali-no' });
    return;
  }
  const come = c.confronta(tipo, dati);
  if (come !== 'nuova' && come !== 'aggiornata') return;
  const id = crypto.randomUUID();
  // Con un agio sopra la durata dell'avviso: il puntatore sopra lo tiene a schermo.
  proposte.set(id, { tipo, dati, origine, wc: wc.id, frame, fino: Date.now() + 10 * 60 * 1000 });
  avvisa(wc, domanda(tipo, dati, origine, come === 'nuova'), {
    durationSec: DURA_S, sound: false, key: `credenziali-${tipo}`,
    actions: [
      { label: come === 'nuova' ? 'Salva' : 'Aggiorna', credenziale: { id, fai: 'salva' } },
      ...(come === 'nuova' ? [{ label: 'Mai per questo sito', credenziale: { id, fai: 'mai' } }] : []),
    ],
  });
}

const FATTO = { accessi: 'Password salvata.', indirizzi: 'Indirizzo salvato.', carte: 'Carta salvata.' };

/** La risposta all'avviso, solo dalla barra: { ok, text, opts } dell'avviso che la conferma. */
function rispondi(id, fai) {
  scadute();
  const p = proposte.get(id);
  proposte.delete(id);
  if (!p) return { ok: false, text: 'La proposta è scaduta. Torna al prossimo accesso.', opts: { tipo: 'dati_salvati' } };
  const c = cassaforte();
  const r = fai === 'mai' ? c.escludi(p.origine) : c.salva(p.tipo, p.dati);
  if (!r.ok) return { ok: false, text: `Non l'ho salvata. ${r.error || ''}`.trim(), opts: { tipo: 'dati_salvati', durationSec: 10 } };
  const pagina = 'filo://password/password.html';
  return {
    ok: true,
    text: fai === 'mai' ? `Su ${nomeDi(p.origine)} non te lo chiedo più.` : FATTO[p.tipo],
    opts: { tipo: 'dati_salvati', key: `credenziali-${p.tipo}`, actions: [{ label: 'Vedi', apriFilo: fai === 'mai' ? `${pagina}#esclusi` : `${pagina}#voce=${r.id}` }] },
  };
}

module.exports = { daContenuto, rispondi };

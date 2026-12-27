// Le combinazioni di tasti delle icone del tasto destro (#2556), a menu chiuso: ascolta i tasti prima della pagina e fa
// eseguire l'azione al documento sotto il puntatore, come un tasto destro lì. Quali valgono: src/shared/combinazioni.js.
// Regole: patterns/il-tasto-destro-e-a-icone.md. Prove: tests/combinazioni.spec.mjs.

require('../shared/tasti');
require('../shared/disposizioneIcone');
require('../shared/combinazioni');

const C = globalThis.SN_COMBINAZIONI;
const D = globalThis.SN_DISPOSIZIONE_ICONE;

// Un tasto rimesso alla pagina ripassa da qui: per questo tempo si riconosce e si lascia andare.
const RIMESSO_MS = 1000;
// Una pagina bloccata, o senza gli script di Filo, non risponde: dopo questo tempo il tasto non resta muto.
const RISPOSTA_MS = 2000;
const NOMI_TASTO = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

let voci = [];
const stati = new WeakMap();
const attese = new Map();
let contatore = 0;

function configura(settings) {
  voci = C.lista(settings && settings.combinazioni);
}

function stato(wc) {
  let s = stati.get(wc);
  if (!s) {
    s = { ascolto: C.ascolto(), timer: null, rimessi: [], sentita: false, fuoco: new Map(), dentro: false, frame: null };
    stati.set(wc, s);
  }
  return s;
}

const vivo = (wc) => !!wc && !(typeof wc.isDestroyed === 'function' && wc.isDestroyed());
function nodoDi(frame) {
  try { return frame && !frame.detached ? frame.frameTreeNodeId : null; } catch (_) { return null; }
}

// Quello che la pagina dice di sé (COMBINAZIONI_STATO): dove sta il fuoco, se il puntatore è lì, la ricevuta. Alla
// ricevuta di Incolla si risponde con gli appunti: solo al documento a cui è andato il tasto, una volta, nella forma del
// suo campo (#2557). Li legge il main, come per l'icona Incolla nello strato: il sito resta senza il permesso.
async function daPagina(sender, msg) {
  const wc = sender && sender.wc;
  const nodo = nodoDi(sender && sender.frame);
  if (!vivo(wc) || nodo == null || !msg) return { ok: false };
  const s = stato(wc);
  if (msg.inizio === true && nodo === nodoDi(wc.mainFrame)) { s.fuoco.clear(); s.dentro = false; s.frame = null; }
  if (typeof msg.fuoco === 'string') { s.fuoco.set(nodo, msg.fuoco); s.sentita = true; }
  if (msg.puntatore === true) { s.dentro = true; s.frame = sender.frame; }
  if (msg.puntatore === false && nodoDi(s.frame) === nodo) s.dentro = false;
  const a = Number.isInteger(msg.presa) ? attese.get(msg.presa) : null;
  if (a && a.wc === wc && a.nodo === nodo) {
    clearTimeout(a.timer);
    attese.delete(msg.presa);
    if (msg.manca === true) nonQui(a.win, a.azione);
    else if (a.azione === 'paste') {
      try { return { ok: true, letti: await require('./services/copiaUnica').perIncollare({ campo: msg.campo }, a.win) }; } catch (_) {}
    }
  }
  return { ok: true };
}

// Si sta scrivendo in questa pagina? Nel dubbio sì: una sequenza di lettere non ruba mai una lettera a chi scrive.
// 'altrove': il fuoco è in un riquadro incorporato, e vale quello che dice lui.
function siScrive(pagina) {
  const s = stati.get(pagina);
  if (!s || !s.sentita) return true;
  let vivi = [];
  try { vivi = (pagina.mainFrame.framesInSubtree || []).map(nodoDi); } catch (_) { return true; }
  const detti = vivi.map((n) => s.fuoco.get(n)).filter(Boolean);
  return detti.includes('campo') || !detti.includes('libero');
}

function attivaDi(win) {
  const tabs = win && win._filoTabs;
  return (tabs && (tabs.tabs || []).find((t) => t.id === tabs.activeId)) || null;
}
const paginaDi = (tab) => (tab && tab.view && vivo(tab.view.webContents) ? tab.view.webContents : null);

function rimetti(wc, st, tasti) {
  if (!vivo(wc)) return;
  for (const t of tasti) {
    const key = String(t.key || '');
    const keyCode = NOMI_TASTO[key] || key;
    st.rimessi.push({ key, fino: Date.now() + RIMESSO_MS });
    try {
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      if (key.length === 1 || key === 'Enter') wc.sendInputEvent({ type: 'char', keyCode });
      wc.sendInputEvent({ type: 'keyUp', keyCode });
    } catch (_) {}
  }
}

function eRimesso(st, input) {
  const ora = Date.now();
  st.rimessi = st.rimessi.filter((r) => r.fino > ora);
  const i = st.rimessi.findIndex((r) => r.key === String(input.key || ''));
  if (i < 0) return false;
  st.rimessi.splice(i, 1);
  return true;
}

// Da before-input-event: true se il tasto è di una combinazione e la pagina non deve vederlo.
function tasto(wc, event, input, finestra) {
  if (!voci.length || !input || input.type !== 'keyDown') return false;
  const st = stato(wc);
  if (eRimesso(st, input)) return true;
  const S = require('./shortcuts');
  const win = S.finestraDelGesto(typeof finestra === 'function' ? finestra() : finestra, 'scheda');
  const tabs = win && win._filoTabs;
  const pagina = paginaDi(attivaDi(win));
  // A menu aperto i tasti sono del menu; dove l'utente ha spento Filo sono del sito.
  if (!pagina || (tabs.strato && tabs.strato.aperto) || require('./lettereDiFilo').spentoSu(pagina)) { st.ascolto.scaduta(); return false; }
  const r = st.ascolto.tasto({ ...datiDi(input) }, { voci, nelCampo: wc !== pagina || siScrive(pagina) });
  clearTimeout(st.timer);
  st.timer = null;
  if (r.prendi) event.preventDefault();
  if (r.rimetti && r.rimetti.length) rimetti(wc, st, r.rimetti);
  if (r.attesa) st.timer = setTimeout(() => rimetti(wc, st, st.ascolto.scaduta()), C.ATTESA_USO_MS);
  if (r.azione) esegui(win, r.azione).catch((e) => console.warn('[Filo] combinazione di tasti', e && e.message ? e.message : e));
  return !!r.prendi;
}

const datiDi = (i) => ({
  type: i.type, key: i.key, code: i.code, isAutoRepeat: !!i.isAutoRepeat,
  control: !!i.control, alt: !!i.alt, shift: !!i.shift, meta: !!i.meta,
});

function cenno(win, testo) {
  try {
    win.webContents.send('shell:toast', { text: testo, opts: { durationSec: 3, unica: 'combinazione', tipo: 'combinazione_non_qui' } });
  } catch (_) {}
}
const nonQui = (win, azione) => cenno(win, `Qui «${C.nome(azione)}» non si può fare.`);

// Il puntatore nella pagina quando lei non l'ha ancora visto muoversi (caricata sotto un mouse fermo), o null se è fuori.
function sottoIlCursore(win, tab) {
  try {
    const p = require('electron').screen.getCursorScreenPoint();
    const f = win.getContentBounds();
    const v = tab.view.getBounds();
    const x = p.x - f.x - v.x;
    const y = p.y - f.y - v.y;
    return x >= 0 && y >= 0 && x < v.width && y < v.height ? { x, y } : null;
  } catch (_) { return null; }
}

async function esegui(win, azione) {
  const tabs = win._filoTabs;
  const tab = attivaDi(win);
  const pagina = paginaDi(tab);
  if (!pagina) return;
  if (tabs.avvisoSito && tabs.avvisoSito.coperta() === tab) { nonQui(win, azione); return; }
  if (azione.startsWith('@')) { icona(win, tabs, azione); return; }
  const st = stato(pagina);
  const punto = sottoIlCursore(win, tab);
  let frame = st.dentro && nodoDi(st.frame) != null ? st.frame : null;
  const dove = {};
  if (!frame) {
    if (!punto) { cenno(win, `Porta il puntatore su qualcosa della pagina per «${C.nome(azione)}».`); return; }
    frame = pagina.mainFrame;
    let zoom = 1;
    try { zoom = pagina.getZoomFactor() || 1; } catch (_) {}
    Object.assign(dove, { x: punto.x / zoom, y: punto.y / zoom });
  }
  // Il tasto l'ha visto il main: vale come il clic su un'icona del menu, per gli appunti e per le pagine di Filo.
  require('./services/permessiPagine').gestoSulloStrato(pagina);
  try { tabs.strato.segnaTasto(pagina, frame, punto); } catch (_) {}
  // Gli appunti li legge il main, come per l'icona Incolla nello strato: il sito resta senza il permesso.
  let appunti = {};
  if (azione === 'paste') {
    try { appunti = await require('./services/appuntiDaiSiti').leggiAppuntiDiSistema(); } catch (_) { appunti = {}; }
    if (!vivo(pagina) || nodoDi(frame) == null) return;
  }
  contatore += 1;
  const n = contatore;
  attese.set(n, { wc: pagina, win, azione, timer: setTimeout(() => { attese.delete(n); nonQui(win, azione); }, RISPOSTA_MS) });
  const tipo = globalThis.SN_MSG.MSG.COMBINAZIONE_ESEGUI;
  try { frame.send('filo:broadcast', { type: tipo, azione, n, ...dove, ...appunti }); } catch (_) {}
}

// Le icone della barra laterale non hanno un elemento: agiscono sulla pagina o sulla finestra, come dalla barra.
function icona(win, tabs, azione) {
  const id = azione.slice(1);
  const d = D.ICONE[id];
  if (d.tipo === 'aiuto') { require('./shortcuts').dispatch('open-help-sidebar', win); return; }
  const fatto = tabs.barra && (d.tipo === 'pagina'
    ? tabs.barra.eseguiSullaPagina(id, { via: 'scorciatoia' })
    : tabs.barra.esegui(id, { via: 'scorciatoia' }) !== false);
  if (!fatto) nonQui(win, azione);
}

module.exports = { configura, tasto, daPagina, cenno, _perProve: { siScrive, stato } };

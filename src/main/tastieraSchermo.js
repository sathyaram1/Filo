// La tastiera su schermo (#1982): una finestra figlia per finestra madre che non prende mai il fuoco, così il campo in
// cui l'utente scriveva lo tiene; i tasti li manda il main alla vista giusta con sendInputEvent. Disposizioni, misure e
// impostazioni: src/shared/tastieraSchermo.js. Regole: patterns/la-tastiera-su-schermo-non-prende-il-fuoco.md

const { BrowserWindow, webContents: WebContents } = require('electron');
const path = require('node:path');
const { hideForTests } = require('./test-window-mode');
require('../shared/tastieraSchermo');

const K = globalThis.SN_TASTIERA_SCHERMO;
const PAGINA = 'filo://tastiera/tastiera.html';
// Aperta o no e dove, relativo all'area della finestra: torna al riavvio. Le scelte (disposizione, misura, opacità)
// stanno nelle impostazioni, `tastieraSchermo`.
const CHIAVE_POSA = 'sn_tastiera_schermo';

const stati = new Map();
let ricordo = null;
let opz = K.opzioni(null);
let tema = null;

const vivo = (x) => { try { return !!x && !x.isDestroyed(); } catch (_) { return false; } };

async function leggiRicordo() {
  if (ricordo) return ricordo;
  let r = null;
  try { r = await globalThis.SN_STORAGE.getRaw(CHIAVE_POSA, null); } catch (_) {}
  ricordo = r && typeof r === 'object' ? { aperta: r.aperta === true, x: Number(r.x), y: Number(r.y) } : { aperta: false };
  return ricordo;
}

function scriviRicordo(cambi) {
  ricordo = { ...(ricordo || { aperta: false }), ...cambi };
  try { globalThis.SN_STORAGE.setRaw(CHIAVE_POSA, ricordo).catch(() => {}); } catch (_) {}
}

async function leggiImpostazioni() {
  try {
    const s = await globalThis.SN_STORAGE.getSettings();
    opz = K.opzioni(s && s.tastieraSchermo);
    tema = require('./confermeSopraPagina').temaDi(s || {});
  } catch (_) {}
}

const lingua = () => (globalThis.SN_I18N && globalThis.SN_I18N.LINGUA) || 'it';
const disposizione = () => K.disposizioneEffettiva(opz.disposizione, lingua());

function statoDi(parent) {
  let s = stati.get(parent);
  if (!s) {
    s = { parent, win: null, pronta: false, aperta: false, tasti: { shift: false, caps: false, strato: 'lettere' }, presa: null };
    stati.set(parent, s);
    const segui = () => { if (s.aperta) posa(s); };
    parent.on('resize', segui);
    parent.on('move', segui);
    parent.on('enter-full-screen', segui);
    parent.on('leave-full-screen', segui);
    // Senza un gestore delle finestre che tenga le figlie sopra (X11 nudo), la madre portata davanti la coprirebbe.
    parent.on('focus', () => { if (s.aperta && vivo(s.win)) { try { s.win.moveTop(); } catch (_) {} } });
    parent.once('closed', () => { stati.delete(parent); if (vivo(s.win)) s.win.destroy(); });
  }
  return s;
}

function finestraDi(parent) {
  if (!vivo(parent)) return null;
  const s = statoDi(parent);
  if (vivo(s.win)) return s;
  const dim = K.misura(disposizione(), opz.tasto);
  const win = new BrowserWindow({
    parent, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, focusable: false, show: false, hasShadow: false, title: 'Tastiera di Filo',
    width: dim.width, height: dim.height, backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
      preload: path.join(__dirname, '..', 'preload', 'tastiera-preload.js'),
    },
  });
  s.win = win;
  s.pronta = false;
  hideForTests(win);
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('ipc-message', (_e, canale, dati) => { if (s.win === win) dallaPagina(s, canale, dati || {}); });
  wc.on('render-process-gone', () => { if (s.win !== win) return; s.win = null; if (!win.isDestroyed()) win.destroy(); if (s.aperta) setTimeout(() => apri(parent), 300); });
  win.on('closed', () => { if (s.win === win) { s.win = null; s.pronta = false; } });
  win.loadURL(PAGINA).catch(() => {});
  return s;
}

function invia(s) {
  if (!s.pronta || !vivo(s.win)) return;
  try {
    s.win.webContents.send('tastiera:stato', {
      disposizione: disposizione(), scelta: opz.disposizione, tasto: opz.tasto, opacita: opz.opacita, ...s.tasti,
      tema, vars: require('./movimento').variabili(),
    });
  } catch (_) {}
}

// La finestra nella posa salvata, tenuta dentro l'area della madre.
function posa(s) {
  if (!vivo(s.win) || !vivo(s.parent)) return;
  const cb = s.parent.getContentBounds();
  const dim = K.misura(disposizione(), opz.tasto);
  const r = ricordo && Number.isFinite(ricordo.x) && Number.isFinite(ricordo.y) ? { x: ricordo.x, y: ricordo.y } : null;
  const b = K.dentro(r, cb, dim, s.evita);
  s.win.setBounds({ x: cb.x + b.x, y: cb.y + b.y, width: b.width, height: b.height });
}

// Dove comincia, nell'area della finestra, la vista che mostra `wc`: le viste annidate (lo strato dentro la sua cornice)
// contano dal genitore, e gli scarti si sommano.
function origineDi(parent, wc) {
  const cerca = (v, x, y) => {
    if (v.webContents === wc) return { x, y };
    for (const c of v.children || []) {
      const b = c.getBounds();
      const t = cerca(c, x + b.x, y + b.y);
      if (t) return t;
    }
    return null;
  };
  try { return cerca(parent.contentView, 0, 0); } catch (_) { return null; }
}

// Dove sta, nell'area della finestra, il campo in cui si scrive adesso: la tastiera che si apre senza una posa sua
// non ci va sopra. null se non c'è un campo col cursore.
const CAMPO = `(() => {
  let e = document.activeElement;
  while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? [r.left, r.top, r.width, r.height] : null;
})()`;
async function campoAFuoco(parent) {
  const d = destinazione(parent);
  if (!d || !vivo(d.wc)) return null;
  try {
    const r = await d.wc.executeJavaScriptInIsolatedWorld(1982, [{ code: CAMPO }]);
    if (!Array.isArray(r)) return null;
    const o = (d.wc !== parent.webContents && origineDi(parent, d.wc)) || { x: 0, y: 0 };
    const z = d.wc.getZoomFactor() || 1;
    return { x: o.x + r[0] * z, y: o.y + r[1] * z, width: r[2] * z, height: r[3] * z };
  } catch (_) { return null; }
}

function apri(parent, { via = 'barra' } = {}) {
  const s = finestraDi(parent);
  if (!s) return false;
  s.aperta = true;
  s.via = via;
  if (!(ricordo && ricordo.aperta)) scriviRicordo({ aperta: true });
  posa(s);
  if (s.pronta) { invia(s); s.win.showInactive(); }
  avvisaLaBarra(parent);
  return true;
}

function chiudi(parent) {
  const s = stati.get(parent);
  if (!s || !s.aperta) return false;
  s.aperta = false;
  s.presa = null;
  s.tasti = { shift: false, caps: false, strato: 'lettere' };
  try { require('./popup-tooltip').hideTooltip(); } catch (_) {}
  if (vivo(s.win)) s.win.hide();
  scriviRicordo({ aperta: false });
  avvisaLaBarra(parent);
  return true;
}

function aperta(parent) {
  const s = stati.get(parent);
  return !!(s && s.aperta);
}

function commuta(parent, opzioni) {
  return aperta(parent) ? (chiudi(parent), false) : apri(parent, opzioni);
}

// La barra laterale accende la sua icona finché la tastiera è aperta.
function avvisaLaBarra(parent) {
  try { parent._filoTabs && parent._filoTabs.barra && parent._filoTabs.barra.aggiornaNav(); } catch (_) {}
}

// ── Dove vanno i tasti ────────────────────────────────────────────────────
// La vista di questa finestra in cui si scrive, o null: la shell, una scheda, lo strato dei riquadri sopra una scheda
// (l'Aiuto). La barra laterale, i menu e gli avvisi no: chi li ha appena usati scriveva altrove.
function doveSiScrive(parent, wc) {
  if (!vivo(wc)) return null;
  if (wc === parent.webContents || (parent._filoShell && parent._filoShell.webContents === wc)) return wc;
  const tabs = parent._filoTabs;
  if (!tabs) return null;
  if (tabs.tabs.some((t) => t.view && t.view.webContents === wc)) return wc;
  // La chat della home accanto alla pagina (#2259): è l'Aiuto di un sito.
  if (tabs.chatAccanto && tabs.chatAccanto.possiede(wc)) return wc;
  if (tabs.barraIndirizzo && tabs.barraIndirizzo.possiede(wc)) return wc;
  try {
    const sotto = require('./stratoDeiRiquadri').paginaDelloStrato(wc);
    if (sotto && tabs.tabs.some((t) => t.view && t.view.webContents === sotto.wc)) return wc;
  } catch (_) {}
  return null;
}

// Il campo che aveva il fuoco prima del clic, se è in questa finestra; se no la pagina davanti (anche una pagina senza
// campi ascolta la tastiera), con la stessa regola che riporta lì la tastiera dopo la barra laterale.
function destinazione(parent) {
  let col = null;
  try { col = WebContents.getFocusedWebContents(); } catch (_) {}
  const qui = doveSiScrive(parent, col);
  if (qui) return { wc: qui, aFuoco: true };
  const tabs = parent._filoTabs;
  const tab = tabs && tabs.tabs.find((t) => t.id === tabs.activeId);
  if (!tab || !vivo(tab.view && tab.view.webContents)) return vivo(parent.webContents) ? { wc: parent.webContents, aFuoco: false } : null;
  let dest = null;
  try { dest = (tabs.avvisoSito && tabs.avvisoSito.coperta() === tab && tabs.avvisoSito.webContents()) || null; } catch (_) {}
  try { dest = dest || (tabs.riquadri && tabs.riquadri.tastieraPer(tab.view.webContents)) || null; } catch (_) {}
  return { wc: dest || tab.view.webContents, aFuoco: false };
}

function premi(s, { r, i }) {
  const k = K.tastoA(disposizione(), s.tasti.strato, r, i);
  if (!k) return;
  const { eventi, stato } = K.premi(k, s.tasti);
  const cambiato = stato.shift !== s.tasti.shift || stato.caps !== s.tasti.caps || stato.strato !== s.tasti.strato;
  s.tasti = stato;
  if (eventi.length) {
    const d = destinazione(s.parent);
    if (d && vivo(d.wc)) {
      if (!d.aFuoco) { try { d.wc.focus(); } catch (_) {} }
      for (const ev of eventi) { try { d.wc.sendInputEvent(ev); } catch (_) {} }
    }
  }
  if (cambiato) invia(s);
}

// ── Trascinare e misurare ─────────────────────────────────────────────────
// A mano, coi punti dello schermo mandati dalla pagina: una finestra che non prende il fuoco su Linux non parla col
// gestore delle finestre, e la testata «da trascinare» del sistema lì non la sposterebbe.
function sposta(s, { fase, sx, sy }) {
  if (!vivo(s.win) || !Number.isFinite(sx) || !Number.isFinite(sy)) return;
  if (fase === 'inizio') { s.presa = { tipo: 'sposta', sx, sy, b: s.win.getBounds() }; return; }
  if (!s.presa || s.presa.tipo !== 'sposta') return;
  const cb = s.parent.getContentBounds();
  const p = s.presa;
  const voluta = { x: p.b.x + (sx - p.sx) - cb.x, y: p.b.y + (sy - p.sy) - cb.y };
  const b = K.dentro(voluta, cb, { width: p.b.width, height: p.b.height });
  s.win.setBounds({ x: cb.x + b.x, y: cb.y + b.y, width: p.b.width, height: p.b.height });
  if (fase === 'fine') { s.presa = null; scriviRicordo({ x: b.x, y: b.y }); }
}

function misura(s, { fase, sx, sy }) {
  if (!vivo(s.win) || !Number.isFinite(sx) || !Number.isFinite(sy)) return;
  if (fase === 'inizio') { s.presa = { tipo: 'misura', sx, sy, b: s.win.getBounds() }; return; }
  if (!s.presa || s.presa.tipo !== 'misura') return;
  const p = s.presa;
  const tasto = K.tastoPerLarghezza(disposizione(), p.b.width + (sx - p.sx));
  const cb = s.parent.getContentBounds();
  const dim = K.misura(disposizione(), tasto);
  const b = K.dentro({ x: p.b.x - cb.x, y: p.b.y - cb.y }, cb, dim);
  s.win.setBounds({ x: cb.x + b.x, y: cb.y + b.y, width: b.width, height: b.height });
  if (tasto !== opz.tasto) { opz = { ...opz, tasto }; invia(s); }
  if (fase === 'fine') {
    s.presa = null;
    scriviRicordo({ x: b.x, y: b.y });
    salvaScelta({ tasto });
  }
}

function salvaScelta(cambi) {
  opz = K.opzioni({ ...opz, ...cambi });
  for (const s of stati.values()) if (s.aperta) { posa(s); invia(s); }
  try {
    require('./services/impostazioniEffettive').applySettingsUpdate({ tastieraSchermo: { ...opz } }).catch(() => {});
  } catch (_) {}
}

// ── Il tasto destro ───────────────────────────────────────────────────────
// Le scelte che si cambiano spesso, a icone come ogni tasto destro: le voci con lo stesso disegno diventano un'icona
// sola con le sue varianti (disposizione, misura, opacità). Lo stesso si fa nelle Preferenze, sezione Avanzate.
function vociDelMenu() {
  const voce = (nome, icon, action) => ({ nome, label: nome, icon, action });
  const voci = [{ type: 'griglia', oggetto: 'tastiera' }];
  for (const d of ['it', 'en', 'auto']) {
    if (d !== opz.disposizione) voci.push(voce(`Tastiera ${({ it: 'italiana', en: 'inglese', auto: 'nella lingua di Filo' })[d]}`, 'globe', `tastiera:disposizione:${d}`));
  }
  const ora = K.dimensioneDi(opz.tasto);
  for (const d of Object.keys(K.DIMENSIONI)) {
    if (d !== ora) voci.push(voce(`Tasti ${({ piccola: 'piccoli', media: 'medi', grande: 'grandi' })[d]}`, 'zoom', `tastiera:dimensione:${d}`));
  }
  for (const o of K.OPACITA_MENU) if (o !== opz.opacita) voci.push(voce(`Opacità ${o}%`, 'eye', `tastiera:opacita:${o}`));
  voci.push({ label: 'Chiudi la tastiera', nome: 'Chiudi la tastiera', verbo: 'close', action: 'tastiera:chiudi' });
  return voci;
}

function sceltaDelMenu(parent, scelta) {
  const m = /^@action:tastiera:([a-z]+)(?::([a-z0-9]+))?$/.exec(String(scelta || ''));
  if (!m) return;
  if (m[1] === 'chiudi') chiudi(parent);
  else if (m[1] === 'disposizione' && K.DISPOSIZIONI.includes(m[2])) salvaScelta({ disposizione: m[2] });
  else if (m[1] === 'dimensione' && K.DIMENSIONI[m[2]]) salvaScelta({ tasto: K.DIMENSIONI[m[2]] });
  else if (m[1] === 'opacita' && K.OPACITA_MENU.includes(Number(m[2]))) salvaScelta({ opacita: Number(m[2]) });
}

function menu(s, { x, y }) {
  if (!vivo(s.win) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const b = s.win.getBounds();
  const cb = s.parent.getContentBounds();
  try {
    require('./popup-menu').showPopupMenu(s.parent, vociDelMenu(), Math.round(b.x - cb.x + x), Math.round(b.y - cb.y + y),
      (scelta) => sceltaDelMenu(s.parent, scelta));
  } catch (_) {}
}

function fumetto(s, { testo, x, y }) {
  const T = require('./popup-tooltip');
  if (!testo || !s.aperta || !vivo(s.win) || !Number.isFinite(x) || !Number.isFinite(y)) { try { T.hideTooltip(); } catch (_) {} return; }
  const b = s.win.getBounds();
  const cb = s.parent.getContentBounds();
  try { T.showTooltip(s.parent, String(testo).slice(0, 60), Math.round(b.x - cb.x + x), Math.round(b.y - cb.y + y)); } catch (_) {}
}

function dallaPagina(s, canale, d) {
  if (canale === 'tastiera:pronta') {
    s.pronta = true;
    if (s.aperta) { invia(s); posa(s); s.win.showInactive(); }
    return;
  }
  if (!s.aperta) return;
  if (canale === 'tastiera:premi') premi(s, d);
  else if (canale === 'tastiera:chiudi') chiudi(s.parent);
  else if (canale === 'tastiera:sposta') sposta(s, d);
  else if (canale === 'tastiera:misura') misura(s, d);
  else if (canale === 'tastiera:menu') menu(s, d);
  else if (canale === 'tastiera:fumetto') fumetto(s, d);
}

// Le impostazioni cambiate altrove (Preferenze, chat): la tastiera aperta si ridisegna e si rimisura.
function segui(settings) {
  opz = K.opzioni(settings && settings.tastieraSchermo);
  try { tema = require('./confermeSopraPagina').temaDi(settings || {}); } catch (_) {}
  for (const s of stati.values()) if (s.aperta) { posa(s); invia(s); }
}

// ── Le porte ──────────────────────────────────────────────────────────────
// Icona della barra, scorciatoia, voce di menu e chat passano tutte di qui. `aperta`: true apre, false chiude, assente
// commuta. Torna lo stato dopo.
async function comanda(parent, { aperta: voluta, via = 'barra' } = {}) {
  if (!vivo(parent) || !parent._filoTabs) return { ok: false };
  await Promise.all([leggiRicordo(), leggiImpostazioni()]);
  const ora = aperta(parent);
  const vuole = typeof voluta === 'boolean' ? voluta : !ora;
  if (vuole && !ora && !(Number.isFinite(ricordo.x) && Number.isFinite(ricordo.y))) statoDi(parent).evita = await campoAFuoco(parent);
  if (vuole && !aperta(parent)) apri(parent, { via });
  else if (!vuole && ora) chiudi(parent);
  return { ok: true, aperta: aperta(parent), giaCosi: vuole === ora };
}

// All'avvio: aperta l'ultima volta, si riapre dov'era.
async function ripristina(parent) {
  await Promise.all([leggiRicordo(), leggiImpostazioni()]);
  if (ricordo.aperta && vivo(parent) && parent._filoTabs && !parent._filoIncognito) apri(parent, { via: 'avvio' });
}

// Per le prove: la finestra della tastiera e lo stato dei tasti.
const _perProve = {
  finestra: (parent) => { const s = stati.get(parent); return s && vivo(s.win) ? s.win : null; },
  stato: (parent) => { const s = stati.get(parent); return s ? { aperta: s.aperta, pronta: s.pronta, ...s.tasti } : null; },
  ricordo: () => ricordo,
  vociDelMenu,
  sceltaDelMenu,
};

module.exports = { comanda, aperta, chiudi, ripristina, segui, destinazione, doveSiScrive, _perProve };

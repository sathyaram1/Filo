// La carta che mostra cosa c'è in una scheda quando il puntatore le passa sopra (#430): finestra figlia,
// perché la shell non disegna sopra la pagina. Le foto arrivano PRIMA dell'hover e la carta le tiene decodificate.
// Non fotografa niente (tabs/anteprime.js) e non decide quando comparire (shell.js).

const path = require('node:path');
const { BrowserWindow, nativeTheme, screen } = require('electron');
const { hideForTests } = require('./test-window-mode');
const { menuAperto, quandoChiuso } = require('./popup-menu');

// Il margine trasparente tiene l'ombra; sopra è sottile perché la carta sfiora la barra delle schede.
const MARGINE = { su: 2, lati: 10, giu: 14 };
const SCARTO = { x: 12, y: 16 }; // dal puntatore alla copia della linguetta portata
const NOME_VAR = /^--[a-z][a-z0-9-]*$/;
const LARGHEZZE = { piccola: 220, media: 280, grande: 360 };

const stati = new WeakMap();

function larghezzaDi(misura) {
  return LARGHEZZE[misura] || LARGHEZZE.media;
}

function testo(v) { return typeof v === 'string' ? v : String(v == null ? '' : v); }

function temaPulito(vars) {
  const out = {};
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      if (NOME_VAR.test(k) && typeof v === 'string' && !/[;{}<>]/.test(v)) out[k] = v;
    }
  }
  return out;
}

function statoDi(parent) {
  let s = stati.get(parent);
  if (!s) {
    s = { win: null, pronta: false, voluta: null, giri: 0, attese: [] };
    stati.set(parent, s);
  }
  return s;
}

function invia(s, canale, dati) {
  if (!s.win || s.win.isDestroyed()) return;
  if (!s.pronta) { s.attese.push([canale, dati]); return; }
  try { s.win.webContents.send(canale, dati); } catch (_) {}
}

function finestra(parent) {
  if (!parent || parent.isDestroyed()) return null;
  const s = statoDi(parent);
  if (s.win && !s.win.isDestroyed()) return s;
  const win = new BrowserWindow({
    parent,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    hasShadow: false,
    width: 300,
    height: 200,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'anteprima-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // Le foto si decodificano mentre è nascosta: senza, aspetterebbero la prima comparsa.
      backgroundThrottling: false,
    },
  });
  // Non prende mai il puntatore: sotto c'è la pagina, e sopra la barra delle schede che ha aperto la carta.
  try { win.setIgnoreMouseEvents(true); } catch (_) {}
  hideForTests(win);
  s.win = win;
  s.pronta = false;
  s.attese = [];
  // Quella di prima è morta col suo contenuto: la copia che portava si ridisegna, invece di spostare una finestra vuota.
  s.voluta = null;
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.once('did-finish-load', () => {
    s.pronta = true;
    const tabs = parent._filoTabs;
    const tutte = tabs && tabs.anteprime ? tabs.anteprime.tutte() : [];
    for (const [id, dato] of tutte) {
      try { wc.send('anteprima:immagine', { id, src: dato.src, w: dato.w, h: dato.h }); } catch (_) {}
    }
    const attese = s.attese;
    s.attese = [];
    for (const [c, d] of attese) { try { wc.send(c, d); } catch (_) {} }
  });
  wc.on('ipc-message', (_e, canale, dati) => {
    if (canale === 'anteprima:misura') posa(parent, s, dati);
    else if (canale === 'anteprima:vuota') {
      if (!s.voluta && !win.isDestroyed() && win.isVisible()) win.hide();
    }
  });
  win.on('closed', () => { if (s.win === win) { s.win = null; s.pronta = false; } });
  // Col processo morto la carta non comparirebbe più: si butta, e la prossima ne fa una nuova.
  wc.on('render-process-gone', () => {
    if (s.win === win) { s.win = null; s.pronta = false; }
    if (!win.isDestroyed()) win.destroy();
  });
  require('./processoDellaBarra').conLaBarra(parent, wc, 'filo://shell/anteprima.html', {
    libero: () => s.win === win && !s.voluta && !win.isVisible(),
    rifai: () => { win.destroy(); finestra(parent); },
  });
  return s;
}

function posa(parent, s, dati) {
  const voluta = s.voluta;
  if (!voluta || !dati || dati.n !== voluta.n || !s.win || s.win.isDestroyed() || parent.isDestroyed()) return;
  const w = Math.max(40, Math.min(2000, Math.round(Number(dati.w) || 0)));
  const h = Math.max(20, Math.min(2000, Math.round(Number(dati.h) || 0)));
  if (voluta.copia) { voluta.misure = { w, h }; accantoAlPuntatore(parent, s); return; }
  const cb = parent.getContentBounds();
  const W = w + MARGINE.lati * 2;
  const H = h + MARGINE.su + MARGINE.giu;
  // Allineata al bordo sinistro della scheda, dentro la finestra anche per l'ultima scheda a destra.
  let x = cb.x + voluta.x - MARGINE.lati;
  x = Math.min(x, cb.x + cb.width - W);
  x = Math.max(x, cb.x);
  const y = cb.y + altezzaDi(voluta, H, cb.height);
  s.win.setBounds({ x: Math.round(x), y: Math.round(y), width: W, height: H });
  if (!s.win.isVisible()) s.win.showInactive();
}

// La y della carta nel contenuto della finestra, alto `alto`: sotto chi la chiede; senza posto, sopra di lui se ha detto
// il suo bordo alto (`sopra`); senza posto nemmeno lì, dal lato più largo. Mai fuori dalla finestra.
function altezzaDi({ y, sopra }, H, alto) {
  const giu = y - MARGINE.su;
  if (giu + H <= alto) return giu;
  const su = Number.isFinite(sopra) ? sopra - H + MARGINE.giu : -1;
  if (su >= 0) return su;
  return Number.isFinite(sopra) && sopra > alto - y ? 0 : Math.max(0, alto - H);
}

// La copia sta in basso a destra del puntatore, per non coprire il campo che si sta puntando, e sempre intera sullo
// schermo dove sta il puntatore. Le misure si ridanno a ogni passo: setPosition da solo, al 125%, le fa crescere.
function accantoAlPuntatore(parent, s) {
  const { x, y, misure } = s.voluta;
  if (!misure) return;
  const cb = parent.getContentBounds();
  const p = { x: Math.round(cb.x + x), y: Math.round(cb.y + y) };
  let sx = p.x + SCARTO.x;
  let sy = p.y + SCARTO.y;
  const b = screen.getDisplayNearestPoint(p).bounds;
  if (p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height) {
    sx = Math.max(b.x, Math.min(sx, b.x + b.width - misure.w));
    sy = Math.max(b.y, Math.min(sy, b.y + b.height - misure.h));
  }
  s.win.setBounds({
    x: sx - MARGINE.lati, y: sy - MARGINE.su,
    width: misure.w + MARGINE.lati * 2, height: misure.h + MARGINE.su + MARGINE.giu,
  });
  if (!s.win.isVisible()) s.win.showInactive();
}

// La copia della linguetta portata fuori dalla fila (#2091.1): segue il puntatore finché chi trascina non chiama `posaCopia`.
// dati: { id, titolo, icona, x, y, tema }, x e y nella finestra.
function portaCopia(parent, dati) {
  const s = finestra(parent);
  if (!s) return;
  const id = testo(dati.id);
  const punto = { x: Number(dati.x) || 0, y: Number(dati.y) || 0 };
  if (s.voluta && s.voluta.copia && s.voluta.id === id) {
    Object.assign(s.voluta, punto);
    accantoAlPuntatore(parent, s);
    return;
  }
  contaUscita(parent, s, 'via');
  const n = ++s.giri;
  s.voluta = { n, id, copia: true, misure: null, ...punto };
  invia(s, 'anteprima:copia', {
    n, titolo: testo(dati.titolo), icona: testo(dati.icona), margine: MARGINE,
    tema: temaPulito(dati.tema), scuro: nativeTheme.shouldUseDarkColors,
  });
}

function posaCopia(parent) {
  const s = parent ? stati.get(parent) : null;
  if (s && s.voluta && s.voluta.copia) nascondi(parent);
}

// Senza carta ancora aperta la foto resta nel main: gliele porta tutte la carta quando nasce.
function precarica(parent, id, dato) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  if (!s || !s.win || s.win.isDestroyed() || !dato) return;
  invia(s, 'anteprima:immagine', { id: testo(id), src: dato.src, w: dato.w, h: dato.h });
  // La carta aperta su questa scheda passa alla foto nuova: chi la guarda non deve uscire e rientrare.
  if (s.voluta && s.voluta.id === testo(id) && s.voluta.dati) mostra(parent, s.voluta.dati);
}

// Il puntatore è entrato nella barra: la carta nasce adesso, così alla prima comparsa è già carica.
function prepara(parent) {
  finestra(parent);
}

// All'avvio, a schede ferme: nel processo della barra una carta in più costa poco. In incognito quel processo non si
// divide, e a carta spenta non serve: lì nasce solo quando la si chiede.
function preparaPrima(parent) {
  if (!parent || parent.isDestroyed() || parent._filoIncognito || !parent._filoTabs?.anteprime?.accese) return;
  finestra(parent);
}

function dimentica(parent, ids) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  if (!s) return;
  invia(s, 'anteprima:dimentica', (ids || []).map(testo));
  if (s.voluta && ids.includes(s.voluta.id)) nascondi(parent);
}

// Anteprima spenta: nella carta non resta nessuna foto, nemmeno quelle delle schede chiuse.
function svuota(parent) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  if (!s) return;
  nascondi(parent);
  invia(s, 'anteprima:dimentica', { tutte: true });
}

// La carta in vista per i contatori della finestra (#1470): lo stato della foto quando compare, l'esito e la sosta.
function contaUscita(parent, s, esito) {
  const m = s && s.misura;
  if (!m) return;
  s.misura = null;
  require('./services/contatoriFinestra').misura('anteprima', m.stato, esito, Date.now() - m.t0, { incognito: !!parent._filoIncognito });
}
// «vecchia»: c'è una foto, ma la scheda ne aspetta una più nuova.
function statoFoto(tabs, tab) {
  if (!tabs.anteprime.get(tab.id)) return 'assente';
  return tabs.anteprime.tieneSveglia(tab) ? 'vecchia' : 'pronta';
}

// Dove va la carta: x/y sono il bordo sinistro e il fondo di chi la chiede, `sopra` (se c'è) il suo bordo alto.
function posto(dati) {
  const sopra = typeof dati.sopra === 'number' ? Math.round(dati.sopra) : NaN;
  return { x: Math.round(Number(dati.x) || 0), y: Math.round(Number(dati.y) || 0), sopra, dati };
}

// dati: { id, titolo, x, y, sopra, misura, tema }, i punti in px della finestra.
function mostra(parent, dati) {
  const tabs = parent && parent._filoTabs;
  if (!tabs || !dati) return false;
  const id = testo(dati.id);
  const tab = tabs.tabs.find((t) => t.id === id);
  // Il gettone di una scheda chiusa (#2085): titolo e sito, e l'ultima foto se la finestra l'ha ancora.
  const chiusa = !tab && dati.chiusa && typeof dati.chiusa === 'object' ? dati.chiusa : null;
  if (!tab && !chiusa) { nascondi(parent); return false; }
  const s = finestra(parent);
  if (!s) return false;
  if (chiusa) return mostraChiusa(parent, s, id, dati, chiusa);
  if (s.misura && s.misura.id !== id) contaUscita(parent, s, 'via');
  // Il numero non riparte mai: una misura in ritardo non deve combaciare con una carta nuova.
  const n = ++s.giri;
  s.voluta = { n, id, ...posto(dati) };
  // Col menu del tasto destro aperto la carta aspetta che si chiuda: gli finirebbe sotto, mezza coperta.
  if (menuAperto(parent)) {
    contaUscita(parent, s, 'via');
    if (s.win.isVisible()) { invia(s, 'anteprima:nascondi', {}); s.win.hide(); }
    dopoIlMenu(parent, s);
    return true;
  }
  const davanti = id === tabs.activeId;
  // Della scheda davanti non serve la foto: la sua carta non si conta.
  if (!davanti && !s.misura) s.misura = { id, t0: Date.now(), stato: statoFoto(tabs, tab) };
  invia(s, 'anteprima:mostra', {
    n,
    id,
    titolo: testo(dati.titolo) || testo(tab.title) || testo(tab.url),
    indirizzo: indirizzoDi(tab.url),
    // Della scheda davanti la pagina si vede già: la carta dice solo cos'è.
    immagine: !davanti && !!tabs.anteprime.get(id),
    larghezza: larghezzaDi(dati.misura),
    margine: MARGINE,
    tema: temaPulito(dati.tema),
    scuro: nativeTheme.shouldUseDarkColors,
  });
  return true;
}

function mostraChiusa(parent, s, id, dati, chiusa) {
  if (s.misura) contaUscita(parent, s, 'via');
  const n = ++s.giri;
  s.voluta = { n, id: `chiusa:${id}`, ...posto(dati) };
  const foto = id ? parent._filoTabs.anteprime.chiusa(id) : null;
  if (foto) invia(s, 'anteprima:immagine', { id: s.voluta.id, src: foto.src, w: foto.w, h: foto.h });
  invia(s, 'anteprima:mostra', {
    n,
    id: s.voluta.id,
    titolo: testo(chiusa.titolo) || testo(chiusa.url),
    indirizzo: indirizzoDi(chiusa.url),
    immagine: !!foto,
    larghezza: larghezzaDi(dati.misura),
    margine: MARGINE,
    tema: temaPulito(dati.tema),
    scuro: nativeTheme.shouldUseDarkColors,
  });
  return true;
}

function dopoIlMenu(parent, s) {
  if (s.aspettaMenu) return;
  s.aspettaMenu = true;
  quandoChiuso(parent, () => {
    s.aspettaMenu = false;
    if (s.voluta && s.voluta.dati && !parent.isDestroyed()) mostra(parent, s.voluta.dati);
  });
}

function nascondi(parent, { clic = false } = {}) {
  const s = parent ? stati.get(parent) : null;
  contaUscita(parent, s, clic ? 'clic_sulla_scheda' : 'via');
  if (!s || !s.voluta) return;
  s.voluta = null;
  // La carta si svuota prima di sparire: chi la rivede dopo non trova per un istante la scheda di prima.
  invia(s, 'anteprima:nascondi', {});
}

// Un suggerimento cade dove sta la carta: se lei sta sparendo (si svuota prima, qualche fotogramma) lui aspetta,
// e non compare mai sopra di lei (#589.16). Col tetto: una carta che non risponde non lo tiene fermo.
function quandoSparita(parent, fn) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  const win = s && s.win;
  if (!win || win.isDestroyed() || !win.isVisible() || s.voluta) { fn(); return; }
  let fatto = false;
  const via = () => {
    if (fatto) return;
    fatto = true;
    clearTimeout(tetto);
    if (!win.isDestroyed()) win.removeListener('hide', via);
    fn();
  };
  const tetto = setTimeout(via, 300);
  win.once('hide', via);
}

function indirizzoDi(url) {
  const u = testo(url);
  if (!/^https?:\/\//i.test(u)) return '';
  try { return new URL(u).hostname.replace(/^www\./i, ''); } catch (_) { return ''; }
}

module.exports = { precarica, prepara, preparaPrima, dimentica, svuota, mostra, nascondi, quandoSparita, portaCopia, posaCopia };

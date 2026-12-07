// Le richieste della pagina per una finestra che tiene, quando non caricano una pagina nuova (un collegamento a
// un'ancora, window.open senza indirizzo, il pulsante che l'ha aperta premuto di nuovo, il focus chiesto alla finestra),
// arrivano al main, che la porta davanti se c'è il clic (#737.8, tabs.js richiamataDallaPagina). Segnala soltanto.
'use strict';

const { SORGENTE: SEMBRA_NATIVA, firmato } = require('./sembraNativa.js');

const CANALE = 'filo:finestra-davanti';
const PER_NOME = 'filo:finestra-per-nome';
const APRE = 'filo:finestra-apre';
const APERTA = 'filo:finestra-aperta';
// I nomi che non indicano una finestra già aperta.
const SPECIALE = /^(?:_blank|_self|_parent|_top|_unfencedtop)?$/i;
// Gli eventi dell'utente dentro cui una richiesta della pagina è sua (#737.13).
const GESTI = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'keypress', 'keyup', 'touchend'];
const AZIONABILE = 'a[href],area[href],button,input,select,summary,label,[role=button],[role=link],[role=menuitem],[onclick],[tabindex="0"]';
// Il pulsante premuto di nuovo chiede la finestra solo se intanto la pagina non ne apre un'altra; l'attesa lascia
// chiudere quella che la pagina chiude con lo stesso clic, invece di portarla davanti mentre se ne va.
const RIPETUTO_MS = 200;

// `focus` è un postMessage nativo legato, senza passi della pagina in mezzo: così l'origine del messaggio è chi l'ha
// chiamato, la stessa che Chromium guarda per concedere il primo piano, e una finestra non lo chiede a nome di chi l'ha
// aperta (#737.14). Prova: tests/finestra-della-pagina.spec.mjs.
function sorgente(principale, gettone) {
  return `(function(){'use strict';
  ${SEMBRA_NATIVA}
  var w = window, d = EventTarget.prototype.dispatchEvent, CE = CustomEvent, E = Event, SP = ${SPECIALE.toString()}, U = URL, doc = document, J = JSON;
  var oOpen = w.open, oFocus = w.focus, oPost = w.postMessage, lega = Function.prototype.bind;
  if (typeof oOpen === 'function') {
    var open = maschera(function open(u, n) {
      try { d.call(w, new E(${JSON.stringify(APRE)})); } catch (e) {}
      var r = oOpen.apply(this == null ? w : this, arguments);
      try {
        var nome = n == null || SP.test(String(n).trim()) ? '' : String(n);
        if (r && nome) d.call(w, new CE(${JSON.stringify(PER_NOME)}, { detail: nome }));
        var dove = '';
        try { if (u != null && String(u) !== '') dove = new U(String(u), doc.baseURI).href; } catch (e) {}
        if (r) d.call(w, new CE(${JSON.stringify(APERTA)}, { detail: J.stringify({ nome: nome, url: dove }) }));
      } catch (e) {}
      return r;
    }, oOpen, 'open');
    Object.defineProperty(w, 'open', { value: open, writable: true, configurable: true, enumerable: true });
  }
  if (${principale ? 'true' : 'false'} && typeof oFocus === 'function' && typeof oPost === 'function') {
    try {
      var focus = lega.call(oPost, w, ${JSON.stringify(gettone)}, '*');
      Object.defineProperty(focus, 'name', { value: 'focus', configurable: true });
      mascherate.set(focus, 'function focus() { [native code] }');
      Object.defineProperty(w, 'focus', { value: focus, writable: true, configurable: true, enumerable: true });
    } catch (e) {}
  }
  mascheraToString();
})()`;
}

const leggi = (e) => {
  if (!e || typeof e.detail !== 'string') return null;
  try {
    const r = JSON.parse(e.detail);
    return r && typeof r === 'object' ? { nome: String(r.nome || '').slice(0, 1024), url: String(r.url || '').slice(0, 8192) } : null;
  } catch (_) { return null; }
};

const vero = (n) => { try { return n.matches(AZIONABILE); } catch (_) { return false; } };

// Il pulsante che il clic ha premuto: quello vero, o senza un vero pulsante il riquadro che si vede attorno alla
// scritta (sfondo, bordo, ombra, la manina), così il bordo e la scritta sono lo stesso pulsante (#737.14).
function pulsanteDi(percorso) {
  const el = percorso.filter((n) => n && n.nodeType === 1);
  const pulsante = el.find(vero);
  if (pulsante) return pulsante;
  const tutta = (window.innerWidth || 0) * (window.innerHeight || 0);
  for (const n of el) {
    if (n === document.body || n === document.documentElement) break;
    try {
      const r = n.getBoundingClientRect();
      if (r.width * r.height * 4 > tutta) break;
      const s = getComputedStyle(n);
      if (riquadro(s)) return n;
      if (s.cursor === 'pointer' && (!n.parentElement || getComputedStyle(n.parentElement).cursor !== 'pointer')) return n;
    } catch (_) { break; }
  }
  return el[0] || null;
}

function riquadro(s) {
  if (!/^(?:transparent|rgba\([^)]*,\s*0\))$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none') return true;
  return ['Top', 'Right', 'Bottom', 'Left'].some((l) => parseFloat(s[`border${l}Width`]) > 0 && s[`border${l}Style`] !== 'none');
}

// Il riquadro attorno conta come pulsante solo se lo è lui stesso e la sua scritta sta tutta nei pezzi col loro sfondo:
// la pagina, il carrello o il riepilogo con altro testo che contengono «paga» non sono «paga» (#737.15, giro 1).
function ospita(fuori, dentro) {
  if (!fuori || fuori === document.body || fuori === document.documentElement) return false;
  const r = fuori.getBoundingClientRect();
  if (r.width * r.height * 4 > (window.innerWidth || 0) * (window.innerHeight || 0)) return false;
  const s = getComputedStyle(fuori);
  if (!vero(fuori) && !riquadro(s) && s.cursor !== 'pointer') return false;
  const testi = document.createTreeWalker(fuori, NodeFilter.SHOW_TEXT);
  for (let t = testi.nextNode(); t; t = testi.nextNode()) {
    if (!t.nodeValue.trim() || (dentro && dentro.contains(t))) continue;
    let n = t.parentElement;
    while (n && n !== fuori && !riquadro(getComputedStyle(n))) n = n.parentElement;
    if (!n || n === fuori) return false;
  }
  return true;
}

// Un pezzo con un suo sfondo dentro il pulsante (un'etichetta, un prezzo) e il riquadro attorno sono lo stesso
// pulsante, se fra i due non c'è un altro pulsante vero (#737.15).
function stessoRiquadro(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const fuori = a.contains(b) ? a : b.contains(a) ? b : null;
  if (!fuori) return false;
  const dentro = fuori === a ? b : a;
  for (let n = dentro; n && n !== fuori; n = n.parentElement) if (vero(n)) return false;
  try { return ospita(fuori, dentro); } catch (_) { return false; }
}

// Com'è e dov'è il pulsante: un sito che lo ridisegna dopo il clic ne mette uno uguale nello stesso punto.
function firma(el) {
  const r = el.getBoundingClientRect();
  return {
    tag: el.localName,
    vero: vero(el),
    ospita: (() => { try { return ospita(el, null); } catch (_) { return false; } })(),
    testo: String(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height,
  };
}

const contiene = (f, p) => p.x >= f.x - 1 && p.y >= f.y - 1 && p.x + p.w <= f.x + f.w + 1 && p.y + p.h <= f.y + f.h + 1;

function stessoPulsante(a, b) {
  if (!a || !b) return false;
  if (a.tag === b.tag && a.testo === b.testo) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return cx >= a.x && cx <= a.x + a.w && cy >= a.y && cy <= a.y + a.h;
  }
  // Ridisegnato, il pezzo dentro e il riquadro attorno restano lo stesso pulsante, come in stessoRiquadro.
  if (a.vero || b.vero) return false;
  const [fuori, dentro] = contiene(a, b) ? [a, b] : contiene(b, a) ? [b, a] : [null, null];
  return Boolean(fuori && fuori.ospita && dentro.testo && fuori.testo.includes(dentro.testo));
}

function installa({ ipcRenderer, webFrame, sottoriquadro }) {
  const chiedi = (richiesta) => { try { ipcRenderer.send(CANALE, richiesta); } catch (_) {} };
  // Una richiesta della pagina è sua se arriva mentre un evento vero dell'utente sta ancora viaggiando nel suo frame:
  // un evento finito ha la fase a zero, e né la pagina né un'altra finestra possono fingerne uno.
  const veri = [];
  const inViaggio = () => veri.find((v) => v.ev.eventPhase !== 0) || null;
  // Una finestra aperta poco dopo il clic (il negozio prima registra l'ordine) è sua finché il frame ha l'attivazione
  // del clic, come per il blocco delle finestre di Chromium; l'apertura la consuma, quindi si guarda prima.
  let attivoAllApertura = false;
  const ultimoClic = () => {
    for (let i = veri.length - 1; i >= 0; i--) if (veri[i].ev.type === 'click') return veri[i];
    return veri[veri.length - 1] || null;
  };
  // Le finestre aperte dal clic, col pulsante che le ha aperte.
  const aperte = [];
  let ripetuto = null;
  const percorsoDi = (e) => (typeof e.composedPath === 'function' ? e.composedPath() : [e.target]);
  const suGesto = (e) => {
    if (!e.isTrusted) return;
    const percorso = percorsoDi(e);
    veri.push({ ev: e, percorso });
    if (veri.length > 12) veri.shift();
    if (e.type !== 'click' || !aperte.length) return;
    const el = pulsanteDi(percorso);
    if (!el) return;
    let a = aperte.find((x) => stessoRiquadro(x.el.deref(), el));
    if (!a) {
      let qui = null;
      try { qui = firma(el); } catch (_) {}
      a = aperte.find((x) => { const p = x.el.deref(); return !(p && p.isConnected) && stessoPulsante(x.firma, qui); });
      if (!a) return;
      a.el = new WeakRef(el);
      a.firma = qui;
    }
    const questo = { annullato: false };
    ripetuto = questo;
    setTimeout(() => {
      if (ripetuto === questo) ripetuto = null;
      if (!questo.annullato) chiedi({ ripetuto: true, nome: a.nome, url: a.url });
    }, RIPETUTO_MS);
  };
  const annulla = () => { if (ripetuto) ripetuto.annullato = true; };
  const perNome = (e) => {
    annulla();
    if (e && typeof e.detail === 'string') chiedi(e.detail);
  };
  const suApre = () => {
    try { attivoAllApertura = Boolean(navigator.userActivation && navigator.userActivation.isActive); } catch (_) { attivoAllApertura = false; }
  };
  const suAperta = (e) => {
    annulla();
    const r = leggi(e);
    const g = inViaggio() || (attivoAllApertura ? ultimoClic() : null);
    attivoAllApertura = false;
    const el = g && pulsanteDi(g.percorso);
    if (!r || !el) return;
    let f = null;
    try { f = firma(el); } catch (_) {}
    const i = aperte.findIndex((x) => stessoRiquadro(x.el.deref(), el));
    if (i >= 0) aperte.splice(i, 1);
    aperte.push({ el: new WeakRef(el), firma: f, nome: r.nome, url: r.url });
    if (aperte.length > 16) aperte.shift();
  };
  // Il primo piano chiesto a questa finestra: il messaggio di `focus` dice chi l'ha chiamato. Lo chiede la pagina che
  // l'ha aperta solo se è lei; quello che la finestra chiede per sé resta il focus di sempre.
  const gettone = `filo-focus-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  const focusNativo = window.focus;
  const suMessaggio = (e) => {
    if (!e.isTrusted || e.data !== gettone) return;
    e.stopImmediatePropagation();
    let daChiLaTiene = false;
    try { daChiLaTiene = Boolean(window.opener) && e.source === window.opener; } catch (_) {}
    if (daChiLaTiene) chiedi({ focus: true, origine: String(e.origin || '').slice(0, 2048) });
    try { focusNativo.call(window); } catch (_) {}
  };
  // Il clic normale su un collegamento che punta a una finestra con nome; Ctrl, Maiuscolo e la rotella aprono altrove.
  const suClic = (e) => {
    if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const a = percorso.find((n) => n && (n.localName === 'a' || n.localName === 'area') && n.hasAttribute && n.hasAttribute('href'));
    if (!a) return;
    let nome = a.getAttribute('target');
    if (nome == null) {
      const base = a.ownerDocument && a.ownerDocument.querySelector('base[target]');
      nome = base ? base.getAttribute('target') : '';
    }
    if (SPECIALE.test(String(nome || '').trim())) return;
    setTimeout(() => { if (!e.defaultPrevented) chiedi(nome); }, 0);
  };
  const ascolta = () => {
    for (const tipo of GESTI) window.addEventListener(tipo, suGesto, true);
    window.addEventListener('click', suClic, true);
    window.addEventListener(PER_NOME, perNome, true);
    window.addEventListener(APRE, suApre, true);
    window.addEventListener(APERTA, suAperta, true);
    if (!sottoriquadro) window.addEventListener('message', suMessaggio, true);
  };
  ascolta();
  // La riscrittura da capo (document.open) toglie gli ascolti.
  try { new MutationObserver(ascolta).observe(document, { childList: true }); } catch (_) {}
  try { webFrame.executeJavaScript(firmato(sorgente(!sottoriquadro, gettone)), false).catch(() => {}); } catch (_) {}
}

module.exports = { installa, CANALE };

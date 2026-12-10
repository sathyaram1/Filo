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
  for (const n of el) {
    if (n === document.body || n === document.documentElement) break;
    try {
      if (troppoGrande(n)) break;
      if (sembraPulsante(n, getComputedStyle(n))) return n;
    } catch (_) { break; }
  }
  return el[0] || null;
}

// Un riquadro grande più di un quarto della finestra è la pagina o una sua sezione, non un pulsante.
const troppoGrande = (n) => { const r = n.getBoundingClientRect(); return r.width * r.height * 4 > (window.innerWidth || 0) * (window.innerHeight || 0); };
const puntatoreProprio = (n, s) => s.cursor === 'pointer' && (!n.parentElement || getComputedStyle(n.parentElement).cursor !== 'pointer');
const sembraPulsante = (n, s) => riquadro(s) || puntatoreProprio(n, s);

function riquadro(s) {
  if (!/^(?:transparent|rgba\([^)]*,\s*0\))$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none') return true;
  return ['Top', 'Right', 'Bottom', 'Left'].some((l) => parseFloat(s[`border${l}Width`]) > 0 && s[`border${l}Style`] !== 'none');
}

// Un pezzo del pulsante (l'etichetta, il prezzo) sta in riga dentro di lui e non ha una sua manina; un riquadro a
// blocco o con la sua manina è un pulsante intero, e chi lo contiene è solo un contenitore (#737.15, giro 2).
function parte(n) {
  const s = getComputedStyle(n);
  return !vero(n) && s.display.startsWith('inline') && !puntatoreProprio(n, s);
}

// Un altro pulsante: uno vero, o un pezzo con la sua manina (la «i» delle commissioni dentro «paga»).
const altroPulsante = (n) => vero(n) || puntatoreProprio(n, getComputedStyle(n));

// Dal punto premuto fino a `fino` non c'è un altro pulsante, salvo `primo` e chi lo contiene, che sono «paga» stesso:
// una regola sola per l'elemento che ascolta il clic e per il ripiego dalla forma (#737.17).
function senzaAltriFino(percorso, fino, primo) {
  const i = percorso.indexOf(fino);
  if (i < 0) return false;
  for (let k = 0; k < i; k++) {
    const n = percorso[k];
    if (!n || n.nodeType !== 1 || (primo && n.contains(primo))) continue;
    if (altroPulsante(n)) return false;
  }
  return true;
}

// Il ripiego per i siti che ascoltano il clic sull'intera pagina o in un contenitore. Premuto la prima volta `prima`:
// dentro di lui è lo stesso pulsante; attorno lo è solo il riquadro più vicino a un suo pezzo, mai la pagina, la barra
// o il carrello che lo contengono.
function stessoRiquadro(prima, percorso) {
  const ora = pulsanteDi(percorso);
  if (!prima || !ora) return false;
  try {
    if (prima === ora || prima.contains(ora)) return senzaAltriFino(percorso, prima, prima);
    return ora.contains(prima) && attorno(ora, prima);
  } catch (_) { return false; }
}

function attorno(fuori, dentro) {
  if (fuori === document.body || fuori === document.documentElement || troppoGrande(fuori)) return false;
  let n = dentro.parentElement;
  while (n && n !== fuori && !vero(n) && !sembraPulsante(n, getComputedStyle(n))) n = n.parentElement;
  if (n !== fuori) return false;
  const s = getComputedStyle(fuori);
  return (vero(fuori) || sembraPulsante(fuori, s)) && (parte(dentro) || (!vero(dentro) && puntatoreProprio(fuori, s)));
}

// Com'è e dov'è un elemento: un sito che lo ridisegna dopo il clic ne mette uno uguale nello stesso punto.
function firma(el) {
  const r = el.getBoundingClientRect();
  return {
    tag: el.localName,
    testo: String(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height,
  };
}

const segna = (el) => { let f = null; try { f = firma(el); } catch (_) {} return { el: new WeakRef(el), firma: f }; };
const centroIn = (a, b) => { const cx = a.x + a.w / 2; const cy = a.y + a.h / 2; return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h; };

// L'elemento segnato, o quello uguale che il sito ha ridisegnato al suo posto: così la regola del secondo clic è una
// sola per il pulsante rimasto e per quello ridisegnato (#737.16).
function ritrova(rif) {
  if (!rif) return null;
  const n = rif.el.deref();
  if (n && n.isConnected) return n;
  const f = rif.firma;
  if (!f) return null;
  let sotto = [];
  try { sotto = document.elementsFromPoint(f.x + f.w / 2 - window.scrollX, f.y + f.h / 2 - window.scrollY); } catch (_) {}
  for (const m of sotto) {
    try {
      const g = firma(m);
      if (g.tag !== f.tag || g.testo !== f.testo || !centroIn(g, f) || !centroIn(f, g)) continue;
      rif.el = new WeakRef(m);
      rif.firma = g;
      return m;
    } catch (_) {}
  }
  return null;
}

// L'elemento a cui il sito ha legato il clic che ha aperto la finestra dice dov'è il pulsante meglio della sua forma;
// non la pagina né un contenitore grande, dove il sito ascolta tutti i clic (#737.16).
function nonLaPagina(n) {
  if (!n || n.nodeType !== 1 || n === document.body || n === document.documentElement) return null;
  try { return troppoGrande(n) ? null : n; } catch (_) { return null; }
}
const legatoDi = (ev) => nonLaPagina(ev && ev.eventPhase !== 0 ? ev.currentTarget : null);

// Chi ascolta il clic, chiesto durante il clic così vale anche per la finestra aperta un attimo dopo: il più esterno sul
// cammino, salvo la pagina e i contenitori grandi, perché un pezzo di «paga» che ascolta per sé (un'animazione) non è
// «paga». Una regola sola per la finestra aperta subito e per quella aperta dopo (#737.17).
function ascoltatoDa(percorso, ascoltaIlClic) {
  let trovato = null;
  for (const n of percorso) {
    if (!n || n.nodeType !== 1) continue;
    if (n === document.body || n === document.documentElement) break;
    try { if (troppoGrande(n)) break; } catch (_) { break; }
    if (ascoltaIlClic(n)) trovato = n;
  }
  return trovato;
}

// Dentro chi ascolta, «paga» è il primo riquadro scendendo verso il punto premuto che oltre a lui contiene solo pezzi
// sulla sua riga (la scritta, il prezzo, il lucchetto): il riepilogo col totale su un'altra riga smista i clic e basta.
// Un pulsante vero premuto lì dentro dice da sé dove finisce (#737.17).
function comePulsante(legato, primo) {
  if (!legato || !primo || legato === primo || !legato.contains(primo)) return legato;
  if (vero(primo)) return null;
  const catena = [];
  for (let n = primo; n && n !== legato; n = n.parentElement) catena.push(n);
  catena.push(legato);
  for (let k = catena.length - 1; k > 0; k--) if (soloInRiga(catena[k], primo)) return catena[k];
  return primo;
}

const rettangolo = (c) => {
  if (c.nodeType === 1) return c.getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(c);
  return r.getBoundingClientRect();
};

// Accanto a `dentro`, fino a `fuori`, solo pezzi vicini sulla sua stessa riga e nessun altro pulsante o riquadro.
function soloInRiga(fuori, dentro) {
  const r = dentro.getBoundingClientRect();
  for (let n = dentro; n !== fuori; n = n.parentNode) {
    const p = n.parentNode;
    if (!p) return false;
    for (const c of p.childNodes) {
      if (c === n || (c.nodeType === 3 && !c.data.trim()) || (c.nodeType !== 1 && c.nodeType !== 3)) continue;
      const q = rettangolo(c);
      if (q.width <= 0 || q.height <= 0) continue;
      if (c.nodeType === 1 && (altroPulsante(c) || riquadro(getComputedStyle(c)))) return false;
      const distanza = Math.max(q.left - r.right, r.left - q.right, 0);
      if (q.top >= r.bottom || q.bottom <= r.top || distanza > r.height) return false;
    }
  }
  return true;
}

// Il secondo clic è il pulsante che ha aperto la finestra `a` se cade dentro l'elemento che fa da pulsante, salvo un
// altro pulsante in mezzo; senza, decide la forma.
function ripremuto(a, percorso) {
  const legato = ritrova(a.legato);
  const primo = ritrova(a.pulsante);
  return legato ? senzaAltriFino(percorso, legato, primo) : stessoRiquadro(primo, percorso);
}

function installa({ ipcRenderer, webFrame, sottoriquadro, ascoltaIlClic = null }) {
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
    const v = { ev: e, percorso };
    // Per la finestra aperta un attimo dopo: il pulsante e chi ascolta si fotografano adesso, prima che il sito ridisegni.
    if (e.type === 'click') {
      try {
        v.pulsante = pulsanteDi(percorso);
        if (ascoltaIlClic) v.legato = comePulsante(ascoltatoDa(percorso, ascoltaIlClic), v.pulsante);
      } catch (_) {}
    }
    veri.push(v);
    if (veri.length > 12) veri.shift();
    if (e.type !== 'click' || !aperte.length) return;
    const a = aperte.find((x) => ripremuto(x, percorso));
    if (!a) return;
    const questo = { annullato: false, arrivato: true };
    // Un pezzo di «paga» che tiene il clic per sé (la «i» delle commissioni) non lo lascia arrivare a «paga» (#737.17).
    const legato = ritrova(a.legato);
    const arriva = () => { questo.arrivato = true; };
    if (legato && percorso[0] !== legato) {
      questo.arrivato = false;
      try { legato.addEventListener('click', arriva, { once: true }); } catch (_) { questo.arrivato = true; }
    }
    ripetuto = questo;
    setTimeout(() => {
      try { if (legato) legato.removeEventListener('click', arriva); } catch (_) {}
      if (ripetuto === questo) ripetuto = null;
      if (!questo.annullato && questo.arrivato) chiedi({ ripetuto: true, nome: a.nome, url: a.url });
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
    const inCorso = inViaggio();
    const g = inCorso || (attivoAllApertura ? ultimoClic() : null);
    attivoAllApertura = false;
    const el = g && (inCorso || !g.pulsante ? pulsanteDi(g.percorso) : g.pulsante);
    if (!r || !el) return;
    // Il clic fotografato vale per la finestra aperta subito e per quella aperta dopo; gli altri gesti hanno solo chi li sta ricevendo.
    const legato = 'legato' in g ? g.legato : inCorso ? comePulsante(legatoDi(g.ev), el) : null;
    const i = aperte.findIndex((x) => ripremuto(x, g.percorso));
    if (i >= 0) aperte.splice(i, 1);
    aperte.push({ pulsante: segna(el), legato: legato && segna(legato), nome: r.nome, url: r.url });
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

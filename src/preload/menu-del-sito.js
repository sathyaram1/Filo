// Il menu che un sito si disegna da sé (#975): una sonda nel mondo della pagina sa chi ascolta il tasto destro, senza
// che la pagina riceva l'evento; da qui si chiede, si rigioca il clic alla pagina e si guarda se un menu compare.
// La chiamano il ponte del tasto destro (page-preload.js) e content.js. Regole: patterns/menu-contestuale-se-filo-sostituisce-il-menu-nativo.md.
'use strict';

const { SORGENTE: SEMBRA_NATIVA, firmato } = require('./sembraNativa.js');

// Un menu nasce dove si è cliccato (spigolo sul cursore, o rovesciato contro il bordo): dentro questa distanza è suo.
const VICINO_PX = 32;
// Un menu caricato al primo uso (Docs) arriva tardi; oltre, la pagina il tasto l'ha solo annullato.
const ATTESA_MS = 1000;
const DISCENDENTI = 60;

// Il codice che gira nel mondo della pagina, prima dei suoi script. Segna chi si iscrive a `contextmenu` e a `click` (una
// sostituta di addEventListener che a chi la ispeziona sembra nativa, come nella guardia anti-fingerprint) e risponde
// a eventi dal nome segreto: «sul cammino di questo nodo qualcuno ascolta?» (preventDefault = sì), «in questo
// punto chi ascoltava non ha mostrato niente» (lì, e sugli elementi dello stesso tipo, non conta più; altrove sì) e
// «questo nodo ascolta il clic?».
// React iscrive la sua radice a tutti gli eventi: conta solo se un elemento sul cammino ha davvero un onContextMenu.
// Lo stesso ascoltatore messo su finestra o documento per tanti eventi (registratori di sessione, gli strumenti dei test,
// jQuery, zone.js) conta solo se sul tasto destro annulla il menu del browser (#975.1): lo dicono il suo testo, il metodo
// a cui passa il tasto destro (#1707.1) o i registri della libreria, mai il numero di eventi.
function sorgenteSonda(nome) {
  const n = JSON.stringify(String(nome));
  return `(function(){
  'use strict';
  var CHIEDI = ${n} + ':c', FALLITO = ${n} + ':f', CLIC = ${n} + ':l';
  var EP = typeof EventTarget === 'function' && EventTarget.prototype;
  if (!EP || typeof EP.addEventListener !== 'function') return;
  var oAdd = EP.addEventListener, oRem = EP.removeEventListener, oLega = Function.prototype.bind;
  var aTesto = Function.prototype.toString, nomiDi = Object.getOwnPropertyNames;
  var descrittore = Object.getOwnPropertyDescriptor, protoDi = Object.getPrototypeOf, chiama = Reflect.apply;
  // Ogni funzione della sonda è presa qui, prima della pagina: una sua versione riscritta vedrebbe chiamate che un
  // browser non fa, e riconoscerebbe Filo (#1439). Niente call, apply, metodi delle raccolte o espressioni regolari.
  var OP = Object.prototype, FPr = Function.prototype, proprio = OP.hasOwnProperty, chiaviDi = Object.keys;
  var MP = Map.prototype, mGet = MP.get, mSet = MP.set, mHas = MP.has, mDel = MP['delete'], mFor = MP.forEach;
  var mSize = descrittore(MP, 'size').get;
  var WP = WeakMap.prototype, wGet = WP.get, wSet = WP.set, wDel = WP['delete'];
  var SP = Set.prototype, sAdd = SP.add, sHas = SP.has, sSize = descrittore(SP, 'size').get;
  var WSP = WeakSet.prototype, wsAdd = WSP.add, wsHas = WSP.has;
  var EvP = Event.prototype, fermaTutto = EvP.stopImmediatePropagation, annullaEv = EvP.preventDefault, camminoDi = EvP.composedPath;
  var dAb = typeof AbortSignal === 'function' && descrittore(AbortSignal.prototype, 'aborted'), abortito = dAb && dAb.get;
  var STR = String.prototype, sIndice = STR.indexOf, sTaglia = STR.slice, esegui = RegExp.prototype.exec, ordina = Array.prototype.sort;
  function getter(P, n) { var d = P && descrittore(P, n); return d && d.get; }
  var NP = typeof Node === 'function' && Node.prototype, ElP = typeof Element === 'function' && Element.prototype;
  var tipoNodo = getter(NP, 'nodeType'), nomeLocale = getter(ElP, 'localName'), genitoreDi = getter(NP, 'parentNode');
  var classiDi = getter(ElP, 'className'), spazioDi = getter(ElP, 'namespaceURI');
  var ospiteDi = getter(typeof ShadowRoot === 'function' && ShadowRoot.prototype, 'host');
  var corpoDi = getter(typeof Document === 'function' && Document.prototype, 'body');
  var radiceDi = getter(typeof Document === 'function' && Document.prototype, 'documentElement');
  var MO = typeof MutationObserver === 'function' ? MutationObserver : null, moOsserva = MO && MO.prototype.observe;
  function prova(re, s) { re.lastIndex = 0; return chiama(esegui, re, [s]) !== null; }
  function trova(re, s) { return chiama(esegui, re, [s]); }
  function quanti(m) { return chiama(mSize, m, []); }
  // Il getter nativo; senza DOM (le prove unitarie) la proprietà.
  function leggi(g, x, nome) { return g ? chiama(g, x, []) : x[nome]; }
  function nodoTipo(x) { try { return leggi(tipoNodo, x, 'nodeType') | 0; } catch (e) { return 0; } }
  var ascolti = new WeakMap();
  // Chi ascolta il clic: dice dov'è il pulsante che apre una finestra anche un attimo dopo il clic (finestra-per-nome.js).
  var clic = new WeakMap();
  function registro(tipo) { return tipo === 'contextmenu' ? ascolti : tipo === 'click' ? clic : null; }
  var legati = new WeakMap();
  var falliti = new WeakMap();
  var tipiDi = new WeakMap();
  var TIPI_GENERICO = 8;
  var DOC = typeof document !== 'undefined' ? document : null;
  ${SEMBRA_NATIVA}
  // Le opzioni della pagina si leggono una volta sola, nell'ordine del browser (capture, once, passive, signal), e al
  // nativo va la copia: due letture le vedrebbe un getter della pagina. Un valore assente resta assente (passive).
  function opzioni(o, tutte) {
    var c = { __proto__: null }, v;
    v = o.capture; if (v !== undefined) c.capture = !!v;
    if (!tutte) return c;
    v = o.once; if (v !== undefined) c.once = !!v;
    v = o.passive; if (v !== undefined) c.passive = !!v;
    v = o.signal; if (v !== undefined) c.signal = v;
    return c;
  }
  function conOpzioni(a, tutte) {
    var o = a[2];
    if (a.length < 3 || o === null || (typeof o !== 'object' && typeof o !== 'function')) return a;
    return { __proto__: null, length: 3, 0: a[0], 1: a[1], 2: opzioni(o, tutte) };
  }
  function fase(o) { return (o === true || (o && typeof o === 'object' && o.capture)) ? 2 : 1; }
  function togli(t, f, o, tipo) {
    var r = registro(tipo), m = r && chiama(wGet, r, [t]);
    if (!m || !chiama(mHas, m, [f])) return;
    var b = chiama(mGet, m, [f]) & ~fase(o);
    if (b) chiama(mSet, m, [f, b]); else chiama(mDel, m, [f]);
  }
  function contaTipo(t, tipo, f) {
    if ((t !== window && t !== DOC) || !f || (typeof f !== 'function' && typeof f !== 'object') || typeof tipo !== 'string') return;
    var v = chiama(wGet, tipiDi, [f]);
    if (v === undefined) chiama(wSet, tipiDi, [f, tipo]);
    else if (typeof v === 'string') {
      if (v !== tipo) { var s = new Set(); chiama(sAdd, s, [v]); chiama(sAdd, s, [tipo]); chiama(wSet, tipiDi, [f, s]); }
    } else chiama(sAdd, v, [tipo]);
  }
  function generico(f) {
    var v = chiama(wGet, tipiDi, [f]);
    return !!v && typeof v !== 'string' && chiama(sSize, v, []) >= TIPI_GENERICO;
  }
  // Il testo vero del gestore, anche se la pagina ha riscritto toString.
  function testoDi(f) {
    try {
      var g = typeof f === 'function' ? f : (f && typeof f.handleEvent === 'function' ? f.handleEvent : null);
      return g ? '' + chiama(aTesto, g, []) : '';
    } catch (e) { return ''; }
  }
  // jQuery e zone.js (Angular) iscrivono un gestore solo per ogni tipo e tengono a parte quelli del sito, per tipo.
  function libreriaSulTastoDestro(t, f) {
    try {
      var z = t.__zone_symbol__contextmenufalse || t.__zone_symbol__contextmenutrue;
      if (z && z.length) return true;
      var ns = nomiDi(t);
      for (var i = 0; i < ns.length; i++) {
        if (chiama(sIndice, ns[i], ['jQuery']) !== 0) continue;
        var d = t[ns[i]];
        if (typeof d === 'number') { var jq = window.jQuery; d = jq && jq.cache ? jq.cache[d] : null; }
        if (d && typeof d === 'object' && d.handle === f && d.events && d.events.contextmenu && d.events.contextmenu.length) return true;
      }
    } catch (e) {}
    return false;
  }
  var ANNULLA = /preventDefault|returnValue|return\\s*(?:false|!1)\\b/;
  // Chi smista per tipo passa il tasto destro a un metodo dell'oggetto che ascolta (handleEvent) o a cui è legato (bind):
  // conta il metodo col tasto destro nel nome, se annulla il menu del browser.
  function metodoSulTastoDestro(o) {
    var visti = 0;
    for (var p = o, giri = 0; p && p !== OP && p !== FPr && giri < 8; p = protoDi(p), giri++) {
      var ns = nomiDi(p);
      for (var i = 0; i < ns.length && visti < 400; i++, visti++) {
        if (!prova(TASTO_DESTRO, ns[i])) continue;
        var d = descrittore(p, ns[i]);
        if (d && chiama(proprio, d, ['value']) && typeof d.value === 'function' && prova(ANNULLA, testoDi(d.value))) return true;
      }
    }
    return false;
  }
  var TASTO_DESTRO = /context_?menu|right_?click/i, PAROLA_CHIAVE = /^(?:if|for|while|switch|return|function|typeof|new|catch)$/;
  var FINE_RAMO = /\\bcase\\b|\\bbreak\\b|\\bdefault\\s*:/;
  // Il ramo del tasto destro in uno smistamento (switch, if sul tipo): chi chiama lì, metodo dell'oggetto o funzione
  // globale, annulla il menu del browser? Le chiamate fuori da quel ramo non contano: una chiusura sui tasti annulla anche lei.
  // Due passi di chiamate: il metodo del tasto destro di solito ne chiama un altro che disegna il menu.
  function chiamataCheAnnulla(s, su) {
    var re = /contextmenu['"]/gi, m, visti = new Set();
    function chiamati(testo, prof) {
      var c = /(?:\\bthis\\.|[^\\w$.]|^)([A-Za-z_$][\\w$]*)\\s*\\(/g, k;
      while ((k = trova(c, testo))) {
        var nome = k[1], g = null;
        if (prova(PAROLA_CHIAVE, nome)) continue;
        try {
          if (chiama(sIndice, k[0], ['this.']) === 0) g = su ? su[nome] : null;
          else if (chiama(proprio, window, [nome])) g = window[nome];
        } catch (e) { g = null; }
        if (typeof g !== 'function' || chiama(sHas, visti, [g]) || chiama(sSize, visti, []) > 40) continue;
        chiama(sAdd, visti, [g]);
        var t = testoDi(g);
        if (prova(ANNULLA, t) || (prof > 1 && chiamati(t, prof - 1))) return true;
      }
      return false;
    }
    while ((m = trova(re, s))) {
      var ramo = chiama(sTaglia, s, [m.index, m.index + 300]), fine = trova(FINE_RAMO, ramo);
      if (chiamati(fine ? chiama(sTaglia, ramo, [0, fine.index]) : ramo, 2)) return true;
    }
    return false;
  }
  // Smista per nome ('on' + e.type) su un oggetto che da fuori non si vede (una funzione freccia della classe):
  // il metodo del tasto destro non si legge, e lo smistamento per nome è di chi ha un metodo per ogni tipo.
  var SMISTA_PER_NOME = /\\[\\s*['"]on['"]\\s*\\+\\s*[\\w$.]*\\btype\\s*\\]/;
  // Sul tasto destro annulla il menu del browser: un registratore di sessione guarda e basta. Lo dice cosa fa il gestore
  // col tasto destro (il suo testo, quello che chiama nel ramo del tasto destro, o il metodo a cui lo passa), mai quanti
  // eventi ascolta.
  function annullaIlMenu(t, f) {
    if (libreriaSulTastoDestro(t, f)) return true;
    try {
      var g = f, su = f && typeof f === 'object' ? f : null;
      for (var i = 0; i < 4; i++) {
        var l = chiama(wGet, legati, [g]);
        if (!l) break;
        g = l.f;
        if (!su && l.su && (typeof l.su === 'object' || typeof l.su === 'function')) su = l.su;
      }
      var s = testoDi(g);
      if (prova(CONTEXTMENU, s) && prova(ANNULLA, s)) return true;
      if (chiamataCheAnnulla(s, su)) return true;
      if (su) return metodoSulTastoDestro(su);
      return prova(SMISTA_PER_NOME, s);
    } catch (e) { return false; }
  }
  var CONTEXTMENU = /contextmenu/i, SPAZI = /\\s+/g, SVG_NS = 'http://www.w3.org/2000/svg';
  // Le classi in ordine, unite da un punto.
  function classiInOrdine(x) {
    if (leggi(spazioDi, x, 'namespaceURI') === SVG_NS) return '';
    var t = leggi(classiDi, x, 'className');
    if (typeof t !== 'string') return '';
    var v = [], da = 0, k;
    SPAZI.lastIndex = 0;
    while ((k = trova(SPAZI, t))) {
      if (k.index > da) v[v.length] = chiama(sTaglia, t, [da, k.index]);
      da = SPAZI.lastIndex;
    }
    if (da < t.length) v[v.length] = chiama(sTaglia, t, [da]);
    chiama(ordina, v, []);
    var c = '';
    for (var i = 0; i < v.length; i++) c += (i ? '.' : '') + v[i];
    return c;
  }
  // Il tipo di un punto: tag e classi suoi e del contenitore, poi i soli tag fino al body. Le righe di un elenco e il
  // testo di un messaggio fatti allo stesso modo restano diversi se stanno in contenitori diversi; id e classi più su
  // cambiano a ogni messaggio o stato della pagina, e il tipo no (#1707.1).
  function tipoDi(el) {
    var corpo = null;
    try { corpo = DOC ? leggi(corpoDi, DOC, 'body') : null; } catch (e) {}
    function uno(x, conClassi) {
      var c = '';
      try { c = conClassi && x !== corpo ? classiInOrdine(x) : ''; } catch (e) {}
      return leggi(nomeLocale, x, 'localName') + (c ? '.' + c : '');
    }
    var out = '';
    for (var x = el, i = 0; x && nodoTipo(x) === 1 && i < 64; i++) {
      out += (i ? '<' : '') + uno(x, i < 2);
      if (corpo && x === corpo) break;
      var su = leggi(genitoreDi, x, 'parentNode');
      x = su && nodoTipo(su) === 11 ? leggi(ospiteDi, su, 'host') : su;
    }
    return out;
  }
  function segnaFallito(nodo, punto) {
    if (!punto || typeof punto !== 'object') return;
    var s = chiama(wGet, falliti, [nodo]);
    if (!s) { s = { __proto__: null, punti: new WeakSet(), tipi: new Set() }; chiama(wSet, falliti, [nodo, s]); }
    chiama(wsAdd, s.punti, [punto]);
    if (nodoTipo(punto) === 1) chiama(sAdd, s.tipi, [tipoDi(punto)]);
  }
  function fallitoQui(nodo, punto) {
    var s = chiama(wGet, falliti, [nodo]);
    if (!s || !punto || typeof punto !== 'object') return false;
    return chiama(wsHas, s.punti, [punto]) || (nodoTipo(punto) === 1 && chiama(sHas, s.tipi, [tipoDi(punto)]));
  }
  function segna(t, tipo, f, o) {
    contaTipo(t, tipo, f);
    var r = registro(tipo);
    if (!r || !f || (typeof f !== 'function' && typeof f !== 'object')) return;
    var s = o && typeof o === 'object' ? o.signal : undefined;
    if (s !== undefined) {
      try { if (chiama(abortito, s, []) === true) return; } catch (e) { return; }
    }
    var m = chiama(wGet, r, [t]);
    if (!m) { m = new Map(); chiama(wSet, r, [t, m]); }
    chiama(mSet, m, [f, (chiama(mGet, m, [f]) || 0) | fase(o)]);
    if (s !== undefined) chiama(oAdd, s, ['abort', function sondaAbort() { togli(t, f, o, tipo); },{ __proto__: null, once: true }]);
  }
  try {
    EP.addEventListener = maschera(function addEventListener(tipo, f) {
      var a = conOpzioni(arguments, true);
      var r = chiama(oAdd, this, a);
      try { segna(this == null ? window : this, tipo, f, a[2]); } catch (e) {}
      return r;
    }, oAdd, 'addEventListener');
    EP.removeEventListener = maschera(function removeEventListener(tipo, f) {
      var a = conOpzioni(arguments, false);
      var r = chiama(oRem, this, a);
      try { togli(this == null ? window : this, f, a[2], tipo); } catch (e) {}
      return r;
    }, oRem, 'removeEventListener');
    // Chi lega cosa: il gestore unico legato al suo oggetto (handleEvent.bind(this)) si legge risalendo a lui.
    Function.prototype.bind = maschera(function bind(su) {
      var b = chiama(oLega, this, arguments);
      try { chiama(wSet, legati, [b, { __proto__: null, f: this, su: su }]); } catch (e) {}
      return b;
    }, oLega, 'bind');
    mascheraToString();
  } catch (e) {}

  function chiavi(nodo) { try { return chiaviDi(nodo); } catch (e) { return []; } }
  function inizia(s, p) { return chiama(sIndice, s, [p]) === 0; }
  function radiceReact(nodo) {
    var t = nodo && typeof nodo === 'object' ? nodoTipo(nodo) : 0;
    if (!t) return false;
    var ks = chiavi(nodo);
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i];
      if (inizia(k, '__reactContainer$') || k === '_reactRootContainer') return true;
      if (t === 1 && inizia(k, '_reactListening')) return true;
    }
    return false;
  }
  function reactConGestore(cammino) {
    for (var i = 0; i < cammino.length; i++) {
      var nodo = cammino[i];
      if (!nodo || nodoTipo(nodo) !== 1) continue;
      var ks = chiavi(nodo);
      for (var j = 0; j < ks.length; j++) {
        if (!inizia(ks[j], '__reactProps$') && !inizia(ks[j], '__reactEventHandlers$')) continue;
        var p = nodo[ks[j]];
        if (p && (typeof p.onContextMenu === 'function' || typeof p.onContextMenuCapture === 'function')) return true;
      }
    }
    return false;
  }
  // L'altra porta standard: il gestore oncontextmenu, assegnato da script o scritto come attributo nell'HTML.
  function gestore(nodo) {
    try { return typeof nodo.oncontextmenu === 'function'; } catch (e) { return false; }
  }
  function chiAscolta(cammino) {
    var react = null;
    for (var i = 0; i < cammino.length; i++) {
      var nodo = cammino[i];
      if (!nodo || fallitoQui(nodo, cammino[0])) continue;
      if (gestore(nodo)) return nodo;
      var m = chiama(wGet, ascolti, [nodo]);
      if (!m || !quanti(m)) continue;
      if (nodo === window || nodo === DOC) {
        var suo = false;
        chiama(mFor, m, [function (_b, f) { if (!suo && (!generico(f) || annullaIlMenu(nodo, f))) suo = true; }]);
        if (!suo) continue;
      }
      if (radiceReact(nodo)) {
        if (react === null) react = reactConGestore(cammino);
        if (!react) continue;
      }
      return nodo;
    }
    return null;
  }
  function rispondi() {
    // Gestori con un nome: le prove riconoscono la sonda nelle tracce (tests/menu-del-sito-sonda.spec.mjs).
    chiama(oAdd, window, [CHIEDI, function sondaChiedi(e) {
      try { chiama(fermaTutto, e, []); if (chiAscolta(chiama(camminoDi, e, []))) chiama(annullaEv, e, []); } catch (x) {}
    }, true]);
    chiama(oAdd, window, [FALLITO, function sondaFallito(e) {
      try {
        chiama(fermaTutto, e, []);
        var c = chiama(camminoDi, e, []), nodo = chiAscolta(c);
        if (nodo) segnaFallito(nodo, c[0]);
      } catch (x) {}
    }, true]);
    // «Questo nodo, proprio lui, ascolta il clic?» (preventDefault = sì).
    chiama(oAdd, window, [CLIC, function sondaClic(e) {
      try {
        chiama(fermaTutto, e, []);
        var nodo = chiama(camminoDi, e, [])[0], m = chiama(wGet, clic, [nodo]);
        if ((m && quanti(m)) || typeof nodo.onclick === 'function') chiama(annullaEv, e, []);
      } catch (x) {}
    }, true]);
  }
  rispondi();
  // document.open() toglie gli ascoltatori di finestra e documento, i nostri e quelli della pagina.
  try {
    var radice = chiama(radiceDi, document, []);
    chiama(moOsserva, new MO(function sondaRiapri() {
      var ora = chiama(radiceDi, document, []);
      if (ora === radice) return;
      radice = ora;
      chiama(wDel, ascolti, [window]);
      chiama(wDel, ascolti, [document]);
      chiama(wDel, clic, [window]);
      chiama(wDel, clic, [document]);
      rispondi();
    }), [document, { __proto__: null, childList: true }]);
  } catch (e) {}
})();`;
}

// Un tasto destro dato prima che il menu di Filo ascolti si rigioca entro questo tempo; più tardi il menu
// comparirebbe quando l'utente non lo aspetta più (riquadri in page-preload.js, pagine filo:// in internal-preload.js).
const RIGIOCO_MS = 3000;

// L'ultimo tasto destro dato prima che il menu di Filo ascolti. Un clic, un tocco o un tasto dopo lo scarta: l'utente è
// passato ad altro, e il menu non deve comparire più tardi sulla voce di prima (#2444.1). Un tasto tenuto giù da prima
// (ripetizione) non è un gesto nuovo.
function tastoDestroInAttesa(finestra = globalThis.window) {
  let tenuto = null;
  const scarta = (e) => { if (e.isTrusted && !e.repeat) tenuto = null; };
  for (const tipo of ['pointerdown', 'keydown']) finestra.addEventListener(tipo, scarta, true);
  return {
    tieni(e) { tenuto = { evento: e, copia: copiaDelClic(e), alle: Date.now() }; return tenuto; },
    // Vero finché nessun gesto e nessun altro tasto destro ha preso il posto di questo.
    ancora: (t) => !!t && tenuto === t,
    // La copia da dare al menu, una volta sola; null se non c'è o è troppo vecchia. Porta la scelta della pagina
    // (`defaultPrevented`): se il menu di Filo deve cedere lo decide chi lo apre, come per un tasto destro dato dopo.
    prendi() {
      const t = tenuto;
      tenuto = null;
      if (!t || Date.now() - t.alle > RIGIOCO_MS) return null;
      t.copia.defaultPrevented = !!t.evento.defaultPrevented;
      // La pagina può aver ridisegnato la voce cliccata mentre caricava: vale quella sotto il cursore.
      if (!t.copia.target || !t.copia.target.isConnected) {
        const nodo = finestra.document.elementFromPoint(t.copia.clientX, t.copia.clientY);
        if (!nodo) return null;
        Object.assign(t.copia, { target: nodo, currentTarget: nodo, composedPath: () => [nodo] });
      }
      return t.copia;
    },
    smetti() {
      tenuto = null;
      for (const tipo of ['pointerdown', 'keydown']) finestra.removeEventListener(tipo, scarta, true);
    },
  };
}

// La copia inerte di un tasto destro, da consegnare al menu di Filo dopo che l'evento è finito: consegnato,
// composedPath() torna vuoto, quindi l'elemento vero (anche dentro uno shadow root) si fotografa subito.
function copiaDelClic(e) {
  let node = null;
  try { node = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target; } catch (_) { node = e.target; }
  return {
    target: node,
    currentTarget: node,
    clientX: e.clientX, clientY: e.clientY,
    pageX: e.pageX, pageY: e.pageY,
    screenX: e.screenX, screenY: e.screenY,
    button: e.button,
    shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey,
    defaultPrevented: false,
    composedPath: () => (node ? [node] : []),
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {},
  };
}

function crea({ webFrame, riserva = () => {}, finestra = globalThis.window, nome = null } = {}) {
  // Web Crypto, non node:crypto: nella sandbox del preload Node non c'è (#834).
  const segreto = nome || `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { webFrame.executeJavaScript(firmato(sorgenteSonda(segreto)), false).catch(() => {}); } catch (_) {}
  const doc = () => finestra.document;

  function chiedi(suffisso, nodo) {
    if (!nodo || typeof nodo.dispatchEvent !== 'function') return false;
    try {
      return !nodo.dispatchEvent(new finestra.CustomEvent(segreto + suffisso, { bubbles: false, composed: true, cancelable: true }));
    } catch (_) { return false; }
  }

  const nostro = (el) => {
    try { return !!globalThis.SN_FILO_UI?.inside?.(el); } catch (_) { return false; }
  };

  function vicinoEVisibile(el, x, y) {
    let r;
    try { r = el.getBoundingClientRect(); } catch (_) { return false; }
    if (!r || r.width < 8 || r.height < 8) return false;
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    if (dx > VICINO_PX || dy > VICINO_PX) return false;
    try {
      const cs = finestra.getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    } catch (_) { return false; }
  }

  // Il nodo toccato o uno dei suoi primi discendenti (un portale vuoto col menu dentro) ora sta sotto il cursore.
  function comparsoIn(el, x, y) {
    const d = doc();
    if (!el || el.nodeType !== 1 || el === d.documentElement || el === d.body || nostro(el)) return false;
    if (vicinoEVisibile(el, x, y)) return true;
    let walker;
    try { walker = d.createTreeWalker(el, 1); } catch (_) { return false; }
    for (let i = 0; i < DISCENDENTI && walker.nextNode(); i++) {
      if (vicinoEVisibile(walker.currentNode, x, y)) return true;
    }
    return false;
  }

  // Si accende PRIMA di dare il clic alla pagina: il menu può nascere dentro il suo ascoltatore.
  function aspettaMenu(x, y, entro = ATTESA_MS) {
    let fine;
    const esito = new Promise((r) => { fine = r; });
    let chiuso = false;
    let mo = null;
    let timer = null;
    const chiudi = (v) => {
      if (chiuso) return;
      chiuso = true;
      try { if (mo) mo.disconnect(); } catch (_) {}
      clearTimeout(timer);
      fine(v);
    };
    try {
      mo = new finestra.MutationObserver((ms) => {
        if (chiuso) return;
        for (const m of ms) {
          const nodi = m.type === 'childList' ? m.addedNodes : [m.target];
          for (const n of nodi) if (comparsoIn(n, x, y)) { chiudi(true); return; }
        }
      });
      mo.observe(doc(), {
        subtree: true, childList: true, attributes: true,
        attributeFilter: ['style', 'class', 'hidden', 'open', 'aria-hidden', 'aria-expanded'],
      });
    } catch (_) { chiudi(false); }
    timer = setTimeout(() => chiudi(false), entro);
    return { esito, ferma: () => chiudi(false) };
  }

  return {
    copiaDelClic,

    // Sul cammino di questo nodo la pagina ascolta il tasto destro? (La pagina non riceve niente.)
    ascolta(nodo) {
      return !!(nodo && nodo.isConnected) && chiedi(':c', nodo);
    },

    // Questo nodo, proprio lui, ascolta il clic? (finestra-per-nome.js, #737.17)
    ascoltaIlClic(nodo) {
      return !!(nodo && nodo.isConnected) && chiedi(':l', nodo);
    },

    // «Menu di <sito>» (#975): lo stesso tasto destro, ora per la pagina, nello stesso punto. Se il sito lo annulla
    // e un menu suo compare → 'menu'. Altrimenti la pagina non ha un menu suo lì: compare quello del browser, come
    // con Shift, e in quel punto (e su quelli dello stesso tipo) chi ascoltava non conta più → 'niente' (non l'ha annullato) o 'vuoto' (l'ha solo annullato).
    async apri(s) {
      const d = doc();
      let nodo = s && s.nodo && s.nodo.isConnected ? s.nodo : null;
      if (!nodo) { try { nodo = d.elementFromPoint(s.x, s.y); } catch (_) { nodo = null; } }
      if (!nodo || nostro(nodo)) nodo = d.body || d.documentElement;
      const attesa = aspettaMenu(s.x, s.y);
      let annullato = false;
      try {
        annullato = !nodo.dispatchEvent(new finestra.MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, composed: true, view: finestra,
          clientX: s.x, clientY: s.y, screenX: s.sx, screenY: s.sy,
          ctrlKey: !!s.ctrlKey, altKey: !!s.altKey, metaKey: !!s.metaKey, shiftKey: false,
          button: 2, buttons: 0,
        }));
      } catch (_) { annullato = false; }
      if (!annullato) attesa.ferma();
      if (annullato && await attesa.esito) return 'menu';
      chiedi(':f', nodo);
      riserva(s.clic);
      return annullato ? 'vuoto' : 'niente';
    },

    // Col menu del sito al primo posto il tasto destro va alla pagina. Se non lo annulla, o lo annulla senza mostrare
    // niente, si apre quello di Filo: un tasto destro apre sempre un menu.
    lasciaAllaPagina(e, apriFilo) {
      const copia = copiaDelClic(e);
      const attesa = aspettaMenu(e.clientX, e.clientY);
      setTimeout(async () => {
        if (!e.defaultPrevented) { attesa.ferma(); apriFilo(copia); return; }
        if (!(await attesa.esito)) apriFilo(copia);
      }, 0);
    },
  };
}

/** L'ora del tasto Menu (o Maiusc+F10) premuto prima che menu.js sia caricato: la legge lui, o il menu nasce senza fuoco. */
function annotaTastoMenu(finestra = globalThis.window) {
  finestra.addEventListener('keydown', (e) => {
    if (e.isTrusted && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) globalThis.__snTastoMenuAlle = Date.now();
  }, true);
}

module.exports = { crea, copiaDelClic, tastoDestroInAttesa, annotaTastoMenu, sorgenteSonda, VICINO_PX, ATTESA_MS, RIGIOCO_MS };

// Sorgente iniettato nel main world di ogni frame web (page-preload.js), prima dei suoi script: i corpi che Filo mette
// nella pagina valgono anche nei riquadri vuoti che lei si crea, che un preload loro non l'hanno (#1057). Non concede
// niente. Resta fuori un riquadro in volo verso lo stesso sito: toccato prima del suo load perderebbe il preload.

// `corpi`: espressioni che valgono ciascuna una funzione (finestra). Per indice (window[i]) un riquadro si prende senza
// passare da niente di intercettabile: va sistemato appena nasce, dopo ogni via che lo crea e al suo load.
const V = require('./vie-dei-riquadri.js');
const { PULISCI, TRAVESTI } = require('./sembraNativa.js');

function buildRiquadriVuotiSource(corpi) {
  return `(function(){
  'use strict';
  // Presi prima degli script della pagina: una pagina che riscrive call, apply o Object.prototype non deve far lanciare
  // i sostituti né vederli passare (#798). Per questo niente .call/.apply e descrittori senza prototipo.
  var D = Object.getOwnPropertyDescriptor, def = Object.defineProperty, R = Reflect.apply, protoDi = Object.getPrototypeOf;
  var proprio = Object.prototype.hasOwnProperty, suEvento = EventTarget.prototype.addEventListener, allora = Promise.prototype.then;
  function campo(x, k) { return x && R(proprio, x, [k]) ? x[k] : undefined; }
  // I sostituti somigliano ai nativi a chi li ispeziona (#799): niente prototype né new, lunghezza e prototipo da
  // travesti, testo nativo; i corpi lo usano per i loro.
  var finti = new WeakMap();
  function comeNativo(f, v, nome) {
    travesti(f, v);
    finti.set(f, 'function ' + nome + '() { [native code] }');
    return f;
  }
  ${TRAVESTI}
  // Ogni sostituto rilancia i suoi errori con pulisci (#1616.1); anche i corpi.
  ${PULISCI}
  var corpi = [${corpi.join(',\n')}];
  var lungo = (D(window, 'length') || D(Window.prototype, 'length') || {}).get;
  var urlDi = (D(Document.prototype, 'URL') || {}).get;
  var vistaDi = (D(Document.prototype, 'defaultView') || {}).get;
  var chiusa = (D(window, 'closed') || D(Window.prototype, 'closed') || {}).get;
  var CORNICI = ${JSON.stringify(V.CORNICI)}, GETTER_FINESTRA = ${JSON.stringify(V.GETTER_FINESTRA)};
  var CON_SVG = ${JSON.stringify(V.CON_SVG)}, VIE_NODI = ${JSON.stringify(V.VIE_NODI)};
  var CONTANO = ${JSON.stringify(V.CONTANO_FINESTRE)}, foto = ${V.sorgenteFoto()};
  var VIE_TESTO = ${JSON.stringify(V.VIE_TESTO)}, RISCRIVONO = ${JSON.stringify(Object.fromEntries(V.RISCRIVONO.map((n) => [n, 1])))};
  // Un riquadro dentro una radice ombra non sta fra quelli per indice: si raggiunge dal suo elemento.
  var finestreDi = CORNICI.map(function (c) {
    return ((window[c] && D(window[c].prototype, 'contentWindow')) || {}).get;
  }).filter(Boolean);
  // Un documento senza preload suo (about:blank): il riquadro appena nato, o rimandato lì dalla pagina.
  var senzaPreload = ${V.sorgenteSenzaPreload()};
  var visti = new WeakSet();
  var fuori = new WeakSet();
  var sistemate = [];
  function documento(w) {
    if (fuori.has(w)) return null;
    try { return w.document || null; } catch (e) { fuori.add(w); return null; }
  }
  function applica(w) {
    var d = documento(w);
    if (!d || visti.has(d)) return d;
    visti.add(d);
    var u = '';
    try { u = '' + R(urlDi, d, []); } catch (e) {}
    if (!u || !senzaPreload(u)) return d;
    for (var i = 0; i < corpi.length; i++) { try { corpi[i](w); } catch (e) {} }
    aggancia(w, d);
    try { sistemate.push(new WeakRef(w)); } catch (e) {}
    return d;
  }
  function applicaA(r) {
    if (!r || typeof r !== 'object') return;
    if (finestra(r)) { applica(r); return; }
    var v = null;
    try { v = R(vistaDi, r, []); } catch (e) {}
    if (v) applica(v);
  }
  function delRiquadro(t) {
    for (var i = 0; i < finestreDi.length; i++) { try { var w = R(finestreDi[i], t, []); if (w) return w; } catch (e) {} }
    return null;
  }
  function aperta(w) { try { return !R(chiusa, w, []); } catch (e) { return false; } }
  var OSPITI = 'iframe,frame,object,embed', OSPITE = /^(iframe|frame|object|embed)$/;
  var nomeDi = (D(Element.prototype, 'localName') || {}).get;
  var perNome = Document.prototype.getElementsByTagName;
  var arrivati = new WeakSet();
  // Le raccolte vive costano poco a ogni giro: il giro parte a ogni cambio del documento.
  var raccolte = new WeakMap();
  function ospitiDi(d) {
    var r = raccolte.get(d);
    if (!r) { r = ['iframe', 'frame', 'object', 'embed'].map(function (n) { return R(perNome, d, [n]); }); raccolte.set(d, r); }
    return r;
  }
  // Toccato prima del suo load, un riquadro che arriva a un indirizzo dello stesso sito tiene la finestra e perde il
  // preload: niente accesso, menu, cookie lì dentro. Non si tocca finché non arriva; resta fuori finché è in volo.
  var inArrivo = ${V.sorgenteInArrivo()};
  function inVolo(t) { return !arrivati.has(t) && inArrivo(t); }
  var inGiro = false;
  function spazza() {
    if (inGiro) return false;
    inGiro = true;
    try {
      var coda = [window], presi = new Set(coda);
      var metti = function (f) { if (!presi.has(f)) { presi.add(f); coda.push(f); } };
      sistemate = sistemate.filter(function (r) { var w = r.deref(); if (w && aperta(w)) { metti(w); return true; } return false; });
      for (var n = 0; n < coda.length && n < 4096; n++) {
        var w = coda[n], k = 0, d = documento(w), gruppi = [], volo = false, prese = { __proto__: null, length: 0 };
        try { if (d) gruppi = ospitiDi(d); } catch (e) {}
        for (var q = 0; q < gruppi.length; q++) {
          for (var j = 0, o = gruppi[q]; j < o.length && j < 4096; j++) {
            if (inVolo(o[j], d)) { volo = true; continue; }
            var g = delRiquadro(o[j]);
            if (g) prese[prese.length++] = g;
            if (g && applica(g)) metti(g);
          }
        }
        // Per indice si vedono anche i riquadri nelle radici ombra, ma non si sa se sono in volo.
        if (!volo) {
          prese = { __proto__: null, length: 0 };
          try { k = lungo ? R(lungo, w, []) : w.length; } catch (e) {}
          for (var i = 0; i < k && i < 4096; i++) {
            var f = null;
            try { f = w[i]; } catch (e) {}
            if (f) prese[prese.length++] = f;
            if (f && applica(f)) metti(f);
          }
        }
        foto.scatta(w, prese);
      }
    } catch (e) {} finally { inGiro = false; }
    return true;
  }
  var connesso = (D(Node.prototype, 'isConnected') || {}).get;
  var cercaIn = [Element.prototype.querySelector, DocumentFragment.prototype.querySelector];
  // Il giro costa: si fa solo se l'inserimento può aver fatto nascere un riquadro.
  function ospite(n) {
    try { return OSPITE.test(R(nomeDi, n, [])); } catch (e) { return false; }
  }
  function conOspiti(n) {
    if (!n || typeof n !== 'object') return false;
    if (ospite(n)) return true;
    for (var i = 0; i < cercaIn.length; i++) { try { return R(cercaIn[i], n, [OSPITI]) !== null; } catch (e) {} }
    return false;
  }
  function inPagina(t) { try { return R(connesso, t, []); } catch (e) { return true; } }
  // Una stringa che nomina un ospite; ciò che non è una stringa si converte da sé, e si guarda dopo.
  function testoConOspiti(v) { return typeof v !== 'string' || /<\s*(i?frame|object|embed)/i.test(v); }
  var tuttiIn = [Element.prototype.querySelectorAll, DocumentFragment.prototype.querySelectorAll];
  // Un ospite inserito (anche solo spostato) si ricarica da capo: torna in volo fino al suo load nuovo.
  function ripartono(n) {
    if (ospite(n)) { arrivati.delete(n); return; }
    for (var i = 0; i < tuttiIn.length; i++) {
      try { var l = R(tuttiIn[i], n, [OSPITI]); for (var j = 0; j < l.length; j++) arrivati.delete(l[j]); return; } catch (e) {}
    }
  }
  var SE = {
    nodi: function (t, a) {
      if (!inPagina(t)) return false;
      var giro = false;
      for (var i = 0; i < a.length; i++) if (conOspiti(a[i])) { ripartono(a[i]); giro = true; }
      return giro;
    },
    // moveBefore sposta tenendo il documento: niente da ricaricare.
    sposta: function (t, a) { return inPagina(t) && conOspiti(a[0]); },
    gamma: function (t, a) { if (!conOspiti(a[0])) return false; ripartono(a[0]); return true; },
    testo: function (i) { return function (t, a) { return inPagina(t) && testoConOspiti(a[i]); }; },
    sempre: function () { return true; },
  };
  // Un frame che cambia documento può passare da un altro sito a un riquadro vuoto: al suo load si riguarda tutto.
  function alLoad(e) {
    var t = e && e.target;
    if (!ospite(t)) return;
    arrivati.add(t);
    fuori = new WeakSet();
    var w = delRiquadro(t);
    if (w) applica(w);
    spazza();
  }
  // Nella finestra della pagina addEventListener può essere già un sostituto di Filo: per un riquadro nuovo vale il suo.
  function ascolta(t, su) { try { R(su || suEvento, t, ['load', alLoad, true]); } catch (e) {} }
  function mascheraIn(w) {
    try {
      var FP = w.Function.prototype, t = FP.toString;
      // Una funzione nata in un altro riquadro (la pagina, con le sue maschere) la racconta il toString del suo (#1616).
      var m = { toString() {
        try {
          var f = typeof this === 'function' && finti.get(this);
          if (f) return f;
          if (typeof this === 'function') {
            try { var casa = protoDi(this); if (typeof casa === 'function' && casa !== FP && casa.toString !== m) return R(casa.toString, this, []); } catch (e) {}
          }
          return R(t, this, arguments);
        } catch (e) { throw pulisci(e); }
      } }.toString;
      def(FP, 'toString', { __proto__: null, value: comeNativo(m, t, 'toString'), writable: true, enumerable: false, configurable: true });
    } catch (e) {}
  }
  function dopo(o, nome, se, poi) {
    var x = o && D(o, nome);
    var v = campo(x, 'value');
    if (typeof v !== 'function') return;
    var m = { [nome]() {
      var giro = se(this, arguments), r;
      try { r = R(v, this, arguments); } catch (e) { throw pulisci(e); } finally { if (giro) spazza(); }
      if (poi) { try { poi(this, r); } catch (e) {} }
      return r;
    } }[nome];
    try { def(o, nome, { __proto__: null, value: comeNativo(m, v, nome), writable: x.writable, enumerable: x.enumerable, configurable: true }); } catch (e) {}
  }
  function prima(o, nome) {
    var x = o && D(o, nome);
    if (!x) return;
    var v = campo(x, 'value');
    if (typeof v === 'function') {
      var m = { [nome]() { spazza(); var r; try { r = R(v, this, arguments); } catch (e) { throw pulisci(e); } applicaA(r); return r; } }[nome];
      try { def(o, nome, { __proto__: null, value: comeNativo(m, v, nome), writable: x.writable, enumerable: x.enumerable, configurable: true }); } catch (e) {}
      return;
    }
    var g = campo(x, 'get');
    if (typeof g !== 'function') return;
    var nuovo = D({ get [nome]() { spazza(); var r; try { r = R(g, this, []); } catch (e) { throw pulisci(e); } applicaA(r); return r; } }, nome).get;
    try { def(o, nome, { __proto__: null, get: comeNativo(nuovo, g, 'get ' + nome), set: x.set, enumerable: x.enumerable, configurable: true }); } catch (e) {}
  }
  function contando(o, nome) {
    var x = o && D(o, nome), g = campo(x, 'get');
    if (typeof g !== 'function') return;
    var nuovo = D({ get [nome]() { var r; try { r = R(g, this, []); } catch (e) { throw pulisci(e); } foto.attuale(r, this, spazza); return r; } }, nome).get;
    try { def(o, nome, { __proto__: null, get: comeNativo(nuovo, g, 'get ' + nome), set: x.set, enumerable: x.enumerable, configurable: true }); } catch (e) {}
  }
  function dopoLaScrittura(o, nome) {
    var x = o && D(o, nome);
    var s = campo(x, 'set');
    if (typeof s !== 'function') return;
    var se = SE.testo(0);
    var nuovo = D({ set [nome](v) { var giro = se(this, [v]); try { R(s, this, [v]); } catch (e) { throw pulisci(e); } finally { if (giro) spazza(); } } }, nome).set;
    try { def(o, nome, { __proto__: null, get: x.get, set: comeNativo(nuovo, s, 'set ' + nome), enumerable: x.enumerable, configurable: true }); } catch (e) {}
  }
  function proto(w, nome) { var c = w[nome]; return c && c.prototype; }
  function finestra(r) { return r && typeof r === 'object' && r === r.window; }
  function aggancia(w, d) {
    mascheraIn(w);
    var su = null;
    try { su = campo(D(w.EventTarget.prototype, 'addEventListener'), 'value'); } catch (e) {}
    ascolta(d, su);
    try { new w.MutationObserver(spazza).observe(d, { __proto__: null, childList: true, subtree: true }); } catch (e) {}
    var i, v, P;
    for (i = 0; i < VIE_NODI.length; i++) {
      v = VIE_NODI[i]; P = proto(w, v[0]);
      if (P && R(proprio, P, [v[1]])) dopo(P, v[1], v[2] === 'sposta' ? SE.sposta : v[2] === 'gamma' ? SE.gamma : SE.nodi);
    }
    // La riscrittura da capo (anche write a documento chiuso) toglie gli ascolti del documento; open con tre argomenti
    // apre una finestra.
    var riapre = function (doc, r) { ascolta(doc, su); if (finestra(r)) applica(r); };
    for (i = 0; i < VIE_TESTO.length; i++) {
      v = VIE_TESTO[i]; P = proto(w, v[0]);
      if (!P || !R(proprio, P, [v[1]])) continue;
      if (typeof campo(D(P, v[1]), 'set') === 'function') { dopoLaScrittura(P, v[1]); continue; }
      dopo(P, v[1], v[2] < 0 ? SE.sempre : SE.testo(v[2]), R(proprio, RISCRIVONO, [v[1]]) ? riapre : null);
    }
    dopo(proto(w, 'Element'), 'attachShadow', function () { return false; }, function (el, radice) { ascolta(radice, su); });
    for (i = 0; i < CORNICI.length; i++) for (var j = 0; j < GETTER_FINESTRA.length; j++) prima(proto(w, CORNICI[i]), GETTER_FINESTRA[j]);
    for (i = 0; i < CON_SVG.length; i++) prima(proto(w, CON_SVG[i]), 'getSVGDocument');
    for (i = 0; i < CONTANO.length; i++) contando(D(w, CONTANO[i]) ? w : proto(w, 'Window'), CONTANO[i]);
    dopo(D(w, 'open') ? w : proto(w, 'Window'), 'open', SE.sempre, function (_, r) { if (finestra(r)) applica(r); });
    // La finestra Picture-in-Picture di documento è vuota e della pagina come quella di window.open (#1057.1): si
    // sistema prima che la pagina riceva la promessa risolta, e da ogni via che la restituisce.
    var PIP = proto(w, 'DocumentPictureInPicture');
    dopo(PIP, 'requestWindow', function () { return false; }, function (_, p) {
      R(allora, p, [function (x) { if (finestra(x)) applica(x); }, function () {}]);
    });
    prima(PIP, 'window');
    prima(proto(w, 'DocumentPictureInPictureEvent'), 'window');
  }
  visti.add(document);
  for (var i = 0; i < corpi.length; i++) { try { corpi[i](window); } catch (e) {} }
  aggancia(window, document);
  spazza();
})();`;
}

module.exports = { buildRiquadriVuotiSource };

// Il travestimento «sembra nativa» di ciò che Filo mette nel mondo della pagina (#799): un sostituto non ha prototype
// né new, ha la lunghezza e il prototipo dell'originale, il testo nativo anche da Function.prototype.toString.call, e i suoi errori
// non portano righe di Filo (#1616.1). Prove: tests/pagina-come-chrome.spec.mjs, tests/unit/sembraNativa.test.mjs.
'use strict';

// Il nome che ogni sorgente di Filo nel mondo della pagina dichiara (firmato): così pulisci riconosce i suoi passi
// nello stack. A caso a ogni caricamento, e non dice niente di Filo se mai si vedesse.
const MARCA = 'v' + Math.random().toString(36).slice(2, 12).padEnd(10, '0');
function firmato(src) { return `${src}\n//# sourceURL=${MARCA}`; }

// `pulisci(e)`: l'errore che attraversa un sostituto, con lo stack come l'avrebbe dato il nativo (i passi nativi in
// cima, poi chi ha chiamato); lo prepara come farebbe V8, anche con l'Error.prepareStackTrace della pagina.
const PULISCI = `var pulisci = (function () {
    var R = Reflect.apply, D = Object.getOwnPropertyDescriptor, def = Object.defineProperty, protoDi = Object.getPrototypeOf;
    var E = Error, CST = Error.captureStackTrace, aTesto = Error.prototype.toString, isArr = Array.isArray;
    var proprio = Object.prototype.hasOwnProperty;
    function valore(d) { return d && R(proprio, d, ['value']) ? d.value : undefined; }
    var MARCA = ${JSON.stringify(MARCA)};
    // Lo prepara l'Error del regno in cui l'errore è nato (un riquadro ha il suo).
    function erroreDi(e) {
      for (var p = protoDi(e), i = 0; p && i < 16; p = protoDi(p), i++) {
        var c = valore(D(p, 'constructor'));
        if (typeof c === 'function' && D(c, 'captureStackTrace')) return c;
      }
      return null;
    }
    // I passi grezzi di uno stack non ancora preparato; null se l'ha già preparato qualcuno (la pagina, o un altro
    // sostituto di Filo che l'errore ha attraversato prima): si prepara una volta sola, come in V8.
    function grezzi(Err, leggi) {
      var prima = D(Err, 'prepareStackTrace'), letti = false;
      if (prima && !prima.configurable) return null;
      try { def(Err, 'prepareStackTrace', { __proto__: null, value: function (_, s) { letti = true; return s; }, writable: true, configurable: true }); } catch (x) { return null; }
      try { var r = leggi(); return letti ? r : null; } finally { rimetti(Err, 'prepareStackTrace', prima); }
    }
    // Il descrittore di prima, senza leggere niente da Object.prototype (una pagina ci mette dei getter, #798).
    function rimetti(O, k, d) {
      try {
        if (!d) { delete O[k]; return; }
        var c = { __proto__: null, configurable: d.configurable, enumerable: d.enumerable };
        if (R(proprio, d, ['value'])) { c.value = d.value; c.writable = d.writable; } else { c.get = d.get; c.set = d.set; }
        def(O, k, c);
      } catch (x) {}
    }
    // I metodi dei passi presi adesso, prima della pagina; niente metodi degli array che la pagina può riscrivere (#798).
    var nomeDi = null, comeTesto = null;
    try {
      var o0 = {}, s0 = grezzi(E, function () { CST(o0); return o0.stack; });
      var P0 = isArr(s0) && s0[0] && protoDi(s0[0]);
      nomeDi = P0 && P0.getScriptNameOrSourceURL;
      comeTesto = P0 && P0.toString;
    } catch (x) {}
    function chiama(f, s, nome) {
      try { if (typeof f === 'function') return R(f, s, []); } catch (x) {}
      return s[nome]();
    }
    function nostro(s) { try { return chiama(nomeDi, s, 'getScriptNameOrSourceURL') === MARCA; } catch (x) { return false; } }
    function testo(e, siti) {
      var t = R(aTesto, e, []);
      for (var i = 0; i < siti.length; i++) t += '\\n    at ' + chiama(comeTesto, siti[i], 'toString');
      return t;
    }
    function limita(Err, d) {
      var l = valore(D(Err, 'stackTraceLimit'));
      return typeof l === 'number' ? l : d;
    }
    // Chi ha chiamato, preso da qui con margine: lo stack del lancio può essere finito tutto dentro Filo. Una promessa
    // rifiutata si pulisce dopo, fuori dalla chiamata: i suoi passi si prendono prima, nel sostituto.
    function scatta(sopra, lim) {
      var o = {}, s = grezzi(E, function () {
        var l0 = D(E, 'stackTraceLimit');
        try {
          def(E, 'stackTraceLimit', { __proto__: null, value: (typeof lim === 'number' ? lim : limita(E, 10)) + 256, writable: true, enumerable: true, configurable: true });
          CST(o, sopra || scatta);
        } finally {
          rimetti(E, 'stackTraceLimit', l0);
        }
        return o.stack;
      });
      return isArr(s) ? s : null;
    }
    var sCerca = String.prototype.indexOf, sTaglia = String.prototype.slice, FIRMA = MARCA + ':';
    function righe(t) {
      var out = [], i = 0, j;
      while ((j = R(sCerca, t, ['\\n', i])) >= 0) { out[out.length] = R(sTaglia, t, [i, j]); i = j + 1; }
      out[out.length] = R(sTaglia, t, [i]);
      return out;
    }
    // Senza un prepareStackTrace della pagina la prima riga la scrive V8: per alcuni errori dei binding il messaggio
    // riceve «Failed to execute '…' on '…': » dopo, e la pila no (#1883). Si tiene la sua, cambiano solo i passi.
    function nativa(e, Err, presi) {
      var s;
      try { s = e.stack; } catch (x) { return e; }
      if (typeof s !== 'string' || R(sCerca, s, [FIRMA]) < 0) return e;
      try {
        var r = righe(s), nh = righe(R(aTesto, e, [])).length, k = -1;
        for (var i = nh; i < r.length && k < 0; i++) if (R(sCerca, r[i], [FIRMA]) >= 0) k = i;
        if (k < 0) return e;
        var lim = limita(Err, r.length - nh), v = r[0], n = 0;
        for (var a = 1; a < k; a++) { v += '\\n' + r[a]; if (a >= nh) n++; }
        var freschi = isArr(presi) ? presi : scatta(pulisci, lim);
        if (isArr(freschi)) {
          for (var j = 0; j < freschi.length && n < lim; j++) {
            if (!nostro(freschi[j])) { v += '\\n    at ' + chiama(comeTesto, freschi[j], 'toString'); n++; }
          }
        }
        e.stack = v;
      } catch (x) {}
      return e;
    }
    function pulisci(e, presi) {
      if (!e || typeof e !== 'object') return e;
      var Err = null, siti = null;
      try {
        Err = erroreDi(e);
        if (Err && typeof valore(D(Err, 'prepareStackTrace')) !== 'function' && typeof valore(D(E, 'prepareStackTrace')) !== 'function') return nativa(e, Err, presi);
        if (Err) siti = grezzi(Err, function () { return e.stack; });
      } catch (x) {}
      if (!isArr(siti)) return e;
      var v;
      try {
        var finali = siti, k = -1;
        for (var i = 0; i < siti.length && k < 0; i++) if (nostro(siti[i])) k = i;
        if (k >= 0) {
          // Sopra il primo passo di Filo restano i nativi (e la pagina, se un nativo l'ha richiamata); sotto, chi ha
          // chiamato.
          var lim = limita(Err, siti.length);
          var freschi = isArr(presi) ? presi : scatta(pulisci, lim);
          finali = [];
          for (var a = 0; a < k; a++) finali[finali.length] = siti[a];
          if (isArr(freschi)) for (var j = 0; j < freschi.length; j++) if (!nostro(freschi[j])) finali[finali.length] = freschi[j];
          if (finali.length > lim) finali.length = lim > 0 ? lim : 0;
        }
        var prep = valore(D(Err, 'prepareStackTrace'));
        v = typeof prep === 'function' ? R(prep, Err, [e, finali]) : testo(e, finali);
      } catch (x) {
        try { v = testo(e, siti); } catch (y) { v = undefined; }
      }
      try { e.stack = v; } catch (x) {}
      return e;
    }
    pulisci.scatta = scatta;
    return pulisci;
  })();`;

// `travesti(m, orig)`: a `m` la lunghezza di `orig` e il suo prototipo, anche quando `orig` è di un'altra finestra: un
// sostituto nato qui e messo in un riquadro, chiesto al riquadro, sarebbe una funzione d'altri (#798.7).
const TRAVESTI = `var travesti = (function () {
    var def = Object.defineProperty, sp = Object.setPrototypeOf, protoDi = Object.getPrototypeOf;
    return function travesti(m, orig) {
      try { def(m, 'length', { __proto__: null, value: orig.length, configurable: true }); } catch (e) {}
      try { if (typeof orig === 'function') sp(m, protoDi(orig)); } catch (e) {}
      return m;
    };
  })();`;

// `altrove(f, FP)`: il testo di una funzione nata in un'altra finestra, detto dal toString di lì, che ne conosce le
// maschere (#1616); undefined se è di questa, dove FP è Function.prototype. Lo dice tutta la catena dei prototipi: quello
// di una sottoclasse è la sua classe (#4485). Un toString di lì che riporta qui trova `inCorso` e si ferma; il tetto è
// per un Proxy che si dà per prototipo sé stesso.
const ALTROVE = `var altrove = (function () {
    var R = Reflect.apply, protoDi = Object.getPrototypeOf, inCorso = false;
    return function altrove(f, FP) {
      if (inCorso) return undefined;
      inCorso = true;
      try {
        var casa = null;
        for (var p = protoDi(f), i = 0; p && i < 4096; p = protoDi(p), i++) {
          if (p === FP) return undefined;
          if (typeof p === 'function') casa = p;
        }
        if (!casa || p) return undefined;
        inCorso = true;
        return R(casa.toString, f, []);
      } catch (e) { return undefined; } finally { inCorso = false; }
    };
  })();`;

// Dà alla sonda `maschera(fn, orig, nome)`, `mascheraToString()` (da chiamare dopo aver mascherato le sue funzioni) e
// `pulisci`. La sonda va iniettata firmata. Solo funzioni prese adesso: apply o i metodi di WeakMap riscritti dalla
// pagina vedrebbero ogni chiamata a un sostituto (#1439).
const SORGENTE = `${PULISCI}
  ${TRAVESTI}
  var snApplica = Reflect.apply, snWm = WeakMap.prototype, snWmGet = snWm.get, snWmSet = snWm.set;
  var mascherate = new WeakMap();
  function maschera(fn, orig, name) {
    var m = fn;
    try {
      m = ({ [name]() { try { return snApplica(fn, this, arguments); } catch (e) { throw pulisci(e); } } })[name];
      travesti(m, orig);
      snApplica(snWmSet, mascherate, [m, 'function ' + name + '() { [native code] }']);
    } catch (e) {}
    return m;
  }
  function mascheraToString() {
    var FP = Function.prototype, oStr = FP.toString;
    FP.toString = maschera(function toString() {
      return (typeof this === 'function' && snApplica(snWmGet, mascherate, [this])) || snApplica(oStr, this, arguments);
    }, oStr, 'toString');
  }`;

module.exports = { SORGENTE, PULISCI, TRAVESTI, ALTROVE, MARCA, firmato };

// Corpo iniettato nel mondo di ogni frame web e dei riquadri vuoti che si crea (page-preload.js, via riquadri-vuoti.js),
// prima dei suoi script, dove il main devia gli embed di YouTube (#755, #755.1). Non concede niente: un riquadro puntato
// da script parte già senza cookie (coi permessi di allow), e il canale pagina-lettore parla con l'origine nuova.

const Y = require('../shared/youtubeNocookie.js');

function buildYouTubeCorpo() {
  return `(function(){
  'use strict';
  var D = Object.getOwnPropertyDescriptor, def = Object.defineProperty, R = Reflect.apply, RG = Reflect.get, RS = Reflect.set;
  var URL = window.URL, P = Proxy, crea = Object.create, minuscolo = String.prototype.toLowerCase;
  var WM = WeakMap, prendi = WM.prototype.get, metti = WM.prototype.set, togli = WM.prototype.delete;
  var nativo = typeof comeNativo === 'function' ? comeNativo : function (f) { return f; };
  var pul = typeof pulisci === 'function' ? pulisci : function (e) { return e; };
  ${Y.versoNocookie.toString()}
  ${Y.origineNocookie.toString()}
  var dichiarate = new WM(); // riquadro deviato → origine di YouTube che la pagina ha scritto
  var avvolte = new WM();    // finestra vera → la sua finta, finché il riquadro resta deviato
  var attesi = new WM();     // finestra vera → origine a cui la pagina ha scritto
  var poste = new WM();      // finestra vera → il suo postMessage che porta l'origine nuova
  var funzioni = new WM();
  var nomeDi = (D(Element.prototype, 'localName') || {}).get, baseDi = (D(Node.prototype, 'baseURI') || {}).get;
  var leggi = Element.prototype.getAttribute;
  function riquadro(el) { try { return R(nomeDi, el, []) === 'iframe'; } catch (e) { return false; } }
  function origineDi(u, base) { try { return new URL(u, base).origin; } catch (e) { return ''; } }
  // Il valore da scrivere davvero: per un embed di youtube.com quello senza cookie, prima che il riquadro parta.
  function devia(el, v) {
    try {
      var s = '' + v, base = R(baseDi, el, []), n = versoNocookie(s, base);
      if (!n) { R(togli, dichiarate, [el]); return v; }
      R(metti, dichiarate, [el, origineDi(s, base)]);
      return n;
    } catch (e) { return v; }
  }
  // Uno scritto nell'HTML lo devia la rete con la stessa regola.
  function deviato(el) {
    var o = R(prendi, dichiarate, [el]);
    if (o !== undefined) return o;
    try { var s = R(leggi, el, ['src']); if (s && versoNocookie(s, R(baseDi, el, []))) return origineDi(s, R(baseDi, el, [])); } catch (e) {}
    return '';
  }
  function destinatario(d) {
    if (typeof d !== 'string' || d === '*' || d === '/') return null;
    var o = origineDi(d), n = o && origineNocookie(o);
    return n ? [o, n] : null;
  }
  function postaDi(t) {
    var f = R(prendi, poste, [t]);
    if (f) return f;
    var vero = RG(t, 'postMessage');
    f = { postMessage(messaggio, dove) {
      var a = [], i;
      for (i = 0; i < arguments.length; i++) a[i] = arguments[i];
      try {
        if (a.length > 1) {
          var opz = dove && typeof dove === 'object' ? dove : null, x = destinatario(opz ? opz.targetOrigin : dove);
          if (x) {
            R(metti, attesi, [t, x[0]]);
            if (opz) { var c = crea(null); c.targetOrigin = x[1]; if (opz.transfer !== undefined) c.transfer = opz.transfer; a[1] = c; } else a[1] = x[1];
          }
        }
      } catch (e) {}
      try { return R(RG(t, 'postMessage'), t, a); } catch (e) { throw pul(e); }
    } }.postMessage;
    nativo(f, vero, 'postMessage');
    R(metti, poste, [t, f]);
    return f;
  }
  // La finta inoltra tutto alla vera; i suoi metodi partono dalla vera, non da lei.
  var maniglia = {
    get: function (t, k) {
      if (k === 'postMessage') return postaDi(t);
      var v = RG(t, k);
      if (typeof v !== 'function') return v;
      var f = R(prendi, funzioni, [t]);
      if (!f) { f = crea(null); R(metti, funzioni, [t, f]); }
      if (!f[k] || f[k].v !== v) {
        var nome = typeof k === 'string' ? k : '';
        var m = { [nome]() { try { return R(v, t, arguments); } catch (e) { throw pul(e); } } }[nome];
        f[k] = { v: v, m: nativo(m, v, nome) };
      }
      return f[k].m;
    },
    set: function (t, k, v) { return RS(t, k, v); },
  };
  function avvolta(el, w) {
    if (!w) return w;
    if (!deviato(el)) { R(togli, avvolte, [w]); return w; }
    var p = R(prendi, avvolte, [w]);
    if (!p) { p = new P(w, maniglia); R(metti, avvolte, [w, p]); }
    return p;
  }
  function sostituisci(o, nome, x, cosa, f, simile) {
    var d = { __proto__: null, enumerable: x.enumerable, configurable: true };
    if (cosa === 'value') { d.value = nativo(f, simile, nome); d.writable = x.writable; }
    else { d.get = cosa === 'get' ? nativo(f, simile, 'get ' + nome) : x.get; d.set = cosa === 'set' ? nativo(f, simile, 'set ' + nome) : x.set; }
    try { def(o, nome, d); } catch (e) {}
  }
  var fatti = new WM();
  return function (w) {
    var IP = w.HTMLIFrameElement && w.HTMLIFrameElement.prototype, EP = w.Element && w.Element.prototype;
    var MP = w.MessageEvent && w.MessageEvent.prototype;
    if (!IP || R(prendi, fatti, [IP])) return;
    R(metti, fatti, [IP, true]);
    var x = D(IP, 'src');
    if (x && x.set) {
      var s0 = x.set;
      sostituisci(IP, 'src', x, 'set', D({ set src(v) { try { R(s0, this, [devia(this, v)]); } catch (e) { throw pul(e); } } }, 'src').set, s0);
    }
    var cw = D(IP, 'contentWindow');
    if (cw && cw.get) {
      var g0 = cw.get;
      sostituisci(IP, 'contentWindow', cw, 'get', D({ get contentWindow() {
        var v; try { v = R(g0, this, []); } catch (e) { throw pul(e); }
        try { return avvolta(this, v); } catch (e) { return v; }
      } }, 'contentWindow').get, g0);
    }
    var sa = EP && D(EP, 'setAttribute');
    if (sa && typeof sa.value === 'function') {
      var a0 = sa.value;
      sostituisci(EP, 'setAttribute', sa, 'value', { setAttribute(n, v) {
        var a = arguments;
        if (a.length > 1 && typeof n === 'string' && n.length === 3 && R(minuscolo, n, []) === 'src' && riquadro(this)) a = [n, devia(this, v)];
        try { return R(a0, this, a); } catch (e) { throw pul(e); }
      } }.setAttribute, a0);
    }
    var san = EP && D(EP, 'setAttributeNS');
    if (san && typeof san.value === 'function') {
      var n0 = san.value;
      sostituisci(EP, 'setAttributeNS', san, 'value', { setAttributeNS(ns, n, v) {
        var a = arguments;
        if (a.length > 2 && (ns === null || ns === '') && typeof n === 'string' && n.length === 3 && R(minuscolo, n, []) === 'src' && riquadro(this)) a = [ns, n, devia(this, v)];
        try { return R(n0, this, a); } catch (e) { throw pul(e); }
      } }.setAttributeNS, n0);
    }
    var so = MP && D(MP, 'source'), oo = MP && D(MP, 'origin');
    if (so && so.get && oo && oo.get) {
      var sg = so.get, og = oo.get;
      sostituisci(MP, 'source', so, 'get', D({ get source() {
        var s; try { s = R(sg, this, []); } catch (e) { throw pul(e); }
        var p = s && typeof s === 'object' ? R(prendi, avvolte, [s]) : undefined;
        return p || s;
      } }, 'source').get, sg);
      // La risposta del lettore porta l'origine a cui la pagina gli ha scritto: è quella che il suo codice controlla.
      sostituisci(MP, 'origin', oo, 'get', D({ get origin() {
        var o; try { o = R(og, this, []); } catch (e) { throw pul(e); }
        try {
          if (typeof o === 'string' && o.indexOf('youtube-nocookie.com') > 0) {
            var s = R(sg, this, []), at = s && typeof s === 'object' ? R(prendi, attesi, [s]) : undefined;
            if (at && R(prendi, avvolte, [s]) && origineNocookie(at) === o) return at;
          }
        } catch (e) {}
        return o;
      } }, 'origin').get, og);
    }
  };
})()`;
}

module.exports = { buildYouTubeCorpo };

// Corpo iniettato nel main world di ogni frame web (page-preload.js, via riquadri-vuoti.js): dice a Filo quando la pagina
// tiene acceso un microfono, una fotocamera o uno schermo, e quando li ha spenti (#4296). Una traccia fermata dalla pagina
// non manda eventi: si guarda ogni tanto, solo finché ce n'è una viva. Regole in services/ripresaInCorso.js.
'use strict';

const GUARDA_MS = 2000;

function buildTracceViveCorpo(nome) {
  return `(function(){
  'use strict';
  var NOME = ${JSON.stringify(String(nome))};
  var R = Reflect.apply, defP = Object.defineProperty, D = Object.getOwnPropertyDescriptor, Ev = window.CustomEvent;
  var manda = EventTarget.prototype.dispatchEvent, ogni = window.setInterval, basta = window.clearInterval;
  var T = window.MediaStreamTrack && window.MediaStreamTrack.prototype, S = window.MediaStream && window.MediaStream.prototype;
  if (!T || !S) return function () {};
  var statoDi = D(T, 'readyState').get, tracceDi = S.getTracks, WR = window.WeakRef, dentro = WR.prototype.deref;
  var nativo = typeof comeNativo === 'function' ? comeNativo : function (f) { return f; };
  var netto = typeof pulisci === 'function' ? pulisci : function (e) { return e; };
  // Una lista a mano di riferimenti deboli: tenerne uno forte terrebbe acceso un microfono che la pagina ha lasciato.
  var lista = null, giro = 0;
  function viva(t) { try { return !!t && R(statoDi, t, []) === 'live'; } catch (e) { return false; } }
  function dici() { try { R(manda, window, [new Ev(NOME, { __proto__: null, detail: !!lista })]); } catch (e) {} }
  function guarda() {
    var resta = null;
    for (var p = lista; p; p = p.poi) if (viva(R(dentro, p.t, []))) resta = { __proto__: null, t: p.t, poi: resta };
    lista = resta;
    if (!lista && giro) { R(basta, window, [giro]); giro = 0; dici(); }
  }
  function segui(t) {
    if (!viva(t)) return;
    lista = { __proto__: null, t: new WR(t), poi: lista };
    if (!giro) giro = R(ogni, window, [guarda, ${GUARDA_MS}]);
  }
  function seguiFlusso(s) { try { var v = R(tracceDi, s, []); for (var i = 0; i < v.length; i++) segui(v[i]); } catch (e) {} }
  function arrivato(s) { seguiFlusso(s); dici(); }
  return function (w) {
    function metti(P, n, dopo) {
      var v = P && P[n];
      if (typeof v !== 'function') return;
      var m = { [n]() {
        var r;
        try { r = R(v, this, arguments); } catch (e) { throw netto(e); }
        try { dopo(r); } catch (e) {}
        return r;
      } }[n];
      try { defP(P, n, { __proto__: null, value: nativo(m, v, n), writable: true, configurable: true, enumerable: true }); } catch (e) {}
    }
    var allora = w.Promise.prototype.then, MP = w.MediaDevices && w.MediaDevices.prototype, N = w.Navigator && w.Navigator.prototype;
    // Anche un no si dice: il sì dato da Filo può non aver acceso niente.
    function quando(p) { R(allora, p, [arrivato, dici]); }
    metti(MP, 'getUserMedia', quando);
    metti(MP, 'getDisplayMedia', quando);
    metti(w.MediaStreamTrack && w.MediaStreamTrack.prototype, 'clone', segui);
    metti(w.MediaStream && w.MediaStream.prototype, 'clone', seguiFlusso);
    // La maniera vecchia consegna il flusso a una funzione della pagina.
    ['webkitGetUserMedia', 'getUserMedia'].forEach(function (n) {
      var v = N && N[n];
      if (typeof v !== 'function') return;
      var m = { [n](c, ok, err) {
        if (arguments.length < 3 || typeof ok !== 'function' || typeof err !== 'function') return R(v, this, arguments);
        return R(v, this, [c, function (s) { arrivato(s); return R(ok, this, arguments); }, function () { dici(); return R(err, this, arguments); }]);
      } }[n];
      try { defP(N, n, { __proto__: null, value: nativo(m, v, n), writable: true, configurable: true, enumerable: true }); } catch (e) {}
    });
  };
})()`;
}

module.exports = { buildTracceViveCorpo };

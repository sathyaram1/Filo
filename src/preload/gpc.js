// Corpo iniettato nel main world di ogni frame web e dei riquadri vuoti che la pagina si crea (page-preload.js, via
// riquadri-vuoti.js), prima dei suoi script: navigator.globalPrivacyControl, gemello dell'header Sec-GPC (#753). Lo
// decide il main (cookies.js, gpcPerPagina); nei worker no, per scelta dell'owner: lì vale solo l'header.

// Sul prototipo e con un getter che somiglia al nativo, come nei browser che lo implementano.
function buildGpcCorpo() {
  return `(function(){
  'use strict';
  var D = Object.getOwnPropertyDescriptor, def = Object.defineProperty, R = Reflect.apply;
  var nativo = typeof comeNativo === 'function' ? comeNativo : function (f) { return f; };
  var nostri = new WeakSet(), haNostro = WeakSet.prototype.has, metti = WeakSet.prototype.add;
  return function (w) {
    var P;
    try { P = w.Navigator && w.Navigator.prototype; } catch (e) { return; }
    if (!P) return;
    var x = D(P, 'globalPrivacyControl');
    if (x && R(haNostro, nostri, [x.get])) return;
    // Uno per finestra, travestito su un getter nativo dello stesso prototipo: prende quello della finestra.
    var g = D({ get globalPrivacyControl() { return true; } }, 'globalPrivacyControl').get;
    var simile = D(P, 'onLine');
    nativo(g, (simile && simile.get) || g, 'get globalPrivacyControl');
    R(metti, nostri, [g]);
    try { def(P, 'globalPrivacyControl', { __proto__: null, get: g, enumerable: true, configurable: true }); } catch (e) {}
  };
})()`;
}

module.exports = { buildGpcCorpo };

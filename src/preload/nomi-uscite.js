// Corpo iniettato nel main world di ogni frame web (page-preload.js, via riquadri-vuoti.js): l'elenco dei dispositivi
// chiesto dalla pagina aspetta che Filo abbia finito di portare il suono altrove, quando i nomi delle uscite sono
// leggibili (#2406). Non concede e non toglie niente: regole in services/nomiUscite.js.
'use strict';

// Aspettare prima, non togliere i nomi dopo: un «then» messo dalla pagina sugli array vede l'elenco prima di chiunque.
const RIPROVA_MS = 50;

function buildNomiUsciteCorpo(nome) {
  return `(function(){
  'use strict';
  var NOME = ${JSON.stringify(String(nome))};
  var R = Reflect.apply, defP = Object.defineProperty, Ev = window.Event, aspetta = window.setTimeout;
  var manda = EventTarget.prototype.dispatchEvent, fermato = Object.getOwnPropertyDescriptor(Event.prototype, 'defaultPrevented').get;
  var nativo = typeof comeNativo === 'function' ? comeNativo : function (f) { return f; };
  var netto = typeof pulisci === 'function' ? pulisci : function (e) { return e; };
  function posso() {
    var e = new Ev(NOME, { __proto__: null, cancelable: true });
    R(manda, window, [e]);
    return R(fermato, e, []) === true;
  }
  function finito() { R(manda, window, [new Ev(NOME + '-fine')]); }
  return function (w) {
    return;
    var MP = w.MediaDevices && w.MediaDevices.prototype, v = MP && MP.enumerateDevices;
    if (typeof v !== 'function') return;
    var P = w.Promise, allora = P.prototype.then;
    function leggi(che, args) {
      if (!posso()) return new P(function (ok) { R(aspetta, window, [function () { ok(leggi(che, args)); }, ${RIPROVA_MS}]); });
      var p;
      try { p = R(v, che, args); } catch (e) { finito(); throw netto(e); }
      try { R(allora, p, [finito, finito]); } catch (e) {}
      return p;
    }
    var m = { enumerateDevices() { return leggi(this, arguments); } }.enumerateDevices;
    try { defP(MP, 'enumerateDevices', { __proto__: null, value: nativo(m, v, 'enumerateDevices'), writable: true, configurable: true, enumerable: true }); } catch (e) {}
  };
})()`;
}

module.exports = { buildNomiUsciteCorpo };

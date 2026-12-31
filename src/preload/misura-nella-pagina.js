// Fa calcolare lo stile al mondo della pagina, dove la sua CSP vale (shared/aStileFatto.js), senza che lei se ne accorga:
// funzioni prese prima dei suoi script (patterns/il-codice-di-filo-nella-pagina-usa-solo-funzioni-prese-prima-di-lei.md).
// Prova: tests/sfondo-senza-richieste.spec.mjs.
'use strict';

const { firmato } = require('./sembraNativa.js');

function sorgente(nome) {
  return `(function () {
  var R = Reflect.apply, D = Object.getOwnPropertyDescriptor, doc = document;
  var radice = D(Document.prototype, 'documentElement').get, misura = Element.prototype.getBoundingClientRect;
  var ferma = Event.prototype.stopImmediatePropagation, detto = Event.prototype.preventDefault;
  addEventListener(${JSON.stringify(nome)}, function (e) {
    R(ferma, e, []);
    var el = R(radice, doc, []);
    if (el) R(misura, el, []);
    R(detto, e, []);
  }, true);
})();`;
}

// Torna `misura()`: vera se la pagina ha calcolato, falsa dove il codice non è arrivato (un riquadro senza script).
function installa({ webFrame } = {}) {
  const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  webFrame.executeJavaScript(firmato(sorgente(nome)), false).catch(() => {});
  return () => !window.dispatchEvent(new Event(nome, { cancelable: true }));
}

module.exports = { installa };

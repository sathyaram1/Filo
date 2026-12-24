// La pagina costruita prima del clic (#1986) finché nessuno la guarda: niente media, dialoghi, notifiche né richieste di
// passkey, e i content script di Filo aspettano. La vista la decide src/main/tabs/paginaPrecostruita.js. Prove:
// tests/pagina-precostruita.spec.mjs.
'use strict';

const { firmato } = require('./sembraNativa.js');

// L'argomento delle sole viste nate nascoste: le altre non chiedono niente al main.
const ARGOMENTO = '--filo-al-buio';
// Filo si monta comunque, anche se l'avviso del main non arriva: più di quanto il main aspetti il disegno.
const DISEGNO_MS = 600;

// Nel mondo della pagina, prima dei suoi script. Chi si è tenuto un sostituto lo ritrova che fa come il nativo appena la
// pagina è davanti. Un dialogo o una notifica non si possono rimandare: la pagina si butta, e il clic la ricarica.
function sorgente(nome) {
  return `(function () {
  var NOME = ${JSON.stringify(nome)}, buio = true, dopo = [], rimetti = [];
  var manda = EventTarget.prototype.dispatchEvent, ascolta = EventTarget.prototype.addEventListener, CE = CustomEvent, E = Event;
  function scarta(perche) {
    try { manda.call(document, new CE(NOME + '-scarta', { detail: perche })); } catch (e) {}
    throw new DOMException('The page is being prerendered', 'InvalidStateError');
  }
  function metti(o, k, fai) {
    try {
      var d = o && Object.getOwnPropertyDescriptor(o, k), vero = o && o[k];
      if (typeof vero !== 'function' || (d && !d.configurable)) return;
      var mio = fai(vero);
      Object.defineProperty(o, k, { value: mio, writable: true, enumerable: d ? d.enumerable : true, configurable: true });
      rimetti.push(function () { if (o[k] === mio) { if (d) Object.defineProperty(o, k, d); else delete o[k]; } });
    } catch (e) {}
  }
  function ferma(perche) {
    return function (vero) { return function () { if (buio) scarta(perche); return vero.apply(this, arguments); }; };
  }
  function rimanda(vero) {
    return function () {
      if (!buio) return vero.apply(this, arguments);
      var chi = this, con = arguments;
      return new Promise(function (ok, no) {
        dopo.push(function () { try { Promise.resolve(vero.apply(chi, con)).then(ok, no); } catch (e) { no(e); } });
      });
    };
  }
  ['alert', 'confirm', 'prompt', 'print'].forEach(function (k) { metti(window, k, ferma('dialogo')); });
  metti(window, 'Notification', function (vero) {
    return new Proxy(vero, { construct: function (t, a, n) { if (buio) scarta('notifica'); return Reflect.construct(t, a, n); } });
  });
  if (window.ServiceWorkerRegistration) metti(ServiceWorkerRegistration.prototype, 'showNotification', ferma('notifica'));
  if (window.CredentialsContainer) ['get', 'create'].forEach(function (k) { metti(CredentialsContainer.prototype, k, rimanda); });
  if (window.SpeechSynthesis) metti(SpeechSynthesis.prototype, 'speak', rimanda);
  var pausa = HTMLMediaElement.prototype.pause, suona = HTMLMediaElement.prototype.play;
  metti(HTMLMediaElement.prototype, 'play', rimanda);
  // Un video con autoplay parte senza chiamare play().
  ascolta.call(document, 'play', function (e) {
    var m = e.target;
    if (!buio || !(m instanceof HTMLMediaElement)) return;
    pausa.call(m);
    dopo.push(function () { var p = suona.call(m); if (p && p.catch) p.catch(function () {}); });
  }, true);
  try { Object.defineProperty(document, 'prerendering', { get: function () { return buio; }, configurable: true, enumerable: true }); } catch (e) {}
  ascolta.call(document, NOME + '-accesa', function () {
    if (!buio) return;
    buio = false;
    rimetti.forEach(function (f) { try { f(); } catch (e) {} });
    try { delete document.prerendering; } catch (e) {}
    dopo.splice(0).forEach(function (f) { try { f(); } catch (e) {} });
    try { manda.call(document, new E('prerenderingchange')); } catch (e) {}
  }, { once: true });
})();`;
}

// `dopo(fn)`: subito in una pagina normale, all'accensione in una al buio.
function crea({ ipcRenderer, webFrame, finestra, argomenti = [], sottoriquadro = false }) {
  const attesa = [];
  let buio = false;
  const dopo = (fn) => { if (buio) attesa.push(fn); else fn(); };
  if (!argomenti.includes(ARGOMENTO)) return { dopo };
  let stato = null;
  try { stato = ipcRenderer.sendSync('filo:pagina-al-buio', String(finestra.location.href || '')); } catch (_) {}
  if (!sottoriquadro && stato && Array.isArray(stato.semina)) {
    require('./memoria-del-sito.js').sistemaMemoria(finestra, { seminaSessione: stato.semina });
  }
  buio = !!(stato && stato.buio);
  if (!buio) return { dopo };
  const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { webFrame.executeJavaScript(firmato(sorgente(nome)), false).catch(() => {}); } catch (_) {}
  finestra.document.addEventListener(`${nome}-scarta`, (e) => {
    if (buio) ipcRenderer.send('filo:pagina-al-buio-scarta', String((e && e.detail) || ''));
  });
  ipcRenderer.once('filo:pagina-accesa', () => {
    buio = false;
    try { finestra.document.dispatchEvent(new CustomEvent(`${nome}-accesa`)); } catch (_) {}
    // Prima la pagina a schermo, poi Filo: montarlo costa quanto il primo disegno, e l'utente guarda quello. Che sia
    // disegnata lo dice il main: contati qui, i fotogrammi si perdevano la corsa col montaggio una volta su cinque.
    const monta = () => { for (const fn of attesa.splice(0)) { try { fn(); } catch (e) { console.error('[Filo CS] pagina accesa', e); } } };
    ipcRenderer.once('filo:pagina-disegnata', monta);
    finestra.setTimeout(monta, DISEGNO_MS);
  });
  return { dopo };
}

module.exports = { crea, sorgente, ARGOMENTO };

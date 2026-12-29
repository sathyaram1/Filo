// La pagina costruita prima del clic (#1986) finché nessuno la guarda: niente media, dialoghi, notifiche né richieste di
// passkey, e i content script di Filo aspettano. Avvisi, notifiche e permessi li ferma anche il main, con la vista
// (src/main/tabs/paginaPrecostruita.js). Prove: tests/pagina-precostruita.spec.mjs.
'use strict';

// L'argomento delle sole viste nate nascoste: le altre non chiedono niente al main.
const ARGOMENTO = '--filo-al-buio';
// Filo si monta comunque, anche se l'avviso del main non arriva: più di quanto il main aspetti il disegno.
const DISEGNO_MS = 600;

// Il corpo per la pagina e i riquadri vuoti che si crea (riquadri-vuoti.js), prima dei suoi script. Chi si è tenuto un
// sostituto lo ritrova che fa come il nativo appena la pagina è davanti. Un dialogo o una notifica non si possono
// rimandare: la pagina si butta, e il clic la ricarica.
// Regole: patterns/il-codice-di-filo-nella-pagina-usa-solo-funzioni-prese-prima-di-lei.md
function costruisciCorpo(scarta, accesa) {
  return `(function () {
  'use strict';
  var R = Reflect.apply, costruisci = Reflect.construct, D = Object.getOwnPropertyDescriptor, def = Object.defineProperty;
  var P = Promise, Px = Proxy, DE = DOMException, CE = CustomEvent, Ev = Event, pagina = document, buio = true;
  var manda = EventTarget.prototype.dispatchEvent, ascolta = EventTarget.prototype.addEventListener;
  var bersaglio = D(Event.prototype, 'target').get;
  var nativo = typeof comeNativo === 'function' ? comeNativo : function (f) { return f; };
  // Una lista senza metodi degli array: il push della pagina riceverebbe le azioni rimandate, e le farebbe al buio.
  function lista() {
    var capo = { __proto__: null, fai: null, poi: null }, coda = capo;
    return {
      __proto__: null,
      metti: function (f) { coda = coda.poi = { __proto__: null, fai: f, poi: null }; },
      svuota: function () { for (var n = capo.poi; n; n = n.poi) { try { n.fai(); } catch (e) {} } capo.poi = null; coda = capo; },
    };
  }
  var dopo = lista(), rimetti = lista();
  function scarta(perche) {
    R(manda, pagina, [new CE(${JSON.stringify(scarta)}, { __proto__: null, detail: perche })]);
    throw new DE('The page is being prerendered', 'InvalidStateError');
  }
  function metti(o, k, fai) {
    try {
      var d = o && D(o, k), vero = o && o[k];
      if (typeof vero !== 'function' || (d && !d.configurable)) return;
      var mio = fai(vero, k);
      def(o, k, { __proto__: null, value: mio, writable: true, enumerable: d ? d.enumerable : true, configurable: true });
      rimetti.metti(function () { if (o[k] === mio) { if (d) def(o, k, d); else delete o[k]; } });
    } catch (e) {}
  }
  function ferma(perche) {
    return function (vero, k) {
      return nativo({ [k]() { if (buio) scarta(perche); return R(vero, this, arguments); } }[k], vero, k);
    };
  }
  function rimanda(vero, k) {
    return nativo({ [k]() {
      if (!buio) return R(vero, this, arguments);
      var chi = this, con = arguments;
      return new P(function (ok, no) { dopo.metti(function () { try { ok(R(vero, chi, con)); } catch (e) { no(e); } }); });
    } }[k], vero, k);
  }
  R(ascolta, pagina, [${JSON.stringify(accesa)}, function () {
    if (!buio) return;
    buio = false;
    rimetti.svuota();
    dopo.svuota();
    R(manda, pagina, [new Ev('prerenderingchange')]);
  }]);
  return function (w) {
    if (!buio) return;
    metti(w, 'alert', ferma('dialogo'));
    metti(w, 'confirm', ferma('dialogo'));
    metti(w, 'prompt', ferma('dialogo'));
    metti(w, 'print', ferma('dialogo'));
    if (w.Notification) {
      var N = new Px(w.Notification, { __proto__: null, construct: function (t, a, n) { if (buio) scarta('notifica'); return costruisci(t, a, n); } });
      metti(w, 'Notification', function () { return N; });
      metti(w.Notification.prototype, 'constructor', function () { return N; });
    }
    if (w.ServiceWorkerRegistration) metti(w.ServiceWorkerRegistration.prototype, 'showNotification', ferma('notifica'));
    if (w.CredentialsContainer) { metti(w.CredentialsContainer.prototype, 'get', rimanda); metti(w.CredentialsContainer.prototype, 'create', rimanda); }
    if (w.SpeechSynthesis) metti(w.SpeechSynthesis.prototype, 'speak', rimanda);
    var M = w.HTMLMediaElement.prototype, pausa = M.pause, suona = M.play, d = w.document;
    metti(M, 'play', rimanda);
    // Un video con autoplay parte senza chiamare play(). La pausa fallisce su ciò che non è un lettore.
    R(ascolta, d, ['play', function (e) {
      if (!buio) return;
      var m = R(bersaglio, e, []);
      try { R(pausa, m, []); } catch (x) { return; }
      dopo.metti(function () { R(suona, m, []).catch(function () {}); });
    }, true]);
    try {
      def(d, 'prerendering', { __proto__: null, get: function () { return buio; }, configurable: true, enumerable: true });
      rimetti.metti(function () { delete d.prerendering; });
    } catch (e) {}
  };
})()`;
}

const nomeSegreto = () => `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

// `dopo(fn)`: subito in una pagina normale, all'accensione in una al buio. `corpo`: da mettere nella pagina, se è al buio.
function crea({ ipcRenderer, finestra, argomenti = [], sottoriquadro = false }) {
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
  // Due nomi senza legame: chi scoprisse quello con cui la pagina parla a Filo non saprebbe accenderla.
  const scarta = nomeSegreto();
  const accesa = nomeSegreto();
  finestra.document.addEventListener(scarta, (e) => {
    if (buio) ipcRenderer.send('filo:pagina-al-buio-scarta', String((e && e.detail) || ''));
  });
  ipcRenderer.once('filo:pagina-accesa', () => {
    buio = false;
    try { finestra.document.dispatchEvent(new CustomEvent(accesa)); } catch (_) {}
    // Prima la pagina a schermo, poi Filo: montarlo costa quanto il primo disegno, e l'utente guarda quello. Che sia
    // disegnata lo dice il main: contati qui, i fotogrammi si perdevano la corsa col montaggio una volta su cinque.
    const monta = () => { for (const fn of attesa.splice(0)) { try { fn(); } catch (e) { console.error('[Filo CS] pagina accesa', e); } } };
    ipcRenderer.once('filo:pagina-disegnata', monta);
    finestra.setTimeout(monta, DISEGNO_MS);
  });
  return { dopo, corpo: costruisciCorpo(scarta, accesa) };
}

module.exports = { crea, ARGOMENTO };

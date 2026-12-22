// Sonda nel mondo della pagina che tiene gli alberi chiusi dei componenti del sito (#472): risponde al mondo di Filo
// se uno di loro non ha niente da leggere, così una decorazione non fa dire «tradotta solo in parte». Non legge altro
// e non dice cosa c'è dentro. La chiede extractContext.js; regole in tests/translate-page.spec.mjs (#472).
'use strict';

const path = require('node:path');
const { SORGENTE: SEMBRA_NATIVA, firmato } = require('./sembraNativa.js');

// Cosa è testo da tradurre e dove la traduzione si ferma lo dice constants.js: qui dentro arriva il sorgente di quelle
// regole, non una copia (#1290.2, #1290.6). Sentinella: tests/unit/ombreChiuse.test.mjs.
function regole() {
  if (!globalThis.SN_CONST) require(path.join(__dirname, '..', 'shared', 'constants.js'));
  const { costanti, funzioni } = globalThis.SN_CONST.TRADUZIONE_IN_PAGINA;
  return Object.entries(costanti).map(([k, v]) => `var ${k} = ${JSON.stringify(v)};`).concat(funzioni.map(String)).join('\n  ');
}

function sorgenteSonda(nome) {
  const n = JSON.stringify(String(nome));
  return `(function(){
  'use strict';
  var EP = typeof Element === 'function' && Element.prototype;
  if (!EP || typeof EP.attachShadow !== 'function') return;
  var NOME = ${n};
  var oAttach = EP.attachShadow, radici = new WeakMap();
  var oAdd = EventTarget.prototype.addEventListener;
  var oStop = Event.prototype.stopImmediatePropagation, oPrevent = Event.prototype.preventDefault;
  var oPath = Event.prototype.composedPath;
  // Di un riquadro o di un oggetto incorporato da qui non si legge il contenuto: non è testo, ma nemmeno vuoto.
  var INCORPORATI = { IFRAME: 1, FRAME: 1, OBJECT: 1, EMBED: 1, PORTAL: 1 };
  ${SEMBRA_NATIVA}
  ${regole()}
  // La lettura che ferma la traduzione sopra di \`el\`, o 'tutto' se ci arriva. Un grafico o del codice vincono su un
  // «non tradurre»: un riquadro lì dentro non è niente da leggere.
  function letturaSopra(el) {
    var esito = 'tutto';
    for (var su = el.parentElement; su; su = su.parentElement) {
      var l = letturaTraduzione(su);
      if (l === 'etichette') return l;
      if (l !== 'tutto') esito = l;
    }
    return esito;
  }
  // 2 testo che si legge, anche negli alberi annidati; 1 solo incorporati (o troppo fondo per saperlo); 0 niente.
  function leggibile(radice, prof) {
    if (!radice || prof > 8) return 1;
    var tutti;
    try { tutti = radice.querySelectorAll('*'); } catch (e) { return 1; }
    if (testoDaTradurre(testoProprio(radice))) return 2;
    var esito = 0;
    for (var j = 0; j < tutti.length; j++) {
      var el = tutti[j];
      var sopra = letturaSopra(el);
      if (sopra === 'etichette') continue;
      if (INCORPORATI[String(el.tagName || '').toUpperCase()]) esito = 1;
      var lettura = letturaTraduzione(el);
      if (sopra !== 'tutto' || lettura === 'niente') continue;
      if (etichetteDaTradurre(el)) return 2;
      if (lettura !== 'tutto') continue;
      if (testoDaTradurre(testoProprio(el))) return 2;
      var dentro = el.shadowRoot || radici.get(el);
      if (dentro) {
        var d = leggibile(dentro, prof + 1);
        if (d === 2) return 2;
        if (d) esito = 1;
      }
    }
    return esito;
  }
  // La domanda può partire da dentro un componente aperto: a questa altezza il bersaglio è già il suo ospite.
  function chiesto(e) {
    try { var p = oPath.call(e); if (p && p[0]) return p[0]; } catch (x) {}
    return e.target;
  }
  try {
    EP.attachShadow = maschera(function attachShadow(init) {
      var r = oAttach.apply(this, arguments);
      try { if (init && init.mode === 'closed') radici.set(this, r); } catch (e) {}
      return r;
    }, oAttach, 'attachShadow');
    mascheraToString();
    // Una domanda per risposta: annullato vuol dire sì. NOME «è vuoto?», NOME+'r' «solo incorporati?», NOME+'t' «testo?».
    var RISPOSTE = [['', 0], ['r', 1], ['t', 2]];
    RISPOSTE.forEach(function (q) {
      oAdd.call(window, NOME + q[0], function (e) {
        var r = radici.get(chiesto(e));
        oStop.call(e);
        if (r && leggibile(r, 0) === q[1]) oPrevent.call(e);
      }, true);
    });
  } catch (e) {}
})();`;
}

// In ogni frame, prima degli script del sito: anche un riquadro incorporato ha i suoi componenti. Il nome segreto resta
// nel mondo di Filo.
function installa({ webFrame } = {}) {
  const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { webFrame.executeJavaScript(firmato(sorgenteSonda(nome)), false).catch(() => {}); } catch (_) { return null; }
  globalThis.SN_OMBRE_CHIUSE = nome;
  return nome;
}

module.exports = { installa, sorgenteSonda };

// Il media che la pagina suona fuori dal documento (`new Audio(blob)`, il vocale di WhatsApp Web): una sonda nel mondo
// della pagina ne passa l'indirizzo al mondo di Filo con un evento dal nome segreto, perché «Trascrivi» lo trovi (#1660).
// Zittisce e ferma solo il primo play() dopo NOME+'-avvia' (#1815.4). Prova in tests/trascrivi-audio.spec.mjs.
'use strict';

const { SORGENTE: SEMBRA_NATIVA, firmato } = require('./sembraNativa.js');

// Rete di sicurezza se il mondo di Filo non manda il 'via': un play() dell'utente molto dopo non va zittito.
const ARMATA_MS = 30000;

function sorgenteSonda(nome) {
  const n = JSON.stringify(String(nome));
  return `(function(){
  'use strict';
  var MP = typeof HTMLMediaElement === 'function' && HTMLMediaElement.prototype;
  if (!MP || typeof MP.play !== 'function') return;
  var NOME = ${n}, oPlay = MP.play, oPause = MP.pause, oDispatch = EventTarget.prototype.dispatchEvent, CE = CustomEvent;
  var armata = 0;
  ${SEMBRA_NATIVA}
  try {
    EventTarget.prototype.addEventListener.call(window, NOME + '-avvia', function (e) {
      armata = e && e.detail === 'arma' ? Date.now() + ${ARMATA_MS} : 0;
    });
    MP.play = maschera(function play() {
      var el = this, src = '', muto = false, prima = false;
      try {
        src = el.currentSrc || el.src || '';
        // Un video della pagina che parte da sé intanto (un'anteprima) non è il vocale chiesto.
        if (src && armata > Date.now() && (el.tagName === 'AUDIO' || !el.isConnected)) {
          armata = 0; muto = true; prima = el.muted; el.muted = true;
        } else if (src && !el.isConnected) oDispatch.call(window, new CE(NOME, { detail: String(src) }));
      } catch (e) {}
      var p = oPlay.apply(el, arguments);
      if (muto) {
        var fine = function () {
          try { oPause.call(el); el.currentTime = 0; el.muted = prima; } catch (e) {}
          try { oDispatch.call(window, new CE(NOME + '-avviato', { detail: String(src) })); } catch (e) {}
        };
        if (p && typeof p.then === 'function') p.then(fine, fine); else fine();
      }
      return p;
    }, oPlay, 'play');
    mascheraToString();
  } catch (e) {}
})();`;
}

// Nel frame che la carica, prima degli script del sito. Il nome segreto resta nel mondo di Filo.
function installa({ webFrame } = {}) {
  const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { webFrame.executeJavaScript(firmato(sorgenteSonda(nome)), false).catch(() => {}); } catch (_) { return null; }
  globalThis.SN_MEDIA_STACCATI = nome;
  return nome;
}

module.exports = { installa, sorgenteSonda };

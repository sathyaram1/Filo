// La sonda dei lettori nel mondo della pagina, che parla al mondo di Filo con eventi dal nome segreto: l'indirizzo di chi
// suona fuori dal documento per «Trascrivi» (#1660), e chi ha suonato per ultimo per «rimettimi la musica» (#1686.2).
// Zittisce solo il primo play() dopo NOME+'-avvia' (#1815.4). Prove: tests/trascrivi-audio, tests/chat-riprendi-audio.
'use strict';

require('../shared/audioState.js');
const { SORGENTE: SEMBRA_NATIVA, firmato } = require('./sembraNativa.js');

// Rete di sicurezza se il mondo di Filo non manda il 'via': un play() dell'utente molto dopo non va zittito.
const ARMATA_MS = 30000;
const COMANDI = ['stato', 'riprendi', 'ferma'];

function sorgenteSonda(nome) {
  const n = JSON.stringify(String(nome));
  return `(function(){
  'use strict';
  var MP = typeof HTMLMediaElement === 'function' && HTMLMediaElement.prototype;
  if (!MP || typeof MP.play !== 'function') return;
  var NOME = ${n}, oPlay = MP.play, oPause = MP.pause, oDispatch = EventTarget.prototype.dispatchEvent, CE = CustomEvent;
  var oAdd = EventTarget.prototype.addEventListener, ora = Date.now;
  var ME = MouseEvent, oRadice = Node.prototype.getRootNode;
  var armata = 0;
  ${SEMBRA_NATIVA}

  // I lettori in corsa (una lista a mano: i metodi degli array la pagina li può riscrivere) e l'ultimo che si è fermato.
  var vivi = null, ultimo = null, ultimoDentro = false, ultimoAlle = 0, fineAlle = 0, fineBreve = false, zittito = null;
  // Il volume non conta: molti lettori sfumano a zero prima della pausa.
  function sentito(el) { return !el.muted; }
  function breve(el) { return !el.loop && el.duration > 0 && el.duration * 1000 < ${globalThis.SN_AUDIO_STATE.AVVISO_MS}; }
  function voce(el) { for (var p = vivi; p; p = p.poi) if (p.el === el) return p; return null; }
  function partito(el) {
    spazza();
    if (!voce(el)) vivi = { __proto__: null, el: el, dal: ora(), poi: vivi };
  }
  function fermato(el) {
    var prima = null, p = vivi;
    while (p && p.el !== el) { prima = p; p = p.poi; }
    if (!p) return;
    if (prima) prima.poi = p.poi; else vivi = p.poi;
    if (zittito === el) { zittito = null; return; }
    if (!sentito(el)) return;
    fineAlle = ora();
    fineBreve = breve(el);
    if (!fineBreve) { ultimo = el; ultimoDentro = el.isConnected; ultimoAlle = fineAlle; }
  }
  // Chi si è fermato senza dirlo (la pagina gli ha cambiato il file) o non l'ha ancora detto.
  function spazza() { for (var p = vivi, poi; p; p = poi) { poi = p.poi; if (p.el.paused || p.el.ended) fermato(p.el); } }
  function suPartito() { try { partito(this); } catch (e) {} }
  function suFermato() { try { fermato(this); } catch (e) {} }
  function segui(el) {
    oAdd.call(el, 'playing', suPartito);
    oAdd.call(el, 'pause', suFermato);
  }
  // Il lettore da rimettere. Uno che la pagina ha tolto dal documento non lo è più: suonerebbe senza che si veda dove.
  function daRiprendere() {
    if (ultimo && ((ultimoDentro && !ultimo.isConnected) || !(ultimo.currentSrc || ultimo.src || ultimo.srcObject))) ultimo = null;
    return ultimo;
  }
  function inCorsa() {
    for (var p = vivi; p; p = p.poi) if (sentito(p.el) && !breve(p.el) && (!ultimo || p.dal >= ultimoAlle)) return p;
    return null;
  }
  function rispondi(cosa, v) { try { oDispatch.call(window, new CE(NOME + '-' + cosa + '-detto', { detail: String(v) })); } catch (e) {} }
  function stato() {
    spazza();
    var el = daRiprendere(), p = inCorsa();
    return (p ? p.dal : el ? ultimoAlle : 0) + '|' + fineAlle + '|' + (fineBreve ? 1 : 0);
  }
  function riprendi() {
    spazza();
    var el = daRiprendere();
    if (inCorsa()) return rispondi('riprendi', 'suona');
    if (!el) return rispondi('riprendi', 'nessuno');
    function fine() { rispondi('riprendi', el.paused ? 'bloccato' : 'suona'); }
    var r = oPlay.call(el);
    if (r && typeof r.then === 'function') r.then(fine, function () { rispondi('riprendi', 'bloccato'); }); else fine();
  }
  function ferma() {
    var quanti = 0;
    for (var p = vivi, poi; p; p = poi) { poi = p.poi; if (!p.el.paused && !p.el.ended) { oPause.call(p.el); quanti += 1; } }
    return quanti;
  }

  try {
    oAdd.call(window, NOME + '-avvia', function (e) {
      armata = e && e.detail === 'arma' ? Date.now() + ${ARMATA_MS} : 0;
    });
    oAdd.call(window, NOME + '-stato', function () { rispondi('stato', stato()); });
    oAdd.call(window, NOME + '-riprendi', riprendi);
    oAdd.call(window, NOME + '-ferma', function () { rispondi('ferma', ferma()); });
    // Un lettore del documento può partire senza play(): dai comandi del browser, o da sé.
    oAdd.call(window, 'playing', function (e) {
      try { if (e.isTrusted && e.target instanceof HTMLMediaElement) { segui(e.target); partito(e.target); } } catch (x) {}
    }, true);
    MP.play = maschera(function play() {
      var el = this, src = '', muto = false, prima = false;
      try {
        segui(el);
        if (zittito === el) zittito = null;
        src = el.currentSrc || el.src || '';
        // Un video della pagina che parte da sé intanto (un'anteprima) non è il vocale chiesto.
        if (src && armata > Date.now() && (el.tagName === 'AUDIO' || !el.isConnected)) {
          armata = 0; muto = true; zittito = el; prima = el.muted; el.muted = true;
        } else if (src && !el.isConnected) oDispatch.call(window, new CE(NOME, { detail: String(src) }));
        // Fuori dal documento o in un componente il lettore stesso, per il suo volume (volume-scheda.js): fra i due mondi
        // passa solo un nodo, come relatedTarget.
        if (!muto && (!el.isConnected || oRadice.call(el) !== document)) oDispatch.call(window, new ME(NOME + '-lettore', { relatedTarget: el }));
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
function installa({ webFrame, ipcRenderer } = {}) {
  const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { webFrame.executeJavaScript(firmato(sorgenteSonda(nome)), false).catch(() => {}); } catch (_) { return null; }
  globalThis.SN_MEDIA_STACCATI = nome;
  if (ipcRenderer) ipcRenderer.on('filo:lettori', (_e, d) => comanda(nome, ipcRenderer, d || {}));
  return nome;
}

// Lato main: src/main/tabs/lettoriDellaPagina.js.
function comanda(nome, ipcRenderer, { id, cosa }) {
  if (!COMANDI.includes(cosa)) return;
  // Il clic finto libera il blocco dell'autoplay delle schede riaperte (#145), come PREMI_PLAY_JS nel main.
  if (cosa === 'riprendi') { try { window.dispatchEvent(new Event('pointerdown')); } catch (_) {} }
  window.addEventListener(`${nome}-${cosa}-detto`, (e) => ipcRenderer.send('filo:lettori-esito', id, String(e.detail)), { once: true });
  window.dispatchEvent(new CustomEvent(`${nome}-${cosa}`));
}

module.exports = { installa, sorgenteSonda };

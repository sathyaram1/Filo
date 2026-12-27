// La home come chat accanto a una pagina (#2259, ?accanto=1): solo il filo e la casella, la X che la chiude, e quello che
// il main le porta (la selezione come riferimento, la spiegazione da mandare). Non ha stato suo: usa quello della home.
// Regole: patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md

'use strict';

function avviaAccanto() {
  document.documentElement.classList.add('dash-accanto');
  const T = self.SN_TASTI;
  const chiudi = document.createElement('button');
  chiudi.type = 'button';
  chiudi.className = 'dash-accanto-chiudi';
  chiudi.textContent = '×';
  chiudi.setAttribute('aria-label', 'Chiudi la chat');
  let tasto = '';
  try { tasto = T.etichettaFilo(T.scorciatoiaFilo('open-help-sidebar')); } catch (_) { tasto = ''; }
  chiudi.title = tasto ? `Chiudi (${tasto})` : 'Chiudi';
  chiudi.addEventListener('click', () => { send({ type: MSG.CHAT_ACCANTO_CHIUDI }).catch(() => {}); });
  document.getElementById('center').appendChild(chiudi);

  minutiCliccabili();

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === MSG.CHAT_ACCANTO_FUOCO) { inputEl.focus(); return; }
    if (msg?.type !== MSG.CHAT_ACCANTO_PREPARA) return;
    // Prima che la home abbia finito di aprirsi un messaggio troverebbe la conversazione ancora da scegliere.
    Promise.race([avvioFinito, new Promise((ok) => { setTimeout(ok, 5000); })]).then(() => {
      if (msg.riferimento) aggiungiRiferimento(msg.riferimento);
      // La spiegazione parte da sola solo se il main l'ha chiesta (gesto vero sulla scelta); se no resta nella casella.
      if (typeof msg.invia === 'string' && msg.invia) submitMessage(msg.invia).catch(() => {});
      else inputEl.focus();
    });
  });
}

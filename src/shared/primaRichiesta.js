// La richiesta dell'elenco che una pagina di Filo mostra, mandata appena si conosce il messaggio e non dopo tutti gli
// altri script: `<script src="filo://shared/primaRichiesta.js" data-tipo="…" data-scade="…">` subito dopo messages.js.
(function (global) {
  'use strict';
  const { tipo, scade } = document.currentScript.dataset;
  const { MSG } = global.SN_MSG;
  let risposta = null;
  // Un cambio arrivato mentre la pagina si compone la rende vecchia: chi la prende ne chiede una nuova.
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG[scade]) risposta = null; });
  try { risposta = chrome.runtime.sendMessage({ type: MSG[tipo] }); risposta.catch(() => {}); } catch (_) { risposta = null; }
  /** La risposta anticipata, una volta sola; null se non c'è, è scaduta o già presa. */
  global.SN_PRIMA_RICHIESTA = async () => {
    const mia = risposta;
    if (!mia) return null;
    let r = null;
    try { r = await mia; } catch (_) {}
    const buona = mia === risposta;
    if (buona) risposta = null;
    return buona ? r : null;
  };
})(window);

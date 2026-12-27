// Electron tiene un solo ascolto onHeadersReceived per sessione: chi si aggancia dopo toglierebbe quello di prima.
// Chi vuole leggere o cambiare le intestazioni di una risposta si aggiunge qui, col suo nome, e gli altri restano.
'use strict';

const perSessione = new WeakMap();

// `fn(dettagli)` → {} o { responseHeaders, statusLine?, cancel? }; ognuno vede le intestazioni già cambiate da chi è prima.
function aggiungi(ses, nome, fn) {
  if (!ses || !ses.webRequest || typeof ses.webRequest.onHeadersReceived !== 'function') return;
  let ascolti = perSessione.get(ses);
  if (ascolti) { ascolti.set(nome, fn); return; }
  ascolti = new Map([[nome, fn]]);
  perSessione.set(ses, ascolti);
  ses.webRequest.onHeadersReceived((d, callback) => {
    let esito = {};
    for (const f of ascolti.values()) {
      let r = null;
      try { r = f(esito.responseHeaders ? { ...d, responseHeaders: esito.responseHeaders } : d); } catch (_) {}
      if (r && typeof r === 'object') esito = { ...esito, ...r };
    }
    callback(esito);
  });
}

module.exports = { aggiungi };

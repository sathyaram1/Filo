// Da dove arriva la richiesta: la porta unica del confine d'origine (#583).
// Il canale è uno solo: shell, pagine filo:// e content script dei siti. Per le cose con
// potere «chi sei» non basta: con una sessione aperta si vota e si spende al posto altrui.

const { navigazioneVersoFilo } = require('../navigazioneVersoFilo');

// Vale come Filo chi ha una vista di Filo: la barra, una scheda interna, la home pronta, una vista segnata (una scheda
// interna che si chiude, una cattura). L'indirizzo non basta: la
// finestrella di accesso e le schede del web girano col preload delle pagine web anche su un filo:// (#1506). PURA.
function vistaInterna({ isShell = false, riserva = false, tab = null, segnata = false } = {}) {
  if (isShell || riserva) return true;
  return tab ? tab.isInternal === true : segnata === true;
}

// L'indirizzo che fa da origine ai servizi. Un mittente come lo costruisce senderInfo porta `interna`; uno fatto a mano
// (test, chiamate interne) no, e conta il suo indirizzo. PURA.
function origineDi(sender) {
  const u = String((sender && ((sender.tab && sender.tab.url) || sender.url)) || '');
  return sender && sender.interna === false && /^filo:/i.test(u) ? '' : u;
}

// Un indirizzo di pagina che non è di Filo: un sito, un file del computer (#1905), una pagina vuota. Vuoto è una
// chiamata interna. PURA.
function paginaNonDiFilo(url) {
  const u = String(url || '');
  return !!u && !/^filo:/i.test(u);
}

// La richiesta viene da una pagina che non è di Filo. I cancelli che tengono i siti fuori da memoria, conversazioni,
// fonti pulite e uscite chiedono a questo, mai allo schema http: un file:// li scavalcava (#1905). PURA.
function daPaginaNonDiFilo(sender) {
  if (!sender || sender.isShell) return false;
  if (sender.interna === false) return true;
  return paginaNonDiFilo((sender.tab && sender.tab.url) || sender.url);
}

/** La richiesta arriva da una superficie di Filo? PURA. */
function daFilo(origin, sender) {
  if (sender && sender.interna === false) return false;
  return String(origin || '').startsWith('filo://') || !!(sender && sender.isShell);
}

// Un sito, o un content script che lui guida, apre una pagina di Filo solo col clic dell'utente, come quello sul menu
// di Filo che la pagina non può fingere (#1506): lo stesso margine delle domande di Filo che vogliono un gesto.
function filoNegatoAllaPagina(url, sender, origin) {
  if (daFilo(origin, sender) || !navigazioneVersoFilo(url)) return false;
  return !require('../permessiPagine').gestoPerFilo(sender && sender.wc);
}

function soloFilo(handler) {
  return async (msg, sender, origin) => {
    if (!daFilo(origin, sender)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    return handler(msg, sender, origin);
  };
}

/** Solo dalla Gestione: un'altra pagina di Filo riceve il rifiuto di un sito. */
function soloGestione(handler) {
  return soloFilo(async (msg, sender, origin) => {
    if (!/^filo:\/\/manage\//i.test(String(origin || ''))) return { ok: false, code: 'forbidden', error: 'forbidden' };
    return handler(msg, sender, origin);
  });
}

/** Chi chiede è una pagina che non è di Filo? Una chiamata interna al main non porta né indirizzo né pagina. PURA. */
function daUnSito(origin, sender) {
  if (daFilo(origin, sender)) return false;
  return daPaginaNonDiFilo(sender) || Boolean(origin) || Boolean(sender && (sender.wc || sender.tab || sender.frame));
}

// La pagina dei segreti salvati (#1762): non si fotografa per nessuno, e al main può chiedere solo questo. Un modello,
// la voce, gli appunti o la cronologia non sono strade che partono di lì. PURE.
const paginaPassword = (url) => /^filo:\/\/password(?:[/?#]|$)/i.test(String(url || ''));
const schedaPassword = (wc) => { try { return paginaPassword(wc.getURL()); } catch (_) { return false; } };
const DOMANDE_DELLA_PASSWORD = Object.freeze(new Set(['password_pagina', 'shortcut_receipt']));
const vietatoAllaPassword = (origin, type) => paginaPassword(origin) && !DOMANDE_DELLA_PASSWORD.has(type);

module.exports = {
  paginaPassword, schedaPassword, vietatoAllaPassword,
  daFilo, soloFilo, soloGestione, vistaInterna, origineDi, filoNegatoAllaPagina, paginaNonDiFilo, daPaginaNonDiFilo, daUnSito,
};

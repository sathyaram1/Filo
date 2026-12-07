// Una pagina d'accesso di Google aperta in una scheda della finestra normale (#1123), seguita fino alla fine: dice a
// chi l'ha aperta se l'utente la chiude o se Google rifiuta l'accesso lì dentro. L'esito dell'accesso non lo decide.
// Il riconoscimento del rifiuto sta in rifiutoGoogle.js.

'use strict';

const { rifiutoDiGoogle } = require('./rifiutoGoogle');
const { diGoogle } = require('../../shared/dominiGoogle');

function hostDi(url) {
  try { return new URL(String(url)).hostname.toLowerCase(); } catch (_) { return ''; }
}

// L'accesso va nelle schede normali: in incognito i cookie di Google sparirebbero con la finestra.
function finestraNormale() {
  const { BrowserWindow } = require('electron');
  const buona = (w) => {
    try { return !!w && !w.isDestroyed() && !!w._filoTabs && !w._filoIncognito; } catch (_) { return false; }
  };
  const davanti = BrowserWindow.getFocusedWindow();
  if (buona(davanti)) return davanti;
  // Il menu dell'account è una finestrella figlia: conta la finestra sotto.
  try { const madre = davanti && davanti.getParentWindow(); if (buona(madre)) return madre; } catch (_) {}
  return BrowserWindow.getAllWindows().find(buona) || null;
}

const origineDi = (url) => { try { return new URL(String(url)).origin; } catch (_) { return ''; } };

// `hostAccesso`: dove Google mostra i suoi rifiuti. `fino(url)`: vero quando la scheda è arrivata dove l'accesso
// finisce, e da lì non si segue più. `ritorno`: l'indirizzo del ritorno a Filo. `finestra`: quella da cui è partito
// il gesto, se è normale. Torna null se nessuna finestra normale può aprire la scheda.
function apri(url, { hostAccesso = hostDi(url), suChiusa, suRifiuto, fino, ritorno = '', finestra = null } = {}) {
  let win = finestra;
  try { if (!win || win.isDestroyed() || !win._filoTabs || win._filoIncognito) win = finestraNormale(); } catch (_) { win = finestraNormale(); }
  if (!win) return null;
  const tabs = win._filoTabs;
  // Chi chiede l'accesso non dice se c'è stato un clic: senza, un programma che parte da qui resta «partito da solo».
  const id = tabs.openTab(url, { activate: true, origine: { tipo: 'filo', gesto: false } });
  if (!id) return null;
  // Chi lo chiede da una finestra incognito deve vedere la scheda, che sta nella finestra normale.
  try { if (win.isMinimized()) win.restore(); win.focus(); } catch (_) {}
  let finita = false;
  const smetti = () => {
    if (finita) return;
    finita = true;
    tabs.sorveglia(id, null);
    try { win.removeListener('closed', suFinestraChiusa); } catch (_) {}
  };
  const suFinestraChiusa = () => { if (!finita) { smetti(); if (suChiusa) suChiusa(); } };
  win.once('closed', suFinestraChiusa);
  // La pagina d'errore che Filo mette al posto di una fallita sta per quella pagina.
  const erroreAlPosto = (s) => /^chrome-error:/i.test(s) || (() => { try { return !!globalThis.SN_NET_ERROR.isErrorPageUrl(s); } catch (_) { return false; } })();
  const diAccesso = (u) => {
    const s = String(u || '');
    if (!s || erroreAlPosto(s)) return true;
    if (!/^https?:/i.test(s)) return false;
    const h = hostDi(s);
    return h === hostAccesso || diGoogle(s) || h === '127.0.0.1' || h === 'localhost' || h === '[::1]';
  };
  const indirizzi = () => {
    const t = tabs.tabs.find((x) => x.id === id);
    if (!t) return null;
    let u = '';
    try { u = t.view.webContents.getURL() || t.url || ''; } catch (_) { u = t.url || ''; }
    return { ora: u, scheda: t.url || '', inArrivo: t._percorsoVerso || '' };
  };
  // Portata da Filo (barra, home, cronologia, avanti e indietro) altrove, la scheda è dell'utente anche se va su Google:
  // una ricerca scritta lì (#1281, #1806.1). Restano dell'accesso l'apertura, la ricarica, la pagina d'errore e tutto
  // dove la portano le pagine: un account di lavoro passa dal login della sua azienda e torna.
  const portataDaFilo = (d) => {
    if (d.daPagina || d.rimando || d.inPagina) return false;
    const u = String(d.url || '');
    if (u === url || erroreAlPosto(u)) return false;
    const i = indirizzi();
    return !i || (u !== i.ora && u !== i.scheda);
  };
  tabs.sorveglia(id, (evento, dati) => {
    if (finita) return;
    if (evento === 'chiusa') { smetti(); if (suChiusa) suChiusa(); return; }
    const u = dati && dati.url;
    if (evento === 'naviga' && ((fino && fino(u)) || portataDaFilo(dati))) { smetti(); return; }
    // Una pagina di Google che non si carica è un vicolo cieco come il rifiuto: si ripiega uguale.
    const motivo = evento === 'fallita' ? (hostDi(u) === hostAccesso ? 'rete' : null) : rifiutoDiGoogle(u, hostAccesso);
    if (!motivo) return;
    smetti();
    try { tabs.chiudiDiServizio(id); } catch (_) {}
    if (suRifiuto) suRifiuto(motivo);
  });
  const indirizzi = () => {
    const t = tabs.tabs.find((x) => x.id === id);
    if (!t) return null;
    let u = '';
    try { u = t.view.webContents.getURL() || t.url || ''; } catch (_) { u = t.url || ''; }
    return { ora: u, inArrivo: t._inArrivo || '' };
  };
  // Seguita, la scheda è dell'accesso anche sul login dell'azienda; su una pagina di Filo no, anche se l'arrivo è sfuggito.
  const ancoraNostra = () => {
    const i = indirizzi();
    return !!i && (diAccesso(i.ora) || /^https?:/i.test(i.ora));
  };
  // Il ritorno a Filo è la fine dell'accesso anche in una scheda che non si seguiva più: lì non resta e non si salva.
  const sulRitorno = () => {
    const i = indirizzi();
    const o = origineDi(ritorno);
    return !!i && !!o && (origineDi(i.ora) === o || origineDi(i.inArrivo) === o);
  };
  return {
    id,
    // Riporta davanti la scheda ancora aperta; false se non c'è più, o se ormai mostra altro.
    riporta() {
      if (finita || win.isDestroyed()) return false;
      if (!ancoraNostra()) { smetti(); return false; }
      try { if (win.isMinimized()) win.restore(); win.focus(); } catch (_) {}
      tabs.activate(id);
      return true;
    },
    chiudi() {
      const seguita = !finita;
      smetti();
      if (win.isDestroyed()) return;
      if ((seguita && ancoraNostra()) || sulRitorno()) { try { tabs.chiudiDiServizio(id); } catch (_) {} }
    },
  };
}

module.exports = { apri, finestraNormale };

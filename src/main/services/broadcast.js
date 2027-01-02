// Gli annunci del main alle schede e alle pagine di Filo (broadcastToTabs, broadcastToFiloPages, broadcastLiveUpdate).
// Libreria nata da handlers.js: niente registrazioni di messaggi qui.

const { BrowserWindow } = require('electron');
const { isFilo, spingiAllaScheda, spingiAllaFinestra } = require('./impostazioniPerOrigine');
const { vistePerAnnunci } = require('../tabs/riservaNuovaScheda');
const { SN_MSG } = globalThis;
const { MSG } = SN_MSG;

// Le capacità che l'agente conosce dipendono da chi usa Filo: Red Team (#896), Bacheca e Mazzi (#1592) in pausa
// solo a chi li vede. «Da un altro paese» (#771.2) solo col fornitore configurato, letto come lo legge la scheda.
function cancelliAperti(settings = null) {
  const aperti = {};
  try { aperti.paese = require('./proxyTab').isConfigured(settings); } catch (_) {}
  try { aperti.redteam = require('./redteamGate').visibile(); } catch (_) {}
  try { Object.assign(aperti, require('./inPausa').aperti()); } catch (_) {}
  try { aperti.streaming = require('./funzioniBuild').salvaVideoInStreaming; } catch (_) {}
  return aperti;
}

// Quelli che legge il modello: con le impostazioni di adesso, le stesse da cui la scheda decide se il paese si cambia.
async function cancelliDelModello() {
  let settings = null;
  try { settings = await globalThis.SN_STORAGE?.getSettings?.(); } catch (_) {}
  return cancelliAperti(settings);
}

function broadcastLiveUpdate() {
  broadcastToTabs({ type: MSG.FILO_LIVE_UPDATED });
}

// `incognito` (true o false) tiene l'annuncio dal lato dove è nato; `soloFrame(url)` lo tiene ai siti che lo meritano.
function broadcastToTabs(message, { soloNormali = false, incognito = soloNormali ? false : null, soloFrame = null } = {}) {
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (incognito !== null && !!win._filoIncognito !== incognito) continue;
      for (const { wc, inVista } of vistePerAnnunci(win._filoTabs)) {
        try { spingiAllaScheda(wc, message, { inVista, soloFrame }); } catch (_) {}
      }
      spingiAllaFinestra(win, message, { soloFrame });
    }
  } catch (_) {}
}

// Broadcast alle sole pagine INTERNE (`filo://`) e alla shell.
//
// `broadcastToTabs` parla a tutte le schede; ai siti arrivano solo i tipi che il
// loro content script ascolta (`messaggioPerDestinazione`). Questa strada è per
// chi vuole dirlo esplicitamente: un dato dell'owner (l'elenco delle fusioni in
// attesa ha nomi di rami e percorsi di file) non passa mai il confine. Se un
// sito non lo può CHIEDERE, non glielo si manda nemmeno da soli.
//
// Il frame principale basta: qui non ci sono destinatari nei riquadri
// incorporati (le pagine filo:// non ne ospitano di privilegiati). Anche fra le
// finestre solo quelle di Filo: un popup di accesso è la pagina di un sito.
//
// `message` può essere una funzione dell'ambito della finestra (quello degli scaricamenti: '' o la partizione
// incognito) che dà il messaggio per quella finestra, o null per saltarla: così l'incognito resta separato.
function broadcastToFiloPages(message) {
  const aFilo = (wc, m) => {
    try {
      if (wc && !wc.isDestroyed?.() && isFilo(wc.getURL())) wc.send('filo:broadcast', m);
    } catch (_) {}
  };
  try {
    for (const win of BrowserWindow.getAllWindows()) {
      const m = typeof message === 'function' ? message(ambitoDellaFinestra(win)) : message;
      if (m == null) continue;
      for (const { wc } of vistePerAnnunci(win._filoTabs)) aFilo(wc, m);
      aFilo(win.webContents, m);
    }
  } catch (_) {}
}
function ambitoDellaFinestra(win) {
  try { return require('./downloads').scopeOfWindow(win); } catch (_) { return ''; }
}
// Per chi sa solo se la scrittura era in incognito, non da quale finestra (#2820.2): l'unico posto che decide quali
// finestre stanno da quel lato. Prove: tests/unit/annunciaAlLato.test.mjs.
function annunciaAlLato(incognito, message) {
  broadcastToFiloPages((ambito) => (!!ambito === !!incognito ? message : null));
}
// Le carte della home si annunciano solo alle finestre dell'ambito di chi le ha mosse: in incognito la
// disposizione vive in memoria, e la finestra normale non deve vederla cambiare. `chiesta`, per una mossa chiesta a parole:
// { aParole } o { tornate: { tipo, prima } } (src/shared/messages/filo.js).
function annunciaCarteHome(layout, sender, chiesta = {}) {
  const ambito = ambitoDellaFinestra(sender && sender.win);
  broadcastToFiloPages((a) => (a === ambito ? { type: MSG.CARTE_HOME_CAMBIATE, layout, ...chiesta } : null));
}
// La barra dei siti (#1803) come le carte: in incognito vive in memoria e la finestra normale non la vede cambiare.
function annunciaBarraSiti(voci, sender) {
  const ambito = ambitoDellaFinestra(sender && sender.win);
  broadcastToFiloPages((a) => (a === ambito ? { type: MSG.BARRA_SITI_CAMBIATA, voci } : null));
  // Gli stessi siti sono voci della barra laterale.
  for (const w of require('electron').BrowserWindow?.getAllWindows?.() || []) w._filoTabs?.barra?._leggiSiti?.();
}
// La prima icona trovata da una scheda, per le righe della chat disegnate prima (#848): solo al suo ambito, così
// l'incognito non dice alla finestra normale quali siti apre.
function annunciaIconaScheda(win, sito, dato) {
  const ambito = ambitoDellaFinestra(win);
  broadcastToFiloPages((a) => (a === ambito ? { type: MSG.ICONA_SCHEDA, sito, dato } : null));
}
// La memoria è cambiata: le pagine che la mostrano (Preferenze, quaderno) la rileggono.
function memoriaCambiata() {
  return globalThis.SN_FILO_MEMORY.viewForUser().then((v) => broadcastToFiloPages({ type: MSG.FILO_MEMORY_CHANGED, ...v })).catch(() => {});
}

module.exports = {
  memoriaCambiata,
  cancelliAperti,
  cancelliDelModello,
  broadcastLiveUpdate,
  broadcastToTabs,
  broadcastToFiloPages,
  ambitoDellaFinestra,
  annunciaAlLato,
  annunciaCarteHome,
  annunciaBarraSiti,
  annunciaIconaScheda,
};

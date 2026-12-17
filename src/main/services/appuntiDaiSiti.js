// Chi tocca gli appunti e la loro cronologia (dentro ci sono anche le password copiate). Li legge solo Filo (strati sopra
// la scheda compresi), mai la pagina del sito (#1056); un sito scrive solo dopo un gesto dell'utente (#589.4), e le
// scritture non rispondono con l'elenco.
// Prove: tests/appunti-dai-siti.spec.mjs, tests/unit/appuntiDaiSiti.test.mjs.
'use strict';

const { daFilo } = require('./handlers/origine');
const Permessi = require('./permessiPagine');

// La domanda del menu arriva prima del segnale di Chromium che il menu è stato aperto: millisecondi, non secondi.
const ATTESA_DEL_MENU_MS = 1000;
// Una copia d'immagine si registra dopo la sua descrizione, che chiede secondi a un modello: largo apposta.
const SCRITTURA_DOPO_IL_GESTO_MS = 60000;

// «Chi chiede sta in ciò che l'utente guarda» vive qui, per foto, appunti, microfono e il filtro dei siti (#1822.1).
/** Chi chiede sta nella scheda in vista della sua finestra (o in una finestra aperta da un sito, se si vede)? */
function mittenteInVista(sender) {
  const win = sender && (sender.finestrella || sender.win);
  try {
    if (!win || (win.isDestroyed && win.isDestroyed())) return false;
    if (win._filoTabs) return Boolean(sender.tab && win._filoTabs.inVista(sender.tab.id));
    return Boolean(win.isVisible && win.isVisible() && !(win.isMinimized && win.isMinimized()));
  } catch (_) { return false; }
}

// Per cambiare ciò che l'utente guarda (schede, schermo intero, l'ombra del feedback) la finestrella che si vede deve
// anche essere in uso, attiva o appena toccata: coperta varrebbe come una scheda di sfondo (#2934).
function mittenteInUso(sender) {
  if (!mittenteInVista(sender)) return false;
  const win = sender.finestrella || (sender.win && !sender.win._filoTabs ? sender.win : null);
  if (!win) return true;
  try { if (win.isFocused && win.isFocused()) return true; } catch (_) { return false; }
  return Permessi.gestoPerFilo(sender.wc);
}

/** Il menu vero (non un evento della pagina) è stato aperto da poco proprio nel riquadro, e nel documento, che chiede? */
function menuApertoQui(sender, entroMs = Permessi.GESTO_MS) {
  const m = sender && sender.wc && sender.wc._filoMenuAperto;
  const f = sender && sender.frame;
  if (!m || !f || m.nodo == null || Date.now() - m.alle >= entroMs) return false;
  try {
    if (f.detached) return false;
    return f.frameTreeNodeId === m.nodo && f.origin === m.origine;
  } catch (_) { return false; }
}

// Le voci scelte da quel menu: scegliere chiede secondi, non millisecondi (#1527).
const SCELTA_DAL_MENU_MS = 60000;

// Una raffica di domande dallo stesso riquadro aspetta una volta sola.
function menuEntro(sender, attesaMs) {
  if (menuApertoQui(sender)) return Promise.resolve(true);
  const wc = sender && sender.wc;
  let nodo = null;
  try { nodo = sender && sender.frame ? sender.frame.frameTreeNodeId : null; } catch (_) {}
  if (!wc || nodo == null) return Promise.resolve(false);
  const attese = wc._filoAttesaMenu || (wc._filoAttesaMenu = new Map());
  if (attese.has(nodo)) return attese.get(nodo);
  const fine = Date.now() + Math.max(0, Number(attesaMs) || 0);
  const attesa = new Promise((resolve) => {
    const guarda = () => {
      if (menuApertoQui(sender)) { resolve(true); return; }
      let morta = false;
      try { morta = Boolean(wc.isDestroyed && wc.isDestroyed()); } catch (_) { morta = true; }
      if (morta || Date.now() >= fine) { resolve(false); return; }
      setTimeout(guarda, 20);
    };
    setTimeout(guarda, 20);
  });
  attese.set(nodo, attesa);
  attesa.then(() => { if (attese.get(nodo) === attesa) attese.delete(nodo); });
  return attesa;
}

// Fuori da Filo legge solo lo strato dei riquadri (l'Aiuto, che disegna il suo menu e dove il sito non arriva), dal menu
// appena aperto lì; la pagina del sito mai: il suo menu la riceve nello strato del menu (#1056).
async function elencoLeggibile(sender, origin) {
  if (daFilo(origin, sender)) return true;
  if (!dalloStratoDeiRiquadri(sender) || !mittenteInVista(sender)) return false;
  if (!(await menuEntro(sender, ATTESA_DEL_MENU_MS))) return false;
  return mittenteInVista(sender);
}

// `strato` lo mette senderInfo solo per la vista dei riquadri sopra la scheda: un sito non lo può dichiarare.
function dalloStratoDeiRiquadri(sender) {
  return Boolean(sender && sender.strato);
}

/** Aggiungere, togliere, svuotare: da un sito solo dopo un gesto dell'utente su quella scheda (copia, voce del menu). */
function scritturaAmmessa(sender, origin, voce) {
  if (daFilo(origin, sender)) return true;
  const wc = sender && sender.wc;
  const t = wc && Math.max(wc._filoGestoAlle || 0, wc._filoGestoUiAlle || 0);
  if (!(t && Date.now() - t < SCRITTURA_DOPO_IL_GESTO_MS)) return false;
  // Dallo sfondo passa solo la copia d'immagine che arriva con la sua descrizione, a scheda già cambiata.
  return mittenteInVista(sender) || Boolean(voce && voce.type === 'image');
}

// «Incolla» di Filo: gli appunti di sistema (password comprese) alle pagine di Filo; fuori, allo strato dei riquadri col
// menu aperto lì, una volta per apertura (#1527). Mai alla pagina del sito: per il suo menu li legge il main dopo il
// clic su Incolla nello strato del menu (stratoDelMenu.js, #1056).
function appuntiDiSistemaLeggibili(sender, origin) {
  if (daFilo(origin, sender)) return true;
  if (!dalloStratoDeiRiquadri(sender) || !menuApertoQui(sender, SCELTA_DAL_MENU_MS) || !mittenteInVista(sender)) return false;
  const m = sender.wc._filoMenuAperto;
  if (m.incollato) return false;
  m.incollato = true;
  return true;
}

async function leggiAppuntiDiSistema() {
  const { clipboard } = require('electron');
  let immagine = '';
  try {
    const voci = await clipboard.read();
    for (const prima of [true, false]) {
      for (const v of voci) {
        const t = v.types.find((x) => (prima ? x === 'image/png' : /^image\//.test(x)));
        if (!t || immagine) continue;
        const b = Buffer.from(await (await v.getType(t)).arrayBuffer());
        if (b.length) immagine = `data:${t};base64,${b.toString('base64')}`;
      }
    }
  } catch (_) {}
  let testo = '';
  try { testo = String((await clipboard.readText()) || ''); } catch (_) {}
  return { testo, immagine };
}

// Un riquadro che chiede a Filo di aprire qualcosa nella pagina sopra (RUN_IN_TOP_FRAME): dopo una voce del menu aperto
// lì, o un tasto di Filo appena premuto su quella scheda (#1527).
function sceltaDallUtenteQui(sender, origin) {
  if (daFilo(origin, sender)) return true;
  const t = sender && sender.wc && sender.wc._filoScorciatoiaAlle;
  return menuApertoQui(sender, SCELTA_DAL_MENU_MS) || Boolean(t && Date.now() - t < Permessi.GESTO_MS);
}

module.exports = {
  elencoLeggibile, scritturaAmmessa, mittenteInVista, mittenteInUso, menuApertoQui, menuEntro, appuntiDiSistemaLeggibili, leggiAppuntiDiSistema, sceltaDallUtenteQui,
  ATTESA_DEL_MENU_MS, SCRITTURA_DOPO_IL_GESTO_MS, SCELTA_DAL_MENU_MS,
};

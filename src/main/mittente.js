// Chi parla col main: la sua finestra di Filo e il suo ambito (normale o incognito), per IPC, handler e menu di riserva.
// Una regola sola: nessun altro punto ricava da sé il segno incognito o la finestra di un mittente (#1523).
// Prove: tests/unit/mittente.test.mjs.

'use strict';

const { schedaIn, trova } = require('./schedaDellaPagina');
require('../shared/documentoPdf.js');

function dipendenze() {
  const { BrowserWindow } = require('electron');
  return {
    finestre: () => BrowserWindow.getAllWindows(),
    finestraDi: (wc) => BrowserWindow.fromWebContents(wc),
    finestraIncognitoDi: (ses) => require('./services/sessioni').finestraIncognito(ses),
    paginaDelloStrato: (wc) => require('./stratoDeiRiquadri').paginaDelloStrato(wc),
    finestraDelloStrato: (wc) => require('./stratoDeiRiquadri').finestraDelloStrato(wc),
    riserveDi: (tm) => require('./tabs/riservaNuovaScheda').riserveDi(tm),
  };
}

const viva = (w) => { try { return !!w && !w.isDestroyed(); } catch (_) { return false; } };

// La finestra di Filo di cui `wc` è la barra, o null. Essere il frame principale di una
// finestra non basta: un popup di accesso è una finestra vera con dentro un sito (#589.3).
function finestraDellaBarra(wc, dip = dipendenze()) {
  if (!wc) return null;
  for (const w of dip.finestre()) {
    if (w._filoTabs && (w.webContents === wc || w._filoShell?.webContents === wc)) return w;
  }
  return null;
}

// La partizione della finestra in incognito a cui appartiene la pagina, '' se è di una normale. Senza la finestra la
// dice il marchio messo alla nascita della sessione: anche il jar di un sito in Privacy massima (#777) e la finestrella
// di accesso aperta da lì sono della finestra incognito, pur in una sessione diversa dalla sua.
function ambitoIncognitoDi({ win = null, wc = null } = {}, dip = dipendenze()) {
  if (win && win._filoIncognito && win._filoTabs && win._filoTabs.partition) return win._filoTabs.partition;
  const ses = wc && wc.session;
  return ses ? dip.finestraIncognitoDi(ses) || '' : '';
}

// Il segno incognito: quello della finestra, oppure la sessione di una partizione incognito.
function incognitoDi(wc, win, dip = dipendenze()) {
  return !!(win && win._filoIncognito) || !!ambitoIncognitoDi({ win, wc }, dip);
}

// La finestrella parla per la finestra di Filo da cui è nata: lì stanno le sue schede, il suo ambito, i suoi scaricamenti.
function origineDellaFinestrella(win) {
  const o = win && !win._filoTabs ? win._filoOrigine : null;
  return viva(o) && o._filoTabs ? o : null;
}

function senderInfo(event, dip = dipendenze()) {
  // Lo strato dei riquadri sopra un sito (#1509.1) parla come la pagina sotto, col suo frame principale: niente di più di
  // quello che potrebbe chiedere il suo content script.
  const sotto = dip.paginaDelloStrato(event.sender);
  if (sotto) return { ...senderInfo({ sender: sotto.wc, senderFrame: sotto.wc.mainFrame }, dip), strato: event.sender };
  const wc = event.sender;
  // `fromWebContents` torna null per le WebContentsView figlie: senza il giro su tutte le
  // finestre `tab` resta null e le voci del menu che leggono il suo id non fanno niente.
  let win = dip.finestraDi(wc) || dip.finestraDelloStrato?.(wc) || null;
  // Anche una scheda ancora nascosta (#3254): senza finestra, in incognito leggerebbe e scriverebbe il disco.
  let tab = win?._filoTabs ? schedaIn(win._filoTabs, wc) : null;
  if (!tab) {
    const trovata = trova(wc, dip.finestre());
    if (trovata) ({ tab, win } = trovata);
  }
  // Una pagina pronta per la scheda nuova (#1128, #1129) parla già come la scheda che diventerà, nella sua finestra:
  // senza, in incognito leggerebbe e scriverebbe il disco, e nessuno saprebbe che non è davanti agli occhi.
  let riserva = false;
  for (const w of tab ? [] : dip.finestre()) {
    const r = dip.riserveDi(w._filoTabs).find((x) => x.possiede(wc));
    if (r) { tab = { id: r.id, url: wc.getURL(), title: '' }; win = w; riserva = true; break; }
  }
  // La chat della home accanto alla pagina (#2259) non è una scheda: parla per la sua finestra.
  let accanto = false;
  for (const w of tab ? [] : dip.finestre()) {
    if (w._filoTabs?.chatAccanto?.possiede?.(wc)) { win = w; accanto = true; break; }
  }
  // `finestrella`: la finestra propria di chi parla da una finestrella di accesso, per chi deve guardare lei (visibile,
  // il suo strato); `win` è la finestra di Filo da cui è nata.
  const origine = tab ? null : origineDellaFinestrella(win);
  const finestrella = origine ? win : null;
  if (origine) win = origine;
  const isShell = Boolean(finestraDellaBarra(wc, dip));
  const { vistaInterna } = require('./services/handlers/origine');
  // La pagina del lettore PDF (#3490) è di Filo, e la sua scheda porta l'indirizzo del documento: chi parla è la pagina.
  const lettore = tab && globalThis.SN_DOC_PDF.eDelLettore(wc.getURL());
  return {
    riserva,
    ...(accanto ? { accanto: true } : {}),
    tab: tab ? { id: tab.id, url: lettore ? wc.getURL() : tab.url, title: tab.title, openedAt: tab.openedAt || null, paginaDal: tab.paginaDal || null, paginaIgnota: tab.paginaIgnota === true } : null,
    url: wc.getURL(),
    isShell,
    interna: vistaInterna({ isShell, riserva, tab, segnata: wc._filoVistaInterna === true }),
    // Riferimento alla finestra proprietaria (in-process: l'handler è chiamato
    // direttamente, non oltre il confine IPC) + flag incognito, così i servizi
    // aprono i tab nella finestra giusta e l'IPC instrada lo storage in RAM.
    win: win || null,
    finestrella,
    isIncognito: incognitoDi(wc, win, dip) || !!(finestrella && finestrella._filoIncognito),
    wc,
    // #405 — il frame ESATTO: con i content script attivi anche nei riquadri
    // incorporati, "la scheda" non basta a sapere a chi rispondere.
    frame: event.senderFrame || null,
  };
}

// La finestra con le schede su cui agisce chi chiede. Mai una di tipo diverso dal mittente: una pagina in incognito non
// apre né elenca nella normale, e viceversa; null se una del suo tipo non c'è. Senza mittente decide chi chiama.
function finestraPerMittente(sender, dip = dipendenze()) {
  const w = sender && sender.win;
  if (viva(w) && w._filoTabs) return w;
  const finestre = dip.finestre().filter((x) => viva(x) && x._filoTabs);
  const ambito = ambitoIncognitoDi({ win: w, wc: sender && sender.wc }, dip);
  if (ambito) return finestre.find((x) => x._filoIncognito && x._filoTabs.partition === ambito) || null;
  const incognito = !!(sender && sender.isIncognito) || incognitoDi(sender && sender.wc, w, dip);
  return finestre.find((x) => !!x._filoIncognito === incognito) || null;
}

module.exports = { senderInfo, finestraDellaBarra, ambitoIncognitoDi, incognitoDi, finestraPerMittente, origineDellaFinestrella };

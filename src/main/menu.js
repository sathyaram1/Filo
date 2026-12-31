// La barra dei menu dell'applicazione (#527). Su Mac esiste sempre ed è la prima a vedere
// i tasti: ogni voce fa esattamente quello che Filo fa già, e toglierla spegnerebbe copia
// e incolla. Regole: patterns/mac-e-linux-si-rompono-in-silenzio.md

// Electron si chiede DENTRO le funzioni, non qui in cima: così `template()` —
// la forma della barra, cioè la parte che va tenuta d'occhio — si legge anche
// dalla sentinella negli unit test, che gira in Node puro e in millisecondi
// sulla macchina di chi scrive la modifica.
// Il nome di una scorciatoia non si scrive a mano nemmeno qui: su Mac indietro
// e avanti stanno su un'altra combinazione (src/shared/tasti.js).
require('../shared/tasti');
const Strade = require('./services/contatoriStrade');

// La stessa finestra delle scorciatoie: con davanti una finestrella, quella da cui è nata o nessuna (#1523, #2934.1).
function finestra() {
  return require('./shortcuts').finestraDiFilo();
}

// Davanti c'è una finestra senza schede (la finestrella di accesso): le voci della scheda agiscono su di lei o non fanno
// niente, mai su quella dietro (#2031: Cmd+W chiudeva il sito che aspettava l'accesso), che la principale ci sia o no.
function finestrellaDavanti() {
  const { BrowserWindow } = require('electron');
  const messa = BrowserWindow.getFocusedWindow();
  return messa && !messa.isDestroyed() && !messa._filoTabs ? messa : null;
}

// La finestra su cui agisce una voce, ridotta a icona o dietro, torna davanti prima: chi preme vede cosa cambia (#2031).
function portalaDavanti(c) {
  if (c && c !== require('electron').BrowserWindow.getFocusedWindow()) require('./window').portaDavanti(c);
}

// Ridotta a icona l'utente non la vede: chiudere lì gli toglierebbe una scheda o la finestra a sua insaputa (#2031.2).
function nonVista(win) {
  try { return win.isMinimized() || !win.isVisible(); } catch (_) { return false; }
}

// Su Mac Filo resta acceso senza finestre con schede (finestrella di accesso aperta, o nessuna): le voci la ridanno come
// Dock e seconda apertura, e agiscono a schede riaperte. `nascita`: solo se l'ha fatta nascere questa voce, con
// `ripristinata` se ha ridato le schede salvate.
async function finestraPerAgire() {
  const W = require('./window');
  const c = finestra();
  portalaDavanti(c);
  const win = c || require('./shortcuts').finestraPerLaFinestrella(finestrellaDavanti());
  if (!win) return {};
  const esito = await W.quandoPronta(win);
  if (!esito || win.isDestroyed()) return {};
  return { win, nascita: c ? null : esito };
}

// La scheda su cui agisce una voce: `wc` è la pagina, della finestrella se è lei davanti.
async function schedaPerAgire() {
  const f = finestrellaDavanti();
  if (f) return { finestrella: f, wc: f.webContents };
  const { win, nascita } = await finestraPerAgire();
  const c = win && schedaAttiva(win);
  if (!c) return {};
  const wc = c.tab.view && c.tab.view.webContents;
  return { ...c, nascita, wc: wc && !wc.isDestroyed() ? wc : null };
}

function schedaAttiva(win = finestra()) {
  const tabs = win && win._filoTabs;
  if (!tabs) return null;
  const tab = tabs.tabs.find((t) => t.id === tabs.activeId);
  return tab ? { win, tabs, tab } : null;
}

// Può essere la shell (la fila delle schede) o la pagina dentro la scheda.
function contenutoAFuoco() {
  try {
    const { webContents } = require('electron');
    const wc = webContents.getFocusedWebContents();
    if (wc && !wc.isDestroyed()) return wc;
  } catch (_) {}
  const c = schedaAttiva();
  const wc = c && c.tab.view && c.tab.view.webContents;
  return wc && !wc.isDestroyed() ? wc : null;
}

// L'utente sta scrivendo in un campo di testo? La regola è una sola e sta in
// src/shared/campoTesto.js: qui la mandiamo a valutare dentro la pagina.
// Si parte sempre dalla pagina principale, che segue il fuoco fin dentro i
// riquadri della sua origine; un riquadro d'altra origine (null) si interroga a
// parte (#405, #685.1): l'ultimo riquadro toccato non è dove sta il fuoco.
async function staScrivendo(wc) {
  if (!wc) return false;
  const sorgente = globalThis.SN_CAMPO_TESTO && globalThis.SN_CAMPO_TESTO.sorgenteScriveQui();
  if (!sorgente) return true;
  try {
    const qui = await wc.executeJavaScript(sorgente, false);
    if (qui !== null) return !!qui;
    const riquadri = (wc.mainFrame && wc.mainFrame.framesInSubtree) || [];
    const risposte = await Promise.all(riquadri
      .filter((f) => f !== wc.mainFrame && require('./services/riquadroArrivato').riquadroArrivato(f))
      .map((f) => f.executeJavaScript(sorgente, false).catch(() => true)));
    return risposte.some((r) => r === true);
  } catch (_) {
    // Nel dubbio si annulla: un annulla a vuoto non fa niente, un "indietro"
    // mentre si scrive porta via il testo appena battuto.
    return true;
  }
}

const SORGENTE_CAMPO_VUOTO = `(() => {
  let a = document.activeElement;
  while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  if (!a) return false;
  const v = typeof a.value === 'string' ? a.value : a.textContent;
  return typeof v === 'string' && v.trim() === '';
})()`;
async function campoVuoto(wc) {
  try { return (await wc.executeJavaScript(SORGENTE_CAMPO_VUOTO, false)) === true; } catch (_) { return false; }
}

// Le Preferenze stanno registrando una scorciatoia (#842): su Mac la barra vede il tasto prima della pagina, che
// deve poterlo rifiutare col perché invece di vedere aprirsi una scheda. Il tasto le arriva com'è stato premuto; un clic
// col mouse sulla voce non è un tasto, e fa la cosa della voce (#1265.1: «Esci da Filo» deve chiudere anche in ascolto).
function oRegistra(accel, fa, mac, aFuoco = contenutoAFuoco) {
  return (...args) => {
    const wc = dalTasto(args[2]) ? aFuoco() : null;
    if (!wc || !require('./shortcuts').staRegistrandoTasti(wc)) return fa(...args);
    const pezzi = String(accel).split('+');
    const keyCode = pezzi.pop();
    const nomi = { commandorcontrol: mac ? 'meta' : 'control', cmd: 'meta', command: 'meta', ctrl: 'control', control: 'control', alt: 'alt', shift: 'shift' };
    const modifiers = pezzi.map((m) => nomi[m.toLowerCase()]).filter(Boolean);
    try {
      wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    } catch (_) {}
    return undefined;
  };
}

// ─── le azioni, le stesse delle scorciatoie ─────────────────────────────────

// Ogni voce è un'azione contata (#1461), con lo stesso id della scorciatoia che la fa nelle pagine.
function contata(azione, fn) {
  return (...args) => {
    const win = finestra();
    return require('./services/azioniContate').azione(azione, () => fn(...args), { incognito: !!(win && win._filoIncognito) });
  };
}

// Da dove parte (#1468): dal tasto, che su Mac la barra dei menu vede prima della pagina, o da un clic sulla voce.
const viaMenu = (ev) => (ev && ev.triggeredByAccelerator ? 'scorciatoia' : 'menu_app');
const dalTasto = (ev) => !!(ev && ev.triggeredByAccelerator);
function strada(azione, ev, tastoDelBrowser = '') {
  const win = finestra();
  const incognito = !!(win && win._filoIncognito);
  if (azione) Strade.misura('azione', azione, viaMenu(ev), { incognito });
  if (tastoDelBrowser && dalTasto(ev)) Strade.misura('tastoNome', tastoDelBrowser, { incognito });
}

const nuovaScheda = contata('new-tab', async (_voce, _win, ev) => {
  strada('newTab', ev, 'ctrl_t');
  const { win, nascita } = await finestraPerAgire();
  // Nata senza schede da ridare, la finestra ha già la sua scheda nuova: un'altra sarebbe un doppione.
  if (!win || (nascita && !nascita.ripristinata)) return;
  try { win._filoTabs.openTab('filo://newtab/'); } catch (_) {}
});

const riapriSchedaChiusa = contata('reopen-closed-tab', async (_voce, _win, ev) => {
  strada('', ev, 'ctrl_shift_t');
  const { win, nascita } = await finestraPerAgire();
  // Rinata con le sue schede, è tornato quello che si era chiuso: la finestra, come in Chrome senza finestre.
  if (!win || (nascita && nascita.ripristinata)) return undefined;
  try { return await win._filoTabs.riapriChiusa({ tasto: dalTasto(ev) ? 'ctrl_shift_t' : '' }).catch(() => {}); } catch (_) { return undefined; }
});

// Dal tasto è Ctrl/Cmd+W, da un clic sulla voce un'altra strada (contatori della finestra, #1470).
const chiudiScheda = contata('close-tab', (_voce, _win, ev) => {
  strada('', ev, 'ctrl_w');
  const f = finestrellaDavanti();
  if (f) { try { f.close(); } catch (_) {} return; }
  const c = schedaAttiva();
  if (c && nonVista(c.win)) { require('./window').portaDavanti(c.win); return; }
  try { c && c.tabs.closeTab(c.tab.id, { via: ev && ev.triggeredByAccelerator ? 'ctrl_w' : 'altro', strada: viaMenu(ev) }); } catch (_) {}
});

function chiudiFinestra() {
  const win = finestrellaDavanti() || finestra();
  if (win && nonVista(win)) { require('./window').portaDavanti(win); return; }
  try { win && win.close(); } catch (_) {}
}

const ricarica = contata('reload', async (_voce, _win, ev) => {
  strada('reload', ev, 'ctrl_r');
  const c = await schedaPerAgire();
  if (c.finestrella) { try { c.wc.reload(); } catch (_) {} return; }
  // Appena rinata, le sue pagine si stanno caricando adesso.
  if (!c.tab || c.nascita) return;
  try { c.tabs.reload(c.tab.id); } catch (_) {}
});

// Indietro e avanti passano dalla stessa porta di tutte le altre strade
// (scorciatoia, tasti laterali del mouse, swipe): se non c'è dove andare non
// succede niente.
function cronologia(verso, ev) {
  strada('', ev, 'alt_freccia');
  const win = finestra();
  Strade.misura('cronologia', verso, dalTasto(ev) ? 'alt_freccia' : 'menu_app', { incognito: !!(win && win._filoIncognito) });
}

async function muovi(verso, ev) {
  cronologia(verso, ev);
  const c = await schedaPerAgire();
  if (c.finestrella) {
    try { const h = c.wc.navigationHistory; if (verso === 'indietro') h.goBack(); else h.goForward(); } catch (_) {}
    return;
  }
  try { c.tab && c.tabs.navigaCronologia(verso, c.tab.id); } catch (_) {}
}

const indietro = contata('navigate-back-forward', (_voce, _win, ev) => muovi('indietro', ev));
const avanti = contata('navigate-back-forward', (_voce, _win, ev) => muovi('avanti', ev));

const vaiAScrivereUnIndirizzo = contata('address-bar', async (_voce, _win, ev) => {
  strada('', ev, 'ctrl_l');
  const { win } = await finestraPerAgire();
  if (!win) return;
  try { win._filoTabs.vaiAScrivereUnIndirizzo({ tasto: dalTasto(ev) ? 'ctrl_l' : '' }); } catch (_) {}
});

// Stessa porta di Ctrl+rotella (src/preload/wheel-zoom.js): lo zoom è della
// PAGINA, e le pagine che zoomano da sé restano escluse anche da qui.
// Lo zoom si conta dove si registra, la raffica finita (src/main/tabs.js): da qui, dalla tastiera e dalla rotella.
async function zoom(verso, ev) {
  const c = await schedaPerAgire();
  if (!c.wc) return;
  strada(globalThis.SN_CONTATORI_STRADE?.ZOOM[verso] || '', ev);
  try { c.wc.send('filo:zoom-key', verso); } catch (_) {}
}

// Dal tasto, lo schermo pieno chiesto dalla pagina a fuoco (un video) resta suo, come in src/main/shortcuts.js.
// A schermo intero la finestrella perderebbe la barra col sito (#1066): con lei davanti la voce non fa niente.
const schermoIntero = contata('fullscreen', async (_voce, _finestra, evento) => {
  if (finestrellaDavanti()) return;
  const c = finestra();
  if (evento && evento.triggeredByAccelerator && c && c._filoTabs.schermoPienoDi(contenutoAFuoco())) return;
  strada('fullscreen', evento);
  const { win } = await finestraPerAgire();
  try { win && win._filoTabs.toggleContentFullscreen(); } catch (_) {}
});

// La barra è della finestra con le schede, non della pagina: anche con la finestrella davanti si chiede a lei.
// La barra laterale e l'Aiuto si contano dove arrivano tutte le loro strade: la barra che si apre, il comando.
async function barraLaterale(_voce, _win, ev) {
  const { win } = await finestraPerAgire();
  try { win && win._filoTabs.barra.commuta('tasto', viaMenu(ev)); } catch (_) {}
}

const tastieraSchermo = contata('on-screen-keyboard', async (_voce, _win, ev) => {
  const { win } = await finestraPerAgire();
  if (win) require('./tastieraSchermo').comanda(win, { via: viaMenu(ev) }).catch(() => {});
});

const ascolto = (comando) => async () => {
  const { win } = await finestraPerAgire();
  try { if (win) require('./services/lettoreAudioAscolto').comandaDaTasto(win._filoTabs, comando); } catch (_) {}
};

async function lucchettoBarra() {
  const { win } = await finestraPerAgire();
  try { if (win) win._filoTabs.barra.blocca(!win._filoTabs.barra.opzioni.bloccata); } catch (_) {}
}

// Il pannello degli strumenti dell'app davanti (#1433): il tasto lo ascolta la scheda, così sui siti resta loro.
async function pannelloStrumenti() {
  const { win } = await finestraPerAgire();
  try { win && win._filoTabs.barra.destro.comandaDavanti('commuta', 'tasto'); } catch (_) {}
}

// `azione`: l'icona della barra che apre la stessa pagina, per le strade (#1468).
async function apriPagina(url, azione = '') {
  const { win } = await finestraPerAgire();
  if (win && win._filoTabs) {
    const incognito = !!win._filoIncognito;
    Strade.misura('pagina', url, 'menu_app', { finestra: win._filoTabs, incognito });
    if (azione) Strade.misura('azione', azione, 'menu_app', { incognito });
  }
  try { win && win._filoTabs.openTab(url, { origine: { tipo: 'filo', gesto: true } }); } catch (_) {}
}

const finestraIncognito = contata('incognito', () => {
  try { require('./window').createIncognitoWindow(); } catch (_) {}
});

async function assistenteLaterale() {
  const { win } = await finestraPerAgire();
  try { if (win) require('./shortcuts').dispatch('open-help-sidebar', win, 'menu_app'); } catch (_) {}
}

// Una foto aperta in una pagina di Filo si prende Annulla e Ripeti: la pagina non vede il tasto, glielo si chiede (#3489).
async function eraPerLaFoto(wc, verso) {
  try {
    if (!/^filo:/i.test(wc.getURL())) return false;
    return await wc.executeJavaScript(`!!(window.SN_FOTO_RITOCCO && window.SN_FOTO_RITOCCO.daMenu(${JSON.stringify(verso)}))`);
  } catch (_) { return false; }
}

// Una pagina di Filo con una storia sua (i documenti Word, #3494; il lettore audio, #3492) riceve il tasto: su Mac la barra glielo toglierebbe, e
// l'annulla del browser lì non sa niente. true se l'ha preso lei.
const tastoAllaPagina = (ripete) => `(() => {
  const a = document.activeElement || document.body;
  if (location.protocol !== 'filo:' || document.documentElement.dataset.filoCtrlZ !== 'pagina' || a.matches('input, textarea')) return false;
  return !a.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: ${ripete}, bubbles: true, cancelable: true }));
})()`;
async function annullaLaPagina(wc, ripete) {
  try { return /^filo:/.test(wc.getURL()) && (await wc.executeJavaScript(tastoAllaPagina(ripete), false)) === true; } catch (_) { return false; }
}

// Ctrl/Cmd+Z: nel campo di testo annulla, fuori torna indietro. Stessa regola di
// src/content/content.js, che vale quando il tasto arriva alla pagina.
async function annulla() {
  // Fuori da un campo è un Indietro, e come lui agisce su una finestra che si vede.
  if (!finestrellaDavanti()) portalaDavanti(finestra());
  const wc = contenutoAFuoco();
  if (!wc) return;
  if (await eraPerLaFoto(wc, 'indietro')) return;
  const win = finestra();
  const incognito = !!(win && win._filoIncognito);
  if (await annullaLaPagina(wc, false)) return;
  if (await staScrivendo(wc)) {
    // Un campo vuoto non ha niente da disfare: è l'azione di Filo appena fatta (src/content/content.js, stessa regola).
    if (await campoVuoto(wc)) { try { globalThis.SN_CONTATORI_MAIN && globalThis.SN_CONTATORI_MAIN.tastoAnnulla({ incognito }); } catch (_) {} }
    try { wc.undo(); } catch (_) {}
    return;
  }
  // Fuori da un campo è un indietro: con la finestrella davanti non porta indietro il sito dietro, che aspetta l'accesso.
  if (finestrellaDavanti()) return;
  // Subito dopo un'azione di Filo, Ctrl/Cmd+Z è un «annulla» per lei (#1461); ed è comunque un indietro.
  try { globalThis.SN_CONTATORI_MAIN && globalThis.SN_CONTATORI_MAIN.tastoAnnulla({ incognito }); } catch (_) {}
  const c = schedaAttiva();
  require('./services/azioniContate').azione('navigate-back-forward', () => {
    try { c && c.tabs.goBack(c.tab.id); } catch (_) {}
  }, { incognito });
}

// Solo mentre si scrive: fuori da un campo Filo non ha un "avanti" su questo
// tasto, e una voce che non fa niente è meglio di una che sorprende.
async function ripeti() {
  const wc = contenutoAFuoco();
  if (!wc || await eraPerLaFoto(wc, 'avanti')) return;
  if (await annullaLaPagina(wc, true)) return;
  if (await staScrivendo(wc)) { try { wc.redo(); } catch (_) {} }
}

// ─── la barra ───────────────────────────────────────────────────────────────

// Su Mac le voci di sistema col loro role fanno la cosa da sé, senza un click da intercettare: mentre si registra una
// combinazione (#1265) diventano voci normali che rigirano il tasto alla pagina, e fuori dall'ascolto fanno quello del role.
const etichettaMac = (accel) => globalThis.SN_TASTI.acceleratoreElectron(accel, 'darwin');
const RUOLI_COL_TASTO = {
  quit: [etichettaMac('Ctrl+Q'), () => require('electron').app.quit()],
  hide: [etichettaMac('Ctrl+H'), 'hide:'],
  hideOthers: [etichettaMac('Ctrl+Alt+H'), 'hideOtherApplications:'],
  cut: [etichettaMac('Ctrl+X'), 'cut:'],
  copy: [etichettaMac('Ctrl+C'), 'copy:'],
  paste: [etichettaMac('Ctrl+V'), 'paste:'],
  pasteAndMatchStyle: [etichettaMac('Ctrl+Alt+Shift+V'), 'pasteAndMatchStyle:'],
  selectAll: [etichettaMac('Ctrl+A'), 'selectAll:'],
  minimize: [etichettaMac('Ctrl+M'), 'performMiniaturize:'],
};
function senzaRuolo(voce, aFuoco) {
  const [accelerator, fa] = RUOLI_COL_TASTO[voce.role];
  const azione = typeof fa === 'function' ? fa : () => require('electron').Menu.sendActionToFirstResponder(fa);
  return { label: voce.label, accelerator, click: oRegistra(accelerator, azione, true, aFuoco) };
}

function template(piattaforma, { registrando = false, aFuoco = contenutoAFuoco } = {}) {
  // La piattaforma si può passare: così la sentinella legge la barra VERA del
  // Mac anche mentre gira su Windows o Linux, dove quelle voci non si vedono.
  const MAC = (piattaforma || process.platform) === 'darwin';
  // Tasti che le pagine di Filo gestiscono già da sé: su Windows e Linux la
  // voce mostra la scritta ma NON registra il tasto (là arriva alla pagina, e
  // la pagina sa cosa farne). Su Mac la barra lo registra comunque — ed è per
  // questo che la voce deve fare la cosa giusta.
  const SOLO_SCRITTA = MAC ? {} : { registerAccelerator: false };
  const tasto = (accel) => globalThis.SN_TASTI.acceleratoreElectron(accel, MAC ? 'darwin' : 'win32');

  const menuFilo = {
    label: 'Filo',
    submenu: [
      { role: 'about', label: 'Informazioni su Filo' },
      { label: 'Novità', click: () => apriPagina('filo://novita/novita.html') },
      { type: 'separator' },
      { label: 'Preferenze', click: () => apriPagina('filo://preferences/preferences.html') },
      { label: 'Opzioni', click: () => apriPagina('filo://options/options.html', 'openOptions') },
      // La settimana, la chiave propria e, senza posto, il codice d'invito (#664, #3148).
      { label: 'Uso di Filo', click: () => apriPagina('filo://credits/credits.html') },
      { type: 'separator' },
      ...(MAC ? [
        { role: 'services', label: 'Servizi' },
        { type: 'separator' },
        { role: 'hide', label: 'Nascondi Filo' },
        { role: 'hideOthers', label: 'Nascondi le altre' },
        { role: 'unhide', label: 'Mostra tutte' },
        { type: 'separator' },
      ] : []),
      { role: 'quit', label: 'Esci da Filo' },
    ],
  };

  const menuSchede = {
    label: 'Schede',
    submenu: [
      { label: 'Nuova scheda', accelerator: 'CommandOrControl+T', click: nuovaScheda, ...SOLO_SCRITTA },
      { label: 'Riapri scheda chiusa', accelerator: 'CommandOrControl+Shift+T', click: riapriSchedaChiusa, ...SOLO_SCRITTA },
      { label: 'Nuova finestra in incognito', click: finestraIncognito },
      { type: 'separator' },
      { label: 'Indietro', accelerator: tasto('Alt+\u2190'), click: indietro, ...SOLO_SCRITTA },
      { label: 'Avanti', accelerator: tasto('Alt+\u2192'), click: avanti, ...SOLO_SCRITTA },
      { type: 'separator' },
      { label: 'Vai a un indirizzo', accelerator: 'CommandOrControl+L', click: vaiAScrivereUnIndirizzo, ...SOLO_SCRITTA },
      { label: 'Ricarica', accelerator: 'CommandOrControl+R', click: ricarica, ...SOLO_SCRITTA },
      { label: 'Quaderno delle memorie', click: () => apriPagina('filo://quaderno/quaderno.html') },
      { label: 'Cronologia AI', click: () => apriPagina('filo://history/history.html') },
      { type: 'separator' },
      // Cmd+W chiude la SCHEDA, non la finestra: è quello che Filo promette.
      { label: 'Chiudi scheda', accelerator: 'CommandOrControl+W', click: chiudiScheda, ...SOLO_SCRITTA },
      { label: 'Chiudi finestra', click: chiudiFinestra },
    ],
  };

  const menuModifica = {
    label: 'Modifica',
    submenu: [
      { label: 'Annulla', accelerator: 'CommandOrControl+Z', click: annulla, ...SOLO_SCRITTA },
      { label: 'Ripeti', accelerator: 'CommandOrControl+Shift+Z', click: ripeti, ...SOLO_SCRITTA },
      { type: 'separator' },
      { role: 'cut', label: 'Taglia' },
      { role: 'copy', label: 'Copia' },
      { role: 'paste', label: 'Incolla' },
      { role: 'pasteAndMatchStyle', label: 'Incolla senza formato' },
      { role: 'selectAll', label: 'Seleziona tutto' },
    ],
  };

  const menuVista = {
    label: 'Vista',
    submenu: [
      { label: 'Ingrandisci', accelerator: 'CommandOrControl+Plus', click: (_v, _w, ev) => zoom('in', ev), ...SOLO_SCRITTA },
      // Il "+" si fa con Shift: senza questo alias Cmd+=, che è come lo zoom si
      // preme davvero, resterebbe scoperto.
      { label: 'Ingrandisci', accelerator: 'CommandOrControl+=', click: (_v, _w, ev) => zoom('in', ev), visible: false, ...SOLO_SCRITTA },
      { label: 'Rimpicciolisci', accelerator: 'CommandOrControl+-', click: (_v, _w, ev) => zoom('out', ev), ...SOLO_SCRITTA },
      { label: 'Dimensione reale', accelerator: 'CommandOrControl+0', click: (_v, _w, ev) => zoom('reset', ev), ...SOLO_SCRITTA },
      { type: 'separator' },
      // Il tasto abituale di ogni sistema (F11, su Mac Control+Cmd+F): lo ascolta src/main/shortcuts.js ovunque.
      { label: 'Schermo intero', accelerator: globalThis.SN_TASTI.etichettaSchermoIntero(MAC ? 'darwin' : 'win32'), click: schermoIntero, ...SOLO_SCRITTA },
      { label: 'Barra laterale', accelerator: 'CommandOrControl+Shift+B', click: barraLaterale, ...SOLO_SCRITTA },
      { label: 'Tastiera su schermo', accelerator: 'CommandOrControl+Shift+K', click: tastieraSchermo, ...SOLO_SCRITTA },
      // Il tasto lo ascolta la scheda (shortcuts.js), e solo dalle pagine di Filo: sui siti resta loro.
      { label: 'Ferma o riprendi l\'audio del lettore', accelerator: tasto(globalThis.SN_TASTI.ACCEL_ASCOLTO.alterna), click: ascolto('alterna'), registerAccelerator: false },
      { label: 'Audio indietro di 3 secondi', accelerator: tasto(globalThis.SN_TASTI.ACCEL_ASCOLTO.indietro3), click: ascolto('indietro3'), registerAccelerator: false },
      { label: 'Tieni aperta o sblocca la barra laterale', accelerator: tasto(globalThis.SN_TASTI.ACCEL_LUCCHETTO_BARRA), click: lucchettoBarra, ...SOLO_SCRITTA },
      { label: 'Pannello degli strumenti', accelerator: tasto('Ctrl+\\'), click: pannelloStrumenti, registerAccelerator: false },
    ],
  };

  const menuFinestra = {
    label: 'Finestra',
    submenu: [
      { role: 'minimize', label: 'Riduci a icona' },
      ...(MAC ? [
        { role: 'zoom', label: 'Ingrandisci finestra' },
        { type: 'separator' },
        { role: 'front', label: 'Porta tutto in primo piano' },
      ] : []),
    ],
  };

  const menuAiuto = {
    label: 'Aiuto',
    role: 'help',
    submenu: [
      { id: 'assistente-laterale', label: 'Assistente laterale', click: assistenteLaterale },
    ],
  };

  const barra = [menuFilo, menuSchede, menuModifica, menuVista, menuFinestra, menuAiuto];
  for (const m of barra) {
    for (const v of m.submenu || []) if (v.accelerator && typeof v.click === 'function') v.click = oRegistra(v.accelerator, v.click, MAC, aFuoco);
    if (MAC && registrando) m.submenu = m.submenu.map((v) => (RUOLI_COL_TASTO[v.role] ? senzaRuolo(v, aFuoco) : v));
  }
  return barra;
}

// La barra giusta per il momento: su Mac, mentre una pagina di Filo registra una combinazione, quella senza role.
let barraInAscolto = false;
function installaBarra(registrando) {
  const { Menu } = require('electron');
  barraInAscolto = registrando;
  Menu.setApplicationMenu(Menu.buildFromTemplate(template(undefined, { registrando })));
  seguiAiuto();
}
function registrazioneCambiata(registrando) {
  if (process.platform !== 'darwin' || registrando === barraInAscolto) return;
  try { installaBarra(registrando); } catch (e) { console.warn('[Filo] barra dei menu non rifatta', e && e.message); }
}

// L'Aiuto spento (#841) non resta nel menu: la voce segue l'interruttore, anche nella barra rifatta.
let ultimeImpostazioni = null;
function seguiAiuto(s = ultimeImpostazioni) {
  ultimeImpostazioni = s;
  if (!s) return;
  const voce = require('electron').Menu.getApplicationMenu()?.getMenuItemById('assistente-laterale');
  if (voce) voce.visible = require('./services/interruttoreAiuto').acceso(s);
}

// Da chiamare una volta sola, dopo `app.whenReady()`.
function installaMenuApplicazione() {
  const { app } = require('electron');
  try {
    app.setAboutPanelOptions({ applicationName: 'Filo', applicationVersion: app.getVersion() });
  } catch (_) {}
  try {
    installaBarra(false);
  } catch (e) {
    console.warn('[Filo] barra dei menu non installata', e && e.message);
  }
  try {
    const segui = (s) => { try { seguiAiuto(s); } catch (_) {} };
    globalThis.SN_STORAGE.getSettings().then(segui, () => {});
    require('./shim/storage').onChanged((changes) => { if (changes && changes.settings) segui(changes.settings.newValue); });
  } catch (_) {}
}

module.exports = { installaMenuApplicazione, template, annulla, ripeti, staScrivendo, oRegistra, registrazioneCambiata };

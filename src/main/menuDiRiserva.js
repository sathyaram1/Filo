// Il menu del tasto destro quando quello di Filo nella pagina non parte (guasto, caricamento, Filo spento, Shift: #1122):
// l'utente ha sempre almeno le azioni del browser. Lo chiede il page-preload; voci e posizione dal `context-menu`.

const { BrowserWindow } = require('electron');
const { showPopupMenu } = require('./popup-menu');

const ULTIMI = new WeakMap(); // webContents → { params, alle }
const IN_ATTESA = new WeakMap(); // webContents → chi aspetta il prossimo `context-menu`
// La richiesta porta l'ora del gesto (stesso orologio del main): un `context-menu` arrivato prima di quell'ora è di un
// clic precedente, e si aspetta quello nuovo, che può arrivare dopo la richiesta.
const MARGINE_MS = 20;
const ATTESA_MS = 1000;

function segui(wc) {
  wc.on('context-menu', (_e, dati) => {
    const L = require('./services/lettorePdf');
    const params = { ...dati, pdf: L.incorniciato(dati.frame) };
    ULTIMI.set(wc, { params, alle: Date.now() });
    const chi = IN_ATTESA.get(wc);
    if (chi) { IN_ATTESA.delete(wc); chi(params); return; }
    // La barra del visore del browser non ha codice di Filo; il foglio sì, e il suo menu è quello di sempre (#3490).
    params.visore = L.eVisore(dati.frame);
    if (params.visore) mostra(wc, params, params.pdf).catch(() => {});
  });
}

function t(chiave, riserva) {
  try { return globalThis.SN_I18N.t(chiave) || riserva; } catch (_) { return riserva; }
}

// `spento`: Filo è spento su questo sito (#843), e la prima voce lo riaccende.
function voci(params, wc, conSchede, spento = false) {
  const f = params.editFlags || {};
  const out = params.pdf && conSchede ? [{ label: t('menu_apri_nel_lettore', 'Apri nel lettore'), action: 'pdf-lettore' }] : [];
  if (params.chiedi) out.push({ label: t('menu_help', 'Chiedi a Filo'), action: 'chiedi' });
  if (params.isEditable) {
    if (f.canCut) out.push({ label: t('menu_cut', 'Taglia'), action: 'cut' });
    if (f.canCopy) out.push({ label: t('menu_copy', 'Copia'), action: 'copy' });
    if (f.canPaste) out.push({ label: t('menu_paste', 'Incolla'), action: 'paste' });
    if (f.canSelectAll) out.push({ label: t('menu_select_all', 'Seleziona tutto'), action: 'selectAll' });
  } else if (f.canCopy && params.selectionText) {
    out.push({ label: t('menu_copy', 'Copia'), action: 'copy' });
  }
  // Un'immagine scritta nella pagina (data:image/) si copia anche lei (#456).
  const urlImmagine = params.mediaType === 'image' && /^(https?:|data:image\/)/i.test(params.srcURL || '');
  if (/^https?:/i.test(params.linkURL || '')) {
    if (conSchede) out.push({ label: t('menu_open_in_new_tab', 'Apri in nuova tab'), action: 'link-apri' });
    out.push(urlImmagine
      ? { label: t('menu_copy_link_of_link', 'Copia l\'indirizzo del link'), action: 'link-copia' }
      : { label: t('menu_copy_link', 'Copia l\'indirizzo'), action: 'link-copia' });
  }
  if (params.mediaType === 'image') {
    out.push({ label: t('menu_copy_image', 'Copia immagine'), action: 'immagine-copia' });
    if (urlImmagine) out.push({ label: t('menu_copy_image_link', 'Copia l\'indirizzo dell\'immagine'), action: 'immagine-url' });
  }
  if (out.length) out.push({ type: 'separator' });
  const h = wc.navigationHistory;
  if (h && h.canGoBack()) out.push({ label: t('menu_back', 'Indietro'), action: 'indietro' });
  if (h && h.canGoForward()) out.push({ label: t('menu_forward', 'Avanti'), action: 'avanti' });
  out.push({ label: t('menu_reload', 'Ricarica'), action: 'ricarica' });
  if (!spento) return out;
  return [{ label: t('menu_riaccendi_filo', 'Riaccendi Filo su questo sito'), action: 'riaccendi' }, { type: 'separator' }, ...out];
}

// Gli indirizzi su cui il content script decide se Filo è spento: la scheda e il riquadro cliccato.
function indirizzi(wc, frame) {
  let pagina = '';
  try { pagina = String(wc.getURL() || ''); } catch (_) { pagina = ''; }
  return [pagina, String(frame || '')].filter(Boolean);
}

async function spentoQui(wc, frame) {
  try {
    const s = await globalThis.SN_STORAGE.getSettings();
    return require('./services/handlers/filoSpento').vociCheSpengono(s.blocklist, indirizzi(wc, frame)).length > 0;
  } catch (_) { return false; }
}

function esegui(azione, params, wc, schede, tab, { win = null, frame = '', incognito = false } = {}) {
  if (wc.isDestroyed()) return;
  if (azione === 'riaccendi') {
    const R = require('./services/registroCambi');
    const run = () => R.con({ via: 'pagina' }, () => require('./services/handlers/filoSpento').riaccendi(win, indirizzi(wc, frame)));
    Promise.resolve(incognito ? require('./shim/storage').runIncognito(run) : run()).catch(() => {});
    return;
  }
  if (['cut', 'copy', 'paste', 'selectAll'].includes(azione)) { wc[azione](); return; }
  // Come le stesse voci nel menu di Filo: tutte le forme insieme, e in cronologia (#2557).
  const C = require('./services/copiaUnica');
  const copia = (fa, detto = '') => require('./services/condividi').copiaDicendolo(fa, { win, wc, detto }).catch(() => {});
  if (azione === 'link-copia') { copia(() => C.copia(C.link(params.linkURL, params.linkText), win)); return; }
  if (azione === 'immagine-copia') {
    copia(() => C.completaImmagine(() => wc.copyImageAt(params.x, params.y), { src: params.srcURL, alt: params.altText, dentro: params.linkURL }, win));
    return;
  }
  if (azione === 'immagine-url') {
    const src = String(params.srcURL || '');
    copia(() => C.copia(C.link(src), win), /^data:/i.test(src)
      ? globalThis.SN_I18N.t('toast_copied_inline_image', src.length.toLocaleString('it-IT', { useGrouping: true })) : '');
    return;
  }
  if (azione === 'pdf-lettore') { require('./services/lettorePdf').apriIncorniciato(schede, tab, params.pdf); return; }
  if (azione === 'chiedi') { schede.chatAccanto.comanda(); return; }
  if (azione === 'link-apri') {
    let da = '';
    try { da = wc.getURL(); } catch (_) {}
    if (schede) schede.apriDaCollegamento(params.linkURL, { daScheda: tab, fromUrl: da, gesto: true });
    return;
  }
  const metodo = { indietro: 'goBack', avanti: 'goForward', ricarica: 'reload' }[azione];
  if (!metodo) return;
  // Le schede passano dalle loro porte (pagina d'errore, siti bloccati); una finestra d'accesso no.
  if (schede && tab) schede[metodo](tab.id);
  else if (metodo === 'reload') wc.reload();
  else wc.navigationHistory[metodo]();
}

async function mostra(wc, params, frame) {
  if (wc.isDestroyed()) return;
  let win = null; let schede = null; let tab = null;
  for (const w of BrowserWindow.getAllWindows()) {
    const trovata = w._filoTabs && w._filoTabs.tabs && w._filoTabs.tabs.find((s) => s.view.webContents === wc);
    if (trovata) { win = w; schede = w._filoTabs; tab = trovata; break; }
  }
  if (!win) win = BrowserWindow.fromWebContents(wc);
  if (!win || win.isDestroyed()) return;
  // In incognito l'elenco dei siti è quello della sessione, come per le sue pagine.
  const incognito = require('./mittente').incognitoDi(wc, win);
  const spento = incognito
    ? await require('./shim/storage').runIncognito(() => spentoQui(wc, frame))
    : await spentoQui(wc, frame);
  params.chiedi = !!(params.visore && schede && schede.chatAccanto && !spento && await require('./services/interruttoreAiuto').accesoPer(win));
  if (wc.isDestroyed() || win.isDestroyed()) return;
  const b = tab ? tab.view.getBounds() : { x: 0, y: 0 };
  const apri = (x, y) => showPopupMenu(win, voci(params, wc, !!schede, spento), x, y, (scelta) => {
    const m = /^@action:([a-zA-Z-]{1,20})$/.exec(String(scelta || ''));
    if (m) { try { esegui(m[1], params, wc, schede, tab, { win, frame, incognito }); } catch (_) {} }
  }, { destroSulBordo: params.visore ? apri : null });
  apri(b.x + (params.x || 0), b.y + (params.y || 0));
}

function chiesto(event, richiesta) {
  const wc = event.sender;
  let frame = '';
  try { frame = String((event.senderFrame && event.senderFrame.url) || ''); } catch (_) { frame = ''; }
  const r = richiesta && typeof richiesta === 'object' ? richiesta : {};
  const ora = Date.now();
  const clic = Number.isFinite(r.clic) && r.clic <= ora ? r.clic : ora;
  if (r.motivo) console.error('[menu di riserva] il menu di Filo non si è aperto:', String(r.motivo).slice(0, 2000));
  const ultimo = ULTIMI.get(wc);
  if (ultimo && ultimo.alle >= clic - MARGINE_MS) { mostra(wc, ultimo.params, frame).catch(() => {}); return; }
  const scade = setTimeout(() => IN_ATTESA.delete(wc), ATTESA_MS);
  IN_ATTESA.set(wc, (params) => { clearTimeout(scade); mostra(wc, params, frame).catch(() => {}); });
}

module.exports = { segui, chiesto, voci };

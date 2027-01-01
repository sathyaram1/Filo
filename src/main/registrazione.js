// La registrazione di schermo, microfono e telecamera (#2373): una finestra sola che è la scelta dello schermo,
// l'indicatore mentre registra e il riquadro finale. Niente esce dal computer: i pezzi vanno su disco mentre arrivano,
// i file tenuti nei Download. Logica pura in src/shared/registrazione.js; prove: tests/registra-schermo.spec.mjs.

const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
require('../shared/registrazione.js');

const R = globalThis.SN_REGISTRAZIONE;
const PARTIZIONE = 'filo-registrazione';
const PAGINA = 'filo://registra/registra.html';
const CONTROLLO_DISCO_MS = 5000;
const ATTESA_FERMATA_MS = 15_000;
const ANTEPRIMA_FONTI = { width: 320, height: 180 };
const PANNELLI = {
  darwin: { schermo: 'mac-registrazione-schermo', microfono: 'mac-microfono', telecamera: 'mac-fotocamera' },
  win32: { microfono: 'win-microfono', telecamera: 'win-fotocamera' },
  // Linux non ha un indirizzo comune a tutti i desktop (comandiSistema.js): la frase dice dove, senza tasto.
  linux: {},
};

let st = null;
let sessione = null;
// Le prove fingono il sistema: permessi e piattaforma (vedi _perProve).
let sistema = null;

const electron = () => require('electron');
const Downloads = () => require('./services/downloads');

function cartellaLavoro() {
  return path.join(electron().app.getPath('userData'), 'registrazioni');
}

function piattaforma() { return (sistema && sistema.piattaforma) || process.platform; }

const Fonti = () => require('./services/fontiSchermo');
// 'mac' | 'wayland' | '': chi sceglie lo schermo (fontiSchermo.js).
function selettore() {
  if (sistema && 'selettore' in sistema) return sistema.selettore || '';
  return Fonti().selettore();
}

function statoPermesso(tipo) {
  if (sistema && sistema.permessi && tipo in sistema.permessi) return sistema.permessi[tipo];
  const p = piattaforma();
  if (p !== 'darwin' && !(p === 'win32' && tipo !== 'screen')) return 'unknown';
  try { return electron().systemPreferences.getMediaAccessStatus(tipo); } catch (_) { return 'unknown'; }
}

async function chiediPermessoMac(tipo) {
  if (sistema) return statoPermesso(tipo);
  try { return (await electron().systemPreferences.askForMediaAccess(tipo)) ? 'granted' : 'denied'; } catch (_) { return 'denied'; }
}

const negato = (s) => s === 'denied' || s === 'restricted';

function apriPannello(traccia) {
  const chiave = (PANNELLI[piattaforma()] || {})[traccia];
  const uri = chiave && require('./services/comandiSistema').uriImpostazioni(chiave);
  if (!uri) return false;
  if (sistema && sistema.apri) { sistema.apri(uri); return true; }
  electron().shell.openExternal(uri).catch(() => {});
  return true;
}
const haPannello = (traccia) => !!(PANNELLI[piattaforma()] || {})[traccia];

function liberi(cartella) {
  if (sistema && typeof sistema.liberi === 'function') return sistema.liberi(cartella);
  try { const s = fs.statfsSync(cartella); return Number(s.bavail) * Number(s.bsize); } catch (_) { return NaN; }
}
// I file di lavoro e quelli salvati stanno spesso su dischi diversi: conta il più pieno.
function liberiMinimi() {
  const a = liberi(cartellaLavoro());
  const b = liberi(Downloads().downloadsDir());
  return [a, b].filter(Number.isFinite).reduce((m, x) => Math.min(m, x), Infinity);
}

function finestreFilo() {
  return electron().BrowserWindow.getAllWindows().filter((w) => w && !w.isDestroyed() && w._filoTabs);
}
function avvisaFilo(testo, dove = null) {
  const scelta = dove || (st && st.filo);
  const w = (scelta && !scelta.isDestroyed() ? scelta : null) || finestreFilo()[0];
  try { if (w) w.webContents.send('shell:toast', { text: testo, opts: { durationSec: 8, key: 'registrazione', tipo: 'registrazione' } }); } catch (_) {}
}
function ridiciBarre() {
  for (const w of finestreFilo()) { try { w._filoTabs.barra && w._filoTabs.barra.aggiornaNav(); } catch (_) {} }
}
function segna(parametri, esito) {
  try { require('./services/accaduti').azioneDalPunto('REGISTRA_SCHERMO', parametri, esito); } catch (_) {}
}

// ── La sessione della finestra: sua, così né i permessi né lo schermo passano dalle regole dei siti ──
function sessioneDellaRegistrazione() {
  if (sessione) return sessione;
  const { session } = electron();
  const ses = session.fromPartition(PARTIZIONE);
  const { filoHandler } = require('./protocol');
  ses.protocol.handle('filo', (req) => anteprima(req) || filoHandler(req));
  const mia = (wc) => !!(st && st.win && !st.win.isDestroyed() && wc === st.win.webContents);
  ses.setPermissionRequestHandler((wc, permesso, cb) => cb(mia(wc) && (permesso === 'media' || permesso === 'display-capture')));
  ses.setPermissionCheckHandler((wc, permesso) => mia(wc) && (permesso === 'media' || permesso === 'display-capture'));
  ses.setDisplayMediaRequestHandler(async (_req, cb) => {
    // Solo lo schermo che l'utente ha scelto: col selettore di macOS questo non si chiama, e senza scelta è un no. La
    // scelta è la conferma della registrazione (actionLevels, REGISTRA_SCHERMO).
    try {
      const fonte = st && st.fonte;
      if (st) st.fonte = null;
      cb(fonte ? { video: fonte } : {});
    } catch (_) { try { cb({}); } catch (_e) {} }
  }, { useSystemPicker: selettore() === 'mac' });
  sessione = ses;
  return ses;
}

// filo://registra/file/<id>/<sorgente>.webm: l'anteprima del riquadro, solo nella sessione della registrazione.
function anteprima(req) {
  let u;
  try { u = new URL(req.url); } catch (_) { return null; }
  if (u.host !== 'registra' || !u.pathname.startsWith('/file/')) return null;
  const [, , id, nome] = u.pathname.split('/');
  const sorgente = String(nome || '').replace(/\.webm$/, '');
  if (!st || id !== st.id || !R.SORGENTI.includes(sorgente)) return new Response('', { status: 404 });
  return servi(path.join(st.dir, `${sorgente}.webm`), req.headers.get('range'));
}

// Un file del disco con le richieste a pezzi (Range): il lettore cerca la fine per sapere la durata.
function servi(file, range) {
  const { Readable } = require('node:stream');
  let size = 0;
  try { size = fs.statSync(file).size; } catch (_) { return new Response('', { status: 404 }); }
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(range || '').trim());
  let da = 0;
  let a = size - 1;
  const pezzo = !!(m && (m[1] || m[2]));
  if (pezzo) {
    da = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    a = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (da >= size || da > a) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const corpo = size ? Readable.toWeb(fs.createReadStream(file, { start: da, end: a })) : null;
  const headers = { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': String(size ? a - da + 1 : 0) };
  if (pezzo) headers['Content-Range'] = `bytes ${da}-${a}/${size}`;
  return new Response(corpo, { status: pezzo ? 206 : 200, headers });
}

// ── La finestra ──
function misure(vista, w, h) {
  const { screen } = electron();
  const dove = st && st.filo && !st.filo.isDestroyed() ? st.filo.getBounds() : null;
  const area = (dove ? screen.getDisplayMatching(dove) : screen.getPrimaryDisplay()).workArea;
  const larga = Math.min(Math.round(w), area.width - 32);
  const alta = Math.min(Math.round(h), area.height - 32);
  const x = Math.round(area.x + (area.width - larga) / 2);
  const y = vista === 'pillola' ? area.y + 12 : Math.round(area.y + (area.height - alta) / 2);
  return { x, y, width: larga, height: alta };
}

let seguitaUscita = false;
function creaFinestra() {
  const { BrowserWindow, app } = electron();
  // Uscire da Filo non si ferma sulla finestra: i pezzi già scritti li salva recupera() alla riapertura.
  if (!seguitaUscita) { seguitaUscita = true; app.on('before-quit', () => { if (st) st.chiusura = true; }); }
  const win = new BrowserWindow({
    width: 760, height: 520, show: false, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, fullscreenable: false, skipTaskbar: false, hasShadow: false, title: 'Registrazione',
    backgroundColor: '#00000000',
    webPreferences: {
      partition: PARTIZIONE, preload: path.join(__dirname, '..', 'preload', 'registra-preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  try { require('./test-window-mode').hideForTests(win); } catch (_) {}
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('ipc-message', (_e, canale, a, b) => { if (st && st.win === win) dallaPagina(canale, a, b); });
  wc.on('render-process-gone', () => { if (st && st.win === win) guasto(); });
  // Chiudere la finestra non perde niente: mentre registra la ferma, a registrazione finita salva la scelta di adesso.
  win.on('close', (e) => {
    if (!st || st.win !== win || st.chiusura) return;
    e.preventDefault();
    esc();
  });
  win.on('closed', () => { if (st && st.win === win) st.win = null; });
  return win;
}

function invia(canale, dati) {
  try { if (st && st.win && !st.win.isDestroyed()) st.win.webContents.send(canale, dati); } catch (_) {}
}

function mostraVista(vista, dati = {}) {
  if (!st) return;
  st.vista = vista;
  invia('registra:mostra', { vista, ...dati, ...pubblico() });
}

// Lo stato che la pagina può mostrare: niente percorsi.
function pubblico() {
  if (!st) return {};
  const mancanti = Object.fromEntries(Object.entries(st.mancanti).map(([t, motivo]) => [t, {
    motivo, frase: R.fraseTraccia(t, motivo, piattaforma()), pannello: motivo === 'permesso' && haPannello(t),
  }]));
  return {
    id: st.id, presenti: { ...st.presenti }, mancanti, inizio: st.inizio || 0, durataMs: st.durataMs || 0,
    avviso: st.avviso || '', nota: st.nota || '', tema: st.tema || null,
  };
}

function posa(vista, w, h) {
  if (!st || !st.win || st.win.isDestroyed()) return;
  const win = st.win;
  const m = misure(vista, w, h);
  // Ridisegnata nella stessa vista (un avviso che compare) cambia misura e resta dove l'utente l'ha trascinata.
  if (st.posata === vista) {
    const b = win.getBounds();
    win.setBounds({ x: b.x, y: b.y, width: m.width, height: m.height });
    return;
  }
  st.posata = vista;
  win.setBounds(m);
  if (vista === 'pillola') {
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setFocusable(false);
    // L'indicatore non finisce nel video (Windows e Mac; su Linux il sistema non lo permette).
    try { win.setContentProtection(true); } catch (_) {}
    if (!win.isVisible()) win.showInactive();
  } else {
    try { win.setContentProtection(false); } catch (_) {}
    win.setFocusable(true);
    win.setAlwaysOnTop(false);
    if (!win.isVisible()) win.show();
    win.moveTop();
    win.focus();
  }
}

// ── Avvio ──
function inCorso() { return !!(st && st.fase === 'registra'); }

// Lo stesso comando avvia e ferma, da qualunque strada (barra, lettera, chat).
function attiva(win, { via = 'barra' } = {}) {
  if (inCorso()) return ferma({ via });
  if (st) { try { if (st.win && !st.win.isDestroyed() && st.win.isVisible()) st.win.focus(); } catch (_) {} return Promise.resolve({ ok: true, gia: true }); }
  // Un rifiuto non è muto: quello che il riquadro dell'avviso non mostra già si dice nella finestra di Filo.
  return avvia({ win, via }).then((r) => {
    if (r && !r.ok && !r.annullata && !r.mostrato && r.frase) avvisaFilo(r.frase, win);
    return r;
  });
}

// → { ok: true } quando registra | { ok: false, frase, annullata? }
function avvia({ win = null, via = 'barra' } = {}) {
  if (st) return Promise.resolve(inCorso() ? { ok: true, gia: true } : { ok: false, frase: 'Una registrazione è già aperta.' });
  const esito = R.disco({ liberi: liberiMinimi(), scritti: {}, byteAlSecondo: R.byteAlSecondoStimati() });
  if (esito.stato === 'ferma') {
    const frase = R.fraseDisco(esito, { prima: true });
    segna({}, { eseguita: false, errore: frase });
    return Promise.resolve({ ok: false, frase });
  }
  const id = randomUUID();
  const dir = path.join(cartellaLavoro(), id);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return Promise.resolve({ ok: false, frase: 'Non riesco a preparare la registrazione sul disco.' }); }
  st = {
    id, dir, via, fase: 'prepara', filo: win || null, win: null, vista: '', fonte: null, selettore: selettore(),
    presenti: { schermo: false, microfono: false, telecamera: false }, mancanti: {}, scritti: {}, file: {}, code: {},
    inizio: 0, durataMs: 0, avviso: esito.stato === 'avviso' ? R.fraseDisco(esito) : '', nota: '', data: new Date(),
  };
  const mio = st;
  return new Promise((risolvi) => {
    mio.risolviAvvio = (r) => { if (mio.risolviAvvio) { mio.risolviAvvio = null; risolvi(r); } };
    prepara(mio).catch((e) => fallita(mio, { frase: 'La registrazione non è partita.', dettaglio: e && e.message }));
  });
}

async function prepara(mio) {
  const p = piattaforma();
  try { mio.tema = require('./confermeSopraPagina').temaDi((await globalThis.SN_STORAGE.getSettings()) || {}); } catch (_) { mio.tema = null; }
  // Lo schermo: prima di macOS 15 serve il permesso «Registrazione schermo», e senza non c'è niente da registrare.
  if (p === 'darwin' && mio.selettore !== 'mac' && statoPermesso('screen') !== 'granted') {
    const s = statoPermesso('screen');
    if (s === 'not-determined') { try { await electron().desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }); } catch (_) {} }
    if (statoPermesso('screen') !== 'granted') { mio.mancanti.schermo = 'permesso'; return mostraAvviso(mio, 'schermo'); }
  }
  for (const [traccia, tipo] of [['microfono', 'microphone'], ['telecamera', 'camera']]) {
    let s = statoPermesso(tipo);
    if (p === 'darwin' && s === 'not-determined') s = await chiediPermessoMac(tipo);
    if (negato(s)) mio.mancanti[traccia] = 'permesso';
  }
  if (st !== mio) return;
  sessioneDellaRegistrazione();
  mio.win = creaFinestra();
  await mio.win.loadURL(PAGINA);
  if (st !== mio) return;
  if (mio.selettore === 'mac') { parti(mio); return; }
  if (mio.selettore === 'wayland') {
    const fonte = await (sistema && sistema.dalSelettore ? sistema.dalSelettore() : Fonti().dalSelettore());
    if (st !== mio) return;
    if (!fonte) { annullata(mio); return; }
    mio.fonte = fonte;
    parti(mio);
    return;
  }
  const fonti = await fontiDelloSchermo();
  if (st !== mio) return;
  if (!fonti.length) { mio.mancanti.schermo = 'assente'; return mostraAvviso(mio, 'schermo'); }
  mio.fonti = fonti;
  mio.fase = 'scelta';
  mostraVista('scelta', { fonti: fonti.map(({ id, tipo, nome, anteprima: a }) => ({ id, tipo, nome, anteprima: a })) });
}

async function fontiDelloSchermo() {
  if (sistema && sistema.fonti) return sistema.fonti();
  // Le finestre di Filo si possono registrare: fuori resta solo questa.
  const mia = st && st.win && !st.win.isDestroyed() ? st.win.getMediaSourceId() : '';
  const { schermi, finestre } = await Fonti().elenca({ anteprima: ANTEPRIMA_FONTI, proprie: new Set([mia]) });
  return [...schermi, ...finestre];
}

// La partenza vera: la pagina chiede schermo, microfono e telecamera; le tracce già negate non le chiede.
function parti(mio) {
  mio.fase = 'avvio';
  invia('registra:avvia', { salta: Object.keys(mio.mancanti), bitrate: R.BITRATE });
}

function mostraAvviso(mio, traccia) {
  if (st !== mio) return;
  const frase = R.fraseTraccia(traccia, mio.mancanti[traccia], piattaforma());
  segna({}, { eseguita: false, errore: frase });
  if (mio.risolviAvvio) mio.risolviAvvio({ ok: false, frase, mostrato: true });
  // Il riquadro resta finché l'utente non l'ha letto: dice perché e porta dove si concede.
  mio.fase = 'avviso';
  const vai = async () => {
    if (!mio.win) { sessioneDellaRegistrazione(); mio.win = creaFinestra(); await mio.win.loadURL(PAGINA); }
    if (st === mio) mostraVista('avviso', { traccia, frase, pannello: mio.mancanti[traccia] === 'permesso' && haPannello(traccia) });
  };
  vai().catch(() => chiudi());
}

// L'utente ha detto no nella scelta (di Filo o del sistema): niente da dire, si chiude.
function annullata(mio) {
  if (st !== mio) return;
  if (mio.risolviAvvio) mio.risolviAvvio({ ok: false, annullata: true, frase: 'Registrazione annullata.' });
  chiudi();
}

function fallita(mio, { frase }) {
  if (st !== mio) return;
  segna({}, { eseguita: false, errore: frase });
  if (mio.risolviAvvio) mio.risolviAvvio({ ok: false, frase });
  chiudi();
}

// ── Dalla pagina ──
function dallaPagina(canale, a, b) {
  const mio = st;
  if (!mio) return;
  const d = a && typeof a === 'object' ? a : {};
  if (canale === 'registra:pezzo') { scriviPezzo(mio, String(a || ''), b); return; }
  if (canale === 'registra:misura') { posa(String(d.vista || mio.vista), Number(d.w) || 300, Number(d.h) || 60); return; }
  if (canale === 'registra:scegli') {
    if (mio.fase !== 'scelta') return;
    const f = (mio.fonti || []).find((x) => x.id === String(d.id || ''));
    if (!f) return;
    mio.fonte = f.sorgente;
    try { mio.win.hide(); } catch (_) {}
    parti(mio);
    return;
  }
  if (canale === 'registra:annulla') {
    if (mio.fase === 'scelta' || mio.fase === 'avviso') annullata(mio);
    return;
  }
  if (canale === 'registra:manca') {
    const t = String(d.traccia || '');
    if (R.TRACCE.includes(t) && t !== 'schermo') mio.mancanti[t] = ['permesso', 'assente'].includes(d.motivo) ? d.motivo : 'errore';
    return;
  }
  if (canale === 'registra:fallita') {
    mio.mancanti.schermo = ['permesso', 'assente'].includes(d.motivo) ? d.motivo : 'errore';
    // Chiudere il selettore del sistema non è un errore: è un no.
    if (d.motivo === 'permesso' && mio.selettore === 'mac') { annullata(mio); return; }
    mostraAvviso(mio, 'schermo');
    return;
  }
  if (canale === 'registra:partita') { partita(mio, d); return; }
  if (canale === 'registra:clic-ferma') { ferma({ via: 'indicatore' }); return; }
  if (canale === 'registra:fermata') { if (mio.fermata) mio.fermata(); return; }
  if (canale === 'registra:impostazioni') { const t = String(d.traccia || ''); if (R.TRACCE.includes(t)) apriPannello(t); return; }
  if (canale === 'registra:salva') { salva(mio, d.scelta).catch(() => invia('registra:errore', { frase: 'Non sono riuscito a salvare: riprova.' })); return; }
  if (canale === 'registra:scarta') { if (mio.fase === 'fine') { buttaLavoro(mio); chiudi(); } return; }
  if (canale === 'registra:apri' || canale === 'registra:cartella') {
    const idDl = String(d.id || '');
    if (!(mio.salvati || []).some((x) => x.id === idDl)) return;
    const D = Downloads();
    Promise.resolve(canale === 'registra:apri' ? D.openFile(idDl) : D.openFolder(idDl)).catch(() => {});
    return;
  }
  if (canale === 'registra:trascina') {
    const x = (mio.salvati || []).find((s) => s.id === String(d.id || ''));
    if (x) { try { mio.win.webContents.startDrag({ file: x.percorso, icon: iconaTrascina() }); } catch (_) {} }
    return;
  }
  if (canale === 'registra:chiudi') { if (mio.fase === 'salvato' || mio.fase === 'avviso') chiudi(); else esc(); }
}

function iconaTrascina() {
  const { nativeImage } = electron();
  try { return nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'icons', 'icon-32.png')); } catch (_) { return nativeImage.createEmpty(); }
}

function partita(mio, d) {
  if (st !== mio || mio.fase !== 'avvio') return;
  const p = d.presenti && typeof d.presenti === 'object' ? d.presenti : {};
  for (const t of R.TRACCE) mio.presenti[t] = p[t] === true;
  mio.fase = 'registra';
  mio.inizio = Date.now();
  mostraVista('pillola');
  mio.timerDisco = setInterval(() => controllaDisco(mio), CONTROLLO_DISCO_MS);
  ridiciBarre();
  segna({}, { eseguita: true });
  if (mio.risolviAvvio) mio.risolviAvvio({ ok: true, presenti: { ...mio.presenti }, mancanti: { ...mio.mancanti } });
}

function scriviPezzo(mio, sorgente, byte) {
  if (!R.SORGENTI.includes(sorgente) || !byte || !byte.length || mio.chiuso) return;
  if (sistema && Array.isArray(sistema.senzaPezzi) && sistema.senzaPezzi.includes(sorgente)) return;
  let buf = Buffer.from(byte.buffer ? new Uint8Array(byte.buffer, byte.byteOffset, byte.byteLength) : byte);
  // Come Chromium sotto carico: il primo pezzo è un byte solo, e il resto non arriva prima che la pagina muoia.
  if (sistema && Array.isArray(sistema.soloPrimoByte) && sistema.soloPrimoByte.includes(sorgente)) {
    if (mio.scritti[sorgente]) return;
    buf = buf.subarray(0, 1);
  }
  mio.scritti[sorgente] = (mio.scritti[sorgente] || 0) + buf.length;
  const file = path.join(mio.dir, `${sorgente}.webm`);
  mio.code[sorgente] = (mio.code[sorgente] || Promise.resolve()).then(() => fs.promises.appendFile(file, buf)).catch((e) => {
    if (e && (e.code === 'ENOSPC' || e.code === 'EDQUOT') && mio.fase === 'registra') { mio.nota = R.fraseDisco({ stato: 'ferma' }); ferma({ via: 'disco' }); }
  });
}

function controllaDisco(mio) {
  if (st !== mio || mio.fase !== 'registra') return;
  const secondi = Math.max(1, (Date.now() - mio.inizio) / 1000);
  const tot = Object.values(mio.scritti).reduce((s, x) => s + x, 0);
  const esito = R.disco({ liberi: liberiMinimi(), scritti: mio.scritti, byteAlSecondo: tot / secondi });
  if (esito.stato === 'ferma') { mio.nota = R.fraseDisco(esito); ferma({ via: 'disco' }); return; }
  const avviso = esito.stato === 'avviso' ? R.fraseDisco(esito) : '';
  if (avviso !== mio.avviso) { mio.avviso = avviso; invia('registra:stato', pubblico()); }
}

// ── Fine ──
function ferma({ via = 'barra' } = {}) {
  const mio = st;
  if (!mio || mio.fase !== 'registra') return Promise.resolve({ ok: false, frase: 'Non sto registrando.' });
  mio.fase = 'ferma';
  clearInterval(mio.timerDisco);
  mio.durataMs = Date.now() - mio.inizio;
  ridiciBarre();
  segna({ ferma: true }, { eseguita: true });
  return new Promise((risolvi) => {
    let fatto = false;
    const avanti = async () => {
      if (fatto) return;
      fatto = true;
      clearTimeout(t);
      await Promise.all(Object.values(mio.code)).catch(() => {});
      if (st !== mio) { risolvi({ ok: true }); return; }
      // Il riquadro offre solo quello che sul disco c'è, e dice perché il resto manca.
      const byte = await byteUtili(mio.dir);
      // La pagina morta nel frattempo: il salvataggio l'ha già preso guasto().
      if (st !== mio || mio.fase !== 'ferma') { risolvi({ ok: true }); return; }
      const d = R.sulDisco(mio.presenti, byte);
      mio.presenti = d.presenti;
      for (const t of d.vuote) if (!mio.mancanti[t]) mio.mancanti[t] = 'vuota';
      mio.fase = 'fine';
      mostraVista('fine');
      risolvi({ ok: true, via });
    };
    const t = setTimeout(avanti, ATTESA_FERMATA_MS);
    mio.fermata = avanti;
    invia('registra:ferma', {});
  });
}

function esc() {
  const mio = st;
  if (!mio) return;
  if (mio.fase === 'registra') { ferma({ via: 'finestra' }); return; }
  if (mio.fase === 'scelta') { annullata(mio); return; }
  if (mio.fase === 'fine') { invia('registra:ferma', { salvaEChiudi: true }); return; }
  if (mio.fase === 'salvato' || mio.fase === 'avviso') chiudi();
}

// `scelta`: { schermo, microfono, telecamera }. Ogni file tenuto finisce nei Download e nell'elenco degli scaricamenti.
async function salva(mio, scelta) {
  if (st !== mio || mio.fase !== 'fine') return;
  // Prima dell'attesa sul disco: un secondo clic su Salva non parte due volte.
  mio.fase = 'salva';
  const p = R.daTenere(scelta, mio.presenti, await byteUtili(mio.dir));
  if (p.rifiuto) { mio.fase = 'fine'; invia('registra:errore', { frase: p.rifiuto }); return; }
  const D = Downloads();
  const cartella = D.downloadsDir();
  const salvati = [];
  try {
    for (const f of p.file) {
      const nome = R.nomeFile(f.sorgente, mio.data);
      const dest = D.uniquePath(cartella, nome);
      const voce = D.beginManual({ url: '', filename: path.basename(dest), scope: '' });
      try {
        bloccatoPerProva(f.sorgente);
        const r = await require('./services/registrazioneWebm').riscrivi(path.join(mio.dir, `${f.sorgente}.webm`), dest, { video: f.video, audio: f.audio });
        await voce.done(dest);
        salvati.push({ id: voce.id, sorgente: f.sorgente, nome: path.basename(dest), byte: r.byte, percorso: dest });
      } catch (e) {
        try { voce.cancel(); } catch (_) {}
        try { fs.rmSync(dest, { force: true }); } catch (_) {}
        throw e;
      }
    }
  } catch (e) {
    // Quello già salvato resta; i file di lavoro restano finché il resto non è salvo, e il riquadro lascia riprovare.
    mio.fase = 'fine';
    console.warn('[Filo] registrazione non salvata:', e && e.message ? e.message : e);
    const pieno = e && (e.code === 'ENOSPC' || e.code === 'EDQUOT');
    invia('registra:errore', { frase: pieno ? 'Non c\'è spazio sul disco per salvare: libera un po\' di spazio e riprova.' : 'Non sono riuscito a salvare: riprova.' });
    return;
  }
  mio.fase = 'salvato';
  mio.salvati = salvati;
  buttaLavoro(mio);
  invia('registra:salvati', { file: salvati.map(({ id, sorgente, nome, byte }) => ({ id, sorgente, nome, byte })) });
}

// { sorgente: byte } dei file di lavoro come stanno sul disco. Vale 0 un file che non c'è o che non ha ancora un
// fotogramma intero (il microfono: un pezzo d'audio): offrirlo o salvarlo farebbe fallire il salvataggio di tutti (#2972).
// Uno che c'è ma non si legge conta come presente: il salvataggio fallisce, lo dice, e i file di lavoro restano (#2972.1).
async function byteUtili(dir) {
  const W = require('./services/registrazioneWebm');
  return Object.fromEntries(await Promise.all(R.SORGENTI.map(async (s) => {
    const file = path.join(dir, `${s}.webm`);
    let byte = 0;
    try { byte = fs.statSync(file).size; } catch (e) { return [s, e && e.code === 'ENOENT' ? 0 : 1]; }
    if (!byte) return [s, 0];
    try {
      bloccatoPerProva(s);
      return [s, await W.haBlocchi(file, s === 'microfono' ? 'audio' : 'video') ? byte : 0];
    } catch (_) { return [s, byte]; }
  })));
}

// Come un file tenuto un attimo da un altro programma (un antivirus): chi lo apre riceve EBUSY.
function bloccatoPerProva(sorgente) {
  if (sistema && Array.isArray(sistema.illeggibili) && sistema.illeggibili.includes(sorgente)) {
    throw Object.assign(new Error(`EBUSY: resource busy or locked, open '${sorgente}.webm'`), { code: 'EBUSY' });
  }
}

function buttaLavoro(mio) {
  mio.chiuso = true;
  try { fs.rmSync(mio.dir, { recursive: true, force: true }); } catch (_) {}
}

function chiudi() {
  const mio = st;
  if (!mio) return;
  clearInterval(mio.timerDisco);
  st = null;
  mio.chiusura = true;
  if (mio.fase !== 'salvato' && mio.fase !== 'fine' && mio.fase !== 'salva') buttaLavoro(mio);
  try { if (mio.win && !mio.win.isDestroyed()) mio.win.destroy(); } catch (_) {}
  ridiciBarre();
}

// La pagina è morta a metà: quello che è sul disco si salva tutto, e lo si dice.
function guasto() {
  const mio = st;
  if (!mio) return;
  if (mio.fase === 'registra' || mio.fase === 'ferma' || mio.fase === 'fine') {
    mio.fase = 'fine';
    mio.durataMs = mio.durataMs || Date.now() - mio.inizio;
    clearInterval(mio.timerDisco);
    Promise.all(Object.values(mio.code)).catch(() => {}).then(() => salva(mio, { schermo: true, microfono: true, telecamera: true }))
      .then(() => { if (mio.fase === 'salvato') avvisaFilo('La registrazione si è interrotta: quello che c\'era è nei Download.'); })
      .catch((e) => console.warn('[Filo] registrazione interrotta non salvata:', e && e.message ? e.message : e))
      .finally(() => { if (st === mio) { mio.chiusura = true; st = null; ridiciBarre(); } try { mio.win && !mio.win.isDestroyed() && mio.win.destroy(); } catch (_) {} });
    return;
  }
  if (mio.risolviAvvio) mio.risolviAvvio({ ok: false, frase: 'La registrazione non è partita.' });
  chiudi();
}

// All'avvio: una registrazione rimasta a metà (Filo chiuso, corrente saltata) si salva intera nei Download.
async function recupera() {
  let cartelle = [];
  try { cartelle = fs.readdirSync(cartellaLavoro(), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return 0; }
  const D = Downloads();
  let n = 0;
  for (const id of cartelle) {
    if (st && st.id === id) continue;
    const dir = path.join(cartellaLavoro(), id);
    let data = new Date();
    try { data = fs.statSync(dir).birthtime || data; } catch (_) {}
    // Le tracce registrate non si sanno più: si tiene tutto quello che il disco ha, col conto del riquadro finale.
    const p = R.daTenere(R.TUTTO, R.TUTTO, await byteUtili(dir));
    let tutto = true;
    for (const f of p.file || []) {
      const dest = D.uniquePath(D.downloadsDir(), R.nomeFile(f.sorgente, data));
      const voce = D.beginManual({ url: '', filename: path.basename(dest), scope: '' });
      try {
        bloccatoPerProva(f.sorgente);
        await require('./services/registrazioneWebm').riscrivi(path.join(dir, `${f.sorgente}.webm`), dest, { video: f.video, audio: f.audio });
        await voce.done(dest);
        n++;
      } catch (_) {
        tutto = false;
        try { voce.cancel(); } catch (_e) {}
        try { fs.rmSync(dest, { force: true }); } catch (_e) {}
      }
    }
    if (tutto) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
  }
  if (n) avvisaFilo('Una registrazione rimasta a metà è nei Download.');
  return n;
}

const _perProve = {
  sistema(s) { sistema = s || null; },
  stato: () => (st ? { fase: st.fase, vista: st.vista, presenti: { ...st.presenti }, mancanti: { ...st.mancanti }, avviso: st.avviso, dir: st.dir, scritti: { ...st.scritti } } : null),
  controllaDisco: () => { if (st) controllaDisco(st); },
  byteUtili: () => (st ? byteUtili(st.dir) : null),
};

// Anche mentre si prepara o si salva: a Filo chiuso il file resterebbe a metà (#4296).
const aperta = () => !!st;

module.exports = { attiva, avvia, ferma, inCorso, aperta, recupera, _perProve };

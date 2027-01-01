// L'ultimo minuto prima che Filo riavvii il computer da solo (#4308): a schermo intero su ogni schermo, e qualunque tasto o
// movimento del mouse annulla. Il gesto si legge dal sistema, non dalla finestra: vale anche se il fuoco è altrove.
'use strict';

const path = require('node:path');

const PAGINA = 'filo://riquadri/riavvio.html';
const OGNI_MS = 500;
const SALUTO_MS = 1500; // quanto resta «Annullato»

let aperte = [];
let ultimo = null;

const ombra = (w, canale, dati) => { try { if (!w.isDestroyed()) w.webContents.send(canale, dati); } catch (_) {} };
function manda(dati) { ultimo = { ...ultimo, ...dati }; for (const w of aperte) ombra(w, 'riavvio:stato', ultimo); }

function finestra(area, suGesto) {
  const { BrowserWindow } = require('electron');
  const w = new BrowserWindow({
    ...area, show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true,
    title: 'Il PC si riavvia', backgroundColor: '#00000000', transparent: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'riavvio-preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  try { require('./test-window-mode').hideForTests(w); } catch (_) {}
  w.setAlwaysOnTop(true, 'screen-saver');
  const wc = w.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('ipc-message', (_e, canale) => { if (canale === 'riavvio:gesto') suGesto(); });
  wc.on('did-finish-load', () => { if (ultimo) ombra(w, 'riavvio:stato', ultimo); });
  // Chiuderla è un gesto come un altro.
  w.on('close', () => suGesto());
  wc.loadURL(PAGINA).catch(() => {});
  w.showInactive();
  return w;
}

/**
 * Mostra l'avviso. Si risolve con { intatto, toccato(), chiudi() }: `intatto` se nel minuto nessuno ha toccato niente.
 * `toccato` continua a guardare finché chi riavvia non chiude.
 */
async function mostra({ aggiornamento = true, secondi = globalThis.SN_RIAVVIO_PC.CONTO_S } = {}) {
  const { screen, powerMonitor, powerSaveBlocker } = require('electron');
  let toccato = false;
  let finito = null;
  let giro = null;
  let prima = powerMonitor.getSystemIdleTime();
  const gesto = () => { if (toccato) return; toccato = true; if (finito) finito(); };
  const attesa = new Promise((ok) => { finito = ok; });
  // Accende lo schermo, se era spento: un avviso al buio non lo può fermare nessuno.
  const acceso = powerSaveBlocker.start('prevent-display-sleep');
  let tema = null;
  try { tema = require('./confermeSopraPagina').temaDi((await globalThis.SN_STORAGE.getSettings()) || {}); } catch (_) {}
  const fine = Date.now() + secondi * 1000;
  ultimo = { secondi, aggiornamento, tema, annullato: false };
  aperte = screen.getAllDisplays().map((d) => finestra(d.bounds, gesto));
  for (const e of ['unlock-screen', 'resume']) powerMonitor.on(e, gesto);
  giro = setInterval(() => {
    const ora = powerMonitor.getSystemIdleTime();
    if (ora < prima) gesto();
    prima = ora;
    const restano = Math.max(0, Math.ceil((fine - Date.now()) / 1000));
    if (!toccato && restano !== ultimo.secondi) manda({ secondi: restano });
    if (!restano) finito();
  }, OGNI_MS);
  let chiuso = false;
  const chiudi = () => {
    if (chiuso) return;
    chiuso = true;
    clearInterval(giro);
    for (const e of ['unlock-screen', 'resume']) powerMonitor.removeListener(e, gesto);
    try { powerSaveBlocker.stop(acceso); } catch (_) {}
    const mie = aperte;
    aperte = [];
    const via = () => { for (const w of mie) { try { if (!w.isDestroyed()) w.destroy(); } catch (_) {} } };
    if (!toccato) { via(); return; }
    for (const w of mie) ombra(w, 'riavvio:stato', { ...ultimo, annullato: true });
    setTimeout(via, SALUTO_MS);
  };
  await attesa;
  return { intatto: !toccato, toccato: () => toccato, chiudi };
}

module.exports = { mostra, seguiTema: (s) => { if (aperte.length) manda({ tema: require('./confermeSopraPagina').temaDi(s || {}) }); } };

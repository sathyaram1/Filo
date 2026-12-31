// Una foto intera resa più piccola (JPEG) in una finestra nascosta e isolata: il processo principale non decodifica
// immagini che non ha fatto lui. Serve agli sfondi e alle foto dell'utente mandate a un modello (#3498).
// Prove: tests/sfondo-a-parole.spec.mjs.

'use strict';

const path = require('node:path');

const ATTESA_MS = 20000;
const TIPO_DA_ESTENSIONE = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', bmp: 'bmp' };
// Formati che Chromium non apre: li legge il sistema (Mac e Windows, dove c'è il suo lettore).
const DEL_SISTEMA = new Set(['heic', 'heif', 'tif', 'tiff']);
const estensione = (file) => path.extname(String(file || '')).slice(1).toLowerCase();
const leggeIlSistema = () => process.platform === 'darwin' || process.platform === 'win32';
const siLegge = (file) => {
  const e = estensione(file);
  return Object.prototype.hasOwnProperty.call(TIPO_DA_ESTENSIONE, e) || (DEL_SISTEMA.has(e) && leggeIlSistema());
};

const CODICE = (src, lato, qualita) => `(async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const k = Math.min(1, ${Number(lato)} / Math.max(w, h));
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.drawImage(img, 0, 0, W, H);
  return { dato: c.toDataURL('image/jpeg', ${Number(qualita)}), larghezza: w, altezza: h };
})(${JSON.stringify(src)})`;

function entro(promessa, ms) {
  let timer;
  const scadenza = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), ms); });
  return Promise.race([promessa, scadenza]).finally(() => clearTimeout(timer));
}

async function dalSistema(file, lato) {
  if (!leggeIlSistema()) return null;
  const { nativeImage } = require('electron');
  const img = await nativeImage.createThumbnailFromPath(file, { width: lato, height: lato });
  if (!img || img.isEmpty()) return null;
  const { width, height } = img.getSize();
  return { dato: `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}`, larghezza: width, altezza: height };
}

// `lavoro(riduci)`: una finestra sola per tutte le foto di un giro. `riduci({ buf, tipo } | { file }, { lato, qualita })`
// torna { dato, larghezza, altezza } con le misure della foto intera, o null se non si legge.
async function conRiduttore(lavoro) {
  const { BrowserWindow } = require('electron');
  let win = null;
  const finestra = async () => {
    if (win && !win.isDestroyed() && !win.webContents.isCrashed()) return win;
    win = new BrowserWindow({
      show: false, width: 64, height: 64, skipTaskbar: true, focusable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'filo-foto-ridotte' },
    });
    await entro(win.loadURL('data:text/html;charset=utf-8,'), ATTESA_MS);
    return win;
  };
  const riduci = async (foto, { lato, qualita = 0.8 }) => {
    try {
      const est = foto.file ? estensione(foto.file) : '';
      if (DEL_SISTEMA.has(est)) return await dalSistema(foto.file, lato);
      const buf = foto.buf || await require('node:fs/promises').readFile(foto.file);
      const tipo = foto.tipo || require('./iconaScheda').tipoImmagine(buf) || `image/${TIPO_DA_ESTENSIONE[est]}`;
      const w = await finestra();
      const r = await entro(w.webContents.executeJavaScript(CODICE(`data:${tipo};base64,${buf.toString('base64')}`, lato, qualita)), ATTESA_MS);
      return r && typeof r.dato === 'string' && r.dato.startsWith('data:image/jpeg;base64,') ? r : null;
    } catch (_) { return null; }
  };
  try { return await lavoro(riduci); } finally {
    try { if (win) win.destroy(); } catch (_) {}
  }
}

module.exports = { conRiduttore, siLegge };

// La finestra nascosta e isolata che decodifica un audio o un video per la trascrizione: il main non apre media che non ha
// prodotto lui. Il file resta su disco e la finestra ne chiede i tratti; nessuna sua richiesta esce in rete, perché
// tutto l'https della sua sessione lo serve questo modulo.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { conSegnale } = require('./safe-fetch');

const T = globalThis.SN_TRASCRIVI_MEDIA;
const PARTIZIONE = 'filo-decodifica';
const CASA = 'https://decodifica.invalid/';
const DECODIFICA_MS = 10 * 60 * 1000;
const RICHIESTA_MAX = 160 * 1024 * 1024;

function entro(promessa, ms, motivo, signal = null) {
  let timer;
  const scadenza = new Promise((_, rej) => { timer = setTimeout(() => rej(T.errore('MEDIA_ILLEGGIBILE', motivo)), ms); });
  return conSegnale(Promise.race([promessa, scadenza]), signal).finally(() => clearTimeout(timer));
}

let fonteDellaPagina = '';
function fonte() {
  if (!fonteDellaPagina) {
    const shared = path.join(__dirname, '..', '..', 'shared');
    fonteDellaPagina = ['dictationSegmenter.js', 'tracciaAudio.js', 'trascriviMedia.js'].map((f) => fs.readFileSync(path.join(shared, f), 'utf8')).join('\n;\n');
  }
  return fonteDellaPagina;
}

// `preso`: un Buffer, o { file, lunghezza } di un file temporaneo, che alla chiusura si cancella.
async function apriFonte(preso) {
  if (Buffer.isBuffer(preso)) {
    return {
      lunghezza: preso.length,
      leggi: async (da, n) => preso.subarray(da, da + n),
      flusso: () => Readable.from([preso]),
      chiudi: async () => {},
    };
  }
  const fh = await fs.promises.open(preso.file, 'r');
  return {
    lunghezza: preso.lunghezza,
    leggi: async (da, n) => {
      const b = Buffer.allocUnsafe(n);
      const { bytesRead } = await fh.read(b, 0, n, da);
      return b.subarray(0, bytesRead);
    },
    flusso: () => fs.createReadStream(preso.file, { highWaterMark: 1024 * 1024 }),
    chiudi: () => fh.close().catch(() => {}),
  };
}
const butta = (preso) => { if (preso && preso.file) fs.promises.unlink(preso.file).catch(() => {}); };

// L'impronta riconosce lo stesso audio chiesto di nuovo; di un file grande bastano la misura e trentadue assaggi.
async function impronta(f) {
  const MB = 1024 * 1024;
  const h = crypto.createHash('sha256').update(String(f.lunghezza));
  const intero = f.lunghezza <= 32 * MB;
  for (let k = 0; k < 32; k++) {
    const da = intero ? k * MB : Math.floor(((f.lunghezza - MB) * k) / 31);
    if (da >= f.lunghezza) break;
    h.update(await f.leggi(da, Math.min(MB, f.lunghezza - da)));
  }
  return h.digest('hex');
}

const FONTI = new Map();
async function servi(req) {
  const [id, cosa] = new URL(req.url).pathname.slice(1).split('/');
  const f = FONTI.get(id);
  if (!f) return new Response('', { status: 404 });
  if (!cosa) return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
  if (cosa === 'intero') return new Response(Readable.toWeb(f.flusso()), { headers: { 'content-length': String(f.lunghezza) } });
  const tratti = await req.json();
  const buoni = Array.isArray(tratti) && tratti.every((t) => Array.isArray(t) && Number.isSafeInteger(t[0]) && Number.isSafeInteger(t[1])
    && t[0] >= 0 && t[1] >= 0 && t[0] + t[1] <= f.lunghezza);
  if (!buoni || tratti.reduce((s, t) => s + t[1], 0) > RICHIESTA_MAX) return new Response('', { status: 400 });
  const parti = [];
  for (const [da, n] of tratti) parti.push(await f.leggi(da, n));
  return new Response(Buffer.concat(parti));
}

let agganciata = false;
function sessione() {
  const ses = require('electron').session.fromPartition(PARTIZIONE);
  if (!agganciata) { ses.protocol.handle('https', servi); agganciata = true; }
  return ses;
}

// La finestra decodifica e tiene i campioni: i WAV dei pezzi li dà uno alla volta a `lavoro({ secondi, pezzi, inizi,
// impronta, pezzo(i) })`. Il file temporaneo di `preso` alla fine non c'è più, comunque vada.
async function conDecodificatore(preso, lavoro, signal = null, fermata = () => T.errore('ABORTED', 'Trascrizione fermata.')) {
  const seFermata = () => { if (signal && signal.aborted) throw fermata(); };
  const id = crypto.randomBytes(8).toString('hex');
  let win = null;
  let f = null;
  try {
    seFermata();
    f = await apriFonte(preso);
    FONTI.set(id, f);
    sessione();
    const { BrowserWindow } = require('electron');
    win = new BrowserWindow({
      show: false, width: 64, height: 64, skipTaskbar: true, focusable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: PARTIZIONE, backgroundThrottling: false },
    });
    const wc = win.webContents;
    // Senza memoria la finestra muore in silenzio, e chi l'aspetta resterebbe fermo fino alla scadenza.
    const caduta = new Promise((_, no) => {
      wc.once('render-process-gone', () => no(T.errore('MEDIA_TROPPO', `Questo audio è troppo grande da aprire su questo computer. ${T.COSA_FARE}`)));
    });
    caduta.catch(() => {});
    const esegui = (codice, ms, motivo) => entro(Promise.race([wc.executeJavaScript(codice), caduta]), ms, motivo, signal);
    await entro(win.loadURL(`${CASA}${id}`), 15000, 'Il decodificatore audio non è partito.', signal);
    await esegui(`${fonte()}\n;0`, 15000, 'Il decodificatore audio non è partito.');
    const info = await esegui(`(async () => {
      const T = SN_TRASCRIVI_MEDIA;
      const leggi = async (tratti) => {
        const r = await fetch('/${id}/tratti', { method: 'POST', body: JSON.stringify(tratti) });
        if (!r.ok) throw new Error('lettura');
        return new Uint8Array(await r.arrayBuffer());
      };
      const intero = async () => new Uint8Array(await (await fetch('/${id}/intero')).arrayBuffer());
      try { window.__c = await T.decodifica({ lunghezza: ${f.lunghezza}, leggi, intero }, ${Number(T.MAX_S)}); } catch (e) { return { errore: { code: e.code || 'MEDIA_ILLEGGIBILE', message: e.code ? e.message : '' } }; }
      window.__p = T.pezzi(window.__c, T.RATE);
      return { secondi: window.__c.length / T.RATE, pezzi: window.__p.length, inizi: window.__p.map((p) => p.da / T.RATE) };
    })()`, DECODIFICA_MS, 'La decodifica dell\'audio non è finita in tempo.');
    if (!info || info.errore) throw T.errore((info && info.errore.code) || 'MEDIA_ILLEGGIBILE', (info && info.errore.message) || 'Il file non contiene un audio che si possa leggere.');
    const pezzo = (i) => esegui(`SN_TRASCRIVI_MEDIA.wavDelPezzo(window.__c, SN_TRASCRIVI_MEDIA.RATE, window.__p[${Number(i)}])`, 60000, 'Un pezzo dell\'audio non si è preparato in tempo.');
    return await lavoro({ ...info, impronta: await impronta(f), pezzo });
  } catch (e) {
    seFermata();
    throw e;
  } finally {
    FONTI.delete(id);
    try { if (win) win.destroy(); } catch (_) {}
    if (f) await f.chiudi();
    butta(preso);
  }
}

module.exports = { conDecodificatore, entro };

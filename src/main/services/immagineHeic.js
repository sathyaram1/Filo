// Foto HEIC e primo fotogramma dei video HEVC aperti dentro Filo, senza i decodificatori del sistema (#1829, D-368).
// La libreria (libheif in wasm, LGPL 3) resta nel suo pacchetto, fuori dall'asar, perché si possa sostituire.
// Solo byte in memoria: niente rete, niente file scritti.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { Worker } = require('node:worker_threads');

// Un «moov» più grande è un file rotto o costruito apposta: per trovare il primo fotogramma basta molto meno.
const MOOV_MAX = 16 * 1024 * 1024;
// Il primo fotogramma di un video da telefono pesa centinaia di KB; 32 MB tengono anche un 8K a qualità alta.
const CAMPIONE_MAX = 32 * 1024 * 1024;
// Una foto da 48 megapixel si apre in qualche secondo; oltre, il file è costruito apposta o la macchina è ferma.
const TEMPO_MAX_MS = 30_000;
// La memoria del wasm cresce con la foto più grande e non torna indietro: il thread fermo si chiude.
const RIPOSO_MS = 30_000;

// La decodifica in wasm è sincrona e dura secondi: sul thread principale fermerebbe tutte le finestre. Il sorgente
// entra come testo (come in provenienzaIsolata.js): un thread che legge dentro l'archivio dell'app non è garantito.
const CORPO_THREAD = `
const { parentPort } = require('node:worker_threads');
function rimpicciolisci(w, h, data, lato) {
  const k = Math.max(1, Math.ceil(Math.max(w, h) / lato));
  if (k === 1) return { width: w, height: h, channels: 4, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  const W = Math.max(1, Math.floor(w / k));
  const H = Math.max(1, Math.floor(h / k));
  const out = new Uint8Array(W * H * 4);
  const n = k * k;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0; let g = 0; let b = 0;
      for (let dy = 0; dy < k; dy++) {
        for (let dx = 0, i = ((y * k + dy) * w + x * k) * 4; dx < k; dx++, i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
      }
      const o = (y * W + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { width: W, height: H, channels: 4, data: out };
}
parentPort.on('message', async ({ id, byte, lato }) => {
  try {
    const { width, height, data } = await decodificaHeic({ buffer: byte });
    const res = rimpicciolisci(width, height, data, lato);
    parentPort.postMessage({ id, res }, [res.data.buffer]);
  } catch (e) {
    parentPort.postMessage({ id, errore: String((e && e.message) || e) });
  }
});
`;

let codice = '';
function codiceThread() {
  if (!codice) {
    const modulo = (file) => `(function () { const m = { exports: {} }; (function (module, exports, __dirname, __filename) {\n${
      fs.readFileSync(require.resolve(file), 'utf8')}\n})(m, m.exports, '', ''); return m.exports; })()`;
    codice = `const decodificaHeic = ${modulo('heic-decode/lib.js')}(${modulo('libheif-js/libheif-wasm/libheif-bundle.js')}({ print() {}, printErr() {} })).one;\n${CORPO_THREAD}`;
  }
  return codice;
}

let thread = null;
let prossimo = 1;
let riposo = null;
const attese = new Map();

function abbandona(w, motivo) {
  if (thread === w) thread = null;
  for (const [id, a] of attese) {
    if (a.w !== w) continue;
    attese.delete(id);
    clearTimeout(a.timer);
    a.reject(new Error(motivo));
  }
}

function avvia() {
  const w = new Worker(codiceThread(), { eval: true });
  w.on('message', ({ id, res, errore }) => {
    const a = attese.get(id);
    if (!a) return;
    attese.delete(id);
    clearTimeout(a.timer);
    if (errore) a.reject(new Error(errore)); else a.resolve(res);
    if (!attese.size) {
      clearTimeout(riposo);
      riposo = setTimeout(() => { if (thread === w && !attese.size) { thread = null; w.terminate().catch(() => {}); } }, RIPOSO_MS);
      riposo.unref?.();
    }
  });
  w.on('error', (e) => abbandona(w, `foto HEIC non aperta: ${(e && (e.code || e.message)) || e}`));
  w.on('exit', () => abbandona(w, 'foto HEIC non aperta'));
  // Dopo gli ascoltatori: aggiungerli riaggancia il thread al ciclo e Filo non uscirebbe più.
  w.unref();
  return w;
}

// { width, height, channels: 4, data } dai byte di una HEIC o HEIF, col lato lungo entro `lato`; lancia se non si apre.
function decodifica(buf, lato) {
  if (!thread) thread = avvia();
  clearTimeout(riposo);
  const w = thread;
  const id = prossimo++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      abbandona(w, `foto HEIC non aperta entro ${TEMPO_MAX_MS / 1000} secondi`);
      w.terminate().catch(() => {});
    }, TEMPO_MAX_MS);
    attese.set(id, { resolve, reject, timer, w });
    const copia = new Uint8Array(buf);
    w.postMessage({ id, byte: copia, lato }, [copia.buffer]);
  });
}

async function leggi(fh, pos, n) {
  const b = Buffer.alloc(n);
  const { bytesRead } = await fh.read(b, 0, n, pos);
  return b.subarray(0, bytesRead);
}

// Il contenuto del «moov» di un MP4 o MOV, letto a pezzi: sta spesso in fondo, dopo i dati. null se non c'è.
async function leggiMoov(fh) {
  const { size } = await fh.stat();
  let pos = 0;
  for (let giri = 0; pos + 8 <= size && giri < 64; giri++) {
    const h = await leggi(fh, pos, 16);
    if (h.length < 8) break;
    let misura = h.readUInt32BE(0);
    const nome = h.toString('latin1', 4, 8);
    let testa = 8;
    if (misura === 1 && h.length >= 16) { misura = Number(h.readBigUInt64BE(8)); testa = 16; } else if (misura === 0) misura = size - pos;
    if (misura < testa) break;
    if (nome === 'moov') return leggi(fh, pos + testa, Math.min(misura - testa, MOOV_MAX));
    pos += misura;
  }
  return null;
}

function* scatole(buf, da, a) {
  let p = da;
  while (p + 8 <= a) {
    let misura = buf.readUInt32BE(p);
    const tipo = buf.toString('latin1', p + 4, p + 8);
    let testa = 8;
    if (misura === 1) {
      if (p + 16 > a) return;
      misura = Number(buf.readBigUInt64BE(p + 8));
      testa = 16;
    } else if (misura === 0) misura = a - p;
    if (misura < testa || p + misura > a) return;
    yield { tipo, p, inizio: p + testa, fine: p + misura };
    p += misura;
  }
}

function figlio(buf, s, ...percorso) {
  let qui = s;
  for (const tipo of percorso) {
    let trovato = null;
    for (const c of scatole(buf, qui.inizio, qui.fine)) if (c.tipo === tipo) { trovato = c; break; }
    if (!trovato) return null;
    qui = trovato;
  }
  return qui;
}

// La rotazione con cui il telefono chiede di mostrare il video (la matrice di «tkhd»), in quarti di giro antiorari
// come la vuole «irot»: le foto verticali dell'iPhone sono girate così.
function rotazione(buf, tkhd) {
  if (!tkhd) return 0;
  const m = tkhd.inizio + (buf[tkhd.inizio] === 1 ? 52 : 40);
  if (m + 20 > tkhd.fine) return 0;
  const [a, b, c, d] = [buf.readInt32BE(m), buf.readInt32BE(m + 4), buf.readInt32BE(m + 12), buf.readInt32BE(m + 16)];
  if (a === 0 && d === 0 && b > 0 && c < 0) return 3;
  if (a === 0 && d === 0 && b < 0 && c > 0) return 1;
  if (b === 0 && c === 0 && a < 0 && d < 0) return 2;
  return 0;
}

// La prima traccia video HEVC: la sua configurazione, le misure e dove sta il primo campione (sempre un fotogramma
// chiave). null se il video non è HEVC.
function tracciaHevc(moov) {
  const radice = { inizio: 0, fine: moov.length };
  for (const trak of scatole(moov, radice.inizio, radice.fine)) {
    if (trak.tipo !== 'trak') continue;
    const hdlr = figlio(moov, trak, 'mdia', 'hdlr');
    if (!hdlr || hdlr.inizio + 12 > hdlr.fine || moov.toString('latin1', hdlr.inizio + 8, hdlr.inizio + 12) !== 'vide') continue;
    const stbl = figlio(moov, trak, 'mdia', 'minf', 'stbl');
    const stsd = stbl && figlio(moov, stbl, 'stsd');
    if (!stsd) continue;
    const voce = scatole(moov, stsd.inizio + 8, stsd.fine).next().value;
    if (!voce || !['hvc1', 'hev1'].includes(voce.tipo) || voce.inizio + 78 > voce.fine) continue;
    const hvcC = figlio(moov, { inizio: voce.inizio + 78, fine: voce.fine }, 'hvcC');
    const stsz = figlio(moov, stbl, 'stsz');
    const stco = figlio(moov, stbl, 'stco');
    const co64 = stco ? null : figlio(moov, stbl, 'co64');
    if (!hvcC || !stsz || !(stco || co64)) continue;
    const fissa = moov.readUInt32BE(stsz.inizio + 4);
    if (!moov.readUInt32BE(stsz.inizio + 8)) continue;
    const misura = fissa || moov.readUInt32BE(stsz.inizio + 12);
    const blocchi = stco || co64;
    if (!moov.readUInt32BE(blocchi.inizio + 4)) continue;
    const offset = stco ? moov.readUInt32BE(stco.inizio + 8) : Number(moov.readBigUInt64BE(co64.inizio + 8));
    return {
      hvcC: moov.subarray(hvcC.p, hvcC.fine),
      larghezza: moov.readUInt16BE(voce.inizio + 24),
      altezza: moov.readUInt16BE(voce.inizio + 26),
      rotazione: rotazione(moov, figlio(moov, trak, 'tkhd')),
      offset,
      misura,
    };
  }
  return null;
}

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const testo = (s) => Buffer.from(s, 'latin1');
function scatola(tipo, ...parti) {
  const corpo = Buffer.concat(parti);
  return Buffer.concat([u32(8 + corpo.length), testo(tipo), corpo]);
}
const piena = (tipo, versione, ...parti) => scatola(tipo, u32((versione & 0xff) << 24), ...parti);

// Un fotogramma chiave HEVC è già un'immagine HEIF senza la sua busta: qui gli si mette intorno, con la stessa
// configurazione del video, e libheif lo apre come una foto.
function heifDaCampione({ hvcC, larghezza, altezza, rotazione: giro }, campione) {
  const ftyp = scatola('ftyp', testo('heic'), u32(0), testo('mif1heic'));
  const hdlr = piena('hdlr', 0, u32(0), testo('pict'), Buffer.alloc(12), Buffer.alloc(1));
  const pitm = piena('pitm', 0, u16(1));
  const iinf = piena('iinf', 0, u16(1), piena('infe', 2, u16(1), u16(0), testo('hvc1'), Buffer.alloc(1)));
  const proprieta = [hvcC, piena('ispe', 0, u32(larghezza), u32(altezza))];
  if (giro) proprieta.push(scatola('irot', Buffer.from([giro & 3])));
  // La configurazione e la rotazione sono essenziali (il bit alto): chi non le capisce non deve mostrare l'immagine.
  const legami = proprieta.map((_, i) => (i === 1 ? 0 : 0x80) | (i + 1));
  const iprp = scatola('iprp', scatola('ipco', ...proprieta), piena('ipma', 0, u32(1), u16(1), Buffer.from([legami.length, ...legami])));
  const iloc = (offset) => piena('iloc', 0, Buffer.from([0x44, 0x00]), u16(1), u16(1), u16(0), u16(1), u32(offset), u32(campione.length));
  const meta = (offset) => piena('meta', 0, hdlr, pitm, iloc(offset), iinf, iprp);
  const dati = ftyp.length + meta(0).length + 8;
  return Buffer.concat([ftyp, meta(dati), scatola('mdat', campione)]);
}

// Il primo fotogramma di un MP4 o MOV in HEVC, in pixel come decodifica(). null se il video non è HEVC; lancia se lo
// è ma non si apre.
async function fotogrammaHevc(percorso, lato) {
  const fh = await fsp.open(percorso, 'r');
  try {
    const moov = await leggiMoov(fh);
    const t = moov && tracciaHevc(moov);
    if (!t || !t.misura || t.misura > CAMPIONE_MAX) return null;
    const campione = await leggi(fh, t.offset, t.misura);
    if (campione.length < t.misura) return null;
    return await decodifica(heifDaCampione(t, campione), lato);
  } finally { await fh.close(); }
}

module.exports = { decodifica, fotogrammaHevc, leggiMoov, heifDaCampione };

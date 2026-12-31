// Quali tracce ha un file mp4, mov, webm o mkv (#3491): un memo vocale salvato come .mp4 non ha immagini ed è sano, un
// video in un formato che la scheda non decodifica alla pagina sembra uguale. Si legge solo l'indice, senza ffmpeg.

'use strict';

const fsp = require('node:fs/promises');

const INDICE_MAX = 64 * 1024 * 1024;
const PASSI_MAX = 4096;

async function leggi(fh, pos, quanti) {
  const b = Buffer.alloc(quanti);
  const { bytesRead } = await fh.read(b, 0, quanti, pos);
  return b.subarray(0, bytesRead);
}

// ── mp4, m4v, mov: scatole una dentro l'altra ───────────────────────────────

function* scatole(b, da = 0, a = b.length) {
  for (let pos = da; pos + 8 <= a;) {
    let testa = 8;
    let lunga = b.readUInt32BE(pos);
    if (lunga === 1 && pos + 16 <= a) { lunga = Number(b.readBigUInt64BE(pos + 8)); testa = 16; }
    if (lunga === 0) lunga = a - pos;
    if (lunga < testa) return;
    yield { tipo: b.toString('latin1', pos + 4, pos + 8), da: pos + testa, a: Math.min(a, pos + lunga) };
    pos += lunga;
  }
}
const figlia = (b, s, tipo) => { for (const x of scatole(b, s.da, s.a)) if (x.tipo === tipo) return x; return null; };

async function delleScatole(fh, peso) {
  for (let pos = 0, i = 0; pos + 8 <= peso && i < PASSI_MAX; i += 1) {
    const t = await leggi(fh, pos, 16);
    if (t.length < 8) return null;
    let lunga = t.readUInt32BE(0);
    if (lunga === 1 && t.length === 16) lunga = Number(t.readBigUInt64BE(8));
    if (lunga === 0) lunga = peso - pos;
    if (lunga < 8) return null;
    if (t.toString('latin1', 4, 8) !== 'moov') { pos += lunga; continue; }
    const moov = await leggi(fh, pos, Math.min(lunga, INDICE_MAX));
    const out = { audio: false, video: false };
    for (const trak of scatole(moov, 8)) {
      const mdia = trak.tipo === 'trak' && figlia(moov, trak, 'mdia');
      const hdlr = mdia && figlia(moov, mdia, 'hdlr');
      const chi = hdlr ? moov.toString('latin1', hdlr.da + 8, hdlr.da + 12) : '';
      if (chi === 'soun') out.audio = true;
      if (chi === 'vide') out.video = true;
    }
    return out;
  }
  return null;
}

// ── webm, mkv: elementi col numero e la lunghezza a misura variabile ────────

function elemento(b, pos) {
  const numero = (da, togli) => {
    const primo = b[da];
    if (!primo) return null;
    const n = Math.clz32(primo) - 23;
    if (da + n > b.length) return null;
    let v = togli ? primo & (0xff >> n) : primo;
    let pieno = togli && v === (0xff >> n);
    for (let i = 1; i < n; i += 1) { v = v * 256 + b[da + i]; pieno = pieno && b[da + i] === 0xff; }
    return { v: pieno ? Infinity : v, n };
  };
  const id = numero(pos, false);
  const lungo = id && numero(pos + id.n, true);
  return lungo ? { id: id.v, testa: id.n + lungo.n, lungo: lungo.v } : null;
}
const EBML = 0x1A45DFA3;
const SEGMENTO = 0x18538067;
const TRACCE = 0x1654AE6B;
const UNA = 0xAE;
const TIPO = 0x83;

async function degliElementi(fh, peso) {
  for (let pos = 0, i = 0; pos < peso && i < PASSI_MAX; i += 1) {
    const e = elemento(await leggi(fh, pos, 16), 0);
    if (!e || (!i && e.id !== EBML)) return null;
    if (e.id === SEGMENTO) { pos += e.testa; continue; }
    if (e.id !== TRACCE) { if (e.lungo === Infinity) return null; pos += e.testa + e.lungo; continue; }
    const b = await leggi(fh, pos + e.testa, Math.min(e.lungo, INDICE_MAX));
    const out = { audio: false, video: false };
    for (let p = 0, x; p < b.length && (x = elemento(b, p)); p += x.testa + x.lungo) {
      if (x.id !== UNA) continue;
      for (let q = p + x.testa, y; q < p + x.testa + x.lungo && (y = elemento(b, q)); q += y.testa + y.lungo) {
        if (y.id !== TIPO) continue;
        if (b[q + y.testa] === 1) out.video = true;
        if (b[q + y.testa] === 2) out.audio = true;
      }
    }
    return out;
  }
  return null;
}

// → { audio, video }, o null se da qui non si capisce.
async function tracce(percorso) {
  let fh = null;
  try {
    fh = await fsp.open(percorso, 'r');
    const { size } = await fh.stat();
    return /\.(webm|mkv)$/i.test(percorso) ? await degliElementi(fh, size) : await delleScatole(fh, size);
  } catch (_) { return null; } finally { await fh?.close().catch(() => {}); }
}

async function soloAudio(percorso) {
  const t = await tracce(percorso);
  return !!t && t.audio && !t.video;
}

module.exports = { tracce, soloAudio };

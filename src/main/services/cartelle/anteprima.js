// I byte dei file per l'anteprima dell'app File (#4486): filo://file-anteprima/<gettone>/<nome> li dà solo per una
// cartella che una pagina di Filo ha davvero elencato, e sempre con un tipo che non si esegue. Le miniature dei tipi che
// Chromium non disegna le fa il sistema. Prove: tests/unit/cartelleAnteprima.test.mjs.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const Posti = require('./posti');
const { soloNelCloud } = require('../documentiIndice');

const F = () => globalThis.SN_FILE_APP;
const GETTONI_MAX = 4000;
// Cinquanta righe da mille battute riempiono già più volte il riquadro: si dice che è solo l'inizio.
const TESTO_MAX = 256 * 1024;
const VOCI_ARCHIVIO = 400;

const gettoni = new Map(); // gettone → cartella
const perCartella = new Map();

/** Il gettone della cartella `dir`: a caso, lo stesso finché Filo è acceso. */
function gettone(dir) {
  const g = perCartella.get(dir);
  if (g) { gettoni.delete(g); gettoni.set(g, dir); return g; }
  const nuovo = crypto.randomBytes(18).toString('base64url');
  gettoni.set(nuovo, dir);
  perCartella.set(dir, nuovo);
  if (gettoni.size > GETTONI_MAX) { const [v, d] = gettoni.entries().next().value; gettoni.delete(v); perCartella.delete(d); }
  return nuovo;
}

const TIPI = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', apng: 'image/apng', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
};
// Un file dell'utente sotto lo schema di Filo sarebbe una pagina di Filo: nessun tipo che si esegue, e chiuso comunque.
const CHIUSO = { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': 'filo://newtab' };
const no = (status) => new Response('', { status, headers: CHIUSO });

/** Il file di un indirizzo d'anteprima, o null: il nome è uno solo, e ciò che c'è davvero sta dove si può entrare. */
async function fileDi(rel) {
  const i = rel.indexOf('/');
  const dir = i > 0 && gettoni.get(rel.slice(0, i));
  const nome = rel.slice(i + 1);
  if (!dir || !nome || nome === '.' || nome === '..' || path.basename(nome) !== nome) return null;
  const p = path.join(dir, nome);
  let vero;
  try { vero = await fsp.realpath(p); } catch (_) { return null; }
  if (Posti.chiusa(p) || Posti.chiusa(vero)) return null;
  const st = await fsp.stat(p).catch(() => null);
  return st && st.isFile() ? { p, st } : null;
}

// Il sistema fa le miniature una per volta per disco: in fila, o cinquecento richieste insieme lo fermano.
let attive = 0; const coda = [];
async function conTurno(f) {
  if (attive >= 4) await new Promise((r) => { coda.push(r); });
  attive += 1;
  try { return await f(); } finally { attive -= 1; const p = coda.shift(); if (p) p(); }
}
async function miniatura(p, lato) {
  if (process.platform === 'linux') return null;
  try {
    const { nativeImage } = require('electron');
    const img = await conTurno(() => nativeImage.createThumbnailFromPath(p, { width: lato, height: lato }));
    return img.isEmpty() ? null : img.toPNG();
  } catch (_) { return null; }
}

async function risposta(request, rel, { miniatura: piccola = false } = {}) {
  const f = await fileDi(rel);
  if (!f) return no(404);
  // Leggerlo vorrebbe dire scaricarlo.
  if (soloNelCloud(f.st)) return no(409);
  if (piccola) {
    const lato = Math.max(64, Math.min(2048, Number(new URL(request.url).searchParams.get('l')) || 256));
    const png = await miniatura(f.p, lato);
    return png ? new Response(png, { headers: { ...CHIUSO, 'Content-Type': 'image/png' } }) : no(404);
  }
  const R = require('../rispostaAPezzi');
  const tipo = R.tipoMedia(f.p) || TIPI[F().estensione(f.p)] || 'application/octet-stream';
  const r = await R.risposta(request, f.p, { tipo });
  if (!r) return no(404);
  for (const [k, v] of Object.entries(CHIUSO)) r.headers.set(k, v);
  return r;
}

// ── Il contenuto dei tipi che la pagina non legge da sé ──

async function testo(p) {
  const fh = await fsp.open(p, 'r');
  try {
    const { size } = await fh.stat();
    const b = Buffer.alloc(Math.min(size, TESTO_MAX));
    const { bytesRead } = await fh.read(b, 0, b.length, 0);
    let buf = b.subarray(0, bytesRead);
    const parziale = size > bytesRead;
    // Tagliato a metà di una lettera, l'UTF-8 sembrerebbe un'altra codifica: si torna all'ultimo a capo.
    if (parziale) { const a = buf.lastIndexOf(10); if (a > bytesRead / 2) buf = buf.subarray(0, a + 1); }
    const l = require('../documentRead').testoDiUnFile(buf);
    return l.ok ? { ok: true, tipo: 'testo', testo: l.text, parziale } : { ok: false, motivo: 'illeggibile' };
  } finally { await fh.close(); }
}

/** L'anteprima di un file per la pagina: { ok, tipo: 'testo'|'archivio'|'cartella'|'niente', … }. */
async function leggi(p) {
  if (Posti.chiusa(p)) return { ok: false, motivo: 'chiusa' };
  let st;
  try { st = await fsp.stat(p); } catch (e) { return { ok: false, motivo: e && e.code === 'ENOENT' ? 'assente' : 'permesso' }; }
  if (st.isDirectory()) {
    const r = await require('./elenco').elenca(p);
    return r.ok ? { ok: true, tipo: 'cartella', totale: r.voci.length, g: gettone(p), voci: r.voci.slice(0, 60) } : { ok: false, motivo: r.motivo, frase: r.frase };
  }
  if (soloNelCloud(st)) return { ok: false, motivo: 'cloud' };
  const t = F().famiglia(p);
  if (t === 'archivio') {
    const r = await require('../archivi/lavori').elenca(p, {});
    if (!r.ok) return { ok: false, motivo: r.motivo || 'rovinato' };
    return { ok: true, tipo: 'archivio', totale: r.voci.length, voci: r.voci.slice(0, VOCI_ARCHIVIO).map((v) => ({ n: String(v.nome || ''), c: !!v.cartella, s: Number(v.misura ?? v.peso ?? v.dimensione) || 0 })) };
  }
  if (t === 'altro' || t === 'programma') {
    // Un file senza estensione che dentro è testo (LICENSE, Makefile) si legge lo stesso.
    if (st.size > 4 * 1024 * 1024 || t === 'programma' || !(await require('../fileDelComputer').sembraTesto(p))) return { ok: true, tipo: 'niente' };
  }
  return testo(p);
}

module.exports = { gettone, risposta, leggi, fileDi, TESTO_MAX, fs };

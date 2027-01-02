// Spostare e copiare un file o una cartella senza mai sovrascrivere né lasciare un file troncato (#4486): la copia nasce
// con un nome provvisorio e prende il suo solo quando è intera. Chi può farlo lo decide operazioni.js.
// Prove: tests/unit/cartelleOperazioni.test.mjs.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const Posti = require('./posti');

const PROVVISORIO = '.filo-copia-';
// Sotto questa misura la copia è un istante: il sistema la fa meglio (cloni, attributi) di un flusso che si può fermare.
const INTERA = 16 * 1024 * 1024;
const IDENTICO_MAX = 1024 * 1024 * 1024;

const fermata = () => Object.assign(new Error('fermata'), { code: 'FERMATA' });
const controlla = (segnale) => { if (segnale && segnale.aborted) throw fermata(); };

/** Sullo stesso disco si sposta, verso un altro si copia. */
async function stessoDisco(a, dir) {
  const [x, y] = await Promise.all([fsp.lstat(a), fsp.stat(dir)]);
  if (x.dev !== y.dev) return false;
  // Nelle prove i dischi sono cartelle dello stesso disco vero.
  return !Posti.diProva() || require('./elenco').radiceDelDisco(a) === require('./elenco').radiceDelDisco(dir);
}

/** Quanti file e quanti byte: per il progresso, e per dire prima che non ci stanno. */
async function misura(p, segnale) {
  const out = { file: 0, cartelle: 0, byte: 0 };
  const giu = async (x) => {
    controlla(segnale);
    const st = await fsp.lstat(x);
    if (!st.isDirectory()) { out.file += 1; out.byte += st.size; return; }
    out.cartelle += 1;
    for (const n of await fsp.readdir(x)) await giu(path.join(x, n));
  };
  await giu(p);
  return out;
}

async function copiaFile(da, a, st, { segnale, avanza }) {
  if (process.platform === 'darwin' || st.size <= INTERA) {
    await fsp.copyFile(da, a, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
    avanza(st.size);
  } else {
    const conta = new Transform({ highWaterMark: 1024 * 1024, transform(b, _e, ok) { avanza(b.length); ok(null, b); } });
    await pipeline(fs.createReadStream(da, { highWaterMark: 1024 * 1024 }), conta, fs.createWriteStream(a, { flags: 'wx', mode: st.mode }), { signal: segnale });
  }
  if ((await fsp.stat(a)).size !== st.size) throw Object.assign(new Error('copia a metà'), { code: 'EIO' });
  await fsp.utimes(a, st.atime, st.mtime).catch(() => {});
}

async function copiaAlbero(da, a, o) {
  controlla(o.segnale);
  const st = await fsp.lstat(da);
  if (st.isSymbolicLink()) { await fsp.symlink(await fsp.readlink(da), a); o.unFile(); return; }
  if (!st.isDirectory()) { await copiaFile(da, a, st, o); o.unFile(); return; }
  await fsp.mkdir(a);
  for (const n of await fsp.readdir(da)) await copiaAlbero(path.join(da, n), path.join(a, n), o);
  await fsp.utimes(a, st.atime, st.mtime).catch(() => {});
}

async function impronta(p) {
  const h = crypto.createHash('sha256');
  for await (const b of fs.createReadStream(p)) h.update(b);
  return h.digest('hex');
}
async function identici(a, b) {
  try {
    const [x, y] = await Promise.all([fsp.stat(a), fsp.stat(b)]);
    if (!x.isFile() || !y.isFile() || x.size !== y.size || x.size > IDENTICO_MAX) return false;
    return (await impronta(a)) === (await impronta(b));
  } catch (_) { return false; }
}

/**
 * Porta `da` nella cartella `dir` col nome `nome` (o col primo numero libero). `copia`: l'originale resta.
 * → { a, nome, cartella, s, m, doppio? } ; lancia l'errore del disco, o code 'FERMATA'.
 */
async function porta(da, dir, nome, { copia = false, segnale = null, avanza = () => {}, unFile = () => {} } = {}) {
  const NomiFile = require('../nomiFile');
  const st = await fsp.lstat(da);
  const cartella = st.isDirectory();
  const voluto = path.join(dir, nome);
  const libera = async (x) => {
    const r = await NomiFile.spostaLibero(x, dir, nome, { cartella });
    if (!r.ok) throw r.causa || Object.assign(new Error('nome'), { code: 'EEXIST' });
    return r;
  };
  let r;
  if (!copia && await stessoDisco(da, dir)) {
    r = await libera(da);
    avanza(cartella ? 0 : st.size); unFile();
  } else {
    const t = path.join(dir, PROVVISORIO + crypto.randomBytes(6).toString('hex'));
    try {
      await copiaAlbero(da, t, { segnale, avanza, unFile });
      controlla(segnale);
      r = await libera(t);
    } catch (e) {
      await fsp.rm(t, { recursive: true, force: true }).catch(() => {});
      throw e && e.name === 'AbortError' ? fermata() : e;
    }
    // Solo adesso che la copia è intera e ha il suo nome. Se l'originale non si toglie ne restano due, e lo si dice.
    if (!copia) { try { await fsp.rm(da, { recursive: true, force: true }); } catch (e) { r.rimasto = true; } }
  }
  const dopo = await fsp.lstat(r.a);
  return { a: r.a, nome: r.nome, cartella, s: cartella ? null : dopo.size, m: Math.round(dopo.mtimeMs), ...(r.rimasto ? { rimasto: true } : {}),
    ...(r.nome !== nome ? { doppio: { voluto, identico: !cartella && await identici(r.a, voluto) } } : {}) };
}

module.exports = { porta, misura, stessoDisco, identici, PROVVISORIO };

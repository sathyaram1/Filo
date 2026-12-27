// I byte di un file di testo dell'Editor (#1435) e ritorno: codifica, BOM e a capo si leggono all'apertura e si
// rimettono uguali al salvataggio, così un file toccato cambia solo dove l'utente l'ha cambiato. Puro, senza Electron.
// Sentinella: tests/unit/fileCodiceFormato.test.mjs.
'use strict';

// Oltre questo peso la pagina diventa lenta a ogni tasto: il file si rifiuta col suo peso, mai aperto a metà.
const MAX_BYTE = 10 * 1024 * 1024;
const BOM_UTF8 = Buffer.from([0xef, 0xbb, 0xbf]);

function utf8Valido(buf) {
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); return true; } catch (_) { return false; }
}

// { ok, testo, formato: { codifica, bom, eol, misti? } } con gli a capo ridotti a \n; { ok: false, motivo: 'binario' }
// per un file che non è testo (un NUL fuori da UTF-16 non sta in nessun sorgente).
function decodifica(buf) {
  const l = leggiByte(buf);
  if (!l) return { ok: false, motivo: 'binario' };
  const conta = { '\n': 0, '\r\n': 0, '\r': 0 };
  for (const [x] of l.grezzo.matchAll(A_CAPO)) conta[x] += 1;
  const eol = conta['\r\n'] > conta['\n'] ? '\r\n' : (conta['\r'] && !conta['\n'] && !conta['\r\n'] ? '\r' : '\n');
  const misti = Object.values(conta).filter(Boolean).length > 1;
  return { ok: true, testo: l.grezzo.replace(A_CAPO, '\n'), formato: { codifica: l.codifica, bom: l.bom, eol, ...(misti ? { misti } : {}) } };
}

function leggiByte(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf || []);
  let codifica = 'utf8';
  let bom = false;
  let corpo = b;
  if (b.length >= 3 && b.subarray(0, 3).equals(BOM_UTF8)) { bom = true; corpo = b.subarray(3); } else if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    codifica = 'utf16le'; bom = true; corpo = b.subarray(2);
  }
  if (codifica === 'utf8') {
    if (corpo.subarray(0, 64 * 1024).includes(0)) return { ok: false, motivo: 'binario' };
    if (!utf8Valido(corpo)) codifica = 'latin1';
  }
  const grezzo = codifica === 'latin1' ? daWindows(corpo.toString('latin1')) : corpo.toString(codifica);
  const conta = { '\n': 0, '\r\n': 0, '\r': 0 };
  for (const [x] of grezzo.matchAll(A_CAPO)) conta[x] += 1;
  const eol = conta['\r\n'] > conta['\n'] ? '\r\n' : (conta['\r'] && !conta['\n'] && !conta['\r\n'] ? '\r' : '\n');
  const misti = Object.values(conta).filter(Boolean).length > 1;
  return { ok: true, testo: grezzo.replace(A_CAPO, '\n'), formato: { codifica, bom, eol, ...(misti ? { misti } : {}) } };
}
const A_CAPO = /\r\n|\r|\n/g;

// I ventisette segni che Windows mette dove latin1 non ha niente (€, le virgolette curve): un CSV di Excel li ha.
const WINDOWS = { 0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ' };
const VERSO_WINDOWS = new Map(Object.entries(WINDOWS).map(([n, c]) => [c, String.fromCharCode(Number(n))]));
const daWindows = (s) => s.replace(/[\x80-\x9f]/g, (c) => WINDOWS[c.charCodeAt(0)] || c);
const versoWindows = (s) => s.replace(/[^\x00-\xff]/g, (c) => VERSO_WINDOWS.get(c) || c);

function rappresentabileInLatin1(testo) {
  for (let i = 0; i < testo.length; i++) if (testo.charCodeAt(i) > 0xff) return false;
  return true;
}

// Un file con a capo di due specie: le righe rimaste uguali in testa e in coda tengono il loro, quelle in mezzo
// prendono il più usato. `prima` è il file com'è sul disco.
function conGliACapoDiPrima(testo, prima, eol) {
  const pezzi = (s) => { const out = []; let da = 0; for (const m of s.matchAll(A_CAPO)) { out.push([s.slice(da, m.index), m[0]]); da = m.index + m[0].length; } out.push([s.slice(da), '']); return out; };
  const vecchie = pezzi(prima);
  const nuove = testo.split('\n');
  let testa = 0;
  while (testa < nuove.length - 1 && testa < vecchie.length - 1 && nuove[testa] === vecchie[testa][0]) testa++;
  let coda = 0;
  while (coda < nuove.length - testa - 1 && coda < vecchie.length - testa - 1
    && nuove[nuove.length - 1 - coda] === vecchie[vecchie.length - 1 - coda][0]) coda++;
  return nuove.map((r, i) => {
    if (i === nuove.length - 1) return r;
    if (i < testa) return r + vecchie[i][1];
    const daFondo = nuove.length - 1 - i;
    return r + (daFondo < coda ? vecchie[vecchie.length - 1 - daFondo][1] : eol);
  }).join('');
}

// Il Buffer da scrivere, e il formato usato: un carattere che la codifica non sa scrivere (un'emoji) porta il file in
// UTF-8 invece di perderlo. `prima`: i byte sul disco, per un file con a capo misti.
function codifica(testo, formato = {}, prima = null) {
  const f = { codifica: 'utf8', bom: false, eol: '\n', ...(formato && typeof formato === 'object' ? formato : {}) };
  if (!['utf8', 'latin1', 'utf16le'].includes(f.codifica)) f.codifica = 'utf8';
  if (f.eol !== '\r\n' && f.eol !== '\r') f.eol = '\n';
  let t = String(testo == null ? '' : testo).replace(/\r\n/g, '\n');
  if (f.misti && prima) {
    const corpo = f.bom ? prima.subarray(f.codifica === 'utf8' ? 3 : 2) : prima;
    const grezzo = corpo.toString(f.codifica);
    t = conGliACapoDiPrima(t, f.codifica === 'latin1' ? daWindows(grezzo) : grezzo, f.eol);
  } else if (f.eol !== '\n') t = t.replace(/\n/g, f.eol);
  if (f.codifica === 'latin1') {
    const w = versoWindows(t);
    if (rappresentabileInLatin1(w)) t = w; else { f.codifica = 'utf8'; f.bom = false; }
  }
  const corpo = Buffer.from(t, f.codifica);
  let out = corpo;
  if (f.bom && f.codifica === 'utf8') out = Buffer.concat([BOM_UTF8, corpo]);
  else if (f.bom && f.codifica === 'utf16le') out = Buffer.concat([Buffer.from([0xff, 0xfe]), corpo]);
  return { buffer: out, formato: f };
}

module.exports = { MAX_BYTE, decodifica, codifica };

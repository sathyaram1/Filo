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

// { ok, testo, formato: { codifica, bom, eol } } con gli a capo ridotti a \n; { ok: false, motivo: 'binario' } per
// un file che non è testo (un NUL fuori da UTF-16 non sta in nessun sorgente).
function decodifica(buf) {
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
  const grezzo = corpo.toString(codifica);
  const crlf = (grezzo.match(/\r\n/g) || []).length;
  const lf = (grezzo.match(/\n/g) || []).length - crlf;
  const eol = crlf > lf ? '\r\n' : '\n';
  return { ok: true, testo: grezzo.replace(/\r\n/g, '\n'), formato: { codifica, bom, eol } };
}

function rappresentabileInLatin1(testo) {
  for (let i = 0; i < testo.length; i++) if (testo.charCodeAt(i) > 0xff) return false;
  return true;
}

// Il Buffer da scrivere, e il formato usato: un carattere che latin1 non sa scrivere (€, un'emoji) porta il file in
// UTF-8 invece di perderlo.
function codifica(testo, formato = {}) {
  const f = { codifica: 'utf8', bom: false, eol: '\n', ...(formato && typeof formato === 'object' ? formato : {}) };
  if (!['utf8', 'latin1', 'utf16le'].includes(f.codifica)) f.codifica = 'utf8';
  if (f.eol !== '\r\n') f.eol = '\n';
  let t = String(testo == null ? '' : testo).replace(/\r\n/g, '\n');
  if (f.eol === '\r\n') t = t.replace(/\n/g, '\r\n');
  if (f.codifica === 'latin1' && !rappresentabileInLatin1(t)) { f.codifica = 'utf8'; f.bom = false; }
  const corpo = Buffer.from(t, f.codifica);
  let out = corpo;
  if (f.bom && f.codifica === 'utf8') out = Buffer.concat([BOM_UTF8, corpo]);
  else if (f.bom && f.codifica === 'utf16le') out = Buffer.concat([Buffer.from([0xff, 0xfe]), corpo]);
  return { buffer: out, formato: f };
}

module.exports = { MAX_BYTE, decodifica, codifica };

// Le richieste a pezzi (Range) per audio e video serviti da filo://: senza, un video non si sposta (#1378.1).
// Solo file già risolti e controllati da chi chiama; gli altri tipi passano interi da net.fetch.

const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
require('../../shared/lettoreAudio.js');

const { ESTENSIONI, TIPI } = globalThis.SN_LETTORE_AUDIO;
const TIPI_MEDIA = Object.freeze({
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime',
  ...Object.fromEntries(ESTENSIONI.map((e) => [`.${e}`, TIPI[e]])),
});

const tipoMedia = (file) => TIPI_MEDIA[path.extname(String(file || '')).toLowerCase()] || null;

/** «bytes=a-b» → { inizio, fine } dentro `dimensione`; null se non si capisce (si serve intero); false se fuori. */
function intervallo(testa, dimensione) {
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(String(testa || ''));
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let inizio;
  let fine;
  if (m[1] === '') {
    const coda = Number(m[2]);
    if (!(coda > 0)) return false;
    inizio = Math.max(0, dimensione - coda);
    fine = dimensione - 1;
  } else {
    inizio = Number(m[1]);
    fine = m[2] === '' ? dimensione - 1 : Math.min(Number(m[2]), dimensione - 1);
  }
  if (!(dimensione > 0) || inizio >= dimensione || fine < inizio) return false;
  return { inizio, fine };
}

/** La risposta per `file` se è audio o video, o se chi chiama ne dice il tipo; null per gli altri (li serve com'era). */
async function risposta(request, file, { tipo = tipoMedia(file) } = {}) {
  if (!tipo) return null;
  return aPezzi(request, file, tipo);
}

/** Un file intero, o il pezzo chiesto con Range; null se non c'è. */
async function aPezzi(request, file, tipo) {
  let size;
  try { ({ size } = await fs.promises.stat(file)); } catch (_) { return null; }
  const testa = request && request.headers && typeof request.headers.get === 'function' ? request.headers.get('range') : null;
  const base = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes' };
  const pezzo = testa ? intervallo(testa, size) : null;
  if (pezzo === false) {
    return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } });
  }
  const { inizio, fine } = pezzo || { inizio: 0, fine: size - 1 };
  const corpo = size ? Readable.toWeb(fs.createReadStream(file, { start: inizio, end: fine })) : null;
  const headers = { ...base, 'Content-Length': String(size ? fine - inizio + 1 : 0) };
  if (!pezzo) return new Response(corpo, { status: 200, headers });
  return new Response(corpo, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${inizio}-${fine}/${size}` } });
}

module.exports = { risposta, aPezzi, intervallo, tipoMedia, TIPI_MEDIA };

// I file che una pagina sta mandando a un sito: chiudere Filo a metà li perderebbe (#4296).
'use strict';

// Un messaggio o un salvataggio sono più piccoli: sopra c'è un allegato, mandato a pezzi o scritto nel corpo.
const CORPO_DA_FILE = 100 * 1024;

const inViaggio = new Set();
const chiave = (d) => `${d.webContentsId || 'sw'}:${d.id}`;

function portaUnFile(pezzi) {
  let peso = 0;
  for (const p of Array.isArray(pezzi) ? pezzi : []) {
    if (!p) continue;
    if (p.file || p.blobUUID) return true;
    peso += p.bytes ? p.bytes.length : 0;
  }
  return peso >= CORPO_DA_FILE;
}

function partita(d) {
  if (d && portaUnFile(d.uploadData)) inViaggio.add(chiave(d));
}
function finita(d) {
  if (d) inViaggio.delete(chiave(d));
}

function avvia() {
  require('./cookies').osservaRichieste(partita, finita);
}

const paginaViva = (id) => { const wc = require('electron').webContents.fromId(id); return !!wc && !wc.isDestroyed(); };

// Di una scheda chiusa a metà di un invio Chromium non annuncia la fine.
function inCorso(viva = paginaViva) {
  for (const k of inViaggio) {
    const id = Number(k.split(':')[0]);
    if (Number.isFinite(id) && !viva(id)) inViaggio.delete(k);
  }
  return inViaggio.size > 0;
}

module.exports = { avvia, inCorso, partita, finita };

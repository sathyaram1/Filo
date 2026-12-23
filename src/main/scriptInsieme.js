// Gli script di una pagina di Filo in un file solo: chiesti uno per uno, la pagina passava più tempo a riceverli che a
// eseguirli. Unisce solo file che non dichiarano niente fuori da una funzione; l'ordine resta quello dell'HTML.

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const HOST = 'insieme';
const FILA = /(?:<script src="filo-file:[^"]+\.js"><\/script>\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*){2,}/g;
const UNO = /<script src="(filo-file:[^"]+)"><\/script>/g;

// Un file che si rompe non ferma quelli dopo, e l'errore arriva a chi ascolta `error`, come con un tag per file. Dentro
// la funzione il suo 'use strict' resta suo.
const avvolto = (src) => `try{(function(){${src}\n}).call(window)}catch(e){reportError(e)}\n`;

const fatti = new Map();

function componi(file, cartella) {
  const chiave = file.join('\n');
  const stato = file.map((f) => { const s = fs.statSync(f); return `${s.mtimeMs}:${s.size}`; }).join();
  const gia = fatti.get(chiave);
  if (gia && gia.stato === stato) return gia.nome;
  const testo = file.map((f) => avvolto(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))).join('');
  const nome = `${createHash('sha256').update(testo).digest('hex').slice(0, 24)}.js`;
  const dove = path.join(cartella, nome);
  if (!fs.existsSync(dove)) { fs.mkdirSync(cartella, { recursive: true }); fs.writeFileSync(`${dove}.nuovo`, testo); fs.renameSync(`${dove}.nuovo`, dove); }
  fatti.set(chiave, { stato, nome });
  return nome;
}

function unisci(html, { fileDi, cartella, schema }) {
  return html.replace(FILA, (fila) => {
    try {
      const file = [...fila.matchAll(UNO)].map((m) => fileDi(new URL(m[1].replace(`${schema}:`, 'filo:'))));
      if (file.some((f) => !f)) return fila;
      return `<script src="${schema}://${HOST}/${componi(file, cartella)}"></script>\n`;
    } catch (e) { console.warn('[Filo] script insieme:', e?.message || e); return fila; }
  });
}

module.exports = { unisci, HOST };

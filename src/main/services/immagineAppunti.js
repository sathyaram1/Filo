// L'immagine che sta negli appunti di sistema: l'unica lettura (#2557), per la cronologia, le voci tolte e la provenienza
// di un'immagine. Prove: tests/unit/immagineAppunti.test.mjs.
'use strict';

const eImmagine = (t) => String(t).startsWith('image/');

/**
 * Il PNG prima di tutto, poi gli altri formati: { tipo, byte }, o null. Un formato vuoto, che non si legge o più pesante
 * di `max` non ferma la ricerca: chi copia da un altro programma può averne messi più d'uno.
 */
async function daVoci(voci, { max = Infinity } = {}) {
  const posti = voci.flatMap((v) => v.types.filter(eImmagine).map((tipo) => ({ v, tipo: String(tipo) })));
  for (const { v, tipo } of [...posti.filter((p) => p.tipo === 'image/png'), ...posti.filter((p) => p.tipo !== 'image/png')]) {
    let byte = null;
    try { byte = Buffer.from(await (await v.getType(tipo)).arrayBuffer()); } catch (_) {}
    if (byte && byte.length && byte.length <= max) return { tipo, byte };
  }
  return null;
}

/** I byte dell'immagine negli appunti di adesso; null se non ce n'è. */
async function leggi(opzioni) {
  const r = await daVoci(await require('electron').clipboard.read(), opzioni);
  return r ? r.byte : null;
}

module.exports = { daVoci, leggi, eImmagine };

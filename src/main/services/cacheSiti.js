// Le copie in cache dei siti (#825.1): via per origine quando l'utente cancella le loro schede o pagine, tutte con
// «Svuota la cache». Cookie, accessi e cronologia non si toccano mai da qui. Prove: tests/cronologia-cancella-periodo.spec.mjs.

'use strict';

const path = require('node:path');
const fs = require('node:fs');

function origineDi(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) ? u.origin : '';
  } catch (_) { return ''; }
}

// Le sessioni vive (le stesse di «Cancella tutti i dati»), i barattoli dei siti di questo avvio e quelli persistenti
// dei siti fidati, che tengono la loro cache anche quando nessuna scheda li usa.
function sessioni() {
  const { session, app } = require('electron');
  const tutte = new Set(require('../cancellaTutto').dip.sessioni());
  try { for (const s of require('./cookies').sessioniDeiSiti()) tutte.add(s); } catch (_) {}
  let nomi = [];
  try {
    nomi = fs.readdirSync(path.join(app.getPath('userData'), 'Partitions'), { withFileTypes: true })
      .filter((v) => v.isDirectory() && v.name.startsWith('filo-priv-')).map((v) => v.name);
  } catch (_) {}
  for (const n of nomi) { try { tutte.add(session.fromPartition('persist:' + n)); } catch (_) {} }
  return [...tutte];
}

// `third-parties-included`: anche quello che il sito ha caricato da altri (immagini, script di una CDN).
async function togliOrigini(urls) {
  const origini = [...new Set((Array.isArray(urls) ? urls : []).map(origineDi).filter(Boolean))];
  if (!origini.length) return 0;
  await Promise.all(sessioni().map((s) => s.clearData({ dataTypes: ['cache'], origins: origini, originMatchingMode: 'third-parties-included' })
    .catch((e) => console.warn('[Filo] cache dei siti cancellati non tolta:', e?.message || e))));
  return origini.length;
}

async function svuota() {
  const esiti = await Promise.all(sessioni().map((s) => s.clearCache().then(() => true, (e) => {
    console.warn('[Filo] cache non svuotata:', e?.message || e);
    return false;
  })));
  return esiti.every(Boolean);
}

module.exports = { togliOrigini, svuota, origineDi };
globalThis.SN_CACHE_SITI = module.exports;

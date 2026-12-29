// Il file di uno scaricamento finito può sparire: l'utente lo sposta, lo rinomina, lo cestina. «Apri file» allora non ha
// niente da aprire, e va detto. L'esito dell'apertura non basta: su Linux `shell.openPath` risponde «riuscito» anche su
// un percorso inesistente. Si guarda il disco PRIMA.

const fs = require('node:fs');

// La lista degli scaricamenti si rilegge a ogni avanzamento (fino a ~8 volte al secondo, fino a 200 voci): senza cache
// ogni tacca di una barra costerebbe centinaia di stat.
const EXIST_TTL_MS = 1500;
const existCache = new Map();   // savePath → { at, ok }

function fileExists(p) {
  if (!p) return false;
  const now = Date.now();
  const hit = existCache.get(p);
  if (hit && now - hit.at < EXIST_TTL_MS) return hit.ok;
  let ok = false;
  try { ok = fs.existsSync(p); } catch (_) { ok = false; }
  if (existCache.size > 512) existCache.clear();   // tetto: è solo una cache
  existCache.set(p, { at: now, ok });
  return ok;
}

// Prima di un'azione dell'utente la cache non vale: può averlo spostato un istante fa,
// e su un'azione singola lo stat costa zero.
function forgetExists(p) { if (p) existCache.delete(p); }

// Solo per gli scaricamenti COMPLETATI: per uno interrotto il file non è mai esistito,
// e marcarlo «sparito» direbbe una cosa falsa.
function isMissing(r) {
  if (!r || r.state !== 'completed') return false;
  return !r.savePath || !fileExists(r.savePath);
}

module.exports = { fileExists, forgetExists, isMissing };

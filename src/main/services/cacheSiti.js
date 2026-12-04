// Le copie in cache dei siti (#825.1): via per origine quando l'utente cancella le loro schede o pagine, tutte con
// «Svuota la cache». Cookie, accessi e cronologia non si toccano mai da qui. Prove: tests/cronologia-cancella-periodo.spec.mjs.

'use strict';

function origineDi(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) ? u.origin : '';
  } catch (_) { return ''; }
}

// Le sessioni vive (le stesse di «Cancella tutti i dati») e i barattoli dei siti, anche quelli senza schede aperte.
function sessioni() {
  const tutte = new Set(require('../cancellaTutto').dip.sessioni());
  try { for (const s of require('./cookies').sessioniDeiSiti()) tutte.add(s); } catch (_) {}
  return [...tutte];
}

// La cache non si toglie per sito visitato: le copie di ciò che il sito ha preso da altri indirizzi (le immagini di una
// CDN) restano se non si nomina anche quell'indirizzo. Si ricordano qui, per origine della pagina (#1810 r1).
// I tetti tengono la memoria ferma su una sessione lunghissima: passati, lo dice il log.
const TERZI_PER_SITO = 2000;
const SITI = 20_000;
const terzi = new Map();
let tettoDetto = false;
function ricordaRichiesta(d) {
  if (!d || d.resourceType === 'mainFrame' || !d.webContentsId) return;
  const res = origineDi(d.url);
  if (!res) return;
  let top = '';
  try {
    const wc = require('electron').webContents.fromId(d.webContentsId);
    top = wc && !wc.isDestroyed() ? origineDi(wc.getURL()) : '';
  } catch (_) {}
  if (!top || top === res) return;
  let s = terzi.get(top);
  if (!s) {
    if (terzi.size >= SITI) terzi.delete(terzi.keys().next().value);
    s = new Set();
    terzi.set(top, s);
  }
  if (s.has(res)) return;
  if (s.size >= TERZI_PER_SITO) {
    if (!tettoDetto) { tettoDetto = true; console.warn(`[Filo] cache dei siti: ${top} ha preso da più di ${TERZI_PER_SITO} indirizzi, gli altri non si ricordano`); }
    return;
  }
  s.add(res);
}
function terziDi(url) {
  const s = terzi.get(origineDi(url));
  return s ? [...s] : [];
}

// `altre`: gli indirizzi da cui le pagine avevano preso, ricordati altrove (la scheda chiusa li porta con sé).
async function togliOrigini(urls, altre = []) {
  const proprie = [...new Set((Array.isArray(urls) ? urls : []).map(origineDi).filter(Boolean))];
  const prese = proprie.flatMap((o) => terziDi(o));
  const origini = [...new Set([...proprie, ...prese, ...(Array.isArray(altre) ? altre : []).map(origineDi).filter(Boolean)])];
  if (!origini.length) return 0;
  for (const o of proprie) terzi.delete(o);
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

module.exports = { togliOrigini, svuota, origineDi, ricordaRichiesta, terziDi };
globalThis.SN_CACHE_SITI = module.exports;

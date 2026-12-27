// Le ricerche su Wikimedia Commons, per le immagini in chat (#2272) e per gli sfondi (#3498): indirizzo, identificazione,
// attesa e lettura delle pagine stanno solo qui. Prove: tests/unit/immaginiDelleRisposte.test.mjs, sfondiDalWeb.test.mjs.

'use strict';

const URL_API = 'https://commons.wikimedia.org/w/api.php';
const SITO = 'commons.wikimedia.org';
const ATTESA_MS = 8000;
const UA = 'Mozilla/5.0 (compatible; Filo)';

const unaRiga = (s, max) => {
  const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

// Una pagina del catalogo → { ii, titolo }: `ii` è la versione di adesso del file (indirizzi, misure, tipo).
const leggi = (pg) => ({
  ii: (Array.isArray(pg.imageinfo) && pg.imageinfo[0]) || {},
  titolo: unaRiga(String(pg.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' '), 200),
});

// → le pagine lette, nell'ordine del motore. Se il catalogo non risponde lancia: chi chiama distingue «non c'è» da «non ho
// potuto cercare».
async function cerca(testo, { quante, larghezza, campi = 'url|size|mime', extra = {} }) {
  const parametri = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: testo, gsrnamespace: '6', gsrlimit: String(quante),
    prop: 'imageinfo', iiprop: campi, iiurlwidth: String(larghezza), origin: '*', ...extra,
  });
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ATTESA_MS);
  try {
    const r = await fetch(`${URL_API}?${parametri}`, { signal: ac.signal, headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (!r.ok) throw Object.assign(new Error(`commons ${r.status}`), { status: r.status });
    const data = await r.json();
    const pagine = data && data.query && Array.isArray(data.query.pages) ? data.query.pages : [];
    return pagine.sort((a, b) => (a.index || 0) - (b.index || 0))
      .map((pg) => ({ pg, ii: (Array.isArray(pg.imageinfo) && pg.imageinfo[0]) || {}, titolo: titoloDi(pg) }));
  } finally { clearTimeout(t); }
}

module.exports = { cerca, titoloDi, unaRiga, SITO, ATTESA_MS, UA };

// Le foto per lo sfondo della home cercate sul web (#3498): Wikimedia Commons per prima, che ha originali grandi con
// autore e licenza; dove non ne ha abbastanza, Tavily, misurando i byte. Quale basta lo dice src/shared/sfondoHome.js.
// Prove: tests/unit/sfondiDalWeb.test.mjs, tests/sfondo-a-parole.spec.mjs.

'use strict';

const COMMONS_URL = 'https://commons.wikimedia.org/w/api.php';
const ATTESA_RICERCA_MS = 8000;
// Una foto grande pesa qualche MB: su una linea lenta i dieci secondi di una foto in chat non bastano.
const ATTESA_FOTO_MS = 30000;
const TETTO_SCARICA = 30 * 1024 * 1024;
const QUANTE_RISULTATI = 20;
const UA = 'Mozilla/5.0 (compatible; Filo)';
// Le larghezze che Wikimedia tiene già pronte: chiederne un'altra la fa ridisegnare, e può essere rifiutata.
const LARGHEZZE = [1920, 3840];
// «Immagine in vetrina» e «immagine di qualità» di Commons, scelte da chi cura il catalogo.
const SCELTE = 'haswbstatement:P6731=Q63348049|P6731=Q63348069';

if (!globalThis.SN_SFONDO_HOME) require('../../shared/sfondoHome.js');
const S = () => globalThis.SN_SFONDO_HOME;

const soloTesto = (html, max) => {
  const t = String(html == null ? '' : html).replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

async function interroga(parametri) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ATTESA_RICERCA_MS);
  try {
    const r = await fetch(`${COMMONS_URL}?${new URLSearchParams(parametri)}`, { signal: ac.signal, headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (!r.ok) throw new Error(`commons ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

function voceCommons(pg, schermo) {
  const ii = Array.isArray(pg.imageinfo) ? pg.imageinfo[0] || {} : {};
  if (!/^image\/(jpeg|png|webp)$/.test(String(ii.mime || ''))) return null;
  const passo = LARGHEZZE.find((l) => l >= schermo.larghezza && l * (ii.height / ii.width) >= schermo.altezza) || Infinity;
  const ridotta = passo < ii.width && ii.thumburl && Number(ii.thumbwidth) >= passo;
  const meta = ii.extmetadata || {};
  const titolo = String(pg.title || '').replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ');
  return {
    immagine: String((ridotta ? ii.thumburl : ii.url) || ''), titolo: soloTesto(titolo, 200), sito: 'commons.wikimedia.org',
    pagina: ii.descriptionurl || '', larghezza: ii.width, altezza: ii.height,
    autore: soloTesto(meta.Artist && meta.Artist.value, 120), licenza: soloTesto(meta.LicenseShortName && meta.LicenseShortName.value, 60),
  };
}

// Le due ricerche insieme: prima le foto scelte dai curatori, poi le altre.
async function commons(query, schermo) {
  const misura = `filetype:bitmap filew:>${schermo.larghezza - 1} fileh:>${schermo.altezza - 1}`;
  const larga = LARGHEZZE.find((l) => l >= schermo.larghezza) || LARGHEZZE[LARGHEZZE.length - 1];
  const chiedi = (testo) => interroga({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: testo, gsrnamespace: '6', gsrlimit: String(QUANTE_RISULTATI),
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: String(larga), origin: '*',
  });
  const esiti = await Promise.allSettled([chiedi(`${query} ${misura} ${SCELTE}`), chiedi(`${query} ${misura}`)]);
  if (esiti.every((e) => e.status === 'rejected')) throw esiti[0].reason;
  return esiti.flatMap((e) => {
    const pagine = e.status === 'fulfilled' && e.value && e.value.query && Array.isArray(e.value.query.pages) ? e.value.query.pages : [];
    return pagine.sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => voceCommons(p, schermo));
  }).filter((v) => v && /^https:\/\//i.test(v.immagine));
}

// Lo schermo principale in pixel veri: è lì che la home si apre di solito.
function schermo() {
  try {
    const d = require('electron').screen.getPrimaryDisplay();
    return S().schermoUtile({ larghezza: d.size.width * d.scaleFactor, altezza: d.size.height * d.scaleFactor });
  } catch (_) { return S().schermoUtile(); }
}

// `scarica(url)` → byte o null; `copia(voce, byte)` → la voce con la sua copia, o null. `prima(voce)` parte appena la
// prima immagine è pronta, mentre le altre arrivano: lo sfondo non aspetta le alternative.
// → { voci, trovate } (quante candidate c'erano, per dire perché non ce n'è nessuna)
async function raccogli(liste, { quante, misura, gia, scarica, copia, prima }) {
  const fatte = [];
  let trovate = 0;
  const usate = new Set();
  for (const lista of liste) {
    if (fatte.length >= quante) break;
    let candidate = await lista.cerca().catch(() => []);
    trovate += candidate.length;
    candidate = lista.daMisurare ? candidate.filter((c) => !(gia && gia.has(c.immagine))) : S().scegli(candidate, misura, gia);
    const coda = candidate.filter((c) => c.immagine && !usate.has(c.immagine)).slice(0, quante * 3);
    const prendi = (c) => {
      usate.add(c.immagine);
      return (async () => {
        const buf = await scarica(c.immagine);
        if (!buf) return null;
        const vera = lista.daMisurare ? { ...c, ...lista.daMisurare(buf) } : c;
        return S().vaBene(vera, misura) ? copia(vera, buf) : null;
      })().catch(() => null);
    };
    const inVolo = coda.splice(0, quante - fatte.length).map(prendi);
    for (let k = 0; k < inVolo.length; k++) {
      const v = await inVolo[k];
      if (!v) { if (coda.length) inVolo.push(prendi(coda.shift())); continue; }
      fatte.push(v);
      if (fatte.length === 1 && prima) await prima(v);
    }
  }
  return { voci: fatte, trovate };
}

module.exports = { commons, schermo, raccogli, voceCommons, ATTESA_FOTO_MS, TETTO_SCARICA };

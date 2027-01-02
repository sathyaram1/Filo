// Le pagine di un PDF per l'anteprima dell'app File (#4486), lette e disegnate fuori dalla pagina: un documento pesante
// non ferma mai lo scorrimento dell'elenco. Modulo di un Worker: domande { n, op, dati }, risposte { n, esito | errore }.
import * as P from 'filo://libreria/pdfjs.mjs';

class Tele {
  create(w, h) { const canvas = new OffscreenCanvas(w, h); return { canvas, context: canvas.getContext('2d') }; }
  reset(c, w, h) { c.canvas.width = w; c.canvas.height = h; }
  destroy(c) { c.canvas.width = 0; c.canvas = null; }
}
// I filtri vogliono il DOM, che qui non c'è: la pagina si disegna senza.
class Filtri {
  addFilter() { return 'none'; }
  addHCMFilter() { return 'none'; }
  addAlphaFilter() { return 'none'; }
  addLuminosityFilter() { return 'none'; }
  addHighlightHCMFilter() { return 'none'; }
  destroy() {}
}

const aperti = new Map();
const piega = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function apri({ id, url }) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status === 409 ? 'cloud' : 'assente');
  const doc = await P.getDocument({
    data: new Uint8Array(await r.arrayBuffer()), CanvasFactory: Tele, FilterFactory: Filtri, disableFontFace: true, useSystemFonts: false,
    isOffscreenCanvasSupported: true, ownerDocument: { fonts: null, createElement: () => null },
  }).promise;
  aperti.set(id, doc);
  const v = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { pagine: doc.numPages, w: v.width, h: v.height };
}
async function pagina({ id, i, larga }) {
  const doc = aperti.get(id);
  if (!doc) return null;
  const p = await doc.getPage(i);
  const uno = p.getViewport({ scale: 1 });
  const v = p.getViewport({ scale: Math.min(4, larga / uno.width) });
  const tela = new OffscreenCanvas(Math.max(1, Math.round(v.width)), Math.max(1, Math.round(v.height)));
  await p.render({ canvasContext: tela.getContext('2d'), viewport: v, canvas: tela }).promise;
  p.cleanup();
  return { bm: tela.transferToImageBitmap(), w: uno.width, h: uno.height };
}
// Dove sta la frase trovata: la pagina e i riquadri delle sue parole, in frazioni della pagina.
async function trova({ id, frase, parole, da }) {
  const doc = aperti.get(id);
  const cercate = [frase, ...(parole || [])].map((x) => piega(x || '').replace(/\s+/g, '')).filter((x) => x.length > 2);
  if (!doc || !cercate.length) return null;
  const tutte = Array.from({ length: Math.min(doc.numPages, 400) }, (_, k) => k + 1);
  const ordine = da > 0 && da <= doc.numPages ? [da, ...tutte.filter((k) => k !== da)] : tutte;
  for (const cerca of cercate) {
    for (const i of ordine) {
      const p = await doc.getPage(i);
      const pezzi = (await p.getTextContent()).items.filter((x) => x.str);
      let testo = '';
      const inizi = pezzi.map((x) => { const q = testo.length; testo += piega(x.str).replace(/\s+/g, ''); return q; });
      const qui = testo.indexOf(cerca);
      if (qui < 0) continue;
      const v = p.getViewport({ scale: 1 });
      const [a, b, c, d, e, f] = v.transform;
      const inPagina = (x, y) => [a * x + c * y + e, b * x + d * y + f];
      const riquadri = pezzi.filter((_x, k) => inizi[k] < qui + cerca.length && (inizi[k + 1] ?? testo.length) > qui).map((x) => {
        const [x1, y1] = inPagina(x.transform[4], x.transform[5] - x.height * 0.2);
        const [x2, y2] = inPagina(x.transform[4] + x.width, x.transform[5] + x.height);
        return { x: Math.min(x1, x2) / v.width, y: Math.min(y1, y2) / v.height, w: Math.abs(x2 - x1) / v.width, h: Math.abs(y2 - y1) / v.height };
      });
      return { i, riquadri };
    }
  }
  return null;
}
const FA = { apri, pagina, trova, chiudi({ id }) { const d = aperti.get(id); aperti.delete(id); if (d) d.destroy(); } };

addEventListener('message', async ({ data }) => {
  const { n, op, dati } = data || {};
  if (!n || !FA[op]) return;
  try {
    const esito = await FA[op](dati);
    postMessage({ n, esito }, esito && esito.bm ? [esito.bm] : []);
  } catch (e) { postMessage({ n, errore: (e && e.message) || 'illeggibile', nome: e && e.name }); }
});
postMessage({ pronto: true });

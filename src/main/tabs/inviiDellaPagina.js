// Cosa una pagina ha mandato in rete, per non spegnerla (tabs/riposo.js): un caricamento a metà si perderebbe, e una pagina
// nata dall'invio di un modulo, ricaricata, lo manderebbe di nuovo. Solo conti: né indirizzi altrui né contenuti.
// Prova: tests/unit/inviiDellaPagina.test.mjs

// Un file sale spesso a pezzi: fra un pezzo e l'altro non c'è niente in volo.
const FRA_I_PEZZI_MS = 60_000;
// Una richiesta lunga e piccola è di solito un filo tenuto aperto (la posta, le chat): non può tenere sveglia la scheda.
const PICCOLA_VIVA_MS = 30_000;
const PESANTE = 64 * 1024;

const legge = (d) => /^(GET|HEAD|OPTIONS)$/i.test(String(d.method || 'GET'));
function pesante(corpo) {
  let n = 0;
  for (const p of Array.isArray(corpo) ? corpo : []) {
    if (p && (p.file || p.blobUUID)) return true;
    n += (p && p.bytes && p.bytes.length) || 0;
    if (n >= PESANTE) return true;
  }
  return false;
}
const senzaAncora = (u) => String(u || '').split('#')[0];

const pagine = new Map(); // id del webContents → { inVolo, ultimaPesante, documento, daModulo }
function di(id) {
  if (!pagine.has(id)) pagine.set(id, { inVolo: new Map(), ultimaPesante: 0, documento: null, daModulo: new Set() });
  return pagine.get(id);
}

function parte(d) {
  if (!d || !d.webContentsId || !/^https?:/i.test(d.url || '')) return;
  const documento = d.resourceType === 'mainFrame';
  if (legge(d) && !documento) return;
  const p = di(d.webContentsId);
  // Un rimando dopo l'invio ripassa di qui con GET: conta l'ultimo.
  if (documento) p.documento = legge(d) ? 'letto' : 'modulo';
  if (legge(d)) p.inVolo.delete(d.id);
  else p.inVolo.set(d.id, { da: Date.now(), pesante: pesante(d.uploadData) });
}

function finita(d) {
  const p = d && pagine.get(d.webContentsId);
  const r = p && p.inVolo.get(d.id);
  if (!r) return;
  p.inVolo.delete(d.id);
  if (r.pesante) p.ultimaPesante = Date.now();
}

/** Il documento nuovo di `id` è arrivato a `url`. Tornando indietro senza rete il segno resta quello di allora. */
function arrivata(id, url) {
  const p = pagine.get(id);
  if (!p) return;
  if (p.documento === 'modulo') p.daModulo.add(senzaAncora(url));
  else if (p.documento) p.daModulo.delete(senzaAncora(url));
  p.documento = null;
}

const sta = (p, ora) => ora - p.ultimaPesante < FRA_I_PEZZI_MS || [...p.inVolo.values()].some((r) => r.pesante || ora - r.da < PICCOLA_VIVA_MS);
const staMandando = (id, ora = Date.now()) => { const p = pagine.get(id); return !!p && sta(p, ora); };
const nataDaUnModulo = (id, url) => !!pagine.get(id)?.daModulo.has(senzaAncora(url));

function segui(wc) {
  const { id } = wc;
  wc.on('did-navigate', (_e, url) => arrivata(id, url));
  wc.on('render-process-gone', () => { pagine.get(id)?.inVolo.clear(); });
  wc.once('destroyed', () => pagine.delete(id));
}

module.exports = { parte, finita, arrivata, staMandando, nataDaUnModulo, segui, FRA_I_PEZZI_MS, PICCOLA_VIVA_MS, PESANTE };

// Cosa una pagina ha mandato in rete, per non spegnerla (tabs/riposo.js): un caricamento a metà si perderebbe, e una pagina
// nata dall'invio di un modulo, ricaricata, lo manderebbe di nuovo. Un corpo si tiene pochi secondi, per cercarci le scelte
// di un modulo appena mandato, e non esce da qui. Prova: tests/unit/inviiDellaPagina.test.mjs

const { testoDellaRichiesta, corpoDa, essenziale } = require('../services/testoInviato');

// Un file sale spesso a pezzi: fra un pezzo e l'altro non c'è niente in volo.
const FRA_I_PEZZI_MS = 60_000;
// Una richiesta lunga e piccola è di solito un filo tenuto aperto (la posta, le chat): non può tenere sveglia la scheda.
const PICCOLA_VIVA_MS = 30_000;
const PESANTE = 64 * 1024;
const INVIO_MS = 10_000;
const PRIMA_MS = 1_000;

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

const pagine = new Map(); // id del webContents → { inVolo, riuscite, ultimaPesante, documento, daModulo }
function di(id) {
  if (!pagine.has(id)) pagine.set(id, { inVolo: new Map(), riuscite: [], ultimaPesante: 0, documento: null, daModulo: new Set() });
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
  else p.inVolo.set(d.id, { da: Date.now(), pesante: pesante(d.uploadData), corpo: corpoDa(d.uploadData) });
}

function finita(d, riuscita) {
  const p = d && pagine.get(d.webContentsId);
  const r = p && p.inVolo.get(d.id);
  if (!r) return;
  p.inVolo.delete(d.id);
  if (r.pesante) p.ultimaPesante = Date.now();
  if (!riuscita || !(d.statusCode >= 200 && d.statusCode < 400) || d.resourceType === 'ping') return;
  const scrittura = { da: r.da, url: d.url, corpo: r.corpo };
  p.riuscite = [...p.riuscite.slice(-4), scrittura];
  setTimeout(() => { p.riuscite = p.riuscite.filter((x) => x !== scrittura); }, PRIMA_MS * 2).unref?.();
  consegnato(p);
}

// Un sito svelto risponde prima che la pagina dica dell'invio: contano anche le scritture riuscite appena prima.
function consegnato(p) {
  const a = p.attesa;
  if (!a || !p.riuscite.some((r) => r.da >= a.da - PRIMA_MS && r.da <= a.da + INVIO_MS && a.vale(r))) return;
  p.attesa = null;
  a.arrivato();
}

/** Un modulo mandato da uno script della pagina: `arrivato()` alla prima scrittura riuscita che segue e che `vale({ url, corpo })`. */
function attendi(id, vale, arrivato) {
  const p = di(id);
  p.attesa = { da: Date.now(), vale, arrivato };
  consegnato(p);
}
function nonAttendere(id) {
  const p = pagine.get(id);
  if (p) p.attesa = null;
}

/**
 * La richiesta porta ogni scelta di `prove`: per ognuna, i nomi e i valori con cui può viaggiare. Mentre ferma un modulo
 * un sito manda anche altro (una statistica), e quella non lo dà per consegnato. Nel dubbio no: costa solo memoria.
 */
function porta(richiesta, prove) {
  if (!Array.isArray(prove) || !prove.length) return false;
  const testo = testoDellaRichiesta(richiesta);
  return prove.every((nomi) => Array.isArray(nomi) && nomi.some((n) => { const e = essenziale(n); return e.length >= 3 && testo.includes(e); }));
}

/** Il documento nuovo di `id` è arrivato a `url`. Tornando indietro senza rete il segno resta quello di allora. */
function arrivata(id, url) {
  const p = pagine.get(id);
  if (!p) return;
  p.attesa = null;
  p.riuscite = [];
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

module.exports = { parte, finita, attendi, nonAttendere, porta, arrivata, staMandando, nataDaUnModulo, segui, FRA_I_PEZZI_MS, PICCOLA_VIVA_MS, PESANTE };

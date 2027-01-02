// Il contenuto di una cartella per l'app File (#4486): nomi subito, date e pesi appena pronti; perché una cartella non si
// apre, detto a parole; la sorveglianza di quella aperta. Prove: tests/unit/cartelleElenco.test.mjs.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Posti = require('./posti');
const { dentro } = require('../dentroCartella');
const { stessoPercorso } = require('../stessoPercorso');
const { soloNelCloud, comeDarePermesso } = require('../documentiIndice');

const F = () => globalThis.SN_FILE_APP;
// Oltre, l'elenco parte coi soli nomi e i dati arrivano dopo: le prime righe si vedono subito anche con 10.000 file.
const PRIMA_RISPOSTA_MS = 120;
const INSIEME = 128;
// I file che il sistema tiene nascosti dove il nome non comincia col punto.
const NASCOSTI = /^(?:~\$.*|desktop\.ini|thumbs\.db|ehthumbs\.db|ntuser\..*|icon\r|\$recycle\.bin|system volume information|(?:pagefile|hiberfil|swapfile)\.sys|dumpstack\.log.*|recovery|config\.msi|lost\+found)$/i;
const nascosto = (n) => n.startsWith('.') || NASCOSTI.test(n);

const FRASI = {
  permesso: 'Il sistema non lascia leggere questa cartella.',
  assente: 'Questa cartella non c’è più.',
  disco: 'Il disco è stato staccato.',
  rete: 'Questa cartella sta su un altro computer: Filo da qui non ci entra.',
  filo: 'Qui ci sono i file interni di Filo, con le tue chiavi: Filo non li mostra.',
  sistema: 'Questa è una cartella del sistema: Filo non ci entra.',
  'non-cartella': 'Questo è un file, non una cartella.',
  altro: 'Questa cartella non si è aperta.',
};
const no = (motivo, extra = {}) => ({ ok: false, motivo, frase: FRASI[motivo] || FRASI.altro, ...extra });

/** Il percorso scritto da una persona o arrivato da un link, risolto; '' se non è un percorso di qui. */
function risolvi(v) {
  const DR = require('../documentRead');
  const s = typeof v === 'string' ? v : '';
  // Un percorso preso dall'elenco è esatto: la pulizia di quelli scritti a mano toglierebbe uno spazio vero in coda.
  if (path.isAbsolute(s) && !s.includes('\u0000')) { const q = path.resolve(s); return DR.percorsoDiRete(s) || DR.percorsoDiRete(q) ? null : q; }
  const p = DR.percorsoDelFile(s);
  return p || (p === null ? null : '');
}

const esiste = async (p) => { try { await fsp.access(p); return true; } catch (_) { return false; } };
// Il primo pezzo che non c'è più: se è il disco, quando torna l'elenco ricompare.
function radiceDelDisco(p) {
  if (process.platform === 'win32') return path.parse(p).root;
  const m = /^(\/(?:Volumes|mnt|media|run\/media)\/[^/]+(?:\/[^/]+)?)/.exec(p);
  if (Posti.diProva()) {
    const d = path.join(Posti.diProva(), 'Dischi');
    if (dentro(d, p, { stretto: true })) return path.join(d, path.relative(d, p).split(path.sep)[0]);
  }
  if (!m) return '';
  return /^\/(?:Volumes|mnt)\//.test(p) ? p.split('/').slice(0, 3).join('/') : m[1];
}

/** I pezzi del percorso da mostrare, dal posto o dal disco in giù: [{ n, p }]. */
async function pezzi(p, noti = null) {
  const { posti, dischi } = noti || { posti: await Posti.personali(), dischi: await Posti.dischi({ spazio: false }) };
  const casa = os.homedir();
  const basi = [...posti, ...dischi, { n: path.basename(casa), p: casa }]
    .filter((b) => dentro(b.p, p)).sort((a, b) => b.p.length - a.p.length);
  const base = basi[0] || { n: path.parse(p).root, p: path.parse(p).root };
  const out = [{ n: base.n, p: base.p }];
  let qui = base.p;
  for (const n of path.relative(base.p, p).split(path.sep).filter(Boolean)) { qui = path.join(qui, n); out.push({ n, p: qui }); }
  return out;
}

async function voceDi(dir, d) {
  const n = typeof d === 'string' ? d : d.name;
  const p = path.join(dir, n);
  const v = { p, n };
  let cartella = typeof d !== 'string' && d.isDirectory();
  if (typeof d !== 'string' && d.isSymbolicLink()) {
    // Un collegamento a un altro computer non si segue nemmeno per chiedergli la data.
    try { if (require('../documentRead').percorsoDiRete(path.resolve(dir, await fsp.readlink(p)))) { v.t = 'altro'; v.r = true; return v; } } catch (_) {}
  }
  try {
    const st = await fsp.stat(p);
    cartella = st.isDirectory();
    v.d = Math.round(st.mtimeMs);
    if (!cartella) { v.s = st.size; if (soloNelCloud(st)) v.w = true; }
  } catch (_) { /* collegamento rotto, file sparito nel frattempo: resta il nome */ }
  return segna(v, cartella);
}
function segna(v, cartella) {
  // Su Mac un programma è una cartella: entrarci non serve a nessuno.
  if (cartella && !/\.app$/i.test(v.n)) v.c = true;
  v.t = F().famiglia(v.n, v.c);
  return v;
}

const inCorso = new Map(); // percorso → promessa dell'elenco intero

async function leggiTutto(dir, nomi) {
  const voci = new Array(nomi.length);
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(INSIEME, nomi.length) }, async () => {
    while (k < nomi.length) { const i = k++; voci[i] = await voceDi(dir, nomi[i]); }
  }));
  return voci;
}

/**
 * La cartella `p`. `seguito`: aspetta le date e i pesi che la prima risposta non aveva (`resto`).
 * → { ok, p, nome, su, pezzi, posto, voci, resto? } | { ok: false, motivo, frase, su?, come? }
 */
async function elenca(v, { nascosti = false, seguito = false } = {}) {
  const p = risolvi(v);
  if (p === null) return no('rete');
  if (!p) return no('assente');
  const vietata = Posti.chiusa(p);
  if (vietata) return no(vietata, { p, su: '' });
  const chiave = `${p}\n${nascosti}`;
  if (seguito && inCorso.has(chiave)) return inCorso.get(chiave);
  let nomi;
  try {
    // Un collegamento può portare dove non si entra: conta dove arriva.
    const vero = await fsp.realpath(p);
    const altrove = Posti.chiusa(vero);
    if (altrove) return no(altrove, { p, su: path.dirname(p) });
    nomi = await fsp.readdir(p, { withFileTypes: true });
  } catch (e) {
    if (e && e.code === 'ENOTDIR') return no('non-cartella', { p, su: path.dirname(p) });
    if (e && (e.code === 'EPERM' || e.code === 'EACCES')) {
      return no('permesso', { p, su: path.dirname(p), ...(process.platform === 'darwin' ? { come: comeDarePermesso() } : {}) });
    }
    if (e && e.code !== 'ENOENT' && await esiste(p)) return no('altro', { p, su: path.dirname(p) });
    const disco = radiceDelDisco(p);
    if (disco && !(await esiste(disco))) return no('disco', { p, su: '' });
    let su = path.dirname(p);
    while (path.dirname(su) !== su && !(await esiste(su))) su = path.dirname(su);
    return no('assente', { p, su });
  }
  const buoni = nascosti ? nomi : nomi.filter((d) => !nascosto(d.name));
  const base = { ok: true, p, nome: path.basename(p) || p, su: path.dirname(p) === p ? '' : path.dirname(p), pezzi: await pezzi(p), posto: Posti.idDelPosto(p) };
  const intero = leggiTutto(p, buoni).then((voci) => ({ ...base, voci }));
  inCorso.set(chiave, intero);
  intero.finally(() => { if (inCorso.get(chiave) === intero) inCorso.delete(chiave); }).catch(() => {});
  let t;
  const presto = await Promise.race([intero, new Promise((r) => { t = setTimeout(() => r(null), PRIMA_RISPOSTA_MS); })]);
  clearTimeout(t);
  return presto || { ...base, voci: buoni.map((d) => segna({ p: path.join(p, d.name), n: d.name }, d.isDirectory())), resto: true };
}

/** Una voce sola, per chi ha un percorso (un risultato della ricerca, «Mostra nella cartella»). null se non c'è. */
async function voce(p) {
  try { await fsp.lstat(p); } catch (_) { return null; }
  return voceDi(path.dirname(p), path.basename(p));
}

// ── La cartella aperta che cambia da fuori ──

const guardie = new Map(); // id della pagina → { p, smetti }

/** Tiene d'occhio `p` per la pagina `chi` (una sola alla volta) e chiama `avvisa({ p })` o `avvisa({ posti: true })`. */
function guarda(chi, p, avvisa) {
  const prima = guardie.get(chi);
  if (prima) prima.smetti();
  guardie.delete(chi);
  if (p === undefined) return;
  let w = null; let t = null; let ultimo = 0;
  const batti = () => {
    // Una copia in corso fa migliaia di eventi: la pagina rilegge al più due volte al secondo.
    if (t) return;
    t = setTimeout(() => { t = null; ultimo = Date.now(); avvisa({ p }); }, Math.max(80, 500 - (Date.now() - ultimo)));
  };
  if (p) {
    try { w = fs.watch(p, { persistent: false }, batti); w.on('error', batti); } catch (_) { w = null; }
  }
  const via = Posti.ascolta(() => avvisa({ posti: true }));
  guardie.set(chi, { p, smetti: () => { clearTimeout(t); via(); try { if (w) w.close(); } catch (_) {} } });
}

/** Chi sta guardando una cartella di quel disco: finché la si guarda, il sistema non lo lascia andare. */
const sulDisco = (disco) => [...guardie].filter(([, g]) => g.p && dentro(disco, g.p)).map(([id]) => id);

const eDentroOUguale = (a, b) => stessoPercorso(a, b) || dentro(a, b);

module.exports = { elenca, voce, pezzi, guarda, sulDisco, risolvi, nascosto, FRASI, no, eDentroOUguale, radiceDelDisco };

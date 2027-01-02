// La ricerca dell'app File (#4486): per nome su tutti i dischi (nomiMotore.js, in un processo a parte) e per contenuto
// dove arriva l'indice dei documenti (documentiIndice.js). Prove: tests/unit/cartelleElenco.test.mjs, tests/file-app.spec.mjs.

'use strict';

const os = require('node:os');
const path = require('node:path');
const Posti = require('./posti');
const Elenco = require('./elenco');
const { stessoPercorso, comeSulDisco } = require('../stessoPercorso');
const { dentro } = require('../dentroCartella');

const F = () => globalThis.SN_FILE_APP;
// Un elenco più vecchio si rifà alla prima lettera: intanto si cerca in quello di prima.
const VECCHIO_MS = 5 * 60_000;
const SALTA = ['node_modules', 'bower_components', '__pycache__', 'site-packages', '$recycle.bin', 'system volume information', 'appdata', 'windows.old'];

let figlio = null; let motore = null; let stato = 'fermo'; // fermo | legge | pronto
let quando = 0; let pieno = false; let prossimo = 1;
const attese = new Map();

async function radici() {
  const { posti, dischi } = await Posti.posti();
  const casa = os.homedir();
  // Prima ciò che è di chi cerca: i suoi file escono anche mentre il resto del disco si sta ancora leggendo.
  const out = posti.map((x) => x.p);
  if (!Posti.nelleProve()) out.push(casa);
  for (const d of dischi) out.push(d.p);
  return out.filter((p, i) => !out.slice(0, i).some((q) => stessoPercorso(p, q)));
}
function opzioni() {
  const fuori = [...require('../datiFilo').cartelle()];
  if (process.platform === 'win32') fuori.push(process.env.SystemRoot, process.env.ProgramData, process.env.ProgramFiles, process.env['ProgramFiles(x86)']);
  else if (process.platform === 'darwin') fuori.push('/System', '/Library', '/private', '/usr', '/bin', '/sbin', '/dev', '/cores', '/Volumes', '/opt');
  else fuori.push('/proc', '/sys', '/dev', '/run', '/tmp', '/var', '/usr', '/bin', '/sbin', '/lib', '/lib32', '/lib64', '/etc', '/boot', '/snap', '/opt', '/srv', '/root', '/mnt', '/media', '/lost+found');
  const libreria = process.platform === 'darwin' ? path.join(os.homedir(), 'Library') : '';
  // Un disco o una casa che sta sotto una di queste cartelle si percorre lo stesso: parte come radice sua.
  return { salta: SALTA, fuori: fuori.filter((p) => p && !stessoPercorso(p, os.homedir())), privatiIn: libreria, aperti: libreria ? [path.join(libreria, 'Mobile Documents', 'com~apple~CloudDocs'), path.join(libreria, 'CloudStorage')] : [] };
}

function avviaFiglio() {
  if (figlio || motore) return;
  let up = null;
  try { ({ utilityProcess: up } = require('electron')); } catch (_) {}
  if (up && typeof up.fork === 'function') {
    try {
      const f = up.fork(path.join(__dirname, 'nomiFiglio.js'), [], { serviceName: 'Filo · nomi dei file' });
      f.on('message', (m) => {
        if (m && m.finito) { stato = 'pronto'; pieno = !!m.pieno; return; }
        const a = m && attese.get(m.id);
        if (a) { attese.delete(m.id); a(m.r); }
      });
      f.on('exit', () => { if (figlio !== f) return; figlio = null; stato = 'fermo'; quando = 0; for (const a of attese.values()) a({ voci: [], altri: 0 }); attese.clear(); });
      figlio = f;
      return;
    } catch (_) { figlio = null; }
  }
  motore = require('./nomiMotore').crea();
}

/** Legge i nomi se mancano o sono vecchi. Non aspetta la fine. */
async function prepara() {
  if (stato === 'legge' || (quando && Date.now() - quando < VECCHIO_MS)) return;
  try { require('../documentiIndice').inSottofondo(); } catch (_) {}
  avviaFiglio();
  const primo = !quando;
  quando = Date.now();
  if (primo) stato = 'legge';
  const rr = await radici();
  if (figlio) { figlio.postMessage({ cosa: 'leggi', radici: rr, opzioni: opzioni() }); return; }
  const M = require('./nomiMotore');
  const nuovo = M.crea();
  if (primo) motore = nuovo;
  const r = await M.percorri(nuovo, rr, opzioni());
  motore = nuovo; pieno = r.pieno; stato = 'pronto';
}
/** Dopo un'operazione di Filo o un disco nuovo l'elenco è da rifare alla prossima ricerca. */
function invecchia() { if (quando) quando = 1; }

function chiedi(parole, limite) {
  if (!figlio) return Promise.resolve(motore ? motore.cerca(parole, { limite }) : { voci: [], altri: 0 });
  return new Promise((ok) => { const id = prossimo++; attese.set(id, ok); figlio.postMessage({ cosa: 'cerca', id, parole, limite }); });
}

/** «Documenti › Casa»: dove sta una voce, coi nomi dei posti e dei dischi. */
function dove(dir, noti) {
  const basi = [...noti.posti, ...noti.dischi, { n: '', p: os.homedir() }].filter((b) => dentro(b.p, dir)).sort((a, b) => b.p.length - a.p.length);
  const b = basi[0];
  const pezzi = b ? [b.n, ...path.relative(b.p, dir).split(path.sep)] : dir.split(path.sep);
  return pezzi.filter(Boolean).join(' › ') || 'Cartella personale';
}

/**
 * Cerca le parole scritte in tutto il computer. `qui`: la cartella aperta, letta adesso: un file arrivato un attimo fa
 * si trova anche se l'elenco dei nomi non lo sa. `seguito`: anche dentro i documenti lunghi, che chiedono il disco.
 * → { voci, altri, cerco: ne arriveranno altri, resta: un seguito guarderebbe di più }
 */
async function cerca(scritto, { qui = '', segnale = null, limite = 200, seguito = false } = {}) {
  const parole = F().parole(scritto);
  if (!parole.length) return { voci: [], altri: 0, cerco: false };
  prepara().catch(() => {});
  const noti = await Posti.posti();
  const visti = new Set(); const out = [];
  const aggiungi = async (p, extra = {}) => {
    const k = comeSulDisco(p);
    if (visti.has(k) || Posti.chiusa(p)) return;
    visti.add(k);
    const v = await Elenco.voce(p);
    if (v) out.push({ ...v, cartella: path.dirname(p), dove: dove(path.dirname(p), noti), ...extra });
  };
  const nomi = await chiedi(parole, limite);
  if (qui) {
    const l = await Elenco.elenca(qui);
    if (l.ok) {
      const M = require('./nomiMotore').crea();
      const r = M.metti('', -1, true, l.p);
      for (const v of l.voci) M.metti(v.n, r, v.c);
      const gia = new Set(nomi.voci.map((v) => comeSulDisco(v.p)));
      for (const v of M.cerca(parole, { limite }).voci) if (!gia.has(comeSulDisco(v.p))) nomi.voci.push(v);
      nomi.voci.sort((a, b) => a.g - b.g || a.n.length - b.n.length);
    }
  }
  // In gruppi, nell'ordine di somiglianza: chi non c'è più non si propone.
  for (let i = 0; i < nomi.voci.length; i += 32) {
    if (segnale && segnale.aborted) return { voci: [], altri: 0, cerco: false };
    const base = out.length;
    await Promise.all(nomi.voci.slice(i, i + 32).map((v) => aggiungi(v.p, { g: v.g })));
    const ordine = new Map(nomi.voci.map((v, k) => [v.p, k]));
    out.splice(base, out.length - base, ...out.slice(base).sort((a, b) => (ordine.get(a.p) ?? 0) - (ordine.get(b.p) ?? 0)));
  }
  let t = { voci: [], lunghi: 0, legge: false };
  try { t = await require('./testo').cerca(parole, { segnale, interi: seguito }); } catch (e) { console.warn('[Filo] ricerca nel testo:', e && e.message); }
  for (const x of t.voci) await aggiungi(x.percorso, { frase: x.frase, trova: x.parole, ...(x.pagina ? { pagina: x.pagina } : {}) });
  if (segnale && segnale.aborted) return { voci: [], altri: 0, cerco: false };
  for (const v of out) delete v.g;
  return { voci: out, altri: nomi.altri, cerco: stato !== 'pronto' || t.legge, resta: t.lunghi > 0, pieno };
}

const ATTESA_CARTELLE_MS = 6000;
/** Le cartelle col nome detto in chat. Alla prima richiesta aspetta che i nomi del computer siano letti, non oltre sei secondi. */
async function cartelle(nome) {
  const parole = F().parole(nome);
  if (!parole.length) return [];
  prepara().catch(() => {});
  const fine = Date.now() + ATTESA_CARTELLE_MS;
  for (;;) {
    const r = await chiedi(parole, 2000);
    if (stato !== 'legge' || Date.now() > fine) return r.voci.filter((v) => v.c);
    await new Promise((ok) => setTimeout(ok, 150));
  }
}

module.exports = { prepara, invecchia, cerca, cartelle, dove, radici, _stato: () => stato, _azzera: () => { motore = null; stato = 'fermo'; quando = 0; } };

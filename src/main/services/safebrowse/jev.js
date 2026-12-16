// Jev (TypeSafe), il modello stretto delle domande chiuse: quale marchio imita un nome che il classificatore locale non
// sa giudicare (#890). Esce solo il nome host, solo nella fascia di dubbio, mai coi pesi aperti o col posto vuoto; ogni
// guasto lascia il verdetto del classificatore. Prove: tests/unit/jev.test.mjs.

'use strict';

const { normalize } = require('./normalize');
const { isWhitelisted } = require('./whitelist');
const { BRANDS, legitBrandOf } = require('./brands');
const { matchBrands } = require('./signals');
const { escaDi, sogliaDelModello, FASCIA_DUBBIO_DA } = require('./imitazioni');

const ACTION = 'safebrowse_link_brand';
const PRODUTTORE = 'typesafe';
const NESSUNO = 'nessuno';
const DOMANDA = 'marchio';
// I domini ufficiali nella descrizione di ogni opzione: i primi, quelli che dicono di chi è il marchio.
const DOMINI_PER_OPZIONE = 4;
// Un dominio non si richiede finché Filo è aperto; il tetto c'è solo per non crescere senza fine in una sessione lunga.
const RICORDATI_MAX = 5000;
const ATTESA_MAX_MS = 20000;

let cfg = { decide: null, impostazioni: null, violazione: null };
function configure(c = {}) { cfg = { ...cfg, ...c }; }

const ricordati = new Map();

// Il nome è nella fascia di dubbio: il classificatore non ha dato un'imitazione, ma il marchio più vicino ha un
// punteggio fra FASCIA_DUBBIO_DA e la soglia del verdetto. Null per i nomi sicuri, i siti ufficiali e i fidati.
function dubbio(url) {
  let u;
  try { u = new URL(String(url)); } catch (_) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const norm = normalize(u.href);
  if (!norm || !norm.ok || norm.isIp || norm.single || norm.suffixOnly || !norm.registrable) return null;
  if (legitBrandOf(norm.registrable, norm.hostUnicode || norm.host) || isWhitelisted(norm.registrable)) return null;
  const m = matchBrands(norm, escaDi(u.href));
  if (m.strict || m.weak || m.broad) return null;
  let massimo = 0;
  for (const p of m.marchi.values()) massimo = Math.max(massimo, p);
  if (massimo < FASCIA_DUBBIO_DA || massimo >= sogliaDelModello()) return null;
  return { host: norm.host, dove: norm.registrableUnicode || norm.registrable };
}

// La domanda chiusa: un'opzione per marchio, coi suoi domini ufficiali, più «nessuno».
function domanda() {
  const criteria = {};
  for (const b of BRANDS) {
    if (criteria[b.token]) continue;
    criteria[b.token] = `${b.display}: ${b.domains.slice(0, DOMINI_PER_OPZIONE).join(', ')}`;
  }
  criteria[NESSUNO] = 'Il nome non imita nessuno dei marchi elencati.';
  return {
    [DOMANDA]: {
      type: 'choice',
      instructions: 'Il nome host di un sito web. Quale marchio sta imitando per ingannare chi lo legge? Se non ne imita nessuno, «nessuno».',
      criteria,
    },
  };
}

const eDiTypeSafe = (nome) => String(nome || '').toLowerCase().replace(/[^a-z]/g, '').includes(PRODUTTORE);

// Si chiede solo se c'è chi risponde e la politica lo ammette: il posto del modello con un modello di TypeSafe (non un
// modello di chat) e TypeSafe fuori dagli esclusi («solo pesi aperti» lo esclude).
function ammesso(s) {
  const modello = String((s && s.models && s.models[ACTION]) || '').replace(/^~/, '').toLowerCase();
  if (!modello.startsWith(PRODUTTORE + '/')) return false;
  const esclusi = Array.isArray(s && s.excludedProviders) ? s.excludedProviders : [];
  return !esclusi.some(eDiTypeSafe);
}

// Il marchio, null se Jev dice «nessuno», undefined se non ha risposto (spento, guasto, fuori politica).
async function chiediOra(host) {
  if (typeof cfg.decide !== 'function' || typeof cfg.impostazioni !== 'function') return undefined;
  const s = await cfg.impostazioni();
  if (!ammesso(s)) return undefined;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ATTESA_MAX_MS);
  if (t && typeof t.unref === 'function') t.unref();
  let risposte = null;
  try {
    const r = await cfg.decide({
      action: ACTION, settings: s, parallel: 1, signal: controller.signal,
      requests: [{ state: { host }, questions: domanda() }],
      onAnswer: (_i, answers) => { risposte = answers; },
    });
    if (!r || r.violation || r.aborted || r.error) return undefined;
    // Una risposta che non viene da TypeSafe non si usa: è fuori dalla politica che ha ammesso Jev per nome.
    if (!eDiTypeSafe(r.servedBy)) {
      if (typeof cfg.violazione === 'function') cfg.violazione({ action: ACTION, servedBy: r.servedBy || '', model: r.model || '' });
      return undefined;
    }
  } catch (_) {
    return undefined;
  } finally { clearTimeout(t); }
  const a = risposte && risposte[DOMANDA];
  const scelta = a && typeof a.choice === 'string' ? a.choice : '';
  if (!scelta) return undefined;
  if (scelta === NESSUNO) return null;
  return BRANDS.find((b) => b.token === scelta) || null;
}

// Il marchio che Jev vede nel nome di un link dubbio, col codice dell'avviso del tasto destro; null se non ne vede, se
// il nome non è dubbio o se Jev non può rispondere. Lo stesso host si chiede una volta sola.
function chiedi(url) {
  const d = dubbio(url);
  if (!d) return Promise.resolve(null);
  let p = ricordati.get(d.host);
  if (!p) {
    p = chiediOra(d.host).catch(() => undefined);
    ricordati.set(d.host, p);
    if (ricordati.size > RICORDATI_MAX) ricordati.delete(ricordati.keys().next().value);
    // Senza risposta (guasto, tempo scaduto, Jev spento) si potrà chiedere ancora: si ricorda solo quello che ha detto.
    p.then((brand) => { if (brand === undefined && ricordati.get(d.host) === p) ricordati.delete(d.host); });
  }
  return p.then((brand) => (brand ? { brand, codice: `typosquatting:${brand.domains[0]}` } : null));
}

function dimentica() { ricordati.clear(); }

module.exports = { configure, dubbio, chiedi, domanda, dimentica, ACTION };

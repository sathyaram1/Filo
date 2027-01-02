// «Questo host esiste?» — risoluzione DNS leggera per la barra comando della dashboard e la pagina d'errore delle schede.
// IP, localhost e nomi di rete locale valgono senza DNS: il resolver pubblico risponde
// ENOTFOUND anche se il dispositivo c'è. Meglio lasciar navigare che bloccare un sito buono.

const dns = require('node:dns').promises;
const net = require('node:net');
// Una sola definizione di «host locale» in tutta l'app: la stessa che sceglie http://.
require('../../shared/urlNav.js');

// Nomi che esistono sempre: se non se ne risolve nessuno, a mancare è Internet, non il sito (#2988.1).
const NOMI_CERTI = ['www.google.com', 'www.cloudflare.com', 'www.microsoft.com'];
const ATTESA_NOME_CERTO_MS = 3000;

function isCheckableHost(host) {
  const h = String(host == null ? '' : host).trim().toLowerCase();
  if (!h) return false;
  if (net.isIP(h)) return false;
  const nav = globalThis.SN_URL_NAV;
  if (nav && nav.isLocalHost(h)) return false;
  // Deve assomigliare a un dominio: almeno un punto e nessun carattere strano.
  if (!/^[a-z0-9._-]+$/.test(h)) return false;
  if (!h.includes('.')) return false;
  return true;
}

function sistemaOffline() {
  try {
    const M = globalThis.SN_SISTEMA_MAIN;
    return !!(M && typeof M.offline === 'function' && M.offline() === true);
  } catch (_) { return false; }
}

// Dietro un proxy il DNS del computer può non conoscere nessun nome mentre le pagine arrivano lo stesso (reti aziendali):
// lì un nome certo che non si risolve non dice niente della rete.
async function sitoDiretto(host, attesa = ATTESA_NOME_CERTO_MS) {
  try {
    const { session } = require('electron');
    const ses = session && session.defaultSession;
    if (!ses || typeof ses.resolveProxy !== 'function') return true;
    const r = await Promise.race([
      Promise.resolve(ses.resolveProxy(`https://${host}/`)),
      new Promise((ok) => { const t = setTimeout(() => ok('DIRECT'), ATTESA_NOME_CERTO_MS); if (t && t.unref) t.unref(); }),
    ]);
    return /^\s*DIRECT\s*;?\s*$/i.test(String(r || ''));
  } catch (_) { return true; }
}

function conTetto(p, ms) {
  return Promise.race([p, new Promise((_, no) => { const t = setTimeout(() => no(new Error('tardi')), ms); if (t && t.unref) t.unref(); })]);
}

// true se almeno un nome certo si risolve. Le domande insieme ne fanno una sola: la home la ripete ogni 3 s.
let inVolo = null;
function reteRaggiungibile({ lookup = dns.lookup, attesa = ATTESA_NOME_CERTO_MS } = {}) {
  if (inVolo && inVolo.lookup === lookup) return inVolo.p;
  const p = Promise.any(NOMI_CERTI.map((n) => conTetto(Promise.resolve().then(() => lookup(n)), attesa)))
    .then(() => true, () => false)
    .finally(() => { if (inVolo && inVolo.p === p) inVolo = null; });
  inVolo = { lookup, p };
  return p;
}

// 'esiste' | 'non_esiste' | 'senza_rete'. `lookup`, `offline` e `diretto` iniettabili per i test.
async function statoHost(host, { lookup = dns.lookup, offline = sistemaOffline, diretto = sitoDiretto } = {}) {
  const h = String(host == null ? '' : host).trim().toLowerCase();
  if (!h) return 'non_esiste';
  if (!isCheckableHost(h)) return 'esiste'; // IP/localhost/non-dominio → non bloccare
  try {
    await lookup(h);
    return 'esiste';
  } catch (err) {
    // Senza rete il resolver dice ENOTFOUND anche per google.com (#2988): prima si chiede al sistema se c'è la rete,
    // poi, se dice di sì (router senza Internet), a un nome che esiste sempre.
    if (offline()) return 'senza_rete';
    if ((await diretto(h)) && !(await reteRaggiungibile({ lookup }))) return 'senza_rete';
    // Blocca solo «il dominio non esiste»: un errore transitorio è un dubbio, e passa.
    if (err && err.code === 'ENOTFOUND') return 'non_esiste';
    return 'esiste';
  }
}

async function hostResolves(host, opts) {
  return (await statoHost(host, opts)) !== 'non_esiste';
}

module.exports = { hostResolves, statoHost, reteRaggiungibile, isCheckableHost, NOMI_CERTI };

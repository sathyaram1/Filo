// «Questo host esiste?» — risoluzione DNS leggera per la barra comando della dashboard.
// IP, localhost e nomi di rete locale valgono senza DNS: il resolver pubblico risponde
// ENOTFOUND anche se il dispositivo c'è. Meglio lasciar navigare che bloccare un sito buono.

const dns = require('node:dns').promises;
const net = require('node:net');
// Una sola definizione di «host locale» in tutta l'app: la stessa che sceglie http://.
require('../../shared/urlNav.js');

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

// 'esiste' | 'non_esiste' | 'senza_rete'. `lookup` e `offline` iniettabili per i test.
async function statoHost(host, { lookup = dns.lookup, offline = sistemaOffline } = {}) {
  const h = String(host == null ? '' : host).trim().toLowerCase();
  if (!h) return 'non_esiste';
  if (!isCheckableHost(h)) return 'esiste'; // IP/localhost/non-dominio → non bloccare
  try {
    await lookup(h);
    return 'esiste';
  } catch (err) {
    // Senza rete il resolver dice ENOTFOUND anche per google.com (#2988): prima si chiede al sistema se c'è la rete.
    if (offline()) return 'senza_rete';
    // Blocca solo «il dominio non esiste»: un errore transitorio è un dubbio, e passa.
    if (err && err.code === 'ENOTFOUND') return 'non_esiste';
    return 'esiste';
  }
}

async function hostResolves(host, opts) {
  return (await statoHost(host, opts)) !== 'non_esiste';
}

module.exports = { hostResolves, statoHost, isCheckableHost };

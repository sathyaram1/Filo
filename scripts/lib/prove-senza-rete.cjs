// Una prova non esce da questa macchina, qualunque codice stia provando: corse sul codice vecchio, le prove di #1742 hanno
// creato feedback finti in produzione (#4027). Chi lancia gli unit lo precarica con `conReteChiusa`: vale anche per i
// processi che la prova lancia. Sentinella: tests/unit/proveSenzaRete.test.mjs.
'use strict';

const net = require('node:net');

const MARCA = 'PROVA_SENZA_RETE';
const CHIUSA = Symbol.for('filo.prove.reteChiusa');

/** Vero se `host` è questa macchina; vuoto vale localhost, come per node. PURA. */
function eQuestaMacchina(host) {
  const h = String(host || 'localhost').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || h === '0.0.0.0'
    || /^(::ffff:)?127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

/** Gli indirizzi dei proxy dell'ambiente, «host:porta»: uno su questa macchina porta comunque fuori. PURA. */
function proxyDi(env) {
  return new Set(Object.entries(env).filter(([k]) => /^(https?|all)_proxy$/i.test(k)).flatMap(([, v]) => {
    try { const u = new URL(v); return [`${u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : 80)}`]; } catch (_) { return []; }
  }));
}

function rifiuto(dove) {
  // TypeError come il «fetch failed» di node: il codice provato prende la strada di quando manca la rete.
  return Object.assign(new TypeError(`${MARCA}: una prova ha chiamato ${dove}. Le prove non escono da questa macchina: `
    + 'sostituisci la chiamata, o rispondi da un server su 127.0.0.1.'), { code: MARCA });
}

/** La risoluzione dei nomi `lookup`, che rifiuta ogni indirizzo fuori da questa macchina. */
function soloQui(lookup, dove) {
  return (nome, opzioni, fine) => lookup(nome, opzioni, (err, trovati, ...resto) => {
    const fuori = !err && [trovati].flat().find((x) => !eQuestaMacchina((x && x.address) || x));
    if (fuori) fine(rifiuto(dove)); else fine(err, trovati, ...resto);
  });
}

const fileDiQui = __filename.replace(/\\/g, '/');

/** L'ambiente per lanciare delle prove: ogni processo node che lo eredita ha la rete chiusa. PURA. */
function conReteChiusa(base) {
  const opzioni = String((base && base.NODE_OPTIONS) || '');
  if (base && base.FILO_PROVE_SENZA_RETE === '1' && opzioni.includes('/prove-senza-rete.cjs"')) return { ...base };
  return { ...base, FILO_PROVE_SENZA_RETE: '1', NODE_OPTIONS: `${opzioni} --require "${fileDiQui}"`.trim() };
}

/**
 * Chiude la rete in questo processo e nei node che lancerà. Una prova che sostituisce `fetch` mette il suo finto qui sopra.
 * `figli` falso per Playwright: i figli sono Filo, che chiude i servizi da sé e va provato sui siti serviti dalla prova.
 */
function chiudiRete({ figli = true } = {}) {
  if (figli) Object.assign(process.env, conReteChiusa(process.env));
  if (globalThis[CHIUSA]) return;
  globalThis[CHIUSA] = true;
  const proxy = proxyDi(process.env);

  // Tutte le strade di node (fetch, http, https, http2, WebSocket) finiscono in questa connect.
  const connetti = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function connect(...a) {
    // net.connect passa gli argomenti già raccolti in un elenco.
    const [primo, secondo] = Array.isArray(a[0]) ? a[0] : a;
    const o = primo && typeof primo === 'object' ? primo
      : typeof primo === 'string' && !/^\d+$/.test(primo) ? { path: primo }
        : { port: primo, host: typeof secondo === 'string' ? secondo : '' };
    if (o.path || (eQuestaMacchina(o.host) && !proxy.has(`${o.host || 'localhost'}:${o.port}`))) return connetti.apply(this, a);
    // Un nome che la prova risolve da sé vale per dove porta: può essere un suo server finto.
    if (typeof o.lookup === 'function' && !net.isIP(o.host)) {
      const legata = { ...o, lookup: soloQui(o.lookup, `${o.host}:${o.port}`) };
      if (Array.isArray(a[0])) a[0][0] = legata; else a[0] = legata;
      return connetti.apply(this, a);
    }
    const dove = `${o.host || 'localhost'}:${o.port}${eQuestaMacchina(o.host) ? ' (il proxy verso la rete)' : ''}`;
    process.nextTick(() => this.destroy(rifiuto(dove)));
    return this;
  };

  // Il fetch si ferma prima: da solo direbbe «fetch failed», senza l'indirizzo, e con un proxy nominerebbe quello.
  const vera = globalThis.fetch;
  if (typeof vera !== 'function') return;
  // Si chiama «fetch» perché lib/server-vero-in-prova.mjs riconosce dal nome quella di node.
  globalThis.fetch = function fetch(input, init) {
    let u = null;
    try { u = new URL(typeof input === 'string' ? input : (input && input.url) || String(input)); } catch (_) { /* lo rifiuta node */ }
    if (u && /^https?:$/.test(u.protocol) && !eQuestaMacchina(u.hostname)) return Promise.reject(rifiuto(u.origin + u.pathname));
    return vera.call(this, input, init);
  };
}

if (process.env.FILO_PROVE_SENZA_RETE === '1') chiudiRete();

module.exports = { MARCA, eQuestaMacchina, conReteChiusa, chiudiRete };

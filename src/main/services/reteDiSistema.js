// La rete del sistema per tutto il main (#3305, #3312). Il fetch di Node ignora il proxy del computer e i certificati
// di Windows e macOS: dietro un antivirus o una rete aziendale i siti si aprono e le chiamate di Filo no.
// main.js avvolge `fetch` una volta sola: chi chiama la rete usa `fetch` e non sceglie la strada.

'use strict';

const { sitoDiretto } = require('./hostResolve');

// Oltre, uno script del proxy che non risponde fermerebbe ogni chiamata.
const ATTESA_PROXY_MS = 1000;

function fetchDiSistema() {
  try {
    const { app, net } = require('electron');
    if (app && typeof app.isReady === 'function' && app.isReady() && net && typeof net.fetch === 'function') {
      // Senza i cookie dei siti visitati, e senza lasciare le risposte nella cache del browser: come il fetch di Node.
      return (url, init) => net.fetch(url, { cache: 'no-store', credentials: 'omit', ...init, bypassCustomProtocolHandlers: true });
    }
  } catch (_) { /* fuori da Electron */ }
  return null;
}

// Guasti che arrivano prima di spedire la richiesta: lì rifarla non la raddoppia nemmeno se spende o scrive.
const MAI_PARTITA = new RegExp([
  'ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ENETDOWN|UND_ERR_CONNECT_TIMEOUT|EPROTO|CERT|ERR_SSL|ERR_TLS|connect ETIMEDOUT',
  'UNABLE_TO_(?:VERIFY|GET_ISSUER)|before secure TLS connection',
  'ERR_PROXY|ERR_TUNNEL|PROXY_CONFIGURATION|NO_SUPPORTED_PROXIES|BLOCKED_BY_CLIENT',
].join('|'), 'i');
const CADUTA = /ECONNRESET|ETIMEDOUT|EPIPE|UND_ERR_SOCKET/i;

// Gli errori di Chromium col codice che Node dà allo stesso guasto. Chi non è qui tiene il suo nome (ERR_CERT_…, ERR_PROXY_…).
const CODICI_DI_NODE = [
  [/NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED/, 'ENOTFOUND'],
  [/INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE/, 'ENETUNREACH'],
  [/CONNECTION_REFUSED/, 'ECONNREFUSED'],
  [/CONNECTION_TIMED_OUT/, 'UND_ERR_CONNECT_TIMEOUT'],
  [/TIMED_OUT/, 'ETIMEDOUT'],
  [/CONNECTION_(?:RESET|CLOSED|ABORTED)|EMPTY_RESPONSE|NETWORK_CHANGED/, 'ECONNRESET'],
];

// Un errore della rete del sistema nella forma del fetch di Node, l'unica che riprova, frasi e contatori sanno leggere.
function comeNode(e, segnale) {
  // Electron dice sempre «annullata»: chi chiama distingue un tempo scaduto dal motivo del segnale.
  if (segnale && segnale.aborted) return segnale.reason;
  const nome = (/net::(ERR_[A-Z0-9_]+)/.exec(String((e && e.message) || '')) || [])[1];
  if (!nome) return e;
  const code = (CODICI_DI_NODE.find(([re]) => re.test(nome)) || [null, nome])[1];
  return new TypeError('fetch failed', { cause: Object.assign(new Error(e.message), { code }) });
}

// Una risposta può cadere anche mentre arriva: il corpo dà gli stessi errori della partenza.
function conCorpoComeNode(res, segnale) {
  if (!res || !res.body) return res;
  const lettore = res.body.getReader();
  const corpo = new ReadableStream({
    async pull(c) {
      try {
        const { done, value } = await lettore.read();
        if (done) c.close(); else c.enqueue(value);
      } catch (e) { throw comeNode(e, segnale); }
    },
    cancel: (motivo) => lettore.cancel(motivo),
  }, { highWaterMark: 0 });
  const nuova = new Response(corpo, { status: res.status, statusText: res.statusText, headers: res.headers });
  Object.defineProperty(nuova, 'url', { value: res.url });
  return nuova;
}

/** Vero se dopo questo guasto la stessa richiesta può partire dall'altra rete. PURA. */
function siPuoRifare(e, metodo = 'GET') {
  const pezzi = [];
  for (let x = e, i = 0; x && i < 3; x = x.cause, i += 1) {
    pezzi.push(String(x.code || ''), String(x.message || ''));
    // Più indirizzi provati e nessuno che risponde: il messaggio di ognuno sta qui («connect ETIMEDOUT …»).
    for (const y of Array.isArray(x.errors) ? x.errors : []) pezzi.push(String((y && y.message) || ''));
  }
  const t = pezzi.join(' ');
  return MAI_PARTITA.test(t) || (/^(GET|HEAD)$/i.test(metodo) && CADUTA.test(t));
}

// Un corpo che si consuma leggendolo non si rispedisce.
function corpoRileggibile(b) {
  return b == null || typeof b === 'string' || ArrayBuffer.isView(b) || b instanceof ArrayBuffer
    || b instanceof URLSearchParams || b instanceof FormData || b instanceof Blob;
}

/**
 * Il fetch che prova le due reti. Col proxy del computer acceso comincia dal sistema: la strada diretta lì di solito
 * resta appesa, e chi chiama ha già smesso di aspettare. Se cadono tutte e due vale l'errore di Node, che chi chiama sa leggere.
 * `sistema()` rende il fetch del sistema, o null se non c'è.
 */
function conLeDueReti(nodeFetch, { sistema = fetchDiSistema, diretto = (h) => sitoDiretto(h, ATTESA_PROXY_MS) } = {}) {
  return async function fetch(input, init) {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : '';
    const altra = /^https?:/i.test(url) && corpoRileggibile(init && init.body) ? sistema() : null;
    if (!altra) return nodeFetch(input, init);
    const segnale = init && init.signal;
    const metodo = (init && init.method) || 'GET';
    const dalSistema = async () => {
      try {
        const res = await altra(url, init);
        arrivateDalSistema.add(res);
        return res;
      } catch (e) {
        // Electron dice sempre «annullata»: chi chiama distingue un tempo scaduto dal motivo del segnale.
        if (segnale && segnale.aborted) throw segnale.reason;
        throw e;
      }
    };
    let host = '';
    try { host = new URL(url).host; } catch (_) { return nodeFetch(input, init); }
    const primaIlSistema = !(await diretto(host));
    if (primaIlSistema) {
      try { return await dalSistema(); } catch (e) {
        if ((segnale && segnale.aborted) || !siPuoRifare(e, metodo)) throw e;
      }
      return nodeFetch(input, init);
    }
    try { return await nodeFetch(input, init); } catch (e) {
      if ((segnale && segnale.aborted) || !siPuoRifare(e, metodo)) throw e;
      try { return await dalSistema(); } catch (e2) {
        if ((segnale && segnale.aborted) || !siPuoRifare(e2, metodo)) throw e2;
        throw e;
      }
    }
  };
}

function installa(target = globalThis) {
  target.fetch = conLeDueReti(target.fetch);
}

module.exports = { installa, conLeDueReti, siPuoRifare, viaSistema };

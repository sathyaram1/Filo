// #3312 — quando una chiamata riparte dall'altra rete: mai se la prima può essere già arrivata e spende o scrive.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/chatErrors.js');
const { conLeDueReti } = require('../../src/main/services/reteDiSistema.js');
const { spiegaErroreAccesso } = require('../../src/main/auth/esitoAccesso.js');

const nodo = (code, extra = {}) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }, extra) });
const CERT = nodo('UNABLE_TO_VERIFY_LEAF_SIGNATURE');

async function prova({ nodeErr = null, sisErr = null, proxy = false, init, url = 'https://esempio.test/x' }) {
  const giri = [];
  const f = conLeDueReti(async () => { giri.push('node'); if (nodeErr) throw nodeErr; return 'da node'; }, {
    sistema: () => async () => { giri.push('sistema'); if (sisErr) throw sisErr; return {}; },
    diretto: async () => !proxy,
  });
  let errore = null;
  await f(url, init).catch((e) => { errore = e; });
  return { giri: giri.join(' '), errore };
}

test('la seconda rete si prova solo quando rifare la chiamata non la raddoppia', async () => {
  const POST = { method: 'POST', body: '{}' };
  const piuIndirizzi = nodo('ETIMEDOUT', { errors: [new Error('connect ETIMEDOUT 1.2.3.4:443')] });
  const fermato = AbortSignal.abort();
  const casi = [
    ['tutto bene', {}, 'node'],
    ['certificato, POST', { nodeErr: CERT, init: POST }, 'node sistema'],
    ['nome non trovato, POST', { nodeErr: nodo('ENOTFOUND'), init: POST }, 'node sistema'],
    ['nessun indirizzo risponde, POST', { nodeErr: piuIndirizzi, init: POST }, 'node sistema'],
    ['caduta a metà, POST', { nodeErr: nodo('ECONNRESET'), init: POST }, 'node'],
    ['caduta a metà, lettura', { nodeErr: nodo('ECONNRESET') }, 'node sistema'],
    ['risposta che non arriva, POST', { nodeErr: nodo('UND_ERR_HEADERS_TIMEOUT'), init: POST }, 'node'],
    ['fermata da chi chiama', { nodeErr: CERT, init: { signal: fermato } }, 'node'],
    ['corpo che si legge una volta', { nodeErr: CERT, init: { method: 'POST', body: new ReadableStream() } }, 'node'],
    ['indirizzo non di rete', { nodeErr: CERT, url: 'data:,x' }, 'node'],
    ['proxy acceso', { proxy: true, init: POST }, 'sistema'],
    ['proxy che non risponde, POST', { proxy: true, sisErr: new Error('net::ERR_PROXY_CONNECTION_FAILED'), init: POST }, 'sistema node'],
    ['proxy, caduta a metà, POST', { proxy: true, sisErr: new Error('net::ERR_CONNECTION_RESET'), init: POST }, 'sistema'],
  ];
  for (const [nome, caso, atteso] of casi) assert.equal((await prova(caso)).giri, atteso, nome);
});

test('cadute tutte e due, l\'errore è quello di Node', async () => {
  const sisErr = new Error('net::ERR_NAME_NOT_RESOLVED');
  for (const proxy of [false, true]) assert.equal((await prova({ nodeErr: CERT, sisErr, proxy })).errore, CERT);
});

test('un guasto della rete del sistema lo riconoscono la chat, che riprova, e l\'accesso, che dice che manca la connessione', async () => {
  const init = { method: 'POST', body: '{}' };
  for (const nome of ['CONNECTION_RESET', 'CONNECTION_CLOSED', 'EMPTY_RESPONSE', 'NETWORK_CHANGED', 'TIMED_OUT', 'HTTP2_PROTOCOL_ERROR']) {
    const { errore } = await prova({ proxy: true, init, sisErr: new Error(`net::ERR_${nome}`) });
    assert.ok(globalThis.SN_CHAT_ERRORS.isTransientNetwork(errore), nome);
    assert.equal(spiegaErroreAccesso(errore).code, 'rete', nome);
  }
});

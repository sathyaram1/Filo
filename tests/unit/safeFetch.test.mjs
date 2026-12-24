// Unit test per src/main/services/safe-fetch.js — la classificazione degli
// indirizzi privati/loopback/link-local che protegge fetch_link_meta dall'SSRF.
// Logica pura (niente rete, niente Electron): asserisce che gli indirizzi
// interni siano riconosciuti come NON pubblici e quelli pubblici come tali.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import dns from 'node:dns';
import http from 'node:http';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const { isPrivateAddr, assertPublicHost, safeFetch, leggiTesto, _dip } = require(
  join(__dirname, '..', '..', 'src', 'main', 'services', 'safe-fetch.js'),
);

async function conTrasporto(finto, fn) {
  const vero = _dip.trasporto;
  _dip.trasporto = finto;
  try { return await fn(vero); } finally { _dip.trasporto = vero; }
}

// Un DNS finto: risponde con `risposte` una dopo l'altra (l'ultima resta), e conta le domande.
async function conDns(risposte, fn) {
  const vero = dns.promises.lookup;
  const domande = [];
  dns.promises.lookup = async (nome) => {
    domande.push(nome);
    return risposte[Math.min(domande.length, risposte.length) - 1].map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
  try { return await fn(domande); } finally { dns.promises.lookup = vero; }
}

async function conServer(gestore, fn) {
  const arrivate = [];
  const server = http.createServer((req, res) => { arrivate.push(req.url); gestore(req, res); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await fn(server.address().port, arrivate); } finally { server.closeAllConnections(); server.close(); }
}

const hostnameDi = (ip) => new URL(`http://[${ip}]/`).hostname;

test('isPrivateAddr riconosce loopback/privati/link-local come non pubblici', () => {
  for (const ip of [
    '127.0.0.1', '127.1.2.3', '10.0.0.1', '10.255.255.255',
    '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fc00::1',
    'fd12::3', '::ffff:127.0.0.1', '::ffff:10.0.0.1',
  ]) {
    assert.equal(isPrivateAddr(ip), true, `${ip} dovrebbe essere privato`);
  }
});

test('isPrivateAddr lascia passare gli indirizzi pubblici', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1',
    '192.167.0.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946']) {
    assert.equal(isPrivateAddr(ip), false, `${ip} dovrebbe essere pubblico`);
  }
});

test('assertPublicHost blocca localhost e IP privati letterali', async () => {
  await assert.rejects(() => assertPublicHost('localhost'));
  await assert.rejects(() => assertPublicHost('foo.localhost'));
  await assert.rejects(() => assertPublicHost('printer.local'));
  await assert.rejects(() => assertPublicHost('127.0.0.1'));
  await assert.rejects(() => assertPublicHost('169.254.169.254'));
  // URL.hostname di un IPv6 ha le quadre: è un indirizzo da classificare, non un nome da chiedere al DNS.
  await assert.rejects(() => assertPublicHost(new URL('http://[::1]/').hostname), /blocked-private-address/);
  await assert.rejects(() => assertPublicHost('[fd00::1]'), /blocked-private-address/);
});

test('safeFetch rifiuta schemi non http/https', async () => {
  await assert.rejects(() => safeFetch('file:///etc/passwd'), /blocked-scheme/);
  await assert.rejects(() => safeFetch('ftp://example.com/x'), /blocked-scheme/);
  await assert.rejects(() => safeFetch('not a url'), /bad-url/);
});

test('safeFetch in POST manda il corpo, e dopo un redirect prosegue in GET senza (#3018)', async () => {
  const viste = [];
  await conTrasporto(async (url, o) => {
    viste.push({ url, method: o.method, body: o.body });
    return viste.length === 1
      ? new Response(null, { status: 302, headers: { location: '/dopo' } })
      : new Response('ok', { status: 200 });
  }, async () => {
    const res = await safeFetch('http://93.184.216.34/prima', { method: 'POST', body: '{"a":1}' });
    assert.equal(res.status, 200);
  });
  assert.deepEqual(viste, [
    { url: 'http://93.184.216.34/prima', method: 'POST', body: '{"a":1}' },
    { url: 'http://93.184.216.34/dopo', method: 'GET', body: undefined },
  ]);
});

test('safeFetch rifiuta destinazioni private prima di connettersi', async () => {
  await assert.rejects(() => safeFetch('http://127.0.0.1:8080/'), /blocked-private-address/);
  await assert.rejects(() => safeFetch('http://169.254.169.254/latest/meta-data/'), /blocked-private-address/);
  await assert.rejects(() => safeFetch('http://localhost/'), /blocked-private-address/);
});

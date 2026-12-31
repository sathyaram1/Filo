// #1528, #3784 — la GET del processo principale passa da node:http con l'indirizzo già controllato: qui gira col Node di
// Electron, dove le unit non arrivano. Il sito pubblico è finto: il DNS lo dice pubblico, la connessione va al server locale.

import { test, expect } from './fixtures/electron.mjs';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const MODULO = fileURLToPath(new URL('../src/main/services/safe-fetch.js', import.meta.url));

test('legge una pagina compressa dopo un rimando, e un rimando verso casa si ferma in qualunque forma sia scritto', async ({ app }) => {
  const visti = [];
  const srv = http.createServer((req, res) => {
    visti.push(req.url);
    const verso = new URL(req.url, 'http://x').searchParams.get('verso');
    if (verso) { res.writeHead(302, { location: verso }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' });
    res.end(gzipSync('<title>Perché no</title>'));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    await app.evaluate((_e, m) => {
      const dns = process.mainModule.require('node:dns').promises;
      const vera = dns.lookup;
      dns.lookup = async (h, o) => (h === 'sito.example' ? [{ address: '93.184.216.34', family: 4 }] : vera.call(dns, h, o));
      const { _dip } = process.mainModule.require(m);
      const trasporto = _dip.trasporto;
      _dip.trasporto = (u, o) => trasporto(u, { ...o, lookup: (_h, opz, cb) => (opz.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) });
    }, MODULO);
    const leggi = (url) => app.evaluate(async (_e, [u, m]) => {
      const { safeFetch, leggiTesto } = process.mainModule.require(m);
      try { const r = await safeFetch(u); return { status: r.status, url: r.url, testo: (await leggiTesto(r, 10000)).testo }; } catch (e) { return { errore: e.message }; }
    }, [url, MODULO]);
    const sito = `http://sito.example:${port}`;
    expect(await leggi(`${sito}/via?verso=/pagina`)).toEqual({ status: 200, url: `${sito}/pagina`, testo: '<title>Perché no</title>' });
    for (const host of ['127.0.0.1', '[::ffff:127.0.0.1]', '[64:ff9b::7f00:1]', '[::1]']) {
      visti.length = 0;
      const r = await leggi(`${sito}/via?verso=${encodeURIComponent(`http://${host}:${port}/di-casa`)}`);
      expect(r.errore, host).toBe('blocked-private-address');
      expect(visti.filter((v) => v === '/di-casa')).toEqual([]);
    }
  } finally { srv.close(); }
});

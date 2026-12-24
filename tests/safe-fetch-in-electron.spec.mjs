// #1528, #3784 — la GET del processo principale passa da node:http con l'indirizzo già controllato: qui gira col Node di
// Electron, dove le unit non arrivano. Server locale, raggiungibile solo col permesso della rete di casa.

import { test, expect } from './fixtures/electron.mjs';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

test('legge una pagina compressa dopo un rimando, e rifiuta un indirizzo di casa in qualunque forma', async ({ app }) => {
  const visti = [];
  const srv = http.createServer((req, res) => {
    visti.push(req.url);
    if (req.url === '/via') { res.writeHead(302, { location: '/pagina' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' });
    res.end(gzipSync('<title>Perché no</title>'));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    const modulo = fileURLToPath(new URL('../src/main/services/safe-fetch.js', import.meta.url));
    const leggi = (url, opz) => app.evaluate(async (_e, [u, o, m]) => {
      const { safeFetch, leggiTesto } = process.mainModule.require(m);
      try { const r = await safeFetch(u, o); return { status: r.status, url: r.url, testo: (await leggiTesto(r, 10000)).testo }; } catch (e) { return { errore: e.message }; }
    }, [url, opz, modulo]);
    const casa = `http://127.0.0.1:${port}`;
    expect(await leggi(`${casa}/via`, { lanSeGiaDiPartenza: true })).toEqual({ status: 200, url: `${casa}/pagina`, testo: '<title>Perché no</title>' });
    visti.length = 0;
    for (const host of ['127.0.0.1', 'localhost', '[::ffff:127.0.0.1]', '[64:ff9b::7f00:1]']) {
      expect((await leggi(`http://${host}:${port}/pagina`, {})).errore, host).toMatch(/blocked/);
    }
    expect(visti).toEqual([]);
  } finally { srv.close(); }
});

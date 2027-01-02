// Giro 2 (#4309), r5: un download che riprenderebbe da dov'era non tiene ferma la rete; uno che ricomincerebbe da zero sì.
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';

const TOTALE = 50_000_000;
for (const [riprende, titolo] of [[true, 'uno che riprende da dov\'era lascia cambiare rete'], [false, 'uno che ricomincerebbe da zero la tiene']]) {
  test(`r5 un download in corso: ${titolo}`, async ({ app, openTab }) => {
    const server = createServer((q, r) => {
      if (!q.url.startsWith('/file.bin')) { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>pagina</title>'); return; }
      r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="file.bin"', 'content-length': TOTALE,
        ...(riprende ? { 'accept-ranges': 'bytes', etag: '"una-versione"', 'last-modified': 'Mon, 04 Jan 2021 10:00:00 GMT' } : {}) });
      const t = setInterval(() => r.write(Buffer.alloc(50_000)), 200);
      r.on('close', () => clearInterval(t));
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      await openTab(`${url}/`);
      await app.evaluate(({ BrowserWindow }, u) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        w._filoTabs.tabs[w._filoTabs.tabs.length - 1].view.webContents.downloadURL(u);
      }, `${url}/file.bin`);
      const stato = () => app.evaluate((_e, a) => {
        const r = [...process.mainModule.require(a.downloads)._records.values()].find((x) => /file\.bin/.test(String(x.url)));
        globalThis.__pc ||= process.mainModule.require(a.modulo).computerVero();
        return r ? { stato: r.state, pausa: !!r.paused, arrivati: r.receivedBytes > 200_000, daCapo: globalThis.__pc.scaricoDaCapo() } : null;
      }, { downloads: resolve('src', 'main', 'services', 'downloads.js'), modulo: resolve('src', 'main', 'services', 'reteMiglioreComputer.js') });
      await expect.poll(async () => (await stato())?.arrivati, { timeout: 20_000 }).toBe(true);
      expect(await stato()).toEqual({ stato: 'progressing', pausa: false, arrivati: true, daCapo: !riprende });
    } finally { server.closeAllConnections(); server.close(); }
  });
}

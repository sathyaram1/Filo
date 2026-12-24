import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

test.use({ hostInPiu: ['negozio-finto.test'] });
for (const [nome, ritardo] of [['pezzo-1.txt', 0], ['fattura.pdf.exe', 0], ['fattura.pdf.exe', 200]]) {
  test(`debug ${nome} ${ritardo}`, async ({ app, openTab, testServer }) => {
    const t0 = Date.now();
    const log = [];
    const s = createServer((req, res) => {
      log.push([Date.now() - t0, 'req', req.url]);
      if (req.url !== '/') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${req.url.slice(1)}.txt"` }); res.end('x'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<title>F</title><script>for(let i=0;i<6;i++)setTimeout(function(){location.href='/f'+i},50+50*i)</script>`);
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    await app.evaluate(({ BrowserWindow, session }, t) => {
      globalThis.__log = [];
      const l = (...a) => globalThis.__log.push([Date.now() - t, ...a]);
      globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async () => { l('domanda'); await new Promise((ok) => setTimeout(ok, 1300)); l('risposta'); return 'voluta'; });
      session.defaultSession.on('will-download', (_e, item, wc) => l('will-download', item.getFilename(), wc && !wc.isDestroyed() && wc.id, !!(wc && wc._filoInGiudizio)));
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      for (const m of ['_iniziaGiudizio', '_vistaInGiudizio', '_buttaInGiudizio', '_mostraGiudicata', '_recreateView', '_dropTab']) {
        const v = tm[m].bind(tm);
        tm[m] = (...a) => { l(m, new Error().stack.split('\n')[2].trim().slice(0, 120)); const r = v(...a); if (m === '_vistaInGiudizio') { const wc = a[0].view.webContents; l('vista', wc.id); wc.once('destroyed', () => l('morta')); } return r; };
      }
    }, t0);
    const page = await openTab(testServer.html(`<button id="b" style="width:200px;height:60px" onclick="var w=window.open('http://negozio-finto.test:${s.address().port}/');setTimeout(function(){w.close()},700)">Scarica</button>`, { pubblico: true }));
    await page.click('#b');
    const q = () => app.evaluate(({ app: a }) => {
      const fs = process.mainModule.require('node:fs'); const d = a.getPath('userData') + '/quarantena';
      try { return fs.readdirSync(d).map((f) => [f, fs.statSync(d + '/' + f).size]); } catch (_) { return []; }
    });
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); log.push([Date.now() - t0, 'quar', JSON.stringify(await q())]); }
    await page.waitForTimeout(2500);
    log.push([Date.now() - t0, 'quar', JSON.stringify(await q())]);
    console.log(nome, ritardo, JSON.stringify([...log, ...await app.evaluate(() => globalThis.__log)].sort((a, b) => a[0] - b[0]), null, 0).replace(/\],/g, '],\n'));
    s.closeAllConnections(); s.close();
  });
}

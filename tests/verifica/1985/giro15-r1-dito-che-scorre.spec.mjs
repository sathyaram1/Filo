// #1985 giro 15, r1: su uno schermo touch, scorrere col dito partendo da un link non ancora giudicato non è un clic che
// arriva, e il link non deve partire (D-284: un link non giudicato parte solo quando il clic sta arrivando comunque).

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito() {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || '') });
    const html = (body) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>${req.url}</title><body style="margin:0">${body}</body>`);
    };
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (req.url.startsWith('/indice')) {
      const links = Array.from({ length: 30 }, (_, i) => `<a id="l${i}" style="display:block;height:40px" href="/p/${i}">link ${i}</a>`).join('');
      html(`${links}<div style="height:3000px"></div>`);
      return;
    }
    html(`<h1 id="arrivato">${req.url}</h1>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    precarichi: () => richieste.filter((r) => r.prefetch).map((r) => r.url),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

test('r1 scorrere col dito partendo da un link non ancora giudicato non lo scarica', async ({ app, openTab }) => {
  const s = await sito();
  try {
    // Il modello non risponde: nessun link è giudicato, come senza rete, senza crediti o su una pagina della sanità.
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => { throw Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' }); });
    });
    const page = await openTab(`${s.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(3000);
    expect(s.precarichi()).toEqual([]);

    const cdp = await page.context().newCDPSession(page);
    const box = await page.locator('#l3').boundingBox();
    const x = box.x + 20; const y = box.y + 20;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 30 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // La pagina è scorsa e nessun link è stato aperto.
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await page.waitForTimeout(2000);
    expect(page.url()).toBe(`${s.origin}/indice`);
    expect(s.precarichi()).toEqual([]);
  } finally { await s.chiudi(); }
});

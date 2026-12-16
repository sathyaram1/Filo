// #1985 giro 11, r2: spento l'interruttore «Prepara i link prima del clic», una pagina già aperta e già giudicata
// continua a precaricare al passaggio del mouse; deve restare solo la pressione del tasto.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito() {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || '') });
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    const links = Array.from({ length: 10 }, (_, i) => `<a id="l${i}" style="display:block;height:30px" href="/p/${i}">link ${i}</a>`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><body style="margin:0">${req.url === '/indice' ? links : `<h1>${req.url}</h1>`}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    precarichi: () => richieste.filter((r) => r.prefetch).map((r) => r.url),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

test('r2 spento l\'interruttore, una pagina già aperta non precarica più al passaggio del mouse, la pressione sì', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await app.evaluate(() => {
      globalThis.__giudizi = [];
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
        globalThis.__giudizi.push(messaggi[1].content);
        return JSON.stringify({ azioni: [] });
      });
      // Solo il passaggio del mouse: i link a schermo si fermano come col portatile senza la spina.
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true;
    });
    const page = await openTab(`${s.origin}/indice`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await expect.poll(() => app.evaluate(() => globalThis.__giudizi.length), { timeout: 15_000 }).toBe(1);
    await page.waitForTimeout(500);
    expect(s.precarichi()).toEqual([]);

    await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ precarico: { visibili: false } }); });
    await page.waitForTimeout(1000);
    await page.hover('#l3');
    await page.waitForTimeout(2000);
    expect(s.precarichi()).toEqual([]);

    await page.dispatchEvent('#l4', 'pointerdown', { button: 0, pointerType: 'mouse' });
    await expect.poll(() => s.precarichi(), { timeout: 5000 }).toEqual(['/p/4']);
  } finally { await s.chiudi(); }
});

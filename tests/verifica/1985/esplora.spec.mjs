// Esplorazione del giro 15 di #1985: tornare indietro alla pagina dei link, e una pagina con Trusted Types.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito({ csp = '' } = {}) {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, prefetch: /prefetch/.test(req.headers['sec-purpose'] || '') });
    const html = (body) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(csp ? { 'Content-Security-Policy': csp } : {}) });
      res.end(`<!doctype html><meta charset="utf-8"><title>${req.url}</title><body style="margin:0">${body}</body>`);
    };
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (req.url.startsWith('/indice')) {
      const links = Array.from({ length: 30 }, (_, i) => `<a id="l${i}" style="display:block;height:18px" href="/p/${i}">link ${i}</a>`).join('');
      html(`${links}<div style="height:3000px"></div>`);
      return;
    }
    html(`<h1 id="arrivato">${req.url}</h1>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    richieste,
    precarichi: () => richieste.filter((r) => r.prefetch).map((r) => r.url),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

async function modelloFinto(app) {
  await app.evaluate(() => {
    globalThis.__giudizi = [];
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async (messaggi) => {
      globalThis.__giudizi.push(messaggi[1].content);
      return JSON.stringify({ azioni: [] });
    });
  });
}

test('tornando indietro alla pagina dei link, i link a schermo sono di nuovo pronti al clic', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await modelloFinto(app);
    const page = await openTab(`${s.origin}/indice`);
    await expect.poll(() => s.precarichi().length, { timeout: 30_000, intervals: [500] }).toBeGreaterThanOrEqual(10);
    await page.click('#l2');
    await expect(page.locator('#arrivato')).toHaveText('/p/2');
    await page.goBack();
    await page.waitForSelector('#l6');
    const persisted = await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.type);
    console.log('tipo di navigazione al ritorno:', persisted, 'precarichi prima:', s.precarichi().length);
    const prima = s.precarichi().length;
    await page.waitForTimeout(12_000);
    console.log('precarichi dopo il ritorno:', s.precarichi().slice(prima));
    await page.click('#l6');
    await expect(page.locator('#arrivato')).toHaveText('/p/6');
    const normali = s.richieste.filter((r) => r.url === '/p/6' && !r.prefetch).length;
    console.log('richieste normali di /p/6:', normali, 'tutte:', JSON.stringify(s.richieste.filter((r) => r.url === '/p/6')));
    expect(normali).toBe(0);
  } finally { await s.chiudi(); }
});

test('su una pagina con Trusted Types il passaggio del mouse precarica', async ({ app, openTab }) => {
  const s = await sito({ csp: "require-trusted-types-for 'script'" });
  try {
    await modelloFinto(app);
    await app.evaluate(() => { globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true; });
    const page = await openTab(`${s.origin}/indice`);
    await expect.poll(() => app.evaluate(() => globalThis.__giudizi.length), { timeout: 15_000 }).toBe(1);
    await page.hover('#l3');
    await expect.poll(() => s.precarichi(), { timeout: 5000 }).toEqual(['/p/3']);
  } finally { await s.chiudi(); }
});

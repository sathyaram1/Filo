// #1986 giro 3 (riallineamento), esplorazione: le novità di main sulla scheda che ha preso la pagina pronta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

const LINK = '<a id="uno" style="display:block;height:30px" href="/uno">pagina uno</a>';

async function vai({ app, openTab }, corpo, poi) {
  const buio = [];
  const server = createServer((req, res) => {
    if (/prerender/.test(req.headers['sec-purpose'] || '')) buio.push(req.url);
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>titolo ${req.url}</title><body style="margin:0">${corpo[req.url] || '<h1>altra</h1>'}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
    });
    const page = await openTab(`http://127.0.0.1:${server.address().port}/inizio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.mouse.move(20, 12);
    await expect.poll(() => buio, { timeout: 15_000 }).toEqual(['/uno']);
    await page.waitForTimeout(600);
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(() => nella(app, 'location.pathname')).toBe('/uno');
    await expect.poll(() => nella(app, 'document.documentElement.dataset.filoContentReady || ""'), { timeout: 10_000 }).toBe('1');
    await poi();
  } finally { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
}
const nella = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((x) => x.id === tm.activeId).view.webContents.executeJavaScript(c).catch(() => null);
}, codice);
const clicVero = (app, y) => app.evaluate(async ({ BrowserWindow }, yy) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 20, y: yy, button: 'left', clickCount: 1 }); await new Promise((ok) => setTimeout(ok, 40)); }
}, y);
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => { try { return new URL(t.url).pathname; } catch (_) { return t.url; } }));

test('dalla pagina presa pronta un link in un\'altra scheda si apre, e una scheda aperta dallo script al clic si giudica', async ({ app, openTab }) => {
  await vai({ app, openTab }, {
    '/inizio': LINK,
    '/uno': '<a href="/due" target="_blank" style="display:block;height:30px">due</a><button style="display:block;height:30px" onclick="window.open(\'/tre\')">tre</button>',
  }, async () => {
    await clicVero(app, 12);
    await expect.poll(() => schede(app), { timeout: 15_000 }).toContain('/due');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => /\/uno$/.test(t.url)).id);
    });
    await clicVero(app, 45);
    await expect.poll(() => schede(app), { timeout: 15_000 }).toContain('/tre');
  });
});

test('le Preferenze: la scelta sta nella pagina e si cambia anche a parole', async ({ app, openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#precaricoPagina', { state: 'attached' });
  expect(await page.locator('#precaricoPagina').inputValue()).toBe('spina');
  const r = await app.evaluate(async () => {
    const P = globalThis.SN_PREFERENCES;
    const voce = P && (P.resolve || P.risolvi || P.build);
    return { chiavi: Object.keys(P || {}), prova: typeof voce === 'function' ? voce.call(P, 'pagina già aperta sotto il mouse', 'niente attesa') : null };
  });
  console.log(JSON.stringify(r).slice(0, 1500));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ precarico: { paginaPronta: 'sempre' } }));
  await expect.poll(() => page.locator('#precaricoPagina').inputValue(), { timeout: 8000 }).toBe('sempre');
  await page.evaluate(() => { const s = document.getElementById('precaricoPagina'); s.closest('details')?.setAttribute('open', ''); s.value = 'mai'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).precarico.paginaPronta), { timeout: 8000 }).toBe('mai');
});

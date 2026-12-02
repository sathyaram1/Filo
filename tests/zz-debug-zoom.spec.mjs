// TEMPORANEO: diagnosi di #2801, da togliere.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Icone</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <p id="testo">Un paragrafo di prova.</p><div id="vuoto" style="height:200px"></div></body></html>`;

test('diagnosi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__diag = [];
    const t0 = Date.now();
    for (const win of BrowserWindow.getAllWindows()) {
      const s = win._filoTabs?.strato;
      if (!s || s.__p) continue;
      s.__p = true;
      const n = s.nascondi.bind(s);
      s.nascondi = (o) => { globalThis.__diag.push({ t: Date.now() - t0, cosa: 'nascondi', aperto: !!s.aperto, stack: new Error().stack.split('\n').slice(2, 7).join(' | ') }); return n(o); };
      const c = s.chiudiDa.bind(s);
      s.chiudiDa = (a, b) => { globalThis.__diag.push({ t: Date.now() - t0, cosa: 'chiudiDa' }); return c(a, b); };
      const m = s.mostra.bind(s);
      s.mostra = (...a) => { globalThis.__diag.push({ t: Date.now() - t0, cosa: 'mostra' }); return m(...a); };
      const p = s.posa.bind(s);
      s.posa = () => { globalThis.__diag.push({ t: Date.now() - t0, cosa: 'posa', area: JSON.stringify(s.aperto?.area) }); return p(); };
      win.on('blur', () => globalThis.__diag.push({ t: Date.now() - t0, cosa: 'blur' }));
    }
  });
  await page.evaluate(() => {
    window.__ev = [];
    const t0 = performance.now();
    addEventListener('resize', () => __ev.push(['resize', Math.round(performance.now() - t0), innerWidth]), true);
    addEventListener('scroll', (e) => __ev.push(['scroll', Math.round(performance.now() - t0), scrollY, e.target === document ? 'doc' : String(e.target?.tagName)]), true);
  });
  const zoom = () => app.evaluate(({ BrowserWindow }, u) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const t = (win._filoTabs?.tabs || []).find((x) => { try { return x.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (t) return Math.round(t.view.webContents.getZoomFactor() * 100);
    }
    return null;
  }, page.url());
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const t = (win._filoTabs?.tabs || []).find((x) => { try { return x.view?.webContents?.getURL() === u; } catch (_) { return false; } });
      if (t) t.view.webContents.setZoomFactor(2.5);
    }
  }, page.url());
  const apri = async () => {
    await page.mouse.click(30, 30, { button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await menu.locator('.sn-menu-row-overflow').click();
    await expect(menu.locator('[data-sn-verbo="zoom"]')).toBeVisible();
  };
  const segna = (cosa) => app.evaluate((_, c) => globalThis.__diag.push({ cosa: `== ${c}` }), cosa);
  await apri();
  await segna('aperto');
  await menu.locator('[data-sn-verbo="zoom"]').hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(zoom).toBeGreaterThan(250);
  await segna('zoom cambiato');
  const larghezza = () => page.evaluate(() => window.innerWidth);
  await expect.poll(async () => { const a = await larghezza(); await page.waitForTimeout(200); return a === await larghezza(); }).toBe(true);
  await segna('ferma');
  await page.keyboard.press('Escape');
  await apri();
  await segna('riaperto');
  const dopo = parseInt(await menu.locator('[data-sn-verbo="zoom"] .sn-menu-valore').textContent(), 10);
  await menu.locator('[data-sn-verbo="zoom"]').click();
  await segna('clic icona');
  const ok = await menu.locator('.sn-menu-sub .sn-menu-item').filter({ hasText: `✓ ${dopo}%` }).count().then((n) => n === 1).catch(() => false);
  await page.waitForTimeout(1500);
  const diag = await app.evaluate(() => globalThis.__diag);
  const ev = await page.evaluate(() => window.__ev);
  console.log(`ESITO ok=${ok}\n${diag.map((d) => JSON.stringify(d)).join('\n')}\nPAGINA ${JSON.stringify(ev)}`);
});

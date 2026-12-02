// TEMPORANEO: diagnosi di #2801, da togliere.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVQImWP8z8DwnwEJMDKgAQYGAH8IBAFwbpVFAAAAAElFTkSuQmCC', 'base64');
const SITO = (img) => `<!doctype html><html><head><title>Icone</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <img id="foto" src="${img}" width="160" height="90" alt="foto">
  <p><a id="scheda" href="https://esempio.it/altra"><img id="copertina" src="${img}" width="160" height="90" alt="copertina"></a></p>
  <video id="film" width="240" height="135" style="background:#222"></video>
  <div id="vuoto" style="height:200px"></div>
  </body></html>`;

test('diagnosi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO(testServer.asset(PNG, 'image/png')));
  const menu = menuDi(page);
  await page.evaluate(() => {
    window.__ev = [];
    const t0 = performance.now();
    const T = () => Math.round(performance.now() - t0);
    const nome = (n) => (n && n.nodeType === 1 ? `${n.tagName}.${String(n.className || '').slice(0, 40)}${n.dataset?.snVerbo ? `[${n.dataset.snVerbo}]` : ''}` : String(n && n.nodeName));
    window.__segna = (c) => __ev.push([T(), '==', c]);
    addEventListener('resize', () => __ev.push([T(), 'resize', innerWidth]), true);
    addEventListener('scroll', (e) => __ev.push([T(), 'scroll', scrollY, nome(e.target)]), true);
    for (const tipo of ['pointerdown', 'click']) addEventListener(tipo, (e) => __ev.push([T(), tipo, e.isTrusted, Math.round(e.clientX), Math.round(e.clientY), nome(e.composedPath()[0])]), true);
    new MutationObserver((ms) => {
      for (const m of ms) {
        for (const n of m.addedNodes) if (n.nodeType === 1 && /sn-menu|toast|popup/i.test(String(n.className))) __ev.push([T(), '+', nome(n), n.textContent.slice(0, 60)]);
        for (const n of m.removedNodes) if (n.nodeType === 1 && /sn-menu/i.test(String(n.className))) __ev.push([T(), '-', nome(n)]);
      }
    }).observe(document, { childList: true, subtree: true });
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
  const segna = (c) => page.evaluate((x) => window.__segna(x), c);
  const apri = async () => {
    await page.mouse.click(30, 30, { button: 'right' });
    await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
    await segna('griglia');
    await menu.locator('.sn-menu-row-overflow').click();
    await expect(menu.locator('[data-sn-verbo="zoom"]')).toBeVisible();
    await segna('zoom visibile');
  };
  await apri();
  await menu.locator('[data-sn-verbo="zoom"]').hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(zoom).toBeGreaterThan(250);
  await segna('zoom cambiato');
  const larghezza = () => page.evaluate(() => window.innerWidth);
  await expect.poll(async () => { const a = await larghezza(); await page.waitForTimeout(200); return a === await larghezza(); }).toBe(true);
  await segna('ferma');
  await page.keyboard.press('Escape');
  await apri();
  const dopo = parseInt(await menu.locator('[data-sn-verbo="zoom"] .sn-menu-valore').textContent(), 10);
  await expect.poll(zoom).toBe(dopo);
  await segna('prima del clic');
  await menu.locator('[data-sn-verbo="zoom"]').click();
  await segna('dopo il clic');
  const ok = await menu.locator('.sn-menu-sub .sn-menu-item').filter({ hasText: `✓ ${dopo}%` }).count().then((n) => n === 1).catch(() => false);
  await page.waitForTimeout(800);
  const ev = await page.evaluate(() => window.__ev);
  console.log(`ESITO ok=${ok}\n${ev.map((d) => JSON.stringify(d)).join('\n')}`);
});

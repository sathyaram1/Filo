// Verifica #1551.3 giro 1: il volo parte da dove l'avviso stava nell'angolo, con la sua misura.
import { test, expect } from '../../fixtures/electron.mjs';

async function homePage(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
  return page;
}

const viste = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const fuori = [];
  const giro = (v) => { for (const c of (v.children || [])) { try { fuori.push({ url: c.webContents ? c.webContents.getURL() : '', b: c.getBounds() }); } catch (_) {} giro(c); } };
  giro(w.contentView);
  return fuori;
});

test('r2 il volo parte dal riquadro dell\'avviso nell\'angolo', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const home = await homePage(app);
  await home.waitForTimeout(3_000);
  await home.evaluate(() => {
    window.__voli = [];
    const giro = () => {
      const c = document.querySelector('.dash-carta-in-volo');
      if (c) { const r = c.getBoundingClientRect(); window.__voli.push({ x: r.left, y: r.top, w: r.width, h: r.height }); }
      requestAnimationFrame(giro);
    };
    requestAnimationFrame(giro);
  });
  const testo = 'Avviso che resta nell\'angolo';
  await app.evaluate(({ BrowserWindow }, t) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('shell:toast', { text: t, opts: { durationSec: 0 } });
  }, testo);
  const vista = await avvisi();
  const angolo = vista.locator('.shell-notif.show', { hasText: testo });
  await expect(angolo).toBeVisible({ timeout: 8_000 });
  await home.waitForTimeout(800);
  const rA = await angolo.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const vv = await viste(app);
  const riga = await home.locator('#inputForm').evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await expect.poll(() => home.evaluate(() => window.__voli.length), { timeout: 15_000 }).toBeGreaterThan(3);
  const primo = await home.evaluate(() => window.__voli[0]);
  const vHome = vv.find((v) => v.url.startsWith('filo://newtab'));
  const vAvvisi = vv.find((v) => v.url.startsWith('filo://shell/avvisi'));
  const a = { x: rA.x + vAvvisi.b.x - vHome.b.x, y: rA.y + vAvvisi.b.y - vHome.b.y, w: rA.w, h: rA.h };
  const info = JSON.stringify({ primo, angolo: a, riga, vHome: vHome.b, vAvvisi: vAvvisi.b });
  console.log(info);
  expect(Math.abs(primo.x - a.x), info).toBeLessThanOrEqual(12);
  expect(Math.abs(primo.y - a.y), info).toBeLessThanOrEqual(12);
  expect(Math.abs(primo.w - a.w), info).toBeLessThanOrEqual(12);
  expect(Math.abs(primo.h - a.h), info).toBeLessThanOrEqual(12);
});

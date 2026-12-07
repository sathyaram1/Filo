// Sonda: quanto resta la pagina a schermo pieno dopo l'uscita decisa da Filo, e se un clic umano subito dopo rientra.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<html><body style="margin:0;background:#16324f;color:#fff">
<button id="vai" style="position:fixed;left:40px;top:40px;width:240px;height:90px">Guarda</button>
<script>document.getElementById('vai').addEventListener('click', () => document.documentElement.requestFullscreen().catch(() => {}));</script>
</body></html>`;

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, [src, a]) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'a', src)(t, a);
}, [fn, arg]);

function clicca(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    try { wc.focus(); } catch (_) {}
    wc.sendInputEvent({ type: 'mouseMove', x: 120, y: 80 });
    wc.sendInputEvent({ type: 'mouseDown', x: 120, y: 80, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: 120, y: 80, button: 'left', clickCount: 1 });
  });
}

test('sonda: durata dell\'uscita vista dalla pagina, e rientro con un clic dopo un tempo umano', async ({ app, openTab, testServer }) => {
  test.setTimeout(240000);
  const page = await testServer.openReady(openTab, PAGINA);
  const tempi = [];
  const esiti = [];
  for (const attesa of [0, 0, 0, 150, 150, 300, 300, 600, 600]) {
    await clicca(app);
    await expect.poll(() => tm(app, 'return tm.pageFullscreen'), { timeout: 8000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(500);
    const t0 = Date.now();
    await tm(app, 'tm.setContentFullscreen(false)');
    if (attesa) await page.waitForTimeout(attesa);
    const inPiena = await page.evaluate(() => !!document.fullscreenElement);
    await clicca(app);
    let rientrata = false;
    try {
      await expect.poll(() => tm(app, 'return tm.pageFullscreen'), { timeout: 4000 }).toBe(true);
      rientrata = true;
    } catch (_) {}
    esiti.push({ attesa, documentoAncoraPieno: inPiena, rientrata });
    if (rientrata) await tm(app, 'tm.setContentFullscreen(false)');
    await expect.poll(() => page.evaluate(() => !document.fullscreenElement), { timeout: 8000 }).toBe(true);
    tempi.push(Date.now() - t0);
    await expect.poll(() => tm(app, 'return tm.contentFullscreen'), { timeout: 8000 }).toBe(false);
    await page.waitForTimeout(800);
  }
  console.log('SONDA', JSON.stringify(esiti));
  // Misura a parte: dall'uscita di Filo a quando il documento la vede.
  const uscite = [];
  for (let i = 0; i < 5; i++) {
    await clicca(app);
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(500);
    const t0 = Date.now();
    await tm(app, 'tm.setContentFullscreen(false)');
    await expect.poll(() => page.evaluate(() => !document.fullscreenElement), { timeout: 8000, intervals: [10] }).toBe(true);
    uscite.push(Date.now() - t0);
    await page.waitForTimeout(800);
  }
  console.log('USCITE_MS', JSON.stringify(uscite));
});

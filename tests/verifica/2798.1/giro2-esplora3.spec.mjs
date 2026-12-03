// Verifica #2798.1, giro 2: esplorazione sulle pagine web (si cancella prima del verdetto).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><html><body style="margin:0">
<div style="height:6000px;background:linear-gradient(#fff,#cde)"><p>testo di prova per il tasto destro</p></div>
<script>
  window.__scorri = false;
  setInterval(() => { if (window.__scorri) window.scrollBy(0, 4); }, 16);
  window.__tocchi = 0;
  document.addEventListener('touchstart', () => { window.__tocchi++; }, true);
</script></body></html>`;

for (const strato of [false, true]) {
  test.describe(`strato ${strato}`, () => {
    test.use({ stratoDelMenu: strato });

    test('la pagina scorre da sola: il menu resta; rotella dell\'utente lo chiude', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, PAGINA);
      await page.evaluate(() => { window.__scorri = true; });
      await page.mouse.click(300, 200, { button: 'right' });
      const menu = menuDi(page);
      await expect(menu.principale).toBeVisible();
      const y0 = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(800);
      const y1 = await page.evaluate(() => window.scrollY);
      const resta = await menu.principale.isVisible();
      await page.evaluate(() => { window.__scorri = false; });
      await page.mouse.move(60, 400);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(800);
      const dopoRotella = await menu.principale.isVisible();
      console.log('WEB', strato, JSON.stringify({ y0, y1, resta, dopoRotella }));
    });

    test('dito sulla pagina: il menu si chiude', async ({ app, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, PAGINA);
      await page.mouse.click(300, 200, { button: 'right' });
      const menu = menuDi(page);
      await expect(menu.principale).toBeVisible();
      await page.waitForTimeout(500);
      const y0 = await page.evaluate(() => window.scrollY);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.synthesizeScrollGesture', { x: 60, y: 300, yDistance: -200, gestureSourceType: 'touch', speed: 600 });
      await page.waitForTimeout(800);
      const y1 = await page.evaluate(() => window.scrollY);
      console.log('WEBDITO', strato, JSON.stringify({ y0, y1, vis: await menu.principale.isVisible(), tocchi: await page.evaluate(() => window.__tocchi) }));
    });
  });
}

// #1715.1 giro 1, rilievo 1: a finestra normale, su una pagina che si riscrive da capo e ferma l'Esc, il menu di Filo
// aperto deve chiudersi col primo Esc, come su main e come sui siti che non si riscrivono.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const menuVisibili = (scheda) => menuDi(scheda).locator('.sn-menu:visible').count();

const riscrittaCheFerma = () => `<!doctype html><html><body><p>prima</p><script>
  setTimeout(function () {
    document.open();
    document.write(${JSON.stringify('<!doctype html><html><head><script>window.__esc=0;window.addEventListener("keydown",function(e){if(e.key==="Escape"){window.__esc+=1;e.preventDefault();e.stopImmediatePropagation();}},true);<\/script></head><body style="margin:0;height:1200px;font:16px sans-serif"><p id="t" style="margin:60px">parola dentro una frase</p></body></html>').replace(/<\//g, '<\\/')});
    document.close();
  }, 300);
</script></body></html>`;

test('r1 pagina che si riscrive e ferma l\'Esc, a finestra normale: il primo Esc chiude il menu di Filo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, riscrittaCheFerma());
  await expect(page.locator('#t')).toHaveText('parola dentro una frase', { timeout: 8000 });
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await pausa(400);
  await page.locator('#t').click({ button: 'right' });
  await expect.poll(() => menuVisibili(page), { timeout: 8000 }).toBeGreaterThan(0);
  await pausa(300);
  expect(await app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.contentFullscreen), 'a finestra normale').toBe(false);
  await premi(app, 'scheda', 'Escape');
  await expect.poll(() => menuVisibili(page), { timeout: 3000, message: 'il menu di Filo si chiude col primo Esc anche sul sito che se lo tiene' }).toBe(0);
});

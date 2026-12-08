// Esplorazione: menu in un riquadro incorporato, fuoco rimasto sulla pagina, pagina qualunque, finestra normale.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuAperto } from '../../helpers/menuContestuale.mjs';

test('H5 pagina qualunque, menu nel riquadro, fuoco sulla pagina, finestra normale: il primo Esc lo chiude', async ({ openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><body style="margin:0;font:16px sans-serif"><p id="r" style="margin:30px">parola dentro il riquadro</p></body>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;height:1200px"><button id="b">pulsante</button><iframe id="f" src="${dentro}" style="display:block;width:600px;height:260px;border:0"></iframe></body>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  const riquadro = page.frames().find((f) => f !== page.mainFrame());
  await riquadro.waitForSelector('#r');
  await riquadro.locator('#r').click({ button: 'right' });
  await expect.poll(() => menuAperto(riquadro), { timeout: 8000 }).toBe(true);
  await page.evaluate(() => document.getElementById('b').focus());
  await new Promise((r) => setTimeout(r, 300));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 1200));
  expect(await menuAperto(riquadro)).toBe(false);
});

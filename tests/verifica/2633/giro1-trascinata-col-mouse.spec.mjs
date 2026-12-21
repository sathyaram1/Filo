// Verifica #2633, giro 1: la selezione fatta col mouse, come la fa l'utente, su un indirizzo con <br> e su una
// riga di tabella, arriva a «Cerca» del tasto destro con lo spazio dove la pagina va a capo.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:40px;font:20px sans-serif">
<p id="ind">Via Roma 12<br>20121 Milano</p>
<table id="tab" style="margin-top:40px"><tr><td id="c1">Lunedì</td><td id="c2">chiuso</td></tr></table>
</body>`;

async function trascina(page, daId, aId) {
  const da = await page.locator(`#${daId}`).boundingBox();
  const a = await page.locator(`#${aId}`).boundingBox();
  await page.mouse.move(da.x + 1, da.y + 4);
  await page.mouse.down();
  await page.mouse.move((da.x + a.x + a.width) / 2, a.y + a.height - 4, { steps: 5 });
  await page.mouse.move(a.x + a.width - 1, a.y + a.height - 4, { steps: 5 });
  await page.mouse.up();
}

for (const [daId, aId, atteso] of [['ind', 'ind', 'Via Roma 12 20121 Milano'], ['c1', 'c2', 'Lunedì chiuso']]) {
  test(`selezione trascinata col mouse su «${atteso}»: Cerca del tasto destro la cerca con gli spazi`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await testServer.openReady(openTab, PAGINA);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await app.evaluate(async ({ webContents }, url) => {
      const ses = webContents.getAllWebContents().find((w) => w.getURL() === url).session;
      ses.protocol.handle('https', async (req) => (/(^|\.)google\.com$/.test(new URL(req.url).hostname)
        ? new Response('<!doctype html><title>risultati</title><p>risultati</p>', { headers: { 'content-type': 'text/html' } })
        : new Response('', { status: 404 })));
    }, page.url());
    const cercato = () => app.evaluate(({ webContents }) => {
      const w = webContents.getAllWebContents().find((x) => /google\.com\/search/.test(x.getURL()));
      return w ? new URL(w.getURL()).searchParams.get('q') : null;
    });

    await trascina(page, daId, aId);
    const sel = await page.evaluate(() => getSelection().toString());
    expect(sel.replace(/\s+/g, ' ').trim()).toBe(atteso);
    await page.locator(`#${daId}`).click({ button: 'right', position: { x: 10, y: 8 } });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8_000 });
    await menu.voce('Cerca').first().click();
    await expect.poll(cercato, { timeout: 15_000 }).toBe(atteso);
  });
}

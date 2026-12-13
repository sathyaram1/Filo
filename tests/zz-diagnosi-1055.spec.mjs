// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

for (const scelta of ['esc', 'voce']) {
  test(`sito: trascino dopo ${scelta}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0">
      <p id="t" style="position:absolute;left:300px;top:20px">testo da copiare</p>
      <div id="a" draggable="true" style="position:absolute;left:20px;top:100px;width:80px;height:60px;background:#c84">A</div>
      <div id="b" style="position:absolute;left:400px;top:100px;width:120px;height:80px;background:#48c">B</div>
      <script>window.cadute=0;const b=document.getElementById('b');b.addEventListener('dragover',e=>e.preventDefault());b.addEventListener('drop',e=>{e.preventDefault();window.cadute++;});</script></body>`);
    await page.locator('#t').selectText();
    await page.locator('#t').click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible();
    if (scelta === 'esc') await page.keyboard.press('Escape');
    else await menu.scegli('Copia');
    await expect(menu.pannelli).toHaveCount(0);
    await page.locator('#a').dragTo(page.locator('#b'));
    await page.waitForTimeout(300);
    console.log('CADUTE', scelta, await page.evaluate(() => window.cadute));
  });
}

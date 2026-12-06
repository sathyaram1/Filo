// Verifica #1707, giro 1: con un'immagine negli appunti, Incolla in un'area di scrittura ricca dentro un blocco
// sigillato deve incollarla come fa fuori dal blocco.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CE = '<div id="ce" contenteditable="true" style="font:16px sans-serif;padding:8px;width:360px;height:60px;border:1px solid #999">Ciao,</div>';
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Blocco sigillato</title></head>
<body style="margin:0;padding:20px">
  ${CE.replace('id="ce"', 'id="ce-fuori"')}
  <div id="host" style="margin-top:24px"></div>
  <script>
    const r = document.getElementById('host').attachShadow({ mode: 'closed' });
    r.innerHTML = ${JSON.stringify(CE)};
    window.__dentro = () => r.getElementById('ce').innerHTML;
    window.__rect = () => { const b = r.getElementById('ce').getBoundingClientRect(); return { x: b.left + 300, y: b.top + 14 }; };
  </script>
</body></html>`;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test('r3 un\'immagine negli appunti si incolla nell\'area ricca del blocco sigillato come fuori', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const menu = menuDi(page);
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, u) => {
    const png = nativeImage.createFromDataURL(u).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  }, PNG);

  await page.locator('#ce-fuori').click();
  await page.locator('#ce-fuori').click({ button: 'right' });
  await menu.incolla.click();
  await expect(page.locator('#ce-fuori img')).toHaveCount(1, { timeout: 5000 });

  const p = await page.evaluate(() => window.__rect());
  await page.mouse.click(p.x, p.y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menu.incolla).toBeVisible();
  await menu.incolla.click();
  await expect.poll(() => page.evaluate(() => window.__dentro()), { timeout: 5000 }).toContain('<img');
});

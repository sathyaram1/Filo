// #1707.1 giro 1 — un'immagine negli appunti, tasto destro diretto sull'area ricca del blocco sigillato (senza clic prima).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CAMPO = '<div id="ce" contenteditable="true" style="font:16px sans-serif;padding:8px;width:360px;height:60px;border:1px solid #999">Ciao,</div>';
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Blocco sigillato</title></head>
<body style="margin:0;padding:20px">
  <div id="host"></div>
  <script>
    const r = document.getElementById('host').attachShadow({ mode: 'closed' });
    r.innerHTML = ${JSON.stringify(CAMPO)};
    window.__html = () => r.getElementById('ce').innerHTML;
    window.__rect = () => { const b = r.getElementById('ce').getBoundingClientRect(); return { x: b.left + 300, y: b.top + 14 }; };
  </script>
</body></html>`;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test('immagine incollata col tasto destro diretto sul campo ricco sigillato', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, u) => {
    const png = nativeImage.createFromDataURL(u).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  }, PNG);
  const p = await page.evaluate(() => window.__rect());
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menuDi(page).incolla).toBeVisible();
  await menuDi(page).incolla.click();
  await expect.poll(() => page.evaluate(() => window.__html()), { timeout: 5000 }).toContain('<img');
});

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

const STILE = 'font:16px monospace;padding:8px;width:420px;height:60px;border:1px solid #999';
const PAG = `<!doctype html><html lang="it"><head><meta charset="utf-8"></head><body style="margin:0;padding:20px">
<div id="fuori" contenteditable="true" lang="it" style="${STILE}">Ciao qwertzuiop mondo</div>
<div id="host" style="margin-top:30px"></div>
<div id="esterno" contenteditable="true" lang="it" style="${STILE};height:120px;margin-top:30px">prima <span id="host2"></span> dopo</div>
<script>
const r = document.getElementById('host').attachShadow({mode:'closed'});
r.innerHTML = '<div id="ce" contenteditable="true" lang="it" style="${STILE}">Ciao qwertzuiop mondo</div><textarea id="ta" lang="it" style="${STILE}">Ciao qwertzuiop mondo</textarea>';
const r2 = document.getElementById('host2').attachShadow({mode:'closed'});
r2.innerHTML = '<textarea id="t2" lang="it" style="${STILE};height:30px">Ciao qwertzuiop mondo</textarea>';
window.__t = () => ({ fuori: document.getElementById('fuori').textContent, ce: r.getElementById('ce').textContent, ta: r.getElementById('ta').value, t2: r2.getElementById('t2').value, est: document.getElementById('esterno').textContent });
window.__r = (id) => { const e = r.getElementById(id) || r2.getElementById(id) || document.getElementById(id); const b = e.getBoundingClientRect(); return { x: b.left + 9 + 9.6*9, y: b.top + 18 }; };
</script></body></html>`;

test('esplora', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const page = await testServer.openReady(openTab, PAG);
  for (const id of ['fuori', 'ce', 'ta', 't2']) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('INC'));
    const p = await page.evaluate((x) => window.__r(x), id);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(2500);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const m = menuDi(page);
    await expect(m.principale).toBeVisible();
    await page.waitForTimeout(500);
    console.log(id, 'correzioni', await m.locator('.sn-menu-correction').allTextContents(), 'incolla', await m.incolla.count());
    const via = await nelMondoDiFilo(app, page, () => JSON.stringify({ sup: !!globalThis.SN_SPELLCHECK.findSupportedEditable(document.activeElement), a: document.activeElement.id }));
    console.log(via);
    if (await m.incolla.count()) { await m.incolla.click(); await page.waitForTimeout(700); }
    else await page.keyboard.press('Escape');
    console.log(JSON.stringify(await page.evaluate(() => window.__t())));
  }
});

// #2557 giro 2 — esplorazione (si cancella).
import { test } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
<p><a id="link" href="https://esempio.test/articolo">leggi di piu</a></p>
<p id="par">Prima <a href="https://esempio.test/a(b)">uno</a> e <a href="https://esempio.test/due">due</a> fine.</p>
<textarea id="ta" style="width:300px">vecchio</textarea>
<input id="corto" maxlength="10" value="ab"><input id="ro" readonly value="fisso"><input id="num" type="number"><input id="ric" type="search">
<div id="ce" contenteditable="true" style="border:1px solid;min-height:30px">ciao mondo</div>
<iframe id="fr" srcdoc="<input id='dentro' style='width:200px'>" style="width:300px;height:60px"></iframe></body></html>`;

async function incolla(page, sel, radice = page) {
  await radice.locator(sel).click({ button: 'right' });
  await menuDi(page).incolla.click({ timeout: 4000 });
  await page.waitForTimeout(700);
}
const prova = async (nome, f) => { try { console.log(nome, JSON.stringify(await f())); } catch (e) { console.log(nome, 'ERR', String(e.message).split('\n')[0]); } };

test('campi strani', async ({ openTab, testServer }) => {
  test.setTimeout(180_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#link').click({ button: 'right' });
  await menuDi(page).scegli('Condividi');
  await page.waitForTimeout(800);
  await prova('ta+undo', async () => {
    await page.locator('#ta').click(); await page.keyboard.press('Control+A');
    await incolla(page, '#ta');
    const a = await page.locator('#ta').inputValue(); await page.keyboard.press('Control+Z'); return [a, await page.locator('#ta').inputValue()];
  });
  await prova('ce+undo', async () => {
    await incolla(page, '#ce'); const a = await page.locator('#ce').innerHTML(); await page.keyboard.press('Control+Z'); return [a, await page.locator('#ce').innerHTML()];
  });
  await prova('corto', async () => { await incolla(page, '#corto'); return page.locator('#corto').inputValue(); });
  await prova('num', async () => { await incolla(page, '#num'); return page.locator('#num').inputValue(); });
  await page.keyboard.press('Escape');
  await prova('iframe', async () => { const f = page.frameLocator('#fr'); await incolla(page, '#dentro', f); return f.locator('#dentro').inputValue(); });
  await page.keyboard.press('Escape');
  await prova('ro', async () => {
    await page.locator('#ro').click({ button: 'right' }); await page.waitForTimeout(600);
    const c = await menuDi(page).incolla.count(); await page.keyboard.press('Escape'); return [c, await page.locator('#ro').inputValue()];
  });
  await prova('selezione due link → search', async () => {
    await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('par')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await page.keyboard.press('Control+C'); await page.waitForTimeout(500);
    await incolla(page, '#ric'); return page.locator('#ric').inputValue();
  });
});

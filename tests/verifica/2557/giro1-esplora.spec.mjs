import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia, cliccaNellaCronologia } from '../../helpers/cronologiaAppunti.mjs';

const PAGINA = `<!doctype html><html><head><title>Prova</title></head><body style="margin:0;padding:24px;font:16px sans-serif">
  <div id="ricco" contenteditable="true" style="border:1px solid;min-height:60px"></div>
  <p><input id="indirizzo" type="url" style="width:420px"></p>
  <p><textarea id="semplice" style="width:420px"></textarea></p>
  <video id="v" src="https://video.test/a.mp4" controls width="320" height="180"></video>
  <p id="t">una frase</p></body></html>`;

const metti = (app, testo, html) => app.evaluate(({ clipboard, ClipboardItem }, d) => clipboard.write([new ClipboardItem({
  'text/plain': new Blob([d.testo], { type: 'text/plain' }), 'text/html': new Blob([d.html], { type: 'text/html' }),
})]), { testo, html });
const incolla = async (page, sel) => { await page.locator(sel).click({ button: 'right' }); await menuDi(page).incolla.click(); };
async function ctrlV(app, page, sel) {
  await page.locator(sel).click();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).paste(), page.url());
}

test('gdocs', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await metti(app, 'Testo normale con grassetto', '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Testo normale con </span><span style="font-weight:700">grassetto</span></p></b>');
  await ctrlV(app, page, '#ricco');
  console.log('CTRLV', await page.locator('#ricco').innerHTML());
  await page.locator('#ricco').evaluate((e) => { e.innerHTML = ''; });
  await incolla(page, '#ricco');
  await page.waitForTimeout(800);
  console.log('MENU', await page.locator('#ricco').innerHTML());
});

test('codice', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await metti(app, 'function x() {\n    return 1;\n}', '<meta charset="utf-8"><div style="white-space: pre;"><div><span>function x() {</span></div><div><span>    return 1;</span></div><div><span>}</span></div></div>');
  await ctrlV(app, page, '#ricco');
  console.log('CTRLV', JSON.stringify(await page.locator('#ricco').evaluate((e) => e.innerText)));
  await page.locator('#ricco').evaluate((e) => { e.innerHTML = ''; });
  await incolla(page, '#ricco');
  await page.waitForTimeout(800);
  console.log('MENU', JSON.stringify(await page.locator('#ricco').evaluate((e) => e.innerText)));
});

test('video', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#v').click({ button: 'right' });
  const s = await menuDi(page).superficie.locator('[data-sn-verbo]').evaluateAll((els) => els.map((e) => `${e.dataset.snVerbo}:${e.getAttribute('aria-label')}`));
  console.log('VIDEO', JSON.stringify(s));
  await menuDi(page).scegli('Condividi');
  await page.waitForTimeout(800);
  console.log('APPUNTI', await app.evaluate(({ clipboard }) => clipboard.readText()));
  await incolla(page, '#ricco');
  await page.waitForTimeout(500);
  console.log('RICCO', await page.locator('#ricco').innerHTML());
});

test('peso della cronologia sul menu', async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  const page = await testServer.openReady(openTab, PAGINA);
  const misura = async (nome) => {
    const tempi = [];
    for (let i = 0; i < 4; i++) {
      const t0 = Date.now();
      await page.locator('#semplice').click({ button: 'right' });
      await expect(menuDi(page).incolla).toBeVisible({ timeout: 30000 });
      tempi.push(Date.now() - t0);
      await page.keyboard.press('Escape');
      await page.mouse.click(5, 5);
      await page.waitForTimeout(500);
    }
    console.log('MENU', nome, tempi.join(' '));
  };
  await misura('vuota');
  for (const [n, kb] of [[10, 1500], [30, 1900]]) {
    const r = await app.evaluate(async (_e, { n, kb }) => {
      const base = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAfElEQVR4';
      await globalThis.__filoAppunti.importa(Array.from({ length: n }, (_, i) => ({ type: 'image', dataUrl: 'data:image/png;base64,' + base + String(i).padStart(8, 'A') + 'QUJD'.repeat(kb * 256), description: 'foto ' + i, ts: Date.now() })));
      const t = performance.now(); await globalThis.__filoAppunti.scritto(); const ms = performance.now() - t;
      return { voci: (await globalThis.__filoAppunti.leggi()).length, ms };
    }, { n, kb });
    console.log(n, kb, JSON.stringify(r));
    await misura(`${n}x${kb}KB`);
  }
  // Testo corto: quanto blocca il main una copia, con la cronologia piena
  const b = await app.evaluate(async () => {
    let max = 0; let last = performance.now();
    const t = setInterval(() => { const n = performance.now(); max = Math.max(max, n - last); last = n; }, 5);
    await globalThis.__filoAppunti.aggiungi({ type: 'text', text: 'ciao' });
    await globalThis.__filoAppunti.scritto();
    await new Promise((r) => setTimeout(r, 100));
    clearInterval(t); return max;
  });
  console.log('BLOCCO MAIN per copia', b);
});

test('incognito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }) => clipboard.writeText('qualcosa'));
  await page.waitForTimeout(1500);
  const s = await apriCronologia(app, page, '#semplice');
  console.log(JSON.stringify(s));
  await cliccaNellaCronologia(page, s.voci[0].incolla);
  await expect(page.locator('#semplice')).toHaveValue('qualcosa');
});

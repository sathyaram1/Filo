import { test, expect } from './fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><body style="height:3000px"><div id="x">x</div>
<script>window.__w=[];addEventListener('wheel',e=>{__w.push([e.deltaY,e.wheelDeltaY,e.deltaMode,e.ctrlKey])},{passive:false});</script></body></html>`;

test('sonda', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ webContents }) => {
    globalThis.__sonda = [];
    for (const wc of webContents.getAllWebContents()) {
      let u = ''; try { u = wc.getURL(); } catch (_) {}
      if (!u.includes('127.0.0.1')) continue;
      wc.on('before-mouse-event', (_e, m) => { if (m.type !== 'mouseMove') globalThis.__sonda.push(JSON.stringify(m)); });
      wc.on('zoom-changed', (_e, d) => globalThis.__sonda.push('zoom-changed ' + d));
    }
  });
  await page.mouse.move(200, 200);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.press('Escape');
  await page.mouse.wheel(0, 100);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await page.waitForTimeout(800);
  console.log(await app.evaluate(() => globalThis.__sonda));
  console.log(JSON.stringify(await page.evaluate(() => window.__w)));
});

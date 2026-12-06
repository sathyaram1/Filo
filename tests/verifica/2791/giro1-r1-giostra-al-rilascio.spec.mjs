// Sonda della verifica #2791: la giostra che non si ferma al clic, e i clic di fila in un'app di una pagina sola.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

async function spia(app, host) {
  await app.evaluate(({ BrowserWindow }, h) => {
    globalThis.__spia = [];
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        const wc = t.view && t.view.webContents;
        if (!wc || !String(wc.getURL()).includes(h)) continue;
        wc.on('input-event', (_e, i) => { if (!/Move|Enter|Leave|Raw/.test(i.type)) globalThis.__spia.push([Date.now(), i.type]); });
        wc.on('did-navigate-in-page', (_e, u) => globalThis.__spia.push([Date.now(), 'nav ' + new URL(u).pathname]));
      }
    }
  }, host);
}

test('clic di fila in un\'app di una pagina sola: ogni clic lascia la sua pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>App</title>'
    + '<a id="vai" href="/x" style="display:block;padding:20px">vai</a><script>'
    + 'let k=0;document.getElementById("vai").onclick=()=>{k++;history.pushState(null,"","/pagina/"+k);document.title="Pagina "+k;return false};'
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  await spia(app, new URL(url).host);
  await page.waitForTimeout(6_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  const N = 60;
  for (let k = 1; k <= N; k++) {
    await page.locator('#vai').click();
    await page.waitForTimeout(800);
  }
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const tipi = await app.evaluate(() => globalThis.__spia.map(([t, x]) => x));
  const conti = tipi.reduce((m, x) => ((m[x.startsWith('nav') ? 'nav' : x] = (m[x.startsWith('nav') ? 'nav' : x] || 0) + 1), m), {});
  console.log('input visti', JSON.stringify(conti));
  const dopo = visite().map((e) => new URL(e.url).pathname).slice(prima);
  expect(dopo).toEqual(Array.from({ length: N }, (_, j) => `/pagina/${j + 1}`));
});

test('giostra ogni 40 ms che continua: ogni clic vero lascia proprio la pagina scelta', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>Giostra</title><p>giostra</p>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'document.getElementById("scegli").onclick=()=>{k++;history.pushState(null,"","/scelta/"+k);document.title="Scelta "+k;return false};'
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  await spia(app, new URL(url).host);
  await page.waitForTimeout(6_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  const N = 60;
  for (let k = 1; k <= N; k++) {
    await page.locator('#scegli').click();
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const dopo = visite().map((e) => new URL(e.url).pathname).slice(prima);
  const spia2 = await app.evaluate(() => globalThis.__spia);
  // Attorno a ogni scelta persa: gli input e le navigazioni negli ultimi 60 ms.
  const perse = Array.from({ length: N }, (_, j) => `/scelta/${j + 1}`).filter((p) => !dopo.includes(p));
  for (const p of perse) {
    const i = spia2.findIndex(([, x]) => x === 'nav ' + p);
    const t = i >= 0 ? spia2[i][0] : 0;
    console.log('persa', p, JSON.stringify(spia2.slice(Math.max(0, i - 6), i + 2).map(([tt, x]) => [tt - t, x])));
  }
  expect(dopo).toEqual(Array.from({ length: N }, (_, j) => `/scelta/${j + 1}`));
});

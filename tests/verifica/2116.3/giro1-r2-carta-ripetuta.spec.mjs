// #2116.3 giro 1, rilievo 2: il numero di carta scritto nella pagina e ripetuto dentro un riquadro di un altro sito si
// legge nello screenshot; ripetuto nella pagina stessa è coperto.
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, GRIGIO, ROSA_CSS, STILE } from './aiuto.mjs';

test('r2 il numero della carta scritto nella pagina è coperto anche dove lo ripete un riquadro di un altro sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const anteprima = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}">
    <b id="p" style="display:inline-block;font:20px monospace">Anteprima</b>
    <script>addEventListener('message', (e) => { if (typeof e.data === 'string' && /^[\\d ]+$/.test(e.data)) p.textContent = e.data; })</script></body>`, { pubblico: true });
  const page = await apri(app, openTab, testServer, `<p><label for="c">Numero della carta</label>
    <input id="c" autocomplete="cc-number" oninput="document.getElementById('f').contentWindow.postMessage(this.value, '*')"></p>
    <iframe id="f" src="${anteprima}" style="${STILE}"></iframe>`);
  await page.fill('#c', '4111 1111 1111 1111');
  const p = page.frameLocator('#f').locator('#p');
  await expect(p).toHaveText('4111 1111 1111 1111');
  const { url } = await manda(app, page);
  expect(url, 'lo screenshot deve partire').toBeTruthy();
  expect(await quota(app, page, url, await p.boundingBox(), GRIGIO), 'il numero della carta si legge nel riquadro').toBeGreaterThan(0.95);
});

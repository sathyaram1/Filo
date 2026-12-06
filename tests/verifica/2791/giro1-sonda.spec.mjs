// Sonda della verifica #2791: la giostra che non si ferma al clic, e il menu che naviga alla pressione.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

test('giostra che continua: ogni clic vero lascia proprio la pagina scelta', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>Giostra</title><p>giostra</p>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},4);'
    + 'document.getElementById("scegli").onclick=()=>{k++;history.pushState(null,"","/scelta/"+k);document.title="Scelta "+k;return false};'
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  await page.waitForTimeout(6_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  const N = 15;
  for (let k = 1; k <= N; k++) {
    await page.locator('#scegli').click();
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const dopo = visite().map((e) => new URL(e.url).pathname).slice(prima);
  expect(dopo).toEqual(Array.from({ length: N }, (_, j) => `/scelta/${j + 1}`));
});

test('un menu che porta alla pagina alla pressione: due scelte di fila sono due visite', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>Menu</title>'
    + '<a id="a" style="display:block;padding:20px">uno</a><a id="b" style="display:block;padding:20px">due</a><script>'
    + 'document.getElementById("a").onmousedown=()=>{history.pushState(null,"","/uno");document.title="Uno"};'
    + 'document.getElementById("b").onmousedown=()=>{history.pushState(null,"","/due");document.title="Due"};'
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  await page.waitForTimeout(6_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  await page.locator('#a').click();
  await page.waitForTimeout(1_500);
  await page.locator('#b').click();
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(visite().map((e) => new URL(e.url).pathname).slice(prima)).toEqual(['/uno', '/due']);
});

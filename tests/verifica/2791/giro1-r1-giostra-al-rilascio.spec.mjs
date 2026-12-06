// Verifica #2791, giro 1: un cambio che la pagina fa fra il rilascio del tasto e il clic non prende il posto della pagina scelta.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

// Il giro della giostra che cade fra il rilascio e il clic lo fa la pagina al `mouseup`, a un istante noto: per caso
// succede a circa un clic su trenta con una giostra ogni 40 ms, sia sul ramo sia su main.
test('r1 il giro della giostra che cade fra rilascio e clic non cancella dal filo la pagina scelta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>Giostra</title><p>giostra</p>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0;window.giro=setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'const a=document.getElementById("scegli");'
    + 'a.onmousedown=()=>clearInterval(window.giro);'
    + 'a.onmouseup=()=>{history.pushState(null,"","/giro/rilascio");document.title="Rilascio"};'
    + 'a.onclick=()=>{history.pushState(null,"","/scelta");document.title="Scelta";return false};'
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  await page.waitForTimeout(3_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  await page.locator('#scegli').click();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/scelta');
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(visite().map((e) => new URL(e.url).pathname).slice(prima)).toEqual(['/scelta']);
});

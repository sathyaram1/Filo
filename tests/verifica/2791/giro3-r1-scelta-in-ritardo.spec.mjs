// Verifica #2791, giro 3: su una pagina che cambia indirizzo da sola, la pagina scelta con un clic resta sul filo
// anche quando l'app la apre un attimo dopo il clic (aspetta i dati), non solo quando la apre nel clic stesso.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

test('r1 una pagina che continua a cambiare indirizzo: la pagina scelta aperta 120 ms dopo il clic resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>Giostra</title>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'document.getElementById("scegli").onclick=()=>{'
    + 'setTimeout(()=>{k++;history.pushState(null,"","/scelta-"+k);document.title="Scelta "+k},120);return false};'
    + '</script>');
  const origine = new URL(url).origin;
  const scelte = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine))
    .map((e) => new URL(e.url).pathname).filter((p) => p.startsWith('/scelta-'));
  const page = await openTab(url);
  await page.waitForTimeout(1_500);
  for (let n = 0; n < 8; n++) {
    await page.locator('#scegli').click();
    await page.waitForTimeout(1_000);
  }
  await page.waitForTimeout(1_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(scelte()).toEqual(Array.from({ length: 8 }, (_, n) => `/scelta-${n + 1}`));
});

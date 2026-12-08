// Verifica #2791, giro 3: su una pagina qualunque, che non gira da sola, un clic che cambia indirizzo due volte di
// fila (un'app che completa l'indirizzo appena aperto) resta una pagina visitata sola, come prima del lavoro.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

test('r2 senza giostra: un clic che cambia indirizzo due volte di fila lascia una pagina visitata sola, col suo titolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = testServer.html('<!doctype html><title>App</title>'
    + '<a id="vai" href="/prodotto" style="display:block;padding:20px">vai</a><script>'
    + 'document.getElementById("vai").onclick=()=>{history.pushState(null,"","/prodotto");'
    + 'history.pushState(null,"","/prodotto/dettagli");document.title="Prodotto";return false};</script>');
  const origine = new URL(url).origin;
  const page = await openTab(url);
  await page.waitForTimeout(1_000);
  await page.locator('#vai').click();
  await page.waitForTimeout(5_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const viste = eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine))
    .map((e) => ({ pagina: new URL(e.url).pathname, titolo: e.titolo || '' }))
    .filter((v) => v.pagina.startsWith('/prodotto'));
  expect(viste).toEqual([{ pagina: '/prodotto/dettagli', titolo: 'Prodotto' }]);
});

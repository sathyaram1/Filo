// Verifica #2791, giro 3: sonde sul credito del gesto quando la pagina scelta arriva dopo il primo giro.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

// `ritardo`: la pagina scelta cambia indirizzo dopo questi ms dal clic (un'app che aspetta i dati prima di cambiare
// indirizzo); `lavoro`: ms di calcolo sincrono nel clic prima del cambio.
function giostra(testServer, { ritardo = 0, lavoro = 0 }) {
  const scegli = 'k++;history.pushState(null,"","/scelta-"+k);document.title="Scelta "+k';
  const corpo = lavoro ? `const t=performance.now();while(performance.now()-t<${lavoro}){};${scegli}`
    : ritardo ? `setTimeout(()=>{${scegli}},${ritardo})` : scegli;
  return testServer.html('<!doctype html><title>Giostra</title>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + `document.getElementById("scegli").onclick=()=>{${corpo};return false};`
    + '</script>');
}

async function prova(app, openTab, testServer, opzioni, volte = 8) {
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = giostra(testServer, opzioni);
  const origine = new URL(url).origin;
  const scelte = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine))
    .map((e) => new URL(e.url).pathname).filter((p) => p.startsWith('/scelta-'));
  const page = await openTab(url);
  await page.waitForTimeout(1_500);
  for (let n = 0; n < volte; n++) {
    await page.locator('#scegli').click();
    await page.waitForTimeout(1_000);
  }
  await page.waitForTimeout(1_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  return { attese: Array.from({ length: volte }, (_, n) => `/scelta-${n + 1}`), viste: scelte() };
}

test('sonda la pagina scelta che cambia indirizzo 120 ms dopo il clic resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { attese, viste } = await prova(app, openTab, testServer, { ritardo: 120 });
  expect(viste).toEqual(attese);
});

test('sonda la pagina scelta dopo 80 ms di calcolo nel clic resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { attese, viste } = await prova(app, openTab, testServer, { lavoro: 80 });
  expect(viste).toEqual(attese);
});

test('sonda senza giostra: un clic che cambia indirizzo due volte di fila lascia una visita', async ({ app, openTab, testServer }) => {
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
    .map((e) => `${new URL(e.url).pathname} «${e.titolo || ''}»`);
  console.log('VISTE', JSON.stringify(viste));
  expect(viste.filter((v) => v.startsWith('/prodotto'))).toHaveLength(1);
});

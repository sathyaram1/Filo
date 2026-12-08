// Verifica #2791, giro 2: la pagina scelta con un clic resta sul filo anche quando la pagina continua a cambiare
// indirizzo da sola, e la giostra che si ferma al clic non la cancella più (la prova instabile, ripetuta).

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const eventi = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '')
  .split('\n').filter(Boolean).map((r) => JSON.parse(r));

// `ferma`: la giostra si ferma al clic e riparte da sola dopo un secondo (la prova di #1525); senza, non si ferma mai.
function giostra(testServer, { ferma }) {
  return testServer.html('<!doctype html><title>Giostra</title><p>giostra</p>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;const gira=()=>setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'window.giro=gira();const a=document.getElementById("scegli");'
    + `a.onclick=()=>{${ferma ? 'clearInterval(window.giro);setTimeout(()=>{window.giro=gira()},1000);' : ''}`
    + 'k++;history.pushState(null,"","/scelta-"+k);document.title="Scelta "+k;return false};'
    + 'a.onkeydown=(e)=>{if(e.key==="Enter"){k++;history.pushState(null,"","/scelta-"+k);document.title="Scelta "+k;e.preventDefault()}};'
    + '</script>');
}

async function prova(app, openTab, testServer, { ferma, volte, gesto }) {
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const url = giostra(testServer, { ferma });
  const origine = new URL(url).origin;
  const scelte = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine))
    .map((e) => new URL(e.url).pathname).filter((p) => p.startsWith('/scelta-'));
  const page = await openTab(url);
  await page.waitForTimeout(2_000);
  for (let n = 0; n < volte; n++) {
    await gesto(page);
    await page.waitForTimeout(1_500);
  }
  await page.waitForTimeout(1_000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const attese = Array.from({ length: volte }, (_, n) => `/scelta-${n + 1}`);
  return { attese, viste: scelte() };
}

const clic = (page) => page.locator('#scegli').click();
async function clicUmano(page) {
  const box = await page.locator('#scegli').boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
}
async function invio(page) {
  await page.locator('#scegli').focus();
  await page.keyboard.press('Enter');
}

test('r1 una pagina che continua a cambiare indirizzo: ogni clic su un suo collegamento resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { attese, viste } = await prova(app, openTab, testServer, { ferma: false, volte: 8, gesto: clic });
  expect(viste).toEqual(attese);
});

test('r1 una pagina che continua a cambiare indirizzo: il clic col tasto tenuto un attimo resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { attese, viste } = await prova(app, openTab, testServer, { ferma: false, volte: 8, gesto: clicUmano });
  expect(viste).toEqual(attese);
});

test('r1 una pagina che continua a cambiare indirizzo: il collegamento aperto con Invio resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { attese, viste } = await prova(app, openTab, testServer, { ferma: false, volte: 8, gesto: invio });
  expect(viste).toEqual(attese);
});

test('la giostra che si ferma al clic: trenta clic, trenta pagine scelte sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const { attese, viste } = await prova(app, openTab, testServer, { ferma: true, volte: 30, gesto: clic });
  expect(viste).toEqual(attese);
});

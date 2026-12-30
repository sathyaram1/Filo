import { test } from './fixtures/electron.mjs';
import { elenco, ricarica } from './helpers/editorDelSito.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>D</title></head><body><h1>La torta di mele</h1>
${[['anna', 'Ci vediamo alle otto?'], ['carla', 'Porto io il dolce']].map(([i, t]) => `<article id="${i}"><p><b>${i}</b> <span class="ora">adesso</span></p><p>${t}</p><button class="rispondi">Rispondi</button></article>`).join('')}
<script>if (localStorage.ora) for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora;
for (const a of document.querySelectorAll('article')) a.querySelector('.rispondi').onclick = () => { if (a.querySelector('.box')) return;
  const d = document.createElement('div'); d.className = 'box'; d.innerHTML = '<textarea name="risposta" class="scrivi"></textarea><button class="annulla">Annulla</button>';
  d.querySelector('.annulla').onclick = () => d.remove(); a.append(d); d.firstChild.focus(); };</script></body></html>`;

for (const caso of ['ordine', 'ora']) for (const attesa of [0, 2500]) test(`${caso} ${attesa}`, async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const v = () => page.locator('#carla .scrivi').inputValue();
  const log = async (n, x) => console.log('BOZZA', caso, attesa, n, JSON.stringify(x), JSON.stringify(await elenco(app)));
  await page.locator('#carla .rispondi').click();
  await page.keyboard.type('prima bozza');
  await page.waitForTimeout(3000);
  await page.locator('#carla .annulla').click();
  await page.waitForTimeout(attesa);
  if (caso === 'ora') await page.evaluate(() => { localStorage.ora = 'un minuto fa'; for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora; });
  else await page.locator('#anna .rispondi').click();
  await page.locator('#carla .rispondi').click();
  await log('riaperta', await v());
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('seconda bozza');
  await log('scritta', await v());
  await page.waitForTimeout(3000);
  await log('dopo', await v());
  await ricarica(page);
  for (let i = 0; i < 2; i++) {
    await page.locator('#carla .rispondi').click();
    await page.waitForTimeout(2500);
    await log(`giro ${i}`, await v());
    await page.locator('#carla .annulla').click();
    await page.waitForTimeout(2500);
  }
});

// #3377 giro 2 — la bozza superata dalla sua riscrittura nella stessa casella non deve più tornare: né al posto
// dell'ultima, se la seconda volta sopra era aperta un'altra risposta, né dopo che l'ultima è tornata.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});
const casella = (page, i) => page.locator('article').nth(i).locator('textarea');

const MESSAGGI = [['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, va bene?']];
const PAGINA = `<!doctype html><html><head><title>Discussione</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
  ${MESSAGGI.map(([chi, cosa]) => `<article style="margin-bottom:10px"><p><b>${chi}</b> · <span class="ora">adesso</span></p><p>${cosa}</p><button class="rispondi">Rispondi</button></article>`).join('')}
  <script>
    for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora || 'adesso';
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', () => {
      if (b.parentNode.querySelector('.box')) return;
      const box = document.createElement('div'); box.className = 'box';
      box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea><button class="annulla">Annulla</button>';
      box.lastChild.addEventListener('click', () => box.remove());
      b.after(box); box.firstChild.focus();
    });
  </script>
</body></html>`;

async function ricarica(page) {
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(800);
}
async function primaBozza(app, page) {
  await page.locator('.rispondi').nth(2).click();
  await page.keyboard.type('prima bozza');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.locator('.annulla').click();
  await page.waitForTimeout(2500);
}

test('r4 riscritta con un\'altra risposta aperta sopra, alla ricarica torna l\'ultima', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await primaBozza(app, page);
  await page.locator('.rispondi').nth(0).click();
  await page.locator('.rispondi').nth(2).click();
  await page.keyboard.type('seconda bozza');
  await ricarica(page);
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).not.toBe('');
  expect(await casella(page, 2).inputValue()).toBe('seconda bozza');
});

test('r4 tornata l\'ultima, chiusa e riaperta la casella, quella superata non compare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await primaBozza(app, page);
  await page.evaluate(() => { localStorage.ora = 'un minuto fa'; for (const o of document.querySelectorAll('.ora')) o.textContent = localStorage.ora; });
  await page.locator('.rispondi').nth(2).click();
  await page.keyboard.type('seconda bozza');
  await ricarica(page);
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).toBe('seconda bozza');
  await page.locator('.annulla').click();
  await page.locator('.rispondi').nth(2).click();
  await page.waitForTimeout(1200);
  expect(await casella(page, 2).inputValue()).not.toBe('prima bozza');
});

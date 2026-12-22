// #3377 giro 1 — la casella di risposta che la pagina CREA al clic su «Rispondi» (non nascosta: prima non esiste), come
// nella maggior parte delle discussioni: il testo scritto per Carla non deve comparire nella risposta ad Anna.
import { test, expect } from '../../fixtures/electron.mjs';

const MESSAGGI = [['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, qualcuno è allergico alle noci?']];
const pagina = (sopra = '') => `<!doctype html><html><head><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  <h1>Uscita di sabato sera con tutto il gruppo del corso</h1>${sopra}
  ${MESSAGGI.map(([chi, cosa]) => `<article style="margin-bottom:16px"><p><b>${chi}</b> · 3 minuti fa</p><p>${cosa}</p><button class="rispondi">Rispondi</button></article>`).join('')}
  <script>
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', () => {
      document.querySelectorAll('.box').forEach((x) => x.remove());
      const box = document.createElement('div'); box.className = 'box';
      box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea>';
      b.after(box); box.firstChild.focus();
    });
  </script>
</body></html>`;

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});
const casella = (page, i) => page.locator('article').nth(i).locator('textarea');

async function scriviACarla(app, page) {
  await page.locator('.rispondi').nth(2).click();
  await page.keyboard.type('Nessuno, porta pure la torta!');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(1000);
}

test('r1 la casella creata al clic sotto Carla ritrova il suo testo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina());
  await scriviACarla(app, page);
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).toBe('Nessuno, porta pure la torta!');
});

test('r1 la risposta scritta a Carla non compare aprendo la risposta ad Anna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina());
  await scriviACarla(app, page);
  await page.locator('.rispondi').nth(0).click();
  await page.waitForTimeout(1200);
  expect(await casella(page, 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).toBe('Nessuno, porta pure la torta!');
});

test('r1 con le caselle numerate in ordine, un messaggio nuovo in cima non sposta la risposta a un\'altra persona', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif"><script>
    const m = ${JSON.stringify(MESSAGGI)};
    if (localStorage.nuovo) m.unshift(['Dario', 'Ho trovato un ristorante aperto fino a mezzanotte in centro']);
    m.forEach(([chi, cosa], i) => document.write('<article><p><b>' + chi + '</b></p><p>' + cosa + '</p><textarea id="risposta-' + i + '" name="risposta" style="width:420px;height:60px"></textarea></article>'));
  </script></body>`);
  await casella(page, 2).click();
  await page.keyboard.type('Nessuno, porta pure la torta!');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.evaluate(() => { localStorage.nuovo = '1'; });
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(1200);
  expect(await casella(page, 2).inputValue(), 'la casella di Bruno resta vuota').toBe('');
  expect(await casella(page, 3).inputValue()).toBe('Nessuno, porta pure la torta!');
});

test('r1 la risposta scritta a Carla non compare nel commento generale in cima, che ha lo stesso nome', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina('<textarea id="" name="risposta" class="generale" style="display:block;width:420px;height:60px"></textarea>'));
  await scriviACarla(app, page);
  expect(await page.locator('.generale').inputValue(), 'il commento generale resta vuoto').toBe('');
  await page.locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).toBe('Nessuno, porta pure la torta!');
});

// #3377 giro 1 — la stessa casella chiusa e riaperta: se intanto sopra è cambiata una parola («adesso» → «un minuto fa»),
// alla ricarica deve tornare l'ultimo testo scritto, non quello di prima.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});

test('r3 riscritta la risposta nella stessa casella, alla ricarica torna l\'ultima', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px;font-family:sans-serif">
    <p><b>Carla</b> · <span id="ora">adesso</span></p><p>Porto io il dolce, qualcuno è allergico alle noci oppure al cioccolato?</p>
    <button id="r">Rispondi</button><div id="posto"></div><script>
    document.getElementById('ora').textContent = localStorage.ora || 'adesso';
    document.getElementById('r').addEventListener('click', () => {
      document.getElementById('posto').innerHTML = '<textarea name="risposta" style="width:400px;height:60px"></textarea><button type="button" id="annulla">Annulla</button>';
      document.querySelector('textarea').focus();
      document.getElementById('annulla').onclick = () => { document.getElementById('posto').innerHTML = ''; };
    });</script></body>`);
  await page.locator('#r').click();
  await page.keyboard.type('prima bozza');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(600);
  await page.locator('#annulla').click();
  await page.evaluate(() => { localStorage.ora = 'un minuto fa'; document.getElementById('ora').textContent = localStorage.ora; });
  await page.waitForTimeout(2500);
  await page.locator('#r').click();
  await page.keyboard.type('seconda bozza');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#r').click();
  await expect.poll(() => page.locator('textarea').inputValue(), { timeout: 4000 }).not.toBe('');
  expect(await page.locator('textarea').inputValue()).toBe('seconda bozza');
});

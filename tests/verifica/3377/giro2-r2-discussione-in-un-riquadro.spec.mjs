// #3377 giro 2 — una discussione incorporata da un altro sito: lì Filo si accende col primo clic, che è già quello su
// «Rispondi», e la casella nata da quel clic gli pare nata con la pagina.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});
const casella = (dove, i) => dove.locator('article').nth(i).locator('textarea');

const MESSAGGI = [['Anna', 'Ci vediamo alle otto davanti al cinema?'], ['Bruno', 'Io arrivo un po\' dopo, ho una riunione lunga'], ['Carla', 'Porto io il dolce, qualcuno è allergico alle noci?']];
const DISCUSSIONE = `<!doctype html><html><head><title>Commenti</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  ${MESSAGGI.map(([chi, cosa]) => `<article style="margin-bottom:10px"><p><b>${chi}</b></p><p>${cosa}</p><button class="rispondi">Rispondi</button></article>`).join('')}
  <script>
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', () => {
      document.querySelectorAll('.box').forEach((x) => x.remove());
      const box = document.createElement('div'); box.className = 'box';
      box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea>';
      b.after(box); box.firstChild.focus();
    });
  </script>
</body></html>`;

test('r2 in un riquadro di un altro sito la risposta a Carla non compare sotto Anna', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(DISCUSSIONE, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body><iframe src="${dentro}" style="width:700px;height:600px"></iframe></body>`);
  const riquadro = () => page.frames().find((f) => f.url() === dentro);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await riquadro().locator('.rispondi').nth(2).click();
  await page.waitForTimeout(1000);
  await page.keyboard.type('Nessuno, porta pure la torta!');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await page.waitForTimeout(2000);
  await expect.poll(() => Boolean(riquadro())).toBe(true);
  await riquadro().locator('.rispondi').nth(0).click();
  await page.waitForTimeout(2500);
  expect(await casella(riquadro(), 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
  await riquadro().locator('.rispondi').nth(2).click();
  await expect.poll(() => casella(riquadro(), 2).inputValue(), { timeout: 4000 }).toBe('Nessuno, porta pure la torta!');
});

// #3377 giro 2 — messaggi di una o due parole con sotto la barra delle azioni («Mi piace · Rispondi · Condividi ·
// Segnala»): le parole della barra, uguali per tutti, fanno sembrare lo stesso due messaggi diversi.
import { test, expect } from '../../fixtures/electron.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});
const casella = (page, i) => page.locator('article').nth(i).locator('textarea');

const discussione = (messaggi) => `<!doctype html><html><head><title>Discussione</title></head>
<body style="margin:0;padding:24px;font-family:sans-serif">
  <h1>Foto della gita in montagna di domenica scorsa</h1>
  ${messaggi.map(([chi, cosa]) => `<article style="margin-bottom:10px"><p><b>${chi}</b> · 3 ore fa</p><p>${cosa}</p><div class="azioni"><a href="#">Mi piace</a> · <a href="#" class="rispondi">Rispondi</a> · <a href="#">Condividi</a> · <a href="#">Segnala</a></div></article>`).join('')}
  <script>
    for (const b of document.querySelectorAll('.rispondi')) b.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('.box').forEach((x) => x.remove());
      const box = document.createElement('div'); box.className = 'box';
      box.innerHTML = '<textarea name="risposta" style="width:420px;height:60px"></textarea>';
      b.closest('.azioni').after(box); box.firstChild.focus();
    });
  </script>
</body></html>`;

for (const [nome, messaggi] of [
  ['uguali', [['Anna', 'Auguri!'], ['Bruno', 'Auguri!'], ['Carla', 'Auguri!']]],
  ['diversi', [['Anna', 'Bellissima foto'], ['Bruno', 'Che spettacolo'], ['Carla', 'Grazie mille']]],
]) {
  test(`r1 messaggi brevi ${nome}: la risposta a Carla non compare sotto Anna`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, discussione(messaggi));
    await page.locator('.rispondi').nth(2).click();
    await page.keyboard.type('Un bacio ai bimbi');
    await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await page.waitForTimeout(1000);
    await page.locator('.rispondi').nth(0).click();
    await page.waitForTimeout(1200);
    expect(await casella(page, 0).inputValue(), 'la casella di Anna resta vuota').toBe('');
    await page.locator('.rispondi').nth(2).click();
    await expect.poll(() => casella(page, 2).inputValue(), { timeout: 4000 }).toBe('Un bacio ai bimbi');
  });
}

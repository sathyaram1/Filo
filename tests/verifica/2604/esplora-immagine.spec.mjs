import { test, expect } from '../../fixtures/electron.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

for (const [nome, prima, dove] of [
  ['paragrafo', `<p>sopra</p><p><img src="${PNG}"></p>`, 'p:nth-child(2)'],
  ['voce', `<ul><li>a</li><li><img src="${PNG}"></li></ul>`, 'li:nth-child(2)'],
  ['titolo', `<h2><img src="${PNG}"></h2>`, 'h2'],
]) {
  for (const seq of ['# ', '- ', '1. ']) {
    test(`${nome} con immagine e «${seq}» davanti: l'immagine resta`, async ({ openTab }) => {
      const page = await openTab('filo://editor/editor.html');
      await page.waitForSelector('#doc');
      await page.locator('#doc').click();
      await page.evaluate(([html, dove]) => {
        const d = document.getElementById('doc');
        d.innerHTML = html;
        d.focus();
        const r = document.createRange();
        r.setStart(d.querySelector(dove), 0);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      }, [prima, dove]);
      await page.keyboard.type(`${seq}x`);
      expect(await page.locator('#doc').innerHTML()).toContain('<img');
    });
  }
}

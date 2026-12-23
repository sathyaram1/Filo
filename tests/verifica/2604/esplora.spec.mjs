// Esplorazione del giro 1 di #2604: da cancellare prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const metti = (page, h, dove) => page.evaluate(([h, dove]) => {
  const d = document.getElementById('doc');
  d.innerHTML = h;
  d.focus();
  const r = document.createRange();
  r.setStart(d.querySelector(dove), 0);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, [h, dove]);

for (const [nome, h, dove] of [
  ['riga', `<p>sopra</p><p><img src="${PNG}"></p>`, 'p:nth-child(2)'],
  ['voce', `<ul><li>a</li><li><img src="${PNG}"></li></ul>`, 'li:nth-child(2)'],
  ['titolo', `<h2><img src="${PNG}"></h2>`, 'h2'],
]) for (const seq of ['# ', '- ']) {
  test(`immagine in ${nome} con «${seq}»`, async ({ openTab }) => {
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    await page.locator('#doc').click();
    await metti(page, h, dove);
    await page.keyboard.type(`${seq}x`);
    expect(await page.locator('#doc').innerHTML()).toContain('<img');
  });
}
for (const [nome, h, dove] of [
  ['titolo', '<p>x</p><h2 style="text-align:center"><br></h2><p>y</p>', 'h2'],
  ['riga', '<p>x</p><p style="text-align:center"><br></p><p>y</p>', 'p:nth-child(2)'],
]) {
  test(`${nome} centrato con «- »: la riga dopo non si centra`, async ({ openTab }) => {
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    await page.locator('#doc').click();
    await metti(page, h, dove);
    await page.keyboard.type('- x');
    expect(await page.locator('#doc').innerHTML()).toMatch(/<p>y<\/p>$/);
  });
}

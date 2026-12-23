// Esplorazione del giro 1 di #2604: da cancellare prima della critica.
import { test } from '../../fixtures/electron.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML.replaceAll('&nbsp;', ' ').replace(/data:image[^"]+/g, 'IMG');
});
async function salvaERicarica(page) {
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => document.querySelector('.ed-save-state')?.textContent === 'Salvato');
  await page.reload();
  await page.waitForSelector('#doc > *');
}
const metti = (page, h, dove) => page.evaluate(([h, dove]) => {
  const d = document.getElementById('doc');
  d.innerHTML = h;
  d.focus();
  const r = document.createRange();
  r.setStart(d.querySelector(dove), 0);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, [h, dove]);
const incolla = (page, t) => page.evaluate((t) => {
  const dt = new DataTransfer();
  dt.setData('text/plain', t);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, t);

test('esplora', async ({ openTab }) => {
  test.setTimeout(240000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  const casi = [
    ['img paragrafo', `<p>sopra</p><p><img src="${PNG}"></p>`, 'p:nth-child(2)'],
    ['img voce', `<ul><li>a</li><li><img src="${PNG}"></li></ul>`, 'li:nth-child(2)'],
    ['img titolo', `<h2><img src="${PNG}"></h2>`, 'h2'],
    ['titolo dopo titolo', '<h1>A</h1><h2><br></h2><h3>B</h3><p>c</p>', 'h2'],
    ['titolo fra elenchi', '<ul><li>a</li></ul><h2><br></h2><ul><li>b</li></ul>', 'h2'],
    ['citazione fra citazioni', '<blockquote>a</blockquote><blockquote><br></blockquote><blockquote>b</blockquote>', 'blockquote:nth-child(2)'],
    ['titolo centrato', '<p>x</p><h2 style="text-align:center"><br></h2><p>y</p>', 'h2'],
    ['voce annidata', '<ul><li>a<ul><li>b</li><li><br></li><li>d</li></ul></li><li>e</li></ul>', 'li li:nth-child(2)'],
    ['titolo chiuso', '<h1 data-collapsed="1"><br></h1><p>sotto</p>', 'h1'],
  ];
  for (const [nome, h, dove] of casi) for (const seq of ['- ', '1. ', '# ', '> ']) {
    await metti(page, h, dove);
    await page.keyboard.type(`${seq}X`);
    const a = await html(page);
    await salvaERicarica(page);
    const b = await html(page);
    console.log(`@@ ${nome} «${seq}»\n   vivo: ${a}\n   salv: ${a === b ? '=' : b}`);
    await page.locator('#doc').click();
  }
  for (const inizio of ['> ', '# ', '- ']) {
    await metti(page, '<p><br></p>', 'p');
    await page.keyboard.type(inizio);
    await incolla(page, 'uno\ndue\ntre');
    const a = await html(page);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('End');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
    const v = await html(page);
    await page.keyboard.type(inizio === '- ' ? '# X' : '- X');
    const b = await html(page);
    await salvaERicarica(page);
    console.log(`@@ incolla in «${inizio}»\n   ${a}\n   ${v}\n   ${b}\n   salv ${await html(page)}`);
    await page.locator('#doc').click();
  }
  await metti(page, '<p><br></p>', 'p');
  await page.keyboard.type('- a');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('# X');
  console.log(`@@ Tab nella voce: ${await html(page)}`);
});

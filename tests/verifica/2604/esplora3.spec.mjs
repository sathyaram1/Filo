// Esplorazione del giro 2 di #2604: si cancella prima della critica.
import { test } from '../../fixtures/electron.mjs';

const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  c.querySelectorAll('[class=""]').forEach((b) => b.removeAttribute('class'));
  return c.innerHTML.replaceAll('&nbsp;', ' ');
});
const IMG = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=">';

test('righe con stile, immagini vicine, liste incrociate', async ({ openTab }) => {
  test.setTimeout(600000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  const out = [];
  const da = ['<p data-q="1"><b>abc</b></p>', '<h2 data-q="1"><b>abc</b></h2>', '<h2 data-q="1"><span style="font-size:30px">abc</span></h2>',
    '<blockquote data-q="1"><i>a</i>bc</blockquote>', '<p data-q="1" style="text-align:center">abc</p>', '<p data-q="1">abc</p>', '<ul><li>a</li><li data-q="1"><b>abc</b></li><li>c</li></ul>'];
  for (const d of da) for (const sotto of ['', '<p>y</p>', '<ul><li>b</li></ul>', IMG, `<p>${IMG}</p>`]) for (const sopra of ['<p>s</p>', IMG]) for (const seq of ['- ', '1. ', '# ', '> ']) {
    await page.evaluate((h) => {
      const doc = document.getElementById('doc');
      doc.innerHTML = h; doc.focus();
      const q = doc.querySelector('[data-q]'); q.removeAttribute('data-q');
      const r = document.createRange(); r.selectNodeContents(q); r.collapse(false);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    }, sopra + d + sotto);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type(`${seq}X`);
    const visto = await html(page);
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => /Salvato/.test(document.querySelector('.ed-save-state').textContent));
    out.push(`${seq}| ${sopra}${d}${sotto} -> ${visto}`.replaceAll(IMG, '[IMG]'));
  }
  console.log(out.join('\n'));
});

test('ripensamento coi tasti', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  for (const [a, b] of [['1. ', '- '], ['- ', '1. ']]) {
    for (const mossa of [`${a}uno|||${b}${a}due`, `${a}uno|||${b}`]) {
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Backspace');
      await page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; getSelection().collapse(d.firstChild, 0); });
      for (const k of mossa) { if (k === '|') { if (mossa.includes('|')) await page.keyboard.press('Enter'); } else await page.keyboard.type(k); }
      console.log(`RIP ${mossa} -> ${await html(page)}`);
    }
    const m2 = [`${a}uno`, '', `${b}`];
    await page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; getSelection().collapse(d.firstChild, 0); });
    await page.keyboard.type(m2[0]);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type(b);
    const mezzo = await html(page);
    await page.keyboard.type(`${a}due`);
    console.log(`RIP2 ${a}uno, Invio, Invio, ${b}: ${mezzo}; poi ${a}due -> ${await html(page)}`);
  }
});

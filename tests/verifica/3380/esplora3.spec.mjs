import { test } from '../../fixtures/electron.mjs';
import { mkdirSync, readFileSync } from 'node:fs';

const LATO = readFileSync('src/pages/editor/editor.js', 'utf8').includes('function unita(') ? 'ramo' : 'main';
const righe = (n) => Array.from({ length: n }, (_, i) => `Riga ${i} incollata`);
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
}
const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return c.innerHTML;
});
const vuoto = (page) => page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; d.focus(); getSelection().collapse(d.firstChild, 0); });
const tasti = async (page, seq) => { for (const s of seq) { if (s.startsWith('<')) await page.keyboard.press(s.slice(1)); else await page.keyboard.type(s); } };

test('esterni', async ({ app, openTab }) => {
  test.setTimeout(300_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  for (const [nome, seq] of [['citazione', ['> uno', '<Shift+Enter', 'due', '<Home']], ['titolo', ['# uno', '<Shift+Enter', 'due', '<Home']], ['citazione in fondo', ['> uno', '<Shift+Enter']]]) for (const n of [10, 60]) {
    await vuoto(page);
    await tasti(page, seq);
    await incolla(app, page, righe(n).join('\n'));
    const prima = await page.evaluate(() => document.getElementById('doc').innerText.length);
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForSelector('#doc');
    await page.waitForTimeout(500);
    const h = await html(page);
    console.log(LATO, nome, n, 'blocchi dopo riapertura', await page.evaluate(() => document.getElementById('doc').children.length), prima, h.slice(0, 260));
  }
  for (const [nome, seq] of [['paragrafo a metà', ['uno due tre', '<Control+ArrowLeft']], ['voce', ['- uno due', '<Control+ArrowLeft']], ['titolo a metà', ['# uno due', '<Control+ArrowLeft']]]) for (const n of [10, 60]) {
    await vuoto(page);
    await tasti(page, seq);
    await incolla(app, page, righe(n).join('\n'));
    await page.keyboard.press('Control+Z');
    await page.waitForTimeout(50);
    const sel = await page.evaluate(() => getSelection().toString());
    await page.keyboard.type('X');
    console.log(LATO, nome, n, 'selezione dopo annulla', JSON.stringify(sel), 'e scritto X', await html(page));
  }
  // Immagini: titolo e citazione con l'incolla lungo, tema chiaro e scuro.
  mkdirSync('tests/.shots', { recursive: true });
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    await page.waitForTimeout(600);
    await vuoto(page);
    await tasti(page, ['# Un titolo ']);
    await incolla(app, page, righe(52).join('\n'));
    await page.keyboard.press('Enter');
    await tasti(page, ['> Una citazione ']);
    await incolla(app, page, righe(52).join('\n'));
    await page.evaluate(() => document.querySelector('#doc blockquote').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `tests/.shots/3380-cit-${tema}.png` });
    await page.evaluate(() => document.querySelector('#doc h1').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `tests/.shots/3380-tit-${tema}.png` });
    console.log(LATO, tema, await page.evaluate(() => document.documentElement.dataset.theme || document.documentElement.className), await page.evaluate(() => { const b = document.querySelector('#doc blockquote'); const w = document.createTreeWalker(b, 4); const s = []; for (let t = w.nextNode(); t; t = w.nextNode()) s.push(getComputedStyle(t.parentElement).color + ' ' + t.data.slice(0, 40)); return s; }));
  }
});

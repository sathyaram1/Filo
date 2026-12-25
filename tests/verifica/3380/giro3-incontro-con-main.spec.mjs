// L'incontro fra l'incolla lungo (#3380) e le scorciatoie Markdown di blocco arrivate da main (#2604).

import { test, expect } from '../../fixtures/electron.mjs';

const righe = (n) => Array.from({ length: n }, (_, i) => `R${i}`);
const blocchi = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return [...c.querySelectorAll('p, div, h1, h2, h3, li, blockquote, pre')].filter((b) => !b.querySelector('p, li')).map((b) => `${b.tagName.toLowerCase()}:${b.textContent}`);
});
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
}
async function nuovo(page) {
  await page.evaluate(() => {
    const d = document.getElementById('doc');
    d.innerHTML = '<p><br></p>';
    d.focus();
    const r = document.createRange();
    r.setStart(d.firstChild, 0);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
}

test('titolo, citazione ed elenco aperti con Markdown: vuoti o con testo accolgono 60 righe, che restano alla riapertura', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const t = righe(60);
  for (const [segno, tag, resto] of [['# ', 'h1', 'p'], ['> ', 'blockquote', 'blockquote'], ['- ', 'li', 'li'], ['1. ', 'li', 'li']]) {
    for (const testo of ['', 'uno']) {
      await nuovo(page);
      await page.keyboard.type(segno + testo);
      await incolla(app, page, t.join('\n'));
      const attesi = [`${tag}:${testo}R0`, ...t.slice(1).map((x) => `${resto}:${x}`)];
      expect(await blocchi(page), `«${segno}${testo}»`).toEqual(attesi);
      await page.keyboard.press('Control+s');
      await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
      await page.reload();
      await page.waitForSelector(`#doc ${tag}`);
      expect(await blocchi(page), `«${segno}${testo}» riaperto`).toEqual(attesi);
    }
  }
});

test('dopo un incolla lungo le scorciatoie di main funzionano ancora sulla riga sotto, e il codice resta codice', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  const t = righe(60);
  await nuovo(page);
  await page.keyboard.type('- uno');
  await incolla(app, page, t.join('\n'));
  await page.keyboard.press('Enter');
  await page.keyboard.type('# Titolo');
  const visti = await blocchi(page);
  expect(visti.at(-1)).toBe('h1:Titolo');
  expect(visti.slice(0, -1)).toEqual(['li:unoR0', ...t.slice(1).map((x) => `li:${x}`)]);
  await page.evaluate(() => {
    const d = document.getElementById('doc');
    d.innerHTML = '<pre>riga a\nriga b</pre><p>sotto</p>';
    d.focus();
    const r = document.createRange();
    r.setStart(d.querySelector('pre').firstChild, 4);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await incolla(app, page, t.join('\n'));
  const attesi = [`pre:riga${t.join('\n')} a\nriga b`, 'p:sotto'];
  expect(await blocchi(page)).toEqual(attesi);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc pre');
  expect(await blocchi(page)).toEqual(attesi);
});

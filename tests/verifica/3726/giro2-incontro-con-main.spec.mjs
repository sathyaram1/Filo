// Verifica #3726, giro 2 (dopo il riallineamento): i casi in cui la strada di #2604 e quella di #3726 si incontrano.

import { test, expect } from '../../fixtures/electron.mjs';

const righe = (page) => page.evaluate(() => [...document.querySelectorAll('#doc > *')].map((el) => {
  const testo = (n) => {
    const c = n.cloneNode(true);
    c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
    return c.textContent.replace(/\u00a0/g, ' ');
  };
  return /^[UO]L$/.test(el.tagName) ? `${el.tagName}:${[...el.children].map(testo).join('|')}` : `${el.tagName}:${testo(el)}`;
}));

async function salvaERicarica(page) {
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc');
}

for (const [T, A, seq] of [['ol', 'ul', '1. '], ['ul', 'ol', '- ']]) {
  test(`titoli, citazioni e voci vuoti fra altri elenchi, col segno «${seq}»`, async ({ openTab }) => {
    test.setTimeout(180000);
    const page = await openTab('filo://editor/editor.html');
    await page.waitForSelector('#doc');
    const su = `<${T}><li>uno</li></${T}>`;
    const giu = `<${T}><li>tre</li></${T}>`;
    const [t, a] = [T.toUpperCase(), A.toUpperCase()];
    for (const [html, segno, atteso] of [
      ...['h1', 'h2', 'h3', 'blockquote'].flatMap((b) => [
        [`<${b} id="q"><br></${b}>${giu}`, seq, [`${t}:X|tre`]],
        [`${su}<${b} id="q"><br></${b}>${giu}`, seq, [`${t}:uno|X|tre`]],
        [`${su}<${b} id="q"><br></${b}><p>sotto</p>`, seq, [`${t}:uno`, `${t}:X`, 'P:sotto']],
        [`<${A}><li>a</li></${A}><${b} id="q"><br></${b}>${giu}`, seq, [`${a}:a`, `${t}:X|tre`]],
      ]),
      [`${su}<${A}><li id="q"><br></li></${A}><h1>sotto</h1>`, seq, [`${t}:uno`, `${t}:X`, 'H1:sotto']],
      [`${su}<${A}><li id="q"><br></li></${A}>`, '# ', [`${t}:uno`, 'H1:X']],
      [`${su}<${A}><li id="q"><br></li></${A}>${giu}`, '> ', [`${t}:uno`, 'BLOCKQUOTE:X', `${t}:tre`]],
      [`<${T}><li>uno</li><li id="q"><br></li></${T}>`, seq, [`${t}:uno|X`]],
    ]) {
      await page.evaluate((h) => {
        const d = document.getElementById('doc');
        d.innerHTML = h; d.focus();
        const q = document.getElementById('q'); q.removeAttribute('id');
        getSelection().collapse(q, 0);
      }, html);
      await page.keyboard.type(`${segno}X`);
      expect.soft(await righe(page), `${html} «${segno}»`).toEqual(atteso);
      await salvaERicarica(page);
      expect.soft(await righe(page), `${html} «${segno}» ricaricato`).toEqual(atteso);
      await page.locator('#doc').click();
    }
  });
}

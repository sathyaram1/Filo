// Verifica #3726, giro 3 (dopo il secondo riallineamento): i segni di inizio riga dopo l'incolla lungo e accanto ai
// blocchi di codice, che main ha cambiato (#3396) mentre il lavoro aspettava.

import { test, expect } from '../../fixtures/electron.mjs';

const TUTTE = Array.from({ length: 60 }, (_, i) => `R${i}`);
const IMG = '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="30">';

const righe = (page) => page.evaluate(() => [...document.querySelectorAll('#doc > *')].map((el) => {
  const testo = (n) => {
    const c = n.cloneNode(true);
    c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
    c.querySelectorAll('img').forEach((i) => i.replaceWith('[img]'));
    return c.textContent.replace(/\u00a0/g, ' ');
  };
  return /^[UO]L$/.test(el.tagName) ? `${el.tagName}:${[...el.children].map(testo).join('|')}` : `${el.tagName}:${testo(el)}`;
}));

async function prepara(page, html) {
  await page.evaluate((h) => {
    const d = document.getElementById('doc');
    d.innerHTML = h; d.focus();
    const q = document.getElementById('q'); q.removeAttribute('id');
    getSelection().collapse(q, 0);
  }, html);
}

async function resta(page, atteso, cosa) {
  expect.soft(await righe(page), cosa).toEqual(atteso);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc');
  expect.soft(await righe(page), `${cosa}, ricaricato`).toEqual(atteso);
}

async function apri(openTab) {
  test.setTimeout(120000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  return page;
}

test('cambiare idea sul tipo di elenco sotto un elenco nato da un incolla lungo', async ({ app, openTab }) => {
  const page = await apri(openTab);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TUTTE.join('\n'));
  for (const [segno, altro, tag] of [['1. ', '- ', 'OL'], ['- ', '1. ', 'UL']]) {
    await prepara(page, '<p id="q"><br></p>');
    await page.keyboard.type(segno);
    await page.keyboard.press('Control+V');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type(altro);
    await page.keyboard.type(`${segno}due`);
    await resta(page, [`${tag}:${TUTTE.join('|')}`, `${tag}:due`], segno);
  }
});

test('un segno davanti a un\'immagine, subito sotto righe incollate o codice, non la cancella', async ({ app, openTab }) => {
  const page = await apri(openTab);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TUTTE.join('\n'));
  for (const segno of ['# ', '> ', '- ', '1. ']) {
    await prepara(page, `<p id="q"><br></p><p>${IMG}</p>`);
    await page.keyboard.press('Control+V');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(segno);
    await resta(page, [...TUTTE.map((r) => `P:${r}`), `P:${segno}[img]`], `incolla «${segno}»`);

    await prepara(page, `<pre>uno\ndue</pre><p id="q">${IMG}</p>`);
    await page.keyboard.type(segno);
    await resta(page, ['PRE:uno\ndue', `P:${segno}[img]`], `codice «${segno}»`);
  }
});

test('un segno su una riga vuota fra codice ed elenco resta al suo posto', async ({ openTab }) => {
  const page = await apri(openTab);
  for (const [segno, tag] of [['1. ', 'ol'], ['- ', 'ul']]) {
    const T = tag.toUpperCase();
    await prepara(page, `<pre>uno\ndue</pre><p id="q"><br></p><${tag}><li>tre</li></${tag}>`);
    await page.keyboard.type(`${segno}X`);
    await resta(page, ['PRE:uno\ndue', `${T}:X|tre`], `sopra un elenco «${segno}»`);

    await prepara(page, '<p id="q"><br></p><pre>uno\ndue</pre>');
    await page.keyboard.type(`${segno}X`);
    await resta(page, [`${T}:X`, 'PRE:uno\ndue'], `sopra il codice «${segno}»`);
  }
});

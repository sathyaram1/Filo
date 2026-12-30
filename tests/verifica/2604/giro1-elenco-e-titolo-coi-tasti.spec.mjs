// Giro 1 di #2604: i passi di chi scrive, solo tastiera e mouse, con salvataggio, ricarica e Annulla.
import { test, expect } from '../../fixtures/electron.mjs';

const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  c.querySelectorAll('[class=""]').forEach((b) => b.removeAttribute('class'));
  return c.innerHTML.replaceAll('&nbsp;', ' ');
});

async function foglio(openTab) {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  return page;
}

async function scrivi(page, righe) {
  for (const [i, r] of righe.entries()) {
    if (i) await page.keyboard.press('Enter');
    await page.keyboard.type(r);
  }
}

async function salvaERicarica(page) {
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await page.waitForSelector('#doc > *');
}

// Svuota coi tasti il blocco che contiene il testo `t`.
async function svuota(page, t) {
  await page.locator('#doc').getByText(t, { exact: true }).click();
  await page.keyboard.press('End');
  for (let i = 0; i < t.length; i++) await page.keyboard.press('Backspace');
}

const FOGLIO = ['# Primo', 'sotto il primo', '## Secondo', 'sotto il secondo'];

for (const [seq, el] of [['- ', 'ul'], ['* ', 'ul'], ['1. ', 'ol']]) {
  test(`un titolo già scritto e svuotato diventa elenco con «${seq}», e resta dopo la ricarica`, async ({ openTab }) => {
    const page = await foglio(openTab);
    await scrivi(page, FOGLIO);
    await salvaERicarica(page);
    await svuota(page, 'Secondo');
    await page.keyboard.type(`${seq}uno`);
    await page.keyboard.press('Enter');
    await page.keyboard.type('due');
    const atteso = `<h1>Primo</h1><p>sotto il primo</p><${el}><li>uno</li><li>due</li></${el}><p>sotto il secondo</p>`;
    expect(await html(page)).toBe(atteso);
    await salvaERicarica(page);
    expect(await html(page)).toBe(atteso);
  });
}

test('una citazione scritta coi tasti, e la riga di citazione dopo, diventano elenco e restano', async ({ openTab }) => {
  const page = await foglio(openTab);
  await scrivi(page, ['> - uno']);
  expect(await html(page)).toBe('<ul><li>uno</li></ul>');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await salvaERicarica(page);
  await page.locator('#doc').click();
  await scrivi(page, ['> citata', '- voce']);
  const visto = await html(page);
  expect(visto).toBe('<blockquote>citata</blockquote><ul><li>voce</li></ul>');
  await salvaERicarica(page);
  expect(await html(page)).toBe(visto);
});

for (const [seq, tag] of [['# ', 'h1'], ['## ', 'h2'], ['### ', 'h3'], ['> ', 'blockquote'], ['1. ', 'ol']]) {
  test(`«${seq}» in una voce vuota in mezzo a un elenco scritto coi tasti: niente si perde`, async ({ openTab }) => {
    const page = await foglio(openTab);
    await scrivi(page, ['- a', 'bb', 'c']);
    await salvaERicarica(page);
    await svuota(page, 'bb');
    await page.keyboard.type(`${seq}mezzo`);
    const m = tag === 'ol' ? '<ol><li>mezzo</li></ol>' : `<${tag}>mezzo</${tag}>`;
    const atteso = `<ul><li>a</li></ul>${m}<ul><li>c</li></ul>`;
    expect(await html(page)).toBe(atteso);
    await salvaERicarica(page);
    expect(await html(page)).toBe(atteso);
  });
}

test('Annulla dopo la conversione ridà anche il testo tolto prima, dal titolo e dalla voce', async ({ openTab }) => {
  const page = await foglio(openTab);
  for (const [righe, t, seq] of [[FOGLIO, 'Secondo', '- x'], [['- a', 'bb', 'c'], 'bb', '# x'], [['sopra', '> citata'], 'citata', '1. x']]) {
    await scrivi(page, righe);
    await salvaERicarica(page);
    const prima = await html(page);
    await svuota(page, t);
    await page.keyboard.type(seq);
    expect(await html(page)).not.toBe(prima);
    for (let i = 0; i < 25 && (await html(page)) !== prima; i++) await page.keyboard.press('Control+z');
    expect(await html(page), seq).toBe(prima);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await salvaERicarica(page);
    await page.evaluate(() => { document.getElementById('doc').innerHTML = '<p><br></p>'; });
    await page.locator('#doc').click();
  }
});

test('un titolo con la sezione chiusa che diventa elenco non lascia nascosto quello che stava sotto', async ({ openTab }) => {
  const page = await foglio(openTab);
  await scrivi(page, FOGLIO);
  await salvaERicarica(page);
  await page.locator('#doc h2 .ed-collapse-toggle').click();
  await expect(page.getByText('sotto il secondo', { exact: true })).toBeHidden();
  await svuota(page, 'Secondo');
  await page.keyboard.type('- voce');
  await expect(page.getByText('sotto il secondo', { exact: true })).toBeVisible();
  await expect(page.locator('#doc li')).toHaveText(['voce']);
});

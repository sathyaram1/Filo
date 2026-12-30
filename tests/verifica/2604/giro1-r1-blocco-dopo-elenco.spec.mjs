// Giro 1 di #2604, rilievo 1: l'elenco aperto al posto di un titolo o di una citazione non tocca il blocco che viene dopo.
import { test, expect } from '../../fixtures/electron.mjs';

const html = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  c.querySelectorAll('[class=""]').forEach((b) => b.removeAttribute('class'));
  return c.innerHTML.replaceAll('&nbsp;', ' ');
});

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

// Scrive il foglio, lo ricarica, svuota coi tasti il blocco che dice `via` e ci scrive `nuovo`.
async function prepara(openTab, righe, via, nuovo) {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  await scrivi(page, righe);
  await salvaERicarica(page);
  await page.locator('#doc').getByText(via, { exact: true }).click();
  await page.keyboard.press('End');
  for (let i = 0; i < via.length; i++) await page.keyboard.press('Backspace');
  await scrivi(page, nuovo);
  return page;
}

test('r1 titolo centrato e svuotato: la riga dopo non si centra', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.locator('#doc').click();
  await page.evaluate(() => {
    const d = document.getElementById('doc');
    d.innerHTML = '<h2 style="text-align:center"><br></h2><p>testo</p>';
    getSelection().collapse(d.firstChild, 0);
  });
  await page.keyboard.type('- latte');
  expect(await html(page)).toBe('<ul><li>latte</li></ul><p>testo</p>');
});

for (const [da, segno] of [['titolo', '## '], ['citazione', '> '], ['riga normale', '']]) {
  for (const [seq, el] of [['- ', 'ul'], ['1. ', 'ol']]) {
    test(`r1 ${da} svuotato sopra un elenco, con «${seq}»: le voci scritte ci sono ancora dopo il salvataggio`, async ({ openTab }) => {
      const page = await prepara(openTab, [`${segno}Spesa`, '- pane', 'uova'], 'Spesa', [`${seq}latte`, 'burro']);
      await expect(page.locator('#doc')).toContainText('burro');
      await salvaERicarica(page);
      // Due elenchi vicini o uno solo vanno bene tutti e due: conta che nessuna voce sparisca.
      expect(await page.locator('#doc > * > li').allTextContents()).toEqual(['latte', 'burro', 'pane', 'uova']);
      expect(await page.locator(`#doc > ${el}`).first().textContent()).toContain('latteburro');
    });
  }

  test(`r1 ${da} svuotato sopra un titolo: il titolo dopo resta un titolo`, async ({ openTab }) => {
    const page = await prepara(openTab, ['sopra', `${segno}Spesa`, '## Secondo', 'testo'], 'Spesa', ['- latte']);
    const atteso = '<p>sopra</p><ul><li>latte</li></ul><h2>Secondo</h2><p>testo</p>';
    await salvaERicarica(page);
    expect(await html(page)).toBe(atteso);
  });
}

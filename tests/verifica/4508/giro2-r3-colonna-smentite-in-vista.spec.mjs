// #4508, giro 2: le tre colonne del guardiano sono «sempre visibili» (pagina di disegno). La spiegazione sotto «Senza
// risposta», su una riga sola, allarga quella colonna e spinge «Smentite» fuori dalla vista.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriContatori } from './_contatoriFinti.mjs';

test('r3 «Smentite» si vede senza scorrere la tabella di lato', async ({ app, openTab }) => {
  const page = await apriContatori(app, openTab);
  const fuori = await page.evaluate(() => {
    const s = [...document.querySelectorAll('#mgCtAzioni th')].find((x) => x.textContent.startsWith('Smentite'));
    let box = s.closest('table').parentElement;
    while (box && getComputedStyle(box).overflowX === 'visible') box = box.parentElement;
    return Math.round(s.getBoundingClientRect().right - box.getBoundingClientRect().right);
  });
  expect(fuori).toBeLessThanOrEqual(1);
});

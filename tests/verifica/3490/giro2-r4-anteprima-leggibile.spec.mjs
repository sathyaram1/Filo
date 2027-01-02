import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { apri } from './aiuti.mjs';

test('r4 — la nota mostrata passando sul rimando si legge: le lettere sono grandi quasi come sul foglio', async ({ app }) => {
  await home(app);
  const p = await apri(app, [
    { testi: [[60, 600, 12, 'Vai alla nota']], link: [[55, 592, 140, 616, 2]] },
    { testi: [[60, 780, 10, 'HHHHHHHHHHHHHHHH']] },
  ]);
  await p.waitForTimeout(800);
  await p.locator('.page[data-page-number="1"] .linkAnnotation a').hover();
  const box = p.locator('.pdf-anteprima');
  await expect(box).toBeVisible();
  // L'altezza delle H disegnate, in punti dello schermo: su un carattere 10 sono 7 decimi.
  const { h, scala } = await p.evaluate(() => {
    const c = document.querySelector('.pdf-anteprima canvas');
    const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let righe = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4] < 110 && data[(y * width + x) * 4 + 3] > 200) { righe += 1; break; }
    return { h: righe / (c.height / c.getBoundingClientRect().height), scala: document.querySelector('.page[data-page-number="1"]').getBoundingClientRect().width / 595 };
  });
  expect(h, 'la nota si vede').toBeGreaterThan(2);
  expect(h).toBeGreaterThan(7.2 * scala * 0.7);
});

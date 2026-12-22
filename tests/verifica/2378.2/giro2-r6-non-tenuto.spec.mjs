// #2378.2 giro 2 — un commento normale che Filo scambia per un documento, o che scarta per l'ancora nell'indirizzo, si
// conserva come gli altri.
import { test, expect } from '../../fixtures/electron.mjs';
import { pagina, quanti } from './aiuti.mjs';

test('r6 tre commenti aperti sotto tre post: il testo si conserva', async ({ app, openTab, testServer }) => {
  const post = (t) => `<article><p>${t}</p><div><div class="c" contenteditable="true" aria-label="Scrivi un commento" style="width:400px;min-height:40px;border:1px solid #999"></div></div></article>`;
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px">${post('La ricetta della torta di mele della nonna Caterina')}${post('Domani il treno per Bologna parte alle sette dal binario tre')}${post('Il concerto in piazza è rimandato a sabato per la pioggia')}</body>`);
  await page.locator('.c >> nth=1').click();
  await page.keyboard.type('prendo quello dopo');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(1);
});

test('r6 pagina aperta sull\'ancora dei commenti: il testo si conserva', async ({ app, openTab, testServer }) => {
  const page = await openTab(`${testServer.html(pagina())}#commenti`);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#box').click();
  await page.keyboard.type('bella ricetta');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(1);
});

// Giro 2 di #3254, rilievo 3: mentre si giudica non si vede niente, e il secondo clic apre la scheda due volte.
import { test, expect } from '../../fixtures/electron.mjs';
import { NEGOZIO, su, modello, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [NEGOZIO] });

test('r3 chi riclicca mentre si giudica si ritrova una scheda sola', async ({ app, openTab, testServer }) => {
  await modello(app, 'voluta', 900);
  const meta = su(testServer.html('<title>PAGAMENTO</title>'), NEGOZIO);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${meta}')`, 'Carrello'), { pubblico: true }));
  await page.click('#b');
  await page.waitForTimeout(500);
  await page.click('#b');
  await page.waitForTimeout(3000);
  expect((await schede(app)).filter((u) => u.includes(NEGOZIO))).toEqual([meta]);
});

// #3497 giro 1, r2: «Riprova» sta sotto l'immagine non riuscita, quindi ridisegna quella.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, foto } from './finto.mjs';

let f;
test.beforeAll(async () => { f = await accendi(); });
test.beforeEach(() => { f.nuovo(); });
test.afterAll(() => f.spegni());

test('r2 con due disegni non riusciti «Riprova» sotto il primo rifà il primo', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  const h = await home(app);
  f.stato.esito = 'rotto';
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(1, { timeout: 30_000 });
  await chiedi(h, 'disegnami un cane');
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(2, { timeout: 30_000 });
  f.stato.esito = 'ok';
  await h.locator('.dash-riprova-immagine').first().click();
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  expect(f.stato.immagini.at(-1).prompt).toBe('un gatto');
});

test('r2 due immagini nella stessa richiesta: quella non riuscita ha il suo «Riprova» anche se l\'altra è venuta', async ({ app }) => {
  test.setTimeout(120_000);
  await f.prepara(app);
  const h = await home(app);
  f.stato.rotte = ['un gatto'];
  await chiedi(h, 'disegnami un gatto + un cane');
  await expect(foto(h)).toHaveCount(1, { timeout: 30_000 });
  await expect(h.locator('.dash-riprova-immagine')).toHaveCount(1);
});

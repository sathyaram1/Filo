import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { avvia, ferma, RADICE } from './avvio.mjs';

test.afterEach(({ app }) => ferma(app));

test('r1 con «avvisami solo al 30» la riga della home non offre un tasto che non fa niente', async ({ app }) => {
  await avvia(app, { windows: true });
  const page = await home(app);
  await expect(page.locator('.dash-carta', { hasText: 'Da ora ti avviso io della batteria' })).toBeVisible({ timeout: 8000 });
  await app.evaluate((_, radice) => globalThis.process.getBuiltinModule('module').createRequire(radice)('./src/main/services/impostazioniEffettive.js')
    .applySettingsUpdate({ avvisiCentro: { soglie: [30], ogniUno: 0 } }).then(() => true), RADICE);
  const carta = page.locator('.dash-carta', { hasText: 'Ti avvisa anche Windows' });
  await expect(carta).toBeVisible({ timeout: 8000 });
  const annulla = carta.getByRole('button', { name: 'Annulla' });
  // Va bene anche che il tasto non ci sia; se c'è, torna ad avvisare Filo e Windows tace.
  if (await annulla.count()) {
    await annulla.click();
    await expect.poll(() => app.evaluate(() => globalThis.__tace), { timeout: 5000 }).toBe(true);
  }
});

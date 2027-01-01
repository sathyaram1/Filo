import { test, expect } from '../../fixtures/electron.mjs';
import { avvia, collegati, mostrati, ferma, CUFFIE } from './avvio.mjs';

test.afterEach(({ app }) => ferma(app));

test('r3 cuffie collegate all\'80%: nome e carica, senza la barra dietro il nome, come nel mockup approvato', async ({ app }) => {
  await avvia(app);
  await collegati(app, []);
  await collegati(app, [CUFFIE]);
  await expect.poll(() => mostrati(app), { timeout: 8000 }).toEqual(['collegato']);
  const avviso = app.windows().find((w) => w.url().includes('avviso-centro'));
  await expect(avviso.locator('.notizia i')).toHaveText('80%');
  expect(await avviso.locator('.notizia u').evaluate((u) => u.getBoundingClientRect().width)).toBe(0);
});

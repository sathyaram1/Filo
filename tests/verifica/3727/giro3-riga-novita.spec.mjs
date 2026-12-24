// #3727, dopo il riallineamento: la riga del lavoro e quelle arrivate da main si leggono tutte nella pagina Novità.
import { test, expect } from '../../fixtures/electron.mjs';

test('nella pagina Novità la 0.3.41 porta la riga del lavoro, e la 0.3.40 tutte le sue', async ({ app, openTab }) => {
  const attese = await app.evaluate(({ app: a }) => {
    a.getVersion = () => '0.3.41';
    const b = globalThis.SN_PATCH_NOTES.NOTES.find((n) => n.version === '0.3.40');
    return (b.features || []).length + (b.fixes || []).length;
  });
  expect(attese).toBe(7);
  const page = await openTab('filo://novita/novita.html');
  await page.waitForFunction(() => document.body.dataset.pronto === '1', null, { timeout: 10_000 });
  await expect(page.locator('section[data-versione="0.3.41"] .nv-riga')).toHaveCount(1);
  await expect(page.locator('section[data-versione="0.3.41"] .nv-riga')).toContainText('già inviato non ricompare più');
  await expect(page.locator('section[data-versione="0.3.40"] .nv-riga')).toHaveCount(attese);
  await expect(page.locator('.nv-riga', { hasText: 'già inviato non ricompare più' })).toHaveCount(1);
});

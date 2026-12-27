// #2120, giro 2, rilievo 2: su Mac la carta della versione buona porta alla pagina che dà ancora la ritirata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r2 su Mac «Scarica Filo» della versione buona non apre la pagina che dà la ritirata', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const { finto } = globalThis.__filoUpdater.perProva({ piattaforma: 'darwin', versione: '0.3.10', ritirate: ['0.3.12'], avvisoVero: false });
    await globalThis.__filoUpdater.aggiornaRitirate();
    // La sostituta trovata al posto della 0.3.12, che su Mac non si installa da sola.
    finto.emit('update-available', { version: '0.3.11', tag: 'v0.3.11', files: [{ url: 'Filo.zip', sha512: 'x' }] });
    finto.emit('error', new Error('firma rifiutata'));
  });
  const carta = page.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: '0.3.11' });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  await carta.locator('.dash-carta-az.principale').click();
  const indirizzi = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.map((t) => String(t.url || '')).filter((x) => /^https:/.test(x));
  });
  await expect.poll(async () => (await indirizzi()).length).toBe(1);
  expect((await indirizzi())[0]).toContain('0.3.11');
});

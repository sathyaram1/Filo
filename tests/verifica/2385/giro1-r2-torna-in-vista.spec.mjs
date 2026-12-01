// Verifica #2385, giro 1: una pagina uscita dalla vista e chiusa riparte da capo quando torna, senza dire che non risponde.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const vive = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});

test('r2 una pagina che esce dalla vista e torna riparte, e non risulta ferma', async ({ app }) => {
  const P = '<!doctype html><body style="margin:0;font:15px system-ui"><div style="height:200px;background:#f3e3cc">una pagina</div></body>';
  const page = await home(app);
  try {
    // Dopo la pagina una risposta lunga: la pagina va a più di uno schermo di distanza, e si chiude.
    const lunga = Array.from({ length: 150 }, (_, i) => `Riga ${i + 1} di una risposta lunga.`).join('\n\n');
    await modelloFinto(app, [{ text: '', toolCalls: [pagina('p1', P, 'Una')] }, { text: lunga }]);
    await chiedi(page, 'una pagina');
    const posto = page.locator('.dash-bubble-filo .dash-pagina');
    await expect.poll(() => vive(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await vive(app);
    await expect(page.getByText('Riga 150 di una risposta lunga.')).toHaveCount(1, { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1500));
    await page.getByText('Riga 150 di una risposta lunga.').evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await expect.poll(() => posto.evaluate((el) => el.getBoundingClientRect().bottom), { timeout: 5000 }).toBeLessThan(-2000);
    await expect.poll(() => vive(app), { timeout: 10000 }).toEqual([]);
    await new Promise((r) => setTimeout(r, 1500));
    // Torna in vista: riparte da capo.
    await posto.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => vive(app), { timeout: 10000 }).toEqual([id]);
    await expect(page.locator('.dash-pagina-ferma')).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

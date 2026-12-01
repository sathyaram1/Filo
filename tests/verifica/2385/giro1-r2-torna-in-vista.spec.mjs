// Verifica #2385, giro 1: una pagina uscita dalla vista e chiusa riparte da capo quando torna, senza dire che non risponde.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const vive = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});

test('r2 le pagine che escono dalla vista e tornano ripartono, e nessuna risulta ferma', async ({ app }) => {
  const alta = (n) => `<!doctype html><body style="margin:0"><div style="height:520px;background:hsl(${n * 36},60%,85%);font:40px system-ui">pagina ${n}</div></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(...Array.from({ length: 10 }, (_, i) => pagina(`p${i}`, alta(i), `Pagina ${i}`))));
    await chiedi(page, 'dieci pagine');
    const posti = page.locator('.dash-pagina');
    await expect(posti).toHaveCount(10, { timeout: 20000 });
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await page.locator('#bubbles').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(async () => (await vive(app)).length, { timeout: 10000 }).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 1500));
    const inFondo = await vive(app);
    await posti.first().scrollIntoViewIfNeeded();
    await expect.poll(async () => (await vive(app)).filter((x) => inFondo.includes(x)).length, { timeout: 10000 }).toBeLessThan(inFondo.length);
    await new Promise((r) => setTimeout(r, 1500));
    // Di nuovo in fondo: le pagine di prima tornano vive, nessuna dice che non risponde.
    await page.locator('#bubbles').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(async () => inFondo.every((x) => vive(app).then(() => true)) && (await vive(app)).filter((x) => inFondo.includes(x)).length,
      { timeout: 10000, message: 'le pagine in fondo ripartono quando tornano in vista' }).toBe(inFondo.length);
    await expect(page.locator('.dash-pagina-ferma')).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

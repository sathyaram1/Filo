// Verifica di #3305, giro 3, r2: finché la configurazione dei modelli non è arrivata, il tasto destro aspetta una
// lettura dalla rete prima di aprire il menu. Con il server che non risponde il menu arriva dopo il tetto della lettura.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { stratoConMenu } from '../../helpers/menuContestuale.mjs';

let server;
const appese = [];

test.beforeAll(async () => {
  // config/models non risponde mai (rete che tace): ogni lettura finisce sul tetto di attesa.
  server = createServer((req, res) => {
    if (req.url.split('?')[0] === '/config/models') { appese.push(res); return; }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  for (const r of appese) { try { r.destroy(); } catch (_) {} }
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
});

test('r2 il tasto destro apre il menu subito anche senza configurazione dei modelli', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    delete globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' } });
  });
  const h = await home(app);
  await chiedi(h, 'ciao');
  const bolla = h.locator('.dash-bubble-filo', { hasText: 'Non riesco a scaricare' }).last();
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  // Passato il freno delle riletture, come chi legge la frase e poi fa tasto destro.
  await h.waitForTimeout(2500);
  const t0 = Date.now();
  await bolla.click({ button: 'right' });
  // Il menu arriva comunque: si misura quando.
  await stratoConMenu(h, { timeout: 20_000 });
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'tempo', description: `tasto destro → menu in ${ms} ms` });
  expect(ms, `il menu è arrivato dopo ${ms} ms`).toBeLessThan(2000);
});

// #1871 giro 2 — esplorazione: il punto della frase dopo «localhost:porta» nella chat, apertura e bottone.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const naviga = (id, url) => ({ id, name: 'NAVIGA', arguments: JSON.stringify({ url }) });
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});

test.afterEach(async ({ app }) => { await ripristina(app); });

for (const coda of ['.', '']) {
  test(`localhost con la porta e «${coda}» in fondo: si apre e il bottone in chat lo riapre`, async ({ app, testServer }) => {
    test.setTimeout(90_000);
    const scritto = testServer.html('<title>Server</title><p>pronto</p>').replace('http://127.0.0.1', 'localhost');
    const pagina = `http://${scritto}`;
    await modelloFinto(app, [{ text: 'Apro.', toolCalls: [naviga('n1', `${scritto}${coda}`)] }]);
    const page = await home(app);
    await chiedi(page, `apri ${scritto}`);
    await expect.poll(async () => (await schede(app)).filter((u) => u === pagina).length, { timeout: 15_000 }).toBe(1);
    const bottone = page.locator('a.dash-action-link-chip');
    await expect(bottone).toHaveCount(1, { timeout: 15_000 });
    await expect(bottone).toHaveAttribute('href', pagina);
  });
}

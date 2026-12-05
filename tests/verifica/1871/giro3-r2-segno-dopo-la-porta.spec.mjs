// #1871 giro 3 — un segno di fine frase attaccato a «nome:porta» non è dell'indirizzo: la pagina si apre come dalla
// barra, e il modello non si sente dire «bloccato per sicurezza» né «aperta» per una scheda vuota.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const naviga = (id, url) => ({ id, name: 'NAVIGA', arguments: JSON.stringify({ url }) });
const esito = async (app, id) => {
  for (const giro of await chiamateAlModello(app)) {
    const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === id);
    if (m) return String(m.content || '');
  }
  return '';
};
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } });
});

test.afterEach(async ({ app }) => { await ripristina(app); });

test('r2 «localhost:porta)» chiesto all\'assistente si apre, senza «bloccato per sicurezza»', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const porta = testServer.html('<title>Server</title>').replace('http://127.0.0.1', 'localhost').split('/')[0];
  await modelloFinto(app, [{ toolCalls: [naviga('p1', `${porta})`)] }, { text: 'Fatto.' }]);
  const page = await home(app);
  await chiedi(page, `apri il server (${porta})`);
  await expect.poll(() => esito(app, 'p1'), { timeout: 15_000 }).not.toBe('');
  expect(await esito(app, 'p1')).not.toContain('bloccato per sicurezza');
  await expect.poll(async () => (await schede(app)).some((u) => u.startsWith(`http://${porta}/`)), { timeout: 15_000 }).toBe(true);
});

test('r2 «http://localhost:porta.» chiesto all\'assistente apre la pagina, non una scheda ferma', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const porta = testServer.html('<title>Server</title>').replace('http://127.0.0.1', 'localhost').split('/')[0];
  await modelloFinto(app, [{ toolCalls: [naviga('p2', `http://${porta}.`)] }, { text: 'Fatto.' }]);
  const page = await home(app);
  await chiedi(page, `apri http://${porta}.`);
  await expect.poll(() => esito(app, 'p2'), { timeout: 15_000 }).not.toBe('');
  await expect.poll(async () => (await schede(app)).some((u) => u.startsWith(`http://${porta}/`)), { timeout: 15_000 }).toBe(true);
});

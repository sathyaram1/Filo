// #1871 giro 6 — un indirizzo di una pagina fra apici inversi o virgolette, chiesto all'assistente, si apre come un
// percorso fra virgolette è il suo file: mai «non è un indirizzo».

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const naviga = (id, url) => ({ id, name: 'NAVIGA', arguments: JSON.stringify({ url }) });
const esitoPerIlModello = async (app, id) => {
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

test('r1 un indirizzo fra apici inversi o virgolette chiesto all\'assistente si apre', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const pagina = testServer.html('<title>Bacheca</title><p>pronto</p>');
  const locale = pagina.replace('http://127.0.0.1', 'localhost');
  await modelloFinto(app, [
    { toolCalls: [naviga('a1', `\`${pagina}\``), naviga('a2', `"${locale}"`)] },
    { text: 'Fatto.' },
  ]);
  const page = await home(app);
  await chiedi(page, `apri ${pagina} e ${locale}`);
  await expect.poll(() => esitoPerIlModello(app, 'a1'), { timeout: 15_000 }).not.toBe('');
  const a1 = await esitoPerIlModello(app, 'a1');
  const a2 = await esitoPerIlModello(app, 'a2');
  expect(a1, 'fra apici inversi').not.toContain('non è un indirizzo');
  expect(a2, 'fra virgolette').not.toContain('non è un indirizzo');
  expect(await schede(app)).toContain(pagina);
  expect(await schede(app)).toContain(`http://${locale}`);
});

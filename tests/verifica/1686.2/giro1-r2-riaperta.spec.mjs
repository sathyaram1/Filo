// #1686.2, giro 1 — la musica di un lettore fuori dal documento, in una scheda chiusa e poi chiesta in chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { ascoltaEFerma, rimettila, STACCATA } from './aiuti.mjs';

test('r2 la scheda chiusa col lettore fuori dal documento, riaperta da «rimettimi la musica», riparte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const musica = await testServer.openReady(openTab, STACCATA);
  const url = musica.url();
  await ascoltaEFerma(app, musica);
  const schede = async () => (await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs;
  await shell.evaluate((x) => window.filoShell.tabs.close(x), (await schede()).find((t) => t.url === url).id);
  await expect.poll(async () => (await schede()).some((t) => t.url === url)).toBe(false);
  await rimettila(app, shell, chat);
  await expect.poll(async () => (await schede()).filter((t) => t.url === url).length, { timeout: 10_000 }).toBe(1);
  const suona = async () => {
    for (const w of app.windows()) { try { if (w.url() === url && !(await w.evaluate(() => a.paused))) return true; } catch (_) {} }
    return false;
  };
  await expect.poll(suona, { timeout: 15_000 }).toBe(true);
  await ripristina(app);
});

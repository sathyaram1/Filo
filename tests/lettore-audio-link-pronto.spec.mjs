// Il link a un audio che Filo ha già aperto di nascosto prima del clic (#1986): al clic c'è il lettore di Filo (#3492).

import { test, expect } from './fixtures/electron.mjs';
import { musica } from './helpers/audioDiProva.mjs';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

test('un link a un audio preparato prima del clic si apre nel lettore', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
    globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
  });
  const url = testServer.asset(musica(12), 'audio/wav');
  const pagina = await testServer.openReady(openTab, `<a id="v" style="display:block;height:30px" href="${url}">ascolta</a>`);
  const b = await pagina.locator('#v').boundingBox();
  await pagina.mouse.move(b.x + 20, b.y + 10);
  await expect.poll(() => app.evaluate(({ BrowserWindow, webContents }, u) => {
    const mie = new Set(BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs?.tabs || []).map((t) => t.view.webContents.id)));
    return webContents.getAllWebContents().some((wc) => !mie.has(wc.id) && wc.getURL() === u && !wc.isLoading());
  }, url), { timeout: 15_000, message: 'la pagina non si è preparata' }).toBe(true);
  await pagina.mouse.down();
  await pagina.mouse.up();
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://audio/audio.html')), { timeout: 15_000, message: 'al clic resta il lettore del browser' }).toBe(true);
});

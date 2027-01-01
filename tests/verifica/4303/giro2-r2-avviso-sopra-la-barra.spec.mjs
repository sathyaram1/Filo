// #4303 giro 2, rilievo 2: un avviso di Filo non copre la barra, come nella home non copre la casella.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

test('r2 un avviso sta sopra la barra e non sul tasto Invia', async ({ app, openTab, testServer, avvisi }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Articolo</title><body><p>Testo</p></body>');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
  await tastieraAllaPagina(app);
  await batti(app, [...'ciao']);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.barraVisibile())).toBe(true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents.send('shell:toast', { text: 'Un avviso di Filo abbastanza lungo da andare a capo nella sua carta in basso a destra', opts: { durationSec: 12 } }));
  const carta = (await avvisi()).locator('.shell-notif.show').last();
  await expect(carta).toBeVisible();
  await expect.poll(async () => {
    const r = await carta.boundingBox();
    const { avviso, barra } = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      return {
        avviso: w.contentView.children.find((v) => v.webContents && v.webContents.getURL().startsWith('filo://shell/avvisi')).getBounds(),
        barra: w._filoTabs.chatAccanto.vista.getBounds(),
      };
    });
    const x = avviso.x + r.x;
    const fondo = avviso.y + r.y + r.height;
    return x >= barra.x + barra.width || fondo <= barra.y + 8;
  }, { timeout: 4000, message: 'l’avviso non sta sulla barra' }).toBe(true);
});

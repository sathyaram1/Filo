import { test, expect, apri } from './helpers/reteFinta.mjs';

test('prova insertCSS', async ({ app, shell, rete }) => {
  const su = rete.pagina('sito.test', '/r', '<p id="testo">ciao</p>');
  await apri(app, shell, su);
  let tab = null;
  await expect.poll(() => Boolean(tab = app.windows().find((w) => w.url() === su))).toBe(true);
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL().includes('sito.test')).view.webContents.id);
  const k = await app.evaluate(({ webContents }, id) => webContents.fromId(id).insertCSS('#testo { display: none !important; }', { cssOrigin: 'user' }), id);
  console.log('PROVA chiave', k, await tab.locator('#testo').isVisible());
  await app.evaluate(({ webContents }, [id, k]) => webContents.fromId(id).removeInsertedCSS(k), [id, k]);
  await tab.waitForTimeout(300);
  console.log('PROVA dopo remove user', await tab.locator('#testo').isVisible());
  const k2 = await app.evaluate(({ webContents }, id) => webContents.fromId(id).insertCSS('#testo { display: none !important; }'), id);
  console.log('PROVA author', k2, await tab.locator('#testo').isVisible());
  await app.evaluate(({ webContents }, [id, k]) => webContents.fromId(id).removeInsertedCSS(k), [id, k2]);
  await tab.waitForTimeout(300);
  console.log('PROVA dopo remove author', await tab.locator('#testo').isVisible());
});

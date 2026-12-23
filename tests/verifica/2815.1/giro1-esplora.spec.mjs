import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { prepara, apri, zoom } from './aiuto.mjs';

test('esplora incognito', async () => {
  test.setTimeout(120_000);
  const f = await prepara();
  try {
    await apri(f, f.url('uno.test', 'a'));
    await zoom(f, f.url('uno.test', 'a'), 150);
    await f.shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => f.app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)), { timeout: 10_000 }).toBe(true);
    const stato = () => f.app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs;
      return { inc: tm._zoomPerSito.ospiti().map((o) => [o, tm._zoomPerSito.livello(o)]), norm: globalThis.SN_ZOOM_PER_SITO.normale.ospiti(), z: tm.tabs.map((t) => [t.url, t.view && t.view.webContents.getZoomFactor()]) };
    });
    await f.app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(x, { activate: true }); }, f.url('uno.test', 'inc'));
    await new Promise((r) => setTimeout(r, 2500));
    await f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.applicaZoom({ percentuale: 200 }).then(() => 1));
    await new Promise((r) => setTimeout(r, 500));
    console.log('ESPLORA', JSON.stringify(await stato()));
    console.log('ESPLORA', await f.app.evaluate(() => globalThis.SN_IL_FILO.cancellaPeriodo({ da: null, a: null, sito: 'uno.test' }, { incognito: true })));
    await new Promise((r) => setTimeout(r, 800));
    console.log('ESPLORA', JSON.stringify(await stato()));
  } finally { await chiudiApp(f.app); await f.chiudiSiti(); }
});

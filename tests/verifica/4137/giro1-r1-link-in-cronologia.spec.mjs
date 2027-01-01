import { test, expect } from '../../fixtures/electron.mjs';
import { serverLento } from '../../helpers/serverLento.mjs';

const comanda = (app, comando) => app.evaluate(({ BrowserWindow }, action) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  return globalThis.SN_EXECUTE_FILO_ACTION(action, { sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
}, { type: 'COMANDO_FINESTRA', comando });

test('r1: il collegamento di uno scaricamento copiato chiedendolo a Filo resta nella cronologia degli appunti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const srv = await serverLento('crono-4137.pdf');
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/parole.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    await expect.poll(async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
      .find((r) => r.filename === 'crono-4137.pdf')?.state, { timeout: 15_000 }).toBe('progressing');
    await page.waitForTimeout(2_500);
    expect((await comanda(app, 'download_link')).executed).toBe(true);
    const url = `${srv.base}/parole.pdf`;
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(url);
    await expect.poll(() => app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).map((v) => v.text)), { timeout: 10_000 }).toContain(url);
    await comanda(app, 'download_cancel');
  } finally {
    await srv.close();
  }
});

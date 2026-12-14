import { test } from '../../fixtures/electron.mjs';

test('esplora tema sistema', async ({ app }) => {
  await app.evaluate((_e) => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'system' }));
  const nt = await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; return { src: nativeTheme.themeSource, dark: nativeTheme.shouldUseDarkColors }; });
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.openTab('filo://downloads/downloads.html'));
  await new Promise((r) => setTimeout(r, 3000));
  const info = await app.evaluate(async ({ BrowserWindow }, idScheda) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((x) => x.id === idScheda);
    const pag = await t.view.webContents.executeJavaScript(`({ mm: matchMedia('(prefers-color-scheme: dark)').matches, tema: document.documentElement.dataset.snTheme, iniz: window.SN_TEMA_INIZIALE, pt: window.SN_PAGE_THEME, bg: getComputedStyle(document.body).backgroundColor })`);
    return { vista: t.view._filoSfondo, pag };
  }, id);
  const home = await app.evaluate(async ({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://newtab'));
    return wc ? wc.executeJavaScript(`({ mm: matchMedia('(prefers-color-scheme: dark)').matches, tema: document.documentElement.dataset.snTheme })`) : null;
  });
  console.log('ESPLORA', JSON.stringify({ nt, info, home }));
});

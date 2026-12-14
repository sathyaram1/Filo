import { test } from '../../fixtures/electron.mjs';

test('esplora spia', async ({ app }) => {
  await app.evaluate(({ app: eapp }) => {
    globalThis.__dbg = [];
    eapp.on('web-contents-created', (_e, wc) => {
      try {
        wc.debugger.attach('1.3');
        globalThis.__dbg.push({ id: wc.id, attach: 'ok', url: wc.getURL() });
        wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__spia = location.href;' })
          .then((r) => globalThis.__dbg.push({ id: wc.id, add: r }))
          .catch((e) => globalThis.__dbg.push({ id: wc.id, addErr: String(e) }));
      } catch (e) { globalThis.__dbg.push({ id: wc.id, attachErr: String(e) }); }
      wc.on('did-start-navigation', (d) => globalThis.__dbg.push({ id: wc.id, nav: d && d.url }));
    });
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.openTab('filo://downloads/downloads.html'));
  await new Promise((r) => setTimeout(r, 3000));
  const out = await app.evaluate(async ({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://downloads'));
    const spia = wc ? await wc.executeJavaScript('window.__spia || null') : 'nessuna';
    return { dbg: globalThis.__dbg, spia, attaccato: wc && wc.debugger.isAttached() };
  });
  console.log('ESPLORA', JSON.stringify(out));
});

import { test, expect } from './fixtures/electron.mjs';
import { bersaglioDi } from './helpers/schede.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>x</title><p>x</p>');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ strumentiSviluppo: { enabled: true } }));
  await page.waitForTimeout(500);
  const id = await bersaglioDi(page);
  const r = await app.evaluate(async (electron, id) => {
    const wc = electron.webContents.getAllWebContents().find((w) => { try { return w.getOrCreateDevToolsTargetId() === id; } catch (_) { return false; } });
    const M = process.mainModule.require(process.mainModule.require('node:path').join(electron.app.getAppPath(), 'src', 'main', 'strumentiSviluppo.js'));
    const s = await globalThis.SN_STORAGE.getSettings();
    const out = { trovato: !!wc, web: wc && wc._filoPaginaWeb, interna: wc && wc._filoVistaInterna, url: wc && wc.getURL(), ammessa: M.ammessa(wc), imp: s.strumentiSviluppo };
    let errore = '';
    try { out.apri = M.apri(wc); } catch (e) { errore = String(e && e.stack); }
    out.errore = errore;
    await new Promise((r) => setTimeout(r, 2500));
    out.aperti = wc.isDevToolsOpened();
    out.dt = wc.devToolsWebContents ? wc.devToolsWebContents.getURL() : null;
    return out;
  }, id);
  console.log(JSON.stringify(r));
  expect(r.trovato).toBe(true);
});

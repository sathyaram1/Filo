import { test } from './fixtures/electron.mjs';

const CODICE = '482913';
for (const [nome, corpo] of [
  ['readonly', `<h1>I tuoi codici</h1><label>Codice di recupero: <input readonly value="${CODICE}"></label>`],
  ['otp', `<h1>Accesso</h1><p>Il tuo codice monouso è ${CODICE}. Non darlo a nessuno.</p><button>Continua</button>`],
]) {
  test(`debug ${nome}`, async ({ app, shell, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Banca</title></head><body>${corpo}</body></html>`);
    await page.waitForTimeout(3000);
    const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      globalThis.__log = [];
      const orig = tm.openHelp.bind(tm);
      tm.openHelp = (id) => {
        const t = tm.tabs.find((x) => x.id === id);
        globalThis.__log.push({ id, trovata: !!t, attiva: tm.activeId, coperta: t ? tm.avvisoSito.coperta() === t : null });
        const s = t.view.webContents.send.bind(t.view.webContents);
        t.view.webContents.send = (...a) => { globalThis.__log.push({ send: a[0], p: JSON.stringify(a[1]).slice(0, 200) }); return s(...a); };
        return orig(id);
      };
    });
    await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
    await page.waitForTimeout(1000);
    console.log('LOG', nome, JSON.stringify(await app.evaluate(() => globalThis.__log)));
    await page.waitForTimeout(4000);
    const stato = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs.find((x) => /^https?:/.test(x.url));
      let cop = null;
      try { cop = tm.avvisoSito.coperta() === t; } catch (e) { cop = String(e); }
      return { url: t.url, coperta: cop, strati: tm.riquadri?.strati?.size, sb: JSON.stringify(t._safebrowse || t.safebrowse || null).slice(0, 400) };
    });
    console.log('STATO', nome, JSON.stringify(stato));
    const { nelMondoDiFilo } = await import('./helpers/riquadri.mjs');
    const cont = await nelMondoDiFilo(app, page, () => {
      const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
      return {
        sopra: typeof globalThis.SN_RIQUADRI_SOPRA, sopraKeys: Object.keys(globalThis.SN_RIQUADRI_SOPRA || {}),
        sidebarQui: !!(T && T.trova('.sn-sidebar')), spento: self.__snFiloSpento,
        stato: globalThis.SN_SIDEBAR?.stato ? JSON.stringify(globalThis.SN_SIDEBAR.stato()) : 'no',
      };
    });
    console.log('CONT', nome, JSON.stringify(cont));
  });
}

import { test, expect } from './fixtures/electron.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  for (const n of ['A', 'B']) await openTab(testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    globalThis.__ctrltab = [];
    for (const e of [{ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] }, { type: 'keyDown', keyCode: 'Tab', modifiers: ['control'] }, { type: 'keyUp', keyCode: 'Tab', modifiers: ['control'] }, { type: 'keyUp', keyCode: 'Control', modifiers: [] }]) {
      t.view.webContents.sendInputEvent(e);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await new Promise((r) => setTimeout(r, 1000));
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__ctrltab)));
  console.log(JSON.stringify(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); return { ok: !!w._filoTabs._giroRecenti, aperto: w._filoTabs._giroRecenti.aperto }; })));
});

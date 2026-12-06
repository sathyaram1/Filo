import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });

test('web: archivio conserva Indietro?', async ({ app, openTab, testServer }) => {
  await home(app);
  const u2 = testServer.html('<title>Due</title><p>due</p>');
  const u1 = testServer.html(`<title>Uno</title><a id="a" href="${u2}">due</a>`);
  const p = await openTab(u1);
  await p.locator('#a').click();
  await expect(p).toHaveTitle('Due');
  const id = await tm(app, (t, u) => t.tabs.find((x) => x.url === u)?.id, u2);
  await tm(app, (t, i) => t.closeTab(i), id);
  let arch = null;
  await expect.poll(async () => (arch = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => x.url === u)?.id || null, u2))).toBeTruthy();
  await app.evaluate(async ({ BrowserWindow }, a) => {
    const v = (await globalThis.SN_ARCHIVED_TABS.list()).find((x) => x.id === a);
    return BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriDallArchivio(v);
  }, arch);
  let rid = null;
  await expect.poll(async () => (rid = await tm(app, (t, u) => t.tabs.find((x) => x.url === u)?.id || null, u2))).toBeTruthy();
  await new Promise((ok) => setTimeout(ok, 1500));
  await tm(app, (t, i) => t.goBack(i), rid);
  await new Promise((ok) => setTimeout(ok, 2000));
  console.log('WEB ARCHIVIO DOPO INDIETRO:', await tm(app, (t, i) => t.tabs.find((x) => x.id === i)?.url, rid), 'uno era', u1);
});

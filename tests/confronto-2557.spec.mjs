// Provvisorio: il prima e il dopo delle due schermate di #2557, con le stesse copie.
import { test } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriCronologia } from './helpers/cronologiaAppunti.mjs';

test('schermate', async ({ app, openTab, testServer }) => {
  const push = (text) => app.evaluate(async (_e, t) => globalThis.SN_HANDLE_MESSAGE(
    { type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: t } }, { url: 'filo://security/security.html' }), text);
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="padding:40px"><input id="campo" style="width:420px"></body></html>');
  await push('la prima');
  await push('la seconda');
  await app.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob(['vedi il sito'], { type: 'text/plain' }),
    'text/html': new Blob(['vedi <a href="https://esempio.test/">il sito</a>'], { type: 'text/html' }),
  })]));
  await page.waitForTimeout(1500);
  await apriCronologia(app, page, '#campo');
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-cfr-menu.png' });
  await page.locator('body').click({ position: { x: 700, y: 500 } });
  const sec = await openTab('filo://security/');
  await sec.locator('#sec-clip-list .sn-clip-item').first().waitFor();
  await sec.locator('#sec-clipboard').screenshot({ path: 'tests/.shots/2557-cfr-sicurezza.png' });
});

test('menu scuro', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: { theme: 'dark' } }, { url: 'filo://preferences/preferences.html' }));
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="padding:40px"><input id="campo" style="width:420px"></body></html>');
  await app.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob(['vedi il sito'], { type: 'text/plain' }),
    'text/html': new Blob(['vedi <a href="https://esempio.test/">il sito</a>'], { type: 'text/html' }),
  })]));
  await page.waitForTimeout(1500);
  await apriCronologia(app, page, '#campo');
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-cfr-menu-scuro.png' });
});

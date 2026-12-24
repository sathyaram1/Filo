import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriCronologia } from '../../helpers/cronologiaAppunti.mjs';

test('foto', async ({ app, openTab, testServer }) => {
  const pagina = await openTab('filo://security/');
  await app.evaluate(async () => {
    const MSG = globalThis.SN_MSG.MSG;
    for (const text of ['prima copia', 'vedi il sito']) {
      await globalThis.SN_HANDLE_MESSAGE({ type: MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text } }, { url: 'filo://security/security.html' });
    }
  });
  await expect(pagina.locator('#sec-clip-list .sn-clip-item')).toHaveCount(2);
  await pagina.locator('#sec-clipboard').screenshot({ path: 'tests/.shots/2557-foto-sicurezza.png' });
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="padding:40px"><input id="campo" style="width:420px"></body></html>');
  await app.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob(['vedi il sito'], { type: 'text/plain' }),
    'text/html': new Blob(['vedi <a href="https://esempio.test/">il sito</a>'], { type: 'text/html' }),
  })]));
  await apriCronologia(app, page, '#campo');
  await page.waitForTimeout(300);
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/2557-foto-menu.png' });
});

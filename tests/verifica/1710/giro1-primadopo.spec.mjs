// Verifica #1710, giro 1: la stessa schermata sul ramo e su main, per contare gli oggetti.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

test('sezione appunti e conferma di «Cancella oggi»', async ({ app, openTab }) => {
  for (const t of ['una cosa', 'https://example.org/x', 'altra']) {
    await app.evaluate(async (_e, x) => {
      await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: x } }, { url: 'filo://security/security.html' });
      const ora = new Date().toISOString();
      await globalThis.SN_ARCHIVED_TABS.archive({ url: `https://oggi.test/${encodeURIComponent(x)}`, title: x, openedAt: ora, closedAt: ora });
    }, t);
  }
  const sec = await openTab('filo://security/security.html');
  await expect(sec.locator('#sec-clip-list .sn-clip-item')).toHaveCount(3);
  await sec.locator('#sec-clip-clear').scrollIntoViewIfNeeded();
  await sec.waitForTimeout(400);
  await sec.screenshot({ path: 'tests/.shots/v1710pd-appunti.png' });
  await sec.locator('#sec-visite-oggi').click();
  await expect(sec.locator(CONFIRM_HOST)).toBeVisible();
  await sec.waitForTimeout(300);
  await sec.screenshot({ path: 'tests/.shots/v1710pd-oggi.png' });
  await sec.keyboard.press('Escape');
});

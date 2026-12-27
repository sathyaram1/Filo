import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from './helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from './helpers/confirm.mjs';
test('togli lo sfondo non mostra il comando per regolarlo', async ({ app }) => {
  const h = await home(app);
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'c1', name: 'impostazioni', arguments: JSON.stringify({ azione: 'aspetto', token: 'home.sfondo', valore: 'predefinito' }) }] }, { text: 'Tolto.' }]);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ themeTokens: { 'home.sfondo': `filo://icone/${'a'.repeat(40)}.jpg` } }));
  await chiedi(h, 'togli lo sfondo');
  await h.waitForTimeout(2500);
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  await h.waitForTimeout(2500);
  expect(await h.getByText('Quanto si vede l\'immagine di sfondo').count()).toBe(0);
});

// Verifica #2556, giro 8: il nome di un'azione omonima in Preferenze ripete sé stesso («Apri (aprire)»).
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 «Apri» e «Nascondi» si distinguono dalle omonime senza ripetersi', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { openTab: 'Alt+J', hide: 'Alt+K' } }, { scelta: true });
  });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = (id) => pref.locator(`#scorciatoieFilo [data-combinazione="${id}"]`);
  await expect(riga('openTab')).toContainText('Apri');
  await expect(riga('openTab')).not.toContainText('(aprire)');
  await expect(riga('hide')).not.toContainText('(nascondere)');
});

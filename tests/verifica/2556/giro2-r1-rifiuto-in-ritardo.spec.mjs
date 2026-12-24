// #2556 punto 4: «Se quella combinazione è già presa da Filo o dal sistema, lo dice subito e dice da cosa». Una presa non
// può diventare buona col tasto dopo: il rifiuto arriva alla pressione, senza l'attesa di un secondo tasto.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Prova</title></head><body style="padding:40px">
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p></body></html>`;
// Sotto l'attesa del secondo tasto (900 ms), con margine per una macchina carica: il rifiuto di «Shift+A» arriva in 15 ms.
const SUBITO_MS = 600;

test('r1 nel menu dell\'icona una combinazione già presa è rifiutata subito', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const condividi = menu.icona('share');
  await expect(condividi).toBeAttached();
  if (!(await condividi.isVisible())) await menu.piu.click();
  await condividi.click({ button: 'right' });
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Premi i tasti');
  await menu.tastiera.press('Control+T');
  await expect(menu.sottomenu.locator('.sn-menu-combinazione-no')).toContainText('Ctrl+T', { timeout: SUBITO_MS });
});

test('r1 in Preferenze una combinazione già presa è rifiutata subito', async ({ app, openTab }) => {
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J', search: 'Alt+K' } }, { scelta: true }); });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo [data-combinazione="share"]');
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+K');
  await expect(riga.locator('.sc-errore')).toContainText('«Cerca»', { timeout: SUBITO_MS });
});

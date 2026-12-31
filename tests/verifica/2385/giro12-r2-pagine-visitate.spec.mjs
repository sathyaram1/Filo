// Verifica #2385 giro 12, rilievo 2: le righe delle pagine visitate nella home restano righe sottili, senza il foglio
// bianco col bordo delle pagine che Filo scrive nelle bolle (stessa classe CSS per due cose).
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';

test('r1 le pagine visitate nella home restano righe sottili, anche col tema scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  mkdirSync('tests/.shots', { recursive: true });
  await home(app);
  for (const nome of ['orche che cacciano', 'balene', 'delfini']) {
    const p = await openTab(testServer.html(`<title>${nome}</title><p>${nome}</p>`));
    await p.waitForFunction((n) => document.title === n, nome);
  }
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).length)).toBe(3);
  const page = await openTab('filo://newtab/');
  const riga = page.locator('.dash-pagine').last();
  await expect(riga.locator('.dash-pagine-testo')).toHaveText('3 pagine, fra cui delfini');
  await riga.locator('.dash-pagine-testa').click();
  const voce = riga.locator('.dash-pagine-elenco > a', { hasText: 'balene' });
  await expect(voce).toBeVisible();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/giro11-visitate-chiaro.png' });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'tests/.shots/giro11-visitate-scuro.png' });
  const s = await voce.evaluate((a) => { const c = getComputedStyle(a); return { fondo: c.backgroundColor, bordo: c.borderTopWidth, sopra: c.marginTop, testo: c.color }; });
  console.log(JSON.stringify(s));
  expect(s.fondo, 'nessun foglio bianco dietro la riga').toBe('rgba(0, 0, 0, 0)');
  expect(s.bordo).toBe('0px');
  expect(s.sopra).toBe('0px');
});

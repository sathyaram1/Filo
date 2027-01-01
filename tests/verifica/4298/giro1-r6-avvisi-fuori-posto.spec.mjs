// #4298, verifica giro 1: chiusa la foto nella home, gli avvisi restano dove stavano con la barra della foto.
import { test, expect } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';

const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
const posto = (p) => p.evaluate(() => {
  const s = getComputedStyle(document.querySelector('.sn-toasts'));
  return [s.right, s.bottom].join(' ');
});

test('r6 chiusa la foto, un avviso nella home compare nel suo angolo', async ({ app, openTab }) => {
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await page.evaluate(() => { window.SN_POPUP.showToast('Avviso di prova', { duration: 60_000 }); });
  await expect(page.locator('.sn-toasts')).toContainText('Avviso di prova');
  const prima = await posto(page);
  await imgs.first().click();
  await pronta(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox.open')).toHaveCount(0);
  await page.evaluate(() => { window.SN_POPUP.showToast('Avviso dopo la foto', { duration: 60_000 }); });
  await expect(page.locator('.sn-toasts')).toContainText('Avviso dopo la foto');
  await expect.poll(() => posto(page)).toBe(prima);
});

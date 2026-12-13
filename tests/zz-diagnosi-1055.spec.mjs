// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi, statoDelloStrato } from './helpers/menuContestuale.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const collegamento = (page, nome) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][aria-label="${nome}"]`);
const postoDi = (page, nome) => collegamento(page, nome).evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));

for (const conMenu of [false, true]) {
  test(`trascino dopo ${conMenu ? 'un menu' : 'niente'}`, async ({ app }) => {
    const page = await home(app);
    await page.locator('#altroPiu').click({ button: 'right' });
    await menuDi(page).scegli('Aggiungi sito…');
    await page.locator('.dash-collegamento-campo input').fill('example.org');
    await page.keyboard.press('Enter');
    await expect(collegamento(page, 'example.org')).toBeVisible();
    if (conMenu) {
      await collegamento(page, 'example.org').click({ button: 'right' });
      await menuDi(page).scegli('Rinomina…');
      await page.locator('.dash-collegamento-campo input').fill('Esempio');
      await page.keyboard.press('Enter');
      await expect(collegamento(page, 'Esempio')).toBeVisible();
      await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
    }
    const nome = conMenu ? 'Esempio' : 'example.org';
    await page.evaluate(() => {
      window.__mut = [];
      const t0 = performance.now();
      new MutationObserver((l) => window.__mut.push(Math.round(performance.now() - t0) + ':' + l.length)).observe(document.querySelector('#altro'), { childList: true, subtree: true });
    });
    await page.waitForTimeout(2000);
    console.log('mutazioni', JSON.stringify(await page.evaluate(() => window.__mut)));
    console.log('prima', JSON.stringify(await page.evaluate(() => ({ focus: document.hasFocus(), aperto: globalThis.SN_MENU.isOpen(), attivo: document.activeElement?.outerHTML?.slice(0, 160) }))));
    await page.evaluate(() => {
      window.__ev = [];
      for (const t of ['dragstart', 'dragover', 'drop', 'dragend', 'pointerdown', 'mousedown']) {
        addEventListener(t, (e) => window.__ev.push(`${t}:${e.target?.getAttribute?.('aria-label') || e.target?.className}:presa=${!!document.querySelector('.presa')}`), true);
        addEventListener(t, (e) => window.__ev.push(`${t}-dopo:prevented=${e.defaultPrevented}:presa=${!!document.querySelector('.presa')}`), false);
      }
    });
    await collegamento(page, nome).dragTo(page.locator(`${GRIGLIA} .dash-altro-app[data-id="cerca"]`));
    await page.waitForTimeout(500);
    console.log('dopo', await postoDi(page, nome), JSON.stringify(await page.evaluate(() => [...new Set(window.__ev)])));
    await expect.poll(() => postoDi(page, nome)).toBe(0);
  });
}

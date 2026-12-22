// Quanto ci mette la spiegazione del tasto destro a comparire nel riquadro, dal clic alla prima parola e all'ultima.

import { expect } from '@playwright/test';
import { menuDi, superficieDelMenu } from './menuContestuale.mjs';

// Dal tasto destro (l'orologio è quello della macchina) alla prima parola della risposta e alla risposta intera.
export async function tempiDelRiquadro(page, id, { prima = 'La', ultima = 'ossigeno.' } = {}) {
  const strato = superficieDelMenu(page);
  await strato.evaluate(([p, u]) => {
    window.__tempi = {};
    window.__oss?.disconnect();
    const guarda = () => {
      const el = document.querySelector('.sn-menu-inline-explain');
      if (!el || el.classList.contains('sn-menu-inline-loading')) return;
      const t = el.textContent;
      if (!window.__tempi.prima && t.includes(p)) window.__tempi.prima = Date.now();
      if (!window.__tempi.intera && t.includes(u)) window.__tempi.intera = Date.now();
    };
    window.__oss = new MutationObserver(guarda);
    window.__oss.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  }, [prima, ultima]);
  await page.evaluate(() => { window.addEventListener('mousedown', (e) => { if (e.button === 2) window.__giu = Date.now(); }, { capture: true, once: true }); });
  const quando = Date.now();
  await page.locator(id).click({ button: 'right' });
  await expect.poll(() => strato.evaluate(() => window.__tempi.intera || 0), { timeout: 15_000 }).toBeGreaterThan(0);
  const t = await strato.evaluate(() => window.__tempi);
  const giu = await page.evaluate(() => window.__giu || 0) || quando;
  return { prima: t.prima - giu, intera: t.intera - giu };
}
export const chiudi = async (page) => { await page.keyboard.press('Escape'); await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0); };

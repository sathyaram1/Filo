// #1604: la pagina di un mazzo grande resta reattiva mentre si aggiungono e tolgono carte.

import { test, expect } from './fixtures/electron.mjs';
import { carteFinte, scryfallFinto, carteInCache, mazzoCon } from './helpers/mazzoGrande.mjs';

const CARTE = carteFinte(100);
const IDS = Object.keys(CARTE);

// Spie in pagina: task lunghi e riscritture intere della lista (un gruppo tolto da #deckList).
async function spie(page) {
  await page.evaluate(() => {
    window.__mg = { lunghi: [], riscritture: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__mg.lunghi.push(Math.round(e.duration)); })
      .observe({ type: 'longtask', buffered: false });
    new MutationObserver((recs) => {
      for (const r of recs) if ([...r.removedNodes].some((n) => n.classList && n.classList.contains('dk-group'))) window.__mg.riscritture += 1;
    }).observe(document.getElementById('deckList'), { childList: true });
  });
}

test('misura: 10 aggiunte e rimozioni su un mazzo da 100 carte', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await scryfallFinto(app, CARTE);
  await carteInCache(app, CARTE, { vecchieDiOre: 7 });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await mazzoCon(page, IDS);
  await page.waitForTimeout(1500);
  const richiestePrima = await app.evaluate(() => globalThis.__mgRichieste);
  await spie(page);

  await page.locator('#deckList .dk-row').nth(3).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  const tempi = [];
  for (let i = 0; i < 10; i += 1) {
    const atteso = i % 2 === 0 ? '99/100 carte' : '100/100 carte';
    const t0 = Date.now();
    await page.keyboard.press('Enter');
    await expect(page.locator('#deckCount')).toHaveText(atteso);
    const t1 = Date.now();
    const eco = await page.evaluate(() => performance.now());
    tempi.push([t1 - t0, Date.now() - t1, Math.round(eco)]);
  }
  await page.waitForTimeout(3000);
  const mg = await page.evaluate(() => window.__mg);
  const richiesteDopo = await app.evaluate(() => globalThis.__mgRichieste);
  console.log('MISURA', JSON.stringify({ tempi, mg, richiestePrima, richiesteDopo }));
});

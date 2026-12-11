// #1604: la pagina di un mazzo da 100 carte resta reattiva mentre si aggiungono e tolgono carte. Ogni modifica
// ridisegna solo il gruppo toccato, non richiede di nuovo i prezzi di tutto il mazzo, e la simulazione delle
// probabilità gira a pezzi brevi e solo quando il suo pannello si vede.

import { test, expect } from './fixtures/electron.mjs';
import { carteFinte, scryfallFinto, carteInCache, mazzoCon } from './helpers/mazzoGrande.mjs';

const CARTE = carteFinte(100);
const IDS = Object.keys(CARTE);

async function apriMazzoGrande(app, openTab) {
  await scryfallFinto(app, CARTE);
  // Prezzi vecchi di 7 ore: all'apertura il giro dei prezzi tocca la rete, come per chi riapre il mazzo il giorno dopo.
  await carteInCache(app, CARTE, { vecchieDiOre: 7 });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await mazzoCon(page, IDS);
  return page;
}

// Spie in pagina: gruppi della lista sostituiti, richieste di carte a Scryfall, il buco più lungo fra due battiti.
async function spie(page) {
  await page.evaluate(() => {
    const mg = { gruppiRifatti: 0, richiesteCarte: 0, buco: 0, simulazioni: [] };
    window.__mg = mg;
    new MutationObserver((recs) => {
      for (const r of recs) for (const n of r.removedNodes) if (n.classList && n.classList.contains('dk-group')) mg.gruppiRifatti += 1;
    }).observe(document.getElementById('deckList'), { childList: true });
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (msg, ...rest) => {
      if (msg && msg.type === window.SN_MSG.MSG.SCRYFALL_CARDS) mg.richiesteCarte += 1;
      return orig(msg, ...rest);
    };
    const Stats = window.SN_DECK_STATS;
    const sim = Stats.simulate;
    Stats.simulate = (o) => {
      const t = performance.now();
      const r = sim(o);
      mg.simulazioni.push({ ms: performance.now() - t, pannello: document.getElementById('stateStats').hidden ? 'nascosto' : 'visibile' });
      return r;
    };
    let prev = performance.now();
    setInterval(() => { const n = performance.now(); mg.buco = Math.max(mg.buco, n - prev - 20); prev = n; }, 20);
  });
}

test('10 aggiunte e rimozioni dal carosello: un gruppo rifatto per volta, nessun nuovo giro dei prezzi', async ({ app, openTab }) => {
  const page = await apriMazzoGrande(app, openTab);
  await spie(page);
  await page.locator('#deckList .dk-row').nth(3).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  for (let i = 0; i < 10; i += 1) {
    const t0 = Date.now();
    await page.keyboard.press('Enter');
    await expect(page.locator('#deckCount')).toHaveText(i % 2 === 0 ? '99/100 carte' : '100/100 carte');
    expect(Date.now() - t0).toBeLessThan(2000);
    // La pagina risponde subito, fra un'operazione e l'altra.
    const t1 = Date.now();
    await page.evaluate(() => 1);
    expect(Date.now() - t1).toBeLessThan(500);
  }
  await page.waitForTimeout(1000);
  const mg = await page.evaluate(() => window.__mg);
  expect(mg.gruppiRifatti).toBe(10);
  expect(mg.richiesteCarte).toBe(0);
  expect(mg.buco).toBeLessThan(500);
});

test('la stima delle probabilità gira a pezzi brevi e si ferma quando il pannello non si vede', async ({ app, openTab }) => {
  const page = await apriMazzoGrande(app, openTab);
  // Un PC lento: la CPU della pagina va quattro volte più piano.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await spie(page);
  await page.fill('#probNeeds input[data-tag="terre"]', '2');
  await expect(page.locator('#probResult')).toHaveText(/≈ \d+,\d%/);
  await page.waitForTimeout(800);
  let mg = await page.evaluate(() => window.__mg);
  expect(mg.simulazioni.length).toBeGreaterThan(3);
  expect(Math.max(...mg.simulazioni.map((s) => s.ms))).toBeLessThan(100);

  // Carosello aperto: le statistiche non si vedono, la simulazione aspetta; un'aggiunta non la fa ripartire.
  await page.locator('#deckList .dk-row').nth(3).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#deckCount')).toHaveText('99/100 carte');
  await page.evaluate(() => { window.__mg.simulazioni = []; });
  await page.waitForTimeout(800);
  mg = await page.evaluate(() => window.__mg);
  expect(mg.simulazioni).toEqual([]);

  // Chiuso il carosello le statistiche tornano, aggiornate al mazzo di adesso, e la stima riparte.
  await page.keyboard.press('Escape');
  await expect(page.locator('#stateStats')).toBeVisible();
  await expect(page.locator('#statTotal')).toHaveText('Totale: 99/100 (commander incluso)');
  await expect.poll(() => page.evaluate(() => window.__mg.simulazioni.length)).toBeGreaterThan(0);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});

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
  test.setTimeout(240_000);
  await scryfallFinto(app, { ...CARTE, ...carteFinte(2, 'nuova') });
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
  const attesa = await page.evaluate(async () => {
    const t = performance.now();
    const r = await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.SCRYFALL_CARDS, ids: ['nuova-001'] });
    return [Math.round(performance.now() - t), Object.keys((r && r.cards) || {})];
  });
  console.log('ATTESA', JSON.stringify(attesa));
  const mg = await page.evaluate(() => window.__mg);
  const richiesteDopo = await app.evaluate(() => globalThis.__mgRichieste);
  console.log('MISURA', JSON.stringify({ tempi, mg, richiestePrima, richiesteDopo }));
});

test('misura 3: cache di Scryfall grande, prezzi stantii', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const EXTRA = carteFinte(20000, 'ex');
  await scryfallFinto(app, CARTE);
  await carteInCache(app, { ...CARTE, ...EXTRA }, { vecchieDiOre: 7 });
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await mazzoCon(page, IDS);
  await page.waitForTimeout(1500);
  await app.evaluate(() => {
    globalThis.__lagMain = 0; let prev = Date.now();
    setInterval(() => { const n = Date.now(); globalThis.__lagMain = Math.max(globalThis.__lagMain, n - prev - 20); prev = n; }, 20);
  });
  await spie(page);
  await page.evaluate(() => {
    window.__mg.lag = 0; let prev = performance.now();
    setInterval(() => { const n = performance.now(); window.__mg.lag = Math.max(window.__mg.lag, Math.round(n - prev - 20)); prev = n; }, 20);
  });
  await page.locator('#deckList .dk-row').nth(3).click();
  await expect(page.locator('#stateCarousel')).toBeVisible();
  const tempi = [];
  for (let i = 0; i < 10; i += 1) {
    const atteso = i % 2 === 0 ? '99/100 carte' : '100/100 carte';
    const t0 = Date.now();
    await page.keyboard.press('Enter');
    await expect(page.locator('#deckCount')).toHaveText(atteso);
    tempi.push(Date.now() - t0);
  }
  await page.waitForTimeout(3000);
  const mg = await page.evaluate(() => window.__mg);
  const lagMain = await app.evaluate(() => globalThis.__lagMain);
  const richieste = await app.evaluate(() => globalThis.__mgRichieste);
  console.log('MISURA3', JSON.stringify({ tempi, mg, lagMain, richieste }));
});

test('misura 2: chat lunga e probabilità accese', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const EXTRA = carteFinte(300, 'ex');
  const TUTTE = { ...CARTE, ...EXTRA };
  await scryfallFinto(app, TUTTE);
  await carteInCache(app, TUTTE);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const deckId = await mazzoCon(page, IDS);
  const exIds = Object.keys(EXTRA);
  await page.evaluate(async ({ deckId, exIds }) => {
    const { MSG } = window.SN_MSG;
    const messages = [];
    for (let i = 0; i < 60; i += 1) {
      messages.push({ who: 'user', text: `cerca carte ${i}` });
      messages.push({ who: 'bot', turn: `t${i}`, reply: `Ecco [[Carta 001]] e altre ${i}.`, reasoning: 'ragiono '.repeat(200),
        cardIds: exIds.slice((i * 7) % 150, ((i * 7) % 150) + 150), query: `q${i}` });
    }
    await chrome.runtime.sendMessage({ type: MSG.DECKS_CHAT_EDIT, deckId, clientId: 'seed', op: 'append', messages });
  }, { deckId, exIds });
  await page.evaluate(() => location.reload());
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#deckList .dk-row')).toHaveCount(100, { timeout: 30_000 });
  await page.fill('#probNeeds input[data-tag="terre"]', '3').catch(() => {});
  const tags = await page.evaluate(() => [...document.querySelectorAll('#probNeeds input[data-tag]')].map((i) => i.dataset.tag));
  await page.waitForTimeout(1500);
  await spie(page);
  await page.evaluate(() => {
    window.__mg.lag = 0; let prev = performance.now();
    setInterval(() => { const n = performance.now(); window.__mg.lag = Math.max(window.__mg.lag, Math.round(n - prev - 20)); prev = n; }, 20);
  });
  let cdp = null;
  try { cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); } catch (e) { console.log('CDP', String(e)); cdp = null; }
  const tempi = [];
  // Aggiunte dalla lista dei risultati dell'ultima bolla (il + della riga), poi rimozioni dal tasto destro della lista.
  for (let i = 0; i < 5; i += 1) {
    const t0 = Date.now();
    await page.locator('#chatLog .dk-msg:last-child [data-add]').nth(i).click();
    await expect(page.locator('#deckCount')).toHaveText(`${101 + i}/100 carte`);
    tempi.push(Date.now() - t0);
  }
  await page.waitForTimeout(3000);
  if (cdp) {
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map();
    const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber}`;
      self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000);
    });
    console.log('PROFILO', JSON.stringify([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => [k, Math.round(v)])));
  }
  const mg = await page.evaluate(() => window.__mg);
  const env = await page.evaluate(async () => {
    const tick = await new Promise((r) => { const t = performance.now(); setTimeout(() => r(performance.now() - t), 10); });
    return { tipi: PerformanceObserver.supportedEntryTypes, vis: document.visibilityState, tick };
  });
  console.log('MISURA2', JSON.stringify({ tags, tempi, mg, env }));
});

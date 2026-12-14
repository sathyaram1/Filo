// Esplorazione del giro 1 di #3181: link interni e battute lente.

import { test } from '../../fixtures/electron.mjs';

const tempi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { gesti: {}, attese: {} };
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const c of ['gesti', 'attese']) for (const [k, n] of Object.entries(ora.tempi[c] || {})) out[c][k] = (out[c][k] || 0) + n;
  }
  return out;
});

test('link interno da una pagina di Filo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await new Promise((r) => setTimeout(r, 2000));
  await pref.evaluate(() => { document.getElementById('contatoriPrivacy').scrollIntoView(); });
  await pref.locator('#contatoriPrivacy').click({ force: true });
  await new Promise((r) => setTimeout(r, 5000));
  const urls = app.windows().map((w) => { try { return w.url(); } catch (_) { return ''; } }).filter((u) => u.startsWith('filo://') && !u.startsWith('filo://shell'));
  console.log('LINK URLS', JSON.stringify(urls));
  console.log('LINK TEMPI', JSON.stringify(await tempi(app)));
});

test('battute lente nella home, col fotogramma misurato a mano', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').click();
  await new Promise((r) => setTimeout(r, 3000));
  await home.evaluate(() => {
    window.__miei = [];
    document.addEventListener('keydown', (ev) => {
      const t = ev.timeStamp;
      requestAnimationFrame(() => setTimeout(() => window.__miei.push(Math.round(performance.now() - t)), 0));
    }, true);
    window.__et = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown') window.__et.push(Math.round(e.duration)); }).observe({ type: 'event', durationThreshold: 16 });
  });
  const prima = await tempi(app);
  for (const c of 'ciaociaocia') { await home.keyboard.press(c); await new Promise((r) => setTimeout(r, 300)); }
  await new Promise((r) => setTimeout(r, 3500));
  const dopo = await tempi(app);
  const diff = {};
  for (const [k, n] of Object.entries(dopo.gesti)) if (n !== (prima.gesti[k] || 0)) diff[k] = n - (prima.gesti[k] || 0);
  console.log('LENTE registrate', JSON.stringify(diff));
  console.log('LENTE mie', JSON.stringify(await home.evaluate(() => window.__miei)), 'event timing', JSON.stringify(await home.evaluate(() => window.__et)));
});

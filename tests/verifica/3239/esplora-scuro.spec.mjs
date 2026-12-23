// Esplorazione, si cancella.
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

test('pagine toccate, tema scuro', async ({ app, openTab }) => {
  test.setTimeout(100_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  for (const u of ['newtab/', 'credits/credits.html', 'preferences/preferences.html', 'options/options.html']) {
    const p = await openTab(`filo://${u}`);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${SHOTS}/3239-scuro-${u.split('/')[0]}.png` });
    if (u.startsWith('preferences')) {
      const h = p.locator('h2,h3', { hasText: /Uso di Filo/ }).first();
      if (await h.count()) { await h.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {}); await p.screenshot({ path: `${SHOTS}/3239-scuro-pref-uso.png` }); }
    }
  }
  expect(true).toBe(true);
});

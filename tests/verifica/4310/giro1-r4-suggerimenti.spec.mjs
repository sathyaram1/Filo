import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti } from '../../helpers/suggerimentiHome.mjs';
import { cella, larga, portatile } from './aiuti.mjs';

test('r4: nella griglia di partenza nessun suggerimento è tagliato a metà', async ({ app }) => {
  await portatile(app);
  const { page } = await homeConSuggerimenti(app, ['Uno', 'Due', 'Tre', 'Quattro'].map((text) => ({ text, action: { type: 'chat', prompt: text } })));
  await larga(app, 1366, 760);
  await page.waitForTimeout(900);
  const tagliati = await cella(page, 'suggerimenti').evaluate((c) => {
    const r = c.getBoundingClientRect();
    return [...c.querySelectorAll('.dash-carta-voce')].map((v) => [v.innerText.trim(), v.getBoundingClientRect()])
      .filter(([, q]) => q.top < r.bottom - 1 && q.bottom > r.bottom + 1).map(([t]) => t);
  });
  expect(tagliati).toEqual([]);
});

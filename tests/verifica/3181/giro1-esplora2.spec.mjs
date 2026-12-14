// Esplorazione del giro 1 di #3181: la riserva e la scheda nuova.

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

test('scheda nuova tre volte', async ({ app, shell }) => {
  test.setTimeout(60_000);
  for (let i = 0; i < 3; i++) {
    await shell.locator('#tab-new').click();
    await new Promise((r) => setTimeout(r, 3000));
    console.log('GIRO', i, JSON.stringify((await tempi(app)).attese));
  }
  await shell.keyboard.press('Control+t');
  await new Promise((r) => setTimeout(r, 3000));
  console.log('CTRL+T', JSON.stringify(await tempi(app)));
});

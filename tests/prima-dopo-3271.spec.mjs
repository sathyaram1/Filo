import { test } from './fixtures/electron.mjs';

test('le due sezioni delle Preferenze, prima e dopo', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  for (const id of ['sec-contesto', 'sec-corsia']) await pref.locator(`#${id}`).screenshot({ path: `tests/.shots/3271-${id}.png` });
});

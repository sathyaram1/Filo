// Verifica #3181, giro 2, rilievo 3: l'età di una scheda nel ritorno è da quanto non era in vista, non da quando era
// stata portata davanti l'ultima volta.

import { test, expect } from '../../fixtures/electron.mjs';

const attese = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const [k, n] of Object.entries(ora.tempi.attese || {})) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const quante = (m, p) => Object.entries(m).filter(([k]) => k.startsWith(p)).reduce((a, [, n]) => a + n, 0);

test('r3 una scheda guardata per più di un minuto e lasciata per pochi secondi torna con l’età «meno di un minuto»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const sito = await openTab(testServer.html('<title>UNO</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  // La persona legge la pagina per poco più di un minuto.
  await new Promise((r) => setTimeout(r, 65_000));
  await shell.locator('#tab-new').click();
  await new Promise((r) => setTimeout(r, 2000));
  // Torna dopo due secondi: la scheda era fuori vista da meno di un minuto.
  await shell.locator('.tab', { hasText: 'UNO' }).click();
  await expect.poll(async () => quante(await attese(app), 'cambio_scheda:'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  const a = await attese(app);
  expect(Object.keys(a).filter((k) => k.startsWith('cambio_scheda:')), 'il ritorno dopo due secondi').toEqual([expect.stringMatching(/^cambio_scheda:m1:/)]);
});

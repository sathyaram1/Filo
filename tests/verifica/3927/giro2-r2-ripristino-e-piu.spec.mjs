// #3927 giro 2, rilievo 2 — «rimetti la home com'era» con più app dei posti: le app mandate nel «+» si dicono.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

test('r2 il ripristino che manda la batteria nel «+» lo dice nella riga e a Filo', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(async (_, l) => { await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l); }, {
    batteria: { livello: 87, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' },
    bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false },
  });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const inVista = (id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella > [data-id="${id}"]`);
  await expect(inVista('batteria')).toHaveCount(1, { timeout: 15_000 });
  await app.evaluate(() => chrome.storage.local.set({ filo_barra_siti: Array.from({ length: 8 }, (_x, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}` })) }));
  await page.reload();
  await expect(inVista('batteria')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('#altroFuori [data-id="sito:v7"]')).toHaveCount(1);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"ripristina"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('rimetti le carte della home com\'erano');
  await page.locator('#sendBtn').click();
  await expect(page.locator('#altroFuori [data-id="batteria"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(inVista('batteria')).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect.soft(await page.locator('.dash-activity').last().evaluate((n) => n.textContent)).toContain('Batteria è nel «+»');
  const c = await chiamateAlModello(app);
  const letto = c[1] ? [...c[1]].reverse().find((m) => m.role === 'tool') : null;
  expect.soft(String(letto && letto.content)).toContain('Batteria');
});

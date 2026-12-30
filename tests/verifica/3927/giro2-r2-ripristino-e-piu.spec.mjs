// #3927 giro 2, rilievo 2 — «rimetti la home com'era» con più app dei posti: le app mandate nel «+» si dicono.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const inVista = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella > [data-id="${id}"]`);

// Otto siti: sette in vista con le voci del computer, l'ottavo già nel «+».
async function homePiena(app) {
  await app.evaluate(async (_, l) => { await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l); }, {
    batteria: { livello: 87, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' },
    bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 58, muto: false },
  });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await expect(inVista(page, 'batteria')).toHaveCount(1, { timeout: 15_000 });
  await app.evaluate(() => chrome.storage.local.set({ filo_barra_siti: Array.from({ length: 8 }, (_x, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}` })) }));
  await page.reload();
  await expect(inVista(page, 'batteria')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('#altroFuori [data-id="sito:v7"]')).toHaveCount(1);
  return page;
}

test('r2 il ripristino a parole che manda la batteria nel «+» lo dice nella riga e a Filo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homePiena(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CARTA_HOME', arguments: '{"operazione":"ripristina"}' }] }, { text: 'Fatto.' }]);
  await page.locator('#input').fill('rimetti le carte della home com\'erano');
  await page.locator('#sendBtn').click();
  await expect(page.locator('#altroFuori [data-id="batteria"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(inVista(page, 'batteria')).toHaveCount(0);
  await expect.soft(page.locator('.dash-activity').last()).toContainText('Batteria è nel «+»');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThan(1);
  const letto = [...(await chiamateAlModello(app))[1]].reverse().find((m) => m.role === 'tool');
  expect.soft(String(letto && letto.content)).toContain('Batteria');
});

test('r2 il ripristino dal tasto destro che manda la batteria nel «+» lo dice con un avviso', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await homePiena(app);
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Rimetti le carte');
  await expect(page.locator('#altroFuori [data-id="batteria"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(inVista(page, 'batteria')).toHaveCount(0);
  await expect(page.locator('#dashFlash')).toContainText('Batteria è nel «+»');
});

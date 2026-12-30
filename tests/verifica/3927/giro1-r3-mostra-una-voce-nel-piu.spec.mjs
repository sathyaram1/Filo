// #3927 giro 1, rilievo 3 — «mostra il Bluetooth nella home» passa dall'impostazione, che è già accesa: la voce finita
// nel «+» perché la griglia era piena ci resta, anche con un posto libero.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SENZA_BLUETOOTH = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: null,
  volume: { livello: 58, muto: false },
};

test('r3 «mostra il Bluetooth nella home» con un posto libero lo toglie dal «+»', async ({ app }) => {
  test.setTimeout(90_000);
  const leggi = (l) => app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, l);
  const siti = (n) => app.evaluate(async (_, q) => {
    await chrome.storage.local.set({ filo_barra_siti: Array.from({ length: q }, (_x, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}` })) });
  }, n);
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, SENZA_BLUETOOTH);
  await homeIntera(app);
  const page = await home(app);
  const vista = page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella] > [data-id]');
  await page.reload();
  await expect(page.locator('#altro [data-id="volume"]')).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
  await siti(8);
  await page.reload();
  await expect.poll(() => vista.count(), { timeout: 10_000 }).toBe(20);
  await leggi({ ...SENZA_BLUETOOTH, bluetooth: { acceso: true, dispositivi: [] } });
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori [data-id="bluetooth"]')).toBeVisible();
  // Un sito in meno: c'è un posto libero.
  await siti(7);
  await page.reload();
  await expect.poll(() => vista.count(), { timeout: 10_000 }).toBe(19);

  await modelloFinto(app, [{ toolCalls: [{ id: 'c-r3', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"bluetooth_home","valore":"true"}' }] }, { text: 'Fatto.' }]);
  try {
    const prima = (await chiamateAlModello(app)).length;
    await page.locator('#input').fill('mostra il bluetooth nella home');
    await page.locator('#sendBtn').click();
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(prima);
    await expect(page.locator('#altro .dash-altro-griglia.vista [data-id="bluetooth"]')).toHaveCount(1, { timeout: 5_000 });
  } finally { await ripristina(app); }
});

// #3927 giro 1, rilievo 2 — due strade per cui a parole Filo dice che un'app è fra quelle in vista, e sta nel «+».

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const PIENO = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 58, muto: false },
};

async function piena(app, lettura, siti) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, lettura);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const vista = page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella > [data-id]');
  await expect(page.locator('#altro [data-id="ora"]')).toHaveCount(1, { timeout: 10_000 });
  await page.waitForTimeout(700);
  await app.evaluate(async (_, n) => {
    await chrome.storage.local.set({ filo_barra_siti: Array.from({ length: n }, (_x, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}` })) });
  }, siti);
  await page.reload();
  await expect.poll(() => vista.count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(20);
  return page;
}

// La riga della chat e ciò che legge Filo, dopo una richiesta.
async function chiesto(app, page, frase, name, args) {
  await modelloFinto(app, [{ toolCalls: [{ id: `c-${frase.length}-${Date.now()}`, name, arguments: JSON.stringify(args) }] }, { text: 'Risposta.' }]);
  const prima = (await chiamateAlModello(app)).length;
  await page.locator('#input').fill(frase);
  await page.locator('#sendBtn').click();
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(prima + 1);
  await page.waitForTimeout(1500);
  const righe = await page.locator('.dash-activity').last().innerText();
  await ripristina(app);
  return righe;
}

test('r2 chiesto di nuovo un sito che sta nel «+», Filo dice che è nel «+»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await piena(app, PIENO, 7);
  await chiesto(app, page, 'metti wikipedia.org fra le app', 'BARRA_SITI', { operazione: 'aggiungi', elemento: 'wikipedia.org' });
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori [data-collegamento]')).toHaveCount(1);
  await chiesto(app, page, 'non lo vedo, metti wikipedia.org fra le app', 'BARRA_SITI', { operazione: 'aggiungi', elemento: 'wikipedia.org' });
  const chat = await page.locator('.dash-activity-row, .dash-activity').allInnerTexts();
  expect(chat[chat.length - 1]).toContain('«+»');
});

test('r2 «mostra il Bluetooth nella home» con un posto libero lo toglie dal «+»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await piena(app, { ...PIENO, bluetooth: null }, 8);
  await app.evaluate(async (_, x) => { globalThis.__sistemaFinto = x; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); }, PIENO);
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori [data-id="bluetooth"]')).toBeVisible();
  await app.evaluate(async () => {
    const voci = (await chrome.storage.local.get('filo_barra_siti')).filo_barra_siti.slice(0, 7);
    await chrome.storage.local.set({ filo_barra_siti: voci });
  });
  await page.reload();
  await expect.poll(() => page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella > [data-id]').count(), { timeout: 10_000 }).toBe(19);
  await chiesto(app, page, 'mostra il bluetooth nella home', 'IMPOSTA_PREFERENZA', { chiave: 'bluetooth_home', valore: 'true' });
  await expect(page.locator('#altro .dash-altro-griglia.vista [data-id="bluetooth"]')).toHaveCount(1, { timeout: 4000 });
});

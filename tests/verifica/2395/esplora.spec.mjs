// Esplorazione della verifica #2395 (si cancella): il riquadro Bluetooth con tutta la serie di icone, chiaro e scuro.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
const ICONE = ['inEar', 'cuffie', 'cassaPiccola', 'cassaGrande', 'hifi', 'telefono', 'tablet', 'computer', 'auto',
  'orologio', 'tastiera', 'mouse', 'controller', 'altro'];
const fa = (ms) => new Date(Date.now() - ms).toISOString();

async function prepara(app, dispositivi) {
  await app.evaluate(async (_e, { dispositivi, ICONE }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.BT_DISPOSITIVO]: 'gemma' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const u = String((messages.find((m) => m.role === 'user') || {}).content || '');
      const vero = (/Nome vero: ([^\n]+)/.exec(u) || [])[1];
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (vero == null) return { ...base, text: '' };
      const k = Number((/D(\d+)/.exec(vero) || [])[1]);
      const ic = ICONE[k % ICONE.length];
      return { ...base, text: JSON.stringify({ icona: ic, nome: `Nome ${ic}`, nomeNuovo: '' }) };
    };
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: dispositivi.map((d) => ({ ...d })) }; },
      async btCollega(p) { globalThis.__chiamate.push(p); return { ok: true, collegato: p.collega }; },
      async btDimentica(p) { globalThis.__chiamate.push({ dimentica: p }); return { ok: true }; },
      async wifiElenco() { return { ok: true, acceso: true, reti: [{ nome: 'Casa', attiva: true }, { nome: 'Ufficio', attiva: false }, { nome: 'Albergo Roma 2019', attiva: false }], attuale: 'Casa' }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { dispositivi, ICONE });
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('serie di icone, chiaro e scuro, Non in vista aperto, rinomina di un lontano', async ({ app }) => {
  test.setTimeout(120_000);
  const dispositivi = ICONE.map((_, k) => ({ indirizzo: `00:11:22:33:44:${String(k + 10)}`, nome: `D${k} prodotto con un nome vero molto lungo XYZ-${k}`, collegato: k === 3, visto: fa(k > 10 ? 3 * 86400000 : 60000) }));
  dispositivi.push({ indirizzo: '00:11:22:33:44:99', nome: '🎧 Cuffie <b>grassetto</b>', collegato: false });
  await prepara(app, dispositivi);
  const page = await home(app);
  const v = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(v).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(4000);
  await v.click();
  const box = page.locator('.dash-sis-box');
  await expect(box.locator('.dash-sis-disp').first()).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(800);
  await box.screenshot({ path: 'tests/.shots/v2395-chiaro.png' });
  for (const g of await box.locator('.dash-sis-gruppo').all()) await g.click();
  await page.waitForTimeout(300);
  await box.screenshot({ path: 'tests/.shots/v2395-chiaro-aperto.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(500);
  await box.screenshot({ path: 'tests/.shots/v2395-scuro-aperto.png' });
  console.log('righe', JSON.stringify(await box.locator('.dash-sis-disp').evaluateAll((els) => els.map((e) => [e.dataset.icona, e.querySelector('.dash-sis-disp-nome')?.textContent, e.hidden, e.dataset.collegato]))));
  // Rinomina di un lontano dal tasto destro.
  const lontano = box.locator('.dash-sis-disp', { hasText: 'D12' });
  await lontano.click({ button: 'right' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/.shots/v2395-menu-lontano.png' });
  console.log('menu', JSON.stringify(await menuDi(page).root?.allTextContents?.().catch(() => null)));
  await menuDi(page).voce('Rinomina…').first().click();
  await page.keyboard.type('Vecchio mouse');
  await page.keyboard.press('Enter');
  await expect(box.locator('.dash-sis-disp', { hasText: 'Vecchio mouse' })).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(500);
  console.log('dopo rinomina gruppi aperti', JSON.stringify(await box.locator('.dash-sis-gruppo').evaluateAll((els) => els.map((e) => [e.dataset.gruppo, e.getAttribute('aria-expanded')]))));
  await box.screenshot({ path: 'tests/.shots/v2395-rinominato.png' });
  // Dimentica: il dialogo nomina il dispositivo come lo vede l'utente?
  await box.locator('.dash-sis-disp', { hasText: 'Vecchio mouse' }).click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/v2395-dimentica.png' });
  await page.keyboard.press('Escape');
  // Wi-Fi
  await page.keyboard.press('Escape');
  const w = page.locator('#altro .dash-sis-voce[data-voce="wifi"]');
  if (await w.count()) {
    await w.click();
    await page.waitForTimeout(1500);
    await page.locator('.dash-sis-box').screenshot({ path: 'tests/.shots/v2395-wifi.png' });
  }
});

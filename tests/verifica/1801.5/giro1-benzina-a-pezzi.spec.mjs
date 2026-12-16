// #1801.5 giro 1 — coi passi della segnalazione e la risposta a pezzi piccoli come i token: mentre scorre il conto
// col punto dell'utente non mostra mai il trattino né un numero sbagliato; il trattino solo a risposta finita.
import { test, expect } from '../../fixtures/electron.mjs';

const A_TOKEN = ['Fanno ', '[[calc: 40', '*1.879 | eur]]', ' €', ',', ' a ', '1', ',', '879', ' €', ' al litro.', ' Fine2.'];
const SENZA_UNITA = ['Fanno ', '[[calc: 40*1.879]]', ' €', ', a 1', ',879 € al litro.', ' Fine2.'];
const MAI_LA_VIRGOLA = ['Fanno ', '[[calc: 40*1.879 | eur]]', ' € in tutto.', ' Fine2.'];

async function modelloAPezzi(app, action, risposte) {
  await app.evaluate(async (_e, { action, risposte }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS[action]]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_FX.get = async () => ({ base: 'EUR', date: '2026-12-08', rates: { USD: 1.0815 } });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const ultima = [...messages].reverse().find((m) => m.role === 'user');
      const testo = typeof ultima.content === 'string' ? ultima.content : '';
      const chiave = Object.keys(risposte).find((k) => testo.includes(k));
      const pezzi = chiave ? risposte[chiave] : ['Prima risposta. Fine.'];
      for (const [k, p] of pezzi.entries()) {
        if (k) await new Promise((r) => setTimeout(r, 150));
        try { onDelta && onDelta(p); } catch (_) {}
      }
      return { text: pezzi.join(''), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, { action, risposte });
}

async function registraTestiVisti(page, selettore) {
  await page.evaluate((selettore) => {
    window.__visti = [];
    new MutationObserver(() => {
      const el = document.querySelector(selettore);
      if (el) window.__visti.push(el.textContent);
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  }, selettore);
}

async function approfondisci(app, openTab, pezzi) {
  await modelloAPezzi(app, 'EXPLAIN_DEEP', { 'e 40 litri a 1.879?': pezzi });
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 8000 });
  await page.evaluate(() => {
    window.SN_POPUP.openStreaming({
      action: window.SN_CONST.ACTIONS.EXPLAIN_DEEP,
      payload: { selection: 'benzina', sentence: 'Il prezzo della benzina è salito.' },
      anchor: { x: 120, y: Math.round(window.innerHeight * 0.35) },
      title: 'Approfondisci',
    });
  });
  const corpo = page.locator('.sn-popup-body');
  await expect(corpo).toContainText('Prima risposta. Fine.', { timeout: 15_000 });
  await registraTestiVisti(page, '.sn-popup-body');
  await page.fill('.sn-popup-input', 'e 40 litri a 1.879?');
  await page.press('.sn-popup-input', 'Enter');
  await expect(corpo).toContainText('Fine2.', { timeout: 15_000 });
  return { corpo, visti: await page.evaluate(() => window.__visti) };
}

// Mentre scorre: niente trattino e niente numero diverso da 75,16 (75.160 o 0,075).
function durante(visti) {
  return visti.filter((t) => !t.includes('Fine2.') && /Fanno (—|[\d.,]+) €/.test(t) && !/Fanno 75,16 €/.test(t));
}

test('«Approfondisci» coi passi della segnalazione, a token: mai il trattino, poi 75,16 €', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { corpo, visti } = await approfondisci(app, openTab, A_TOKEN);
  await expect(corpo).toContainText('Fanno 75,16 €, a 1,879 € al litro. Fine2.');
  expect(visti.some((t) => /Fanno … €/.test(t)), 'il conto aperto mentre scorre').toBe(true);
  expect(durante(visti)).toEqual([]);
});

test('«Approfondisci» senza la virgola nella risposta: puntini mentre scorre, il trattino solo alla fine', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const { corpo, visti } = await approfondisci(app, openTab, MAI_LA_VIRGOLA);
  await expect(corpo).toContainText('Fanno — € in tutto. Fine2.');
  expect(visti.filter((t) => !t.includes('Fine2.') && /Fanno — €/.test(t))).toEqual([]);
});

test('chat della home, conto senza unità dichiarata: mai il trattino, poi 75,16 €', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const deadline = Date.now() + 10_000;
  let page;
  while (!page && Date.now() < deadline) {
    page = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (!page) await new Promise((r) => setTimeout(r, 100));
  }
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible();
  await modelloAPezzi(app, 'FILO_CHAT', { 'e 40 litri a 1.879?': SENZA_UNITA });
  await registraTestiVisti(page, '.dash-bubble-streaming');
  await page.locator('#input').fill('e 40 litri a 1.879?');
  await page.locator('#sendBtn').click();
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Fine2.' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await expect(bolla).toContainText('Fanno 75,16 €, a 1,879 € al litro. Fine2.');
  const visti = await page.evaluate(() => window.__visti);
  expect(visti.some((t) => /Fanno … €/.test(t)), 'il conto aperto mentre scorre').toBe(true);
  expect(durante(visti)).toEqual([]);
});

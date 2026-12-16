// Verifica #3180, giro 2, rilievo 1: un salvataggio di Gestione che non tocca il profilo leggero non riscrive la voce
// leggera che il manutentore ha scritto nella forma { model, reasoning } (il server la accetta): resta intera.

import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

async function apri(openTab, leggero) {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ leggero }) => {
    window.__config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { nuovo: { provider: 'openrouter', model: 'acme/nuovo', weights: 'open' } },
      models: { filo_chat: 'nuovo' },
      profiloLeggero: leggero,
      excludedProviders: [],
    };
    window.__sent = [];
    const vero = window.chrome && window.chrome.runtime && window.chrome.runtime.sendMessage
      ? window.chrome.runtime.sendMessage.bind(window.chrome.runtime) : null;
    const stub = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'defaults_get') {
        if (window.__getRotto) throw new Error('rete giù');
        return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
      }
      if (msg.type === 'defaults_update') {
        window.__config = Object.assign({}, window.__config, JSON.parse(JSON.stringify(msg.config)));
        return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
      }
      if (msg.type === 'modelli_cambi_get') return { ok: true, righe: [] };
      return vero ? vero(msg) : { ok: true };
    };
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, { leggero });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

async function salvaAltro(page) {
  await page.evaluate(() => {
    const s = document.getElementById('providerSort');
    s.value = [...s.options].map((o) => o.value).find((v) => v && v !== s.value) || s.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(1);
  return page.evaluate(() => window.__sent.find((m) => m.type === 'defaults_update').config);
}

test('r1 modello e ragionamento scritti dal manutentore: un salvataggio di altro li lascia come sono', async ({ openTab }) => {
  const page = await apri(openTab, { filo_chat: { model: 'acme/nuovo', reasoning: 'low' } });
  const inviata = await salvaAltro(page);
  if (inviata.profiloLeggero !== undefined) expect(inviata.profiloLeggero.filo_chat).toEqual({ model: 'acme/nuovo', reasoning: 'low' });
});

test('r1 solo il ragionamento abbassato dal manutentore: un salvataggio di altro non lo cambia in «spento»', async ({ openTab }) => {
  const page = await apri(openTab, { filo_chat: { reasoning: 'low' } });
  const inviata = await salvaAltro(page);
  if (inviata.profiloLeggero !== undefined) expect(inviata.profiloLeggero.filo_chat).toEqual({ reasoning: 'low' });
});

test('r1 se al salvataggio la rilettura non riesce, la pagina vecchia non rimette il modello cambiato altrove', async ({ openTab }) => {
  const page = await apri(openTab, { filo_chat: 'acme/nuovo' });
  await page.evaluate(() => {
    window.__config.modelRegistry = Object.assign({}, window.__config.modelRegistry, { altro: { provider: 'openrouter', model: 'acme/altro', weights: 'open' } });
    window.__config.models = Object.assign({}, window.__config.models, { filo_chat: 'altro' });
    window.__getRotto = true;
  });
  await page.evaluate(() => {
    const s = document.getElementById('providerSort');
    s.value = [...s.options].map((o) => o.value).find((v) => v && v !== s.value) || s.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#saveBtn').click();
  await page.waitForFunction(() => window.__sent.filter((m) => m.type === 'defaults_get').length >= 2 && !document.getElementById('saveBtn').disabled);
  expect(await page.evaluate(() => window.__config.models.filo_chat)).toBe('altro');
});

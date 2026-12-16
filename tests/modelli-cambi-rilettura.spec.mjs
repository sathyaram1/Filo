// Gestione → Modelli predefiniti contro un server che cambia altrove (#3180): il tasto destro rilegge il registro dei
// cambi a ogni apertura, e il salvataggio rilegge i modelli e scrive solo le righe toccate, senza rilettura niente.
// Il server è finto; le regole del registro le prova functions/test/modelli-cambi-3180.test.js di filo-security.

import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

const ORA = Date.parse('2026-12-16T09:05:00Z');

async function apri(openTab, { models = { filo_chat: 'vecchio' }, leggero = { filo_chat: 'acme/nuovo' } } = {}) {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ ora, models, leggero }) => {
    window.__config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKey: undefined, safeBrowsingKeyPresent: false,
      modelRegistry: { vecchio: { provider: 'openrouter', model: 'acme/vecchio', weights: 'open' }, nuovo: { provider: 'openrouter', model: 'acme/nuovo', weights: 'open' } },
      models, profiloLeggero: leggero, excludedProviders: [],
    };
    // Il registro del server finto: come il trigger, una riga per ogni funzione che un salvataggio cambia.
    window.__righe = [];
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
        const prima = window.__config.models || {};
        window.__config = Object.assign({}, window.__config, JSON.parse(JSON.stringify(msg.config)));
        for (const [k, v] of Object.entries(window.__config.models || {})) {
          if (prima[k] !== v) window.__righe.unshift({ id: `o${window.__righe.length}`, campo: `models.${k}`, tipo: 'cambio', chi: 'owner', atMs: ora + window.__righe.length * 60000, prima: prima[k] ?? null, dopo: v, motivo: 'Cambiato a mano in Gestione.', misura: null });
        }
        return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
      }
      if (msg.type === 'modelli_cambi_get') return { ok: true, righe: JSON.parse(JSON.stringify(window.__righe)) };
      if (msg.type === 'modelli_cambi_annulla') {
        const ultima = window.__righe.find((r) => r.campo === msg.campo);
        if (!ultima) return { ok: false, error: 'non ha cambi nel registro' };
        return { ok: true, campo: msg.campo, prima: ultima.dopo, dopo: ultima.prima };
      }
      return vero ? vero(msg) : { ok: true };
    };
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, { ora: ORA, models, leggero });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

const cellaChat = (page) => page.locator('#modelsGrid > div').filter({ has: page.locator('.mg-leggera-scelta[data-action="filo_chat"]') });

async function cambiaOrdinamento(page) {
  await page.evaluate(() => {
    const s = document.getElementById('providerSort');
    s.value = [...s.options].map((o) => o.value).find((v) => v && v !== s.value) || s.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function salvaAltro(page) {
  await cambiaOrdinamento(page);
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(1);
  return page.evaluate(() => window.__sent.find((m) => m.type === 'defaults_update').config);
}

test('l’owner cambia il modello della chat e salva: il tasto destro lo dice subito e offre «Torna a prima»', async ({ openTab }) => {
  const page = await apri(openTab);
  const input = cellaChat(page).locator('.sn-chain-input').first();
  await expect(input).toHaveValue('vecchio');
  await input.fill('nuovo');
  await input.dispatchEvent('change');
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__righe.length)).toBe(1);
  await expect(cellaChat(page).locator('.sn-chain-input').first()).toHaveValue('nuovo');
  const prima = Date.now();
  await cellaChat(page).locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Tu l’hai cambiata', { timeout: 3000 });
  console.log(`[modelli-cambi] menu col registro riletto in ${Date.now() - prima} ms`);
  await expect(menu.locator('.sn-select-option', { hasText: 'Torna a prima' })).toHaveCount(1);
});

test('il manutentore cambia la chat a pagina aperta: il tasto destro lo dice, non «Nessun cambio registrato»', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate((ora) => {
    window.__config.models = { filo_chat: 'nuovo' };
    window.__righe.unshift({ id: 'm1', campo: 'models.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: 'vecchio', dopo: 'nuovo', motivo: 'Sui 13 casi risponde meglio.', misura: null });
  }, ORA);
  await cellaChat(page).locator('label').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Il manutentore l’ha cambiata', { timeout: 3000 });
});

test('modello e ragionamento scritti dal manutentore nella leggera: un salvataggio di altro li lascia come sono', async ({ openTab }) => {
  const page = await apri(openTab, { models: { filo_chat: 'nuovo' }, leggero: { filo_chat: { model: 'acme/nuovo', reasoning: 'low' } } });
  const inviata = await salvaAltro(page);
  if (inviata.profiloLeggero !== undefined) expect(inviata.profiloLeggero.filo_chat).toEqual({ model: 'acme/nuovo', reasoning: 'low' });
});

test('solo il ragionamento abbassato dal manutentore nella leggera: un salvataggio di altro non lo spegne', async ({ openTab }) => {
  const page = await apri(openTab, { models: { filo_chat: 'nuovo' }, leggero: { filo_chat: { reasoning: 'low' } } });
  const inviata = await salvaAltro(page);
  if (inviata.profiloLeggero !== undefined) expect(inviata.profiloLeggero.filo_chat).toEqual({ reasoning: 'low' });
});

test('se al salvataggio la rilettura dei modelli non riesce, non salva niente, lo dice, e il modello cambiato altrove resta', async ({ openTab }) => {
  const page = await apri(openTab, { models: { filo_chat: 'nuovo' }, leggero: { filo_chat: 'acme/nuovo' } });
  await page.evaluate(() => {
    window.__config.modelRegistry = Object.assign({}, window.__config.modelRegistry, { altro: { provider: 'openrouter', model: 'acme/altro', weights: 'open' } });
    window.__config.models = Object.assign({}, window.__config.models, { filo_chat: 'altro' });
    window.__getRotto = true;
  });
  await cambiaOrdinamento(page);
  await page.locator('#saveBtn').click();
  await expect(page.locator('#saveStatus')).toContainText('non ho salvato niente');
  expect(await page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(0);
  expect(await page.evaluate(() => window.__config.models.filo_chat)).toBe('altro');
});

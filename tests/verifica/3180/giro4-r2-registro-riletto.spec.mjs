// Verifica #3180, giro 4, rilievo 2: il tasto destro su una funzione in Gestione dice il registro di adesso, non quello
// letto all'apertura della pagina: un cambio fatto dall'owner da questa pagina, o dal manutentore a pagina aperta, si vede
// e si annulla da lì.

import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

const ORA = Date.parse('2026-12-16T09:05:00Z');

async function apri(openTab) {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ ora }) => {
    window.__config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { vecchio: { provider: 'openrouter', model: 'acme/vecchio', weights: 'open' }, nuovo: { provider: 'openrouter', model: 'acme/nuovo', weights: 'open' } },
      models: { filo_chat: 'vecchio' },
      profiloLeggero: { filo_chat: 'acme/nuovo' },
      excludedProviders: [],
    };
    // Il registro del server finto: il trigger scrive una riga per ogni funzione che un salvataggio cambia.
    window.__righe = [];
    window.__sent = [];
    const vero = window.chrome && window.chrome.runtime && window.chrome.runtime.sendMessage
      ? window.chrome.runtime.sendMessage.bind(window.chrome.runtime) : null;
    const stub = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'defaults_get') return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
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
  }, { ora: ORA });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

const cellaChat = (page) => page.locator('#modelsGrid > div').filter({ has: page.locator('.mg-leggera-scelta[data-action="filo_chat"]') });

test('r2 l’owner cambia il modello della chat da Gestione e salva: il tasto destro lo dice e offre «Torna a prima»', async ({ openTab }) => {
  const page = await apri(openTab);
  const input = cellaChat(page).locator('.sn-chain-input').first();
  await expect(input).toHaveValue('vecchio');
  await input.fill('nuovo');
  await input.dispatchEvent('change');
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__righe.length)).toBe(1);
  await expect(cellaChat(page).locator('.sn-chain-input').first()).toHaveValue('nuovo');
  await cellaChat(page).locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Tu l’hai cambiata', { timeout: 3000 });
  await expect(menu.locator('.sn-select-option', { hasText: 'Torna a prima' })).toHaveCount(1);
});

test('r2 il manutentore cambia la chat a pagina aperta: il tasto destro lo dice, non «Nessun cambio registrato»', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate((ora) => {
    window.__config.models = { filo_chat: 'nuovo' };
    window.__righe.unshift({ id: 'm1', campo: 'models.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: 'vecchio', dopo: 'nuovo', motivo: 'Sui 13 casi risponde meglio.', misura: null });
  }, ORA);
  await cellaChat(page).locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Il manutentore l’ha cambiata', { timeout: 3000 });
});

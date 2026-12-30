// #3148 § 6 — Modelli predefiniti: sotto la catena di ogni funzione il modello della modalità leggera; l'owner lo cambia
// e il salvataggio manda config/models.profiloLeggero con lo slug vero. Config condivisa e salvataggio finti (serve un
// admin), come in manage-predefiniti-crediti.spec.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

const CONFIG = {
  modelRegistry: {
    caro: { provider: 'openrouter', model: 'anthropic/claude-opus-4.8', inputs: ['text'], outputs: ['text'] },
    deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro', inputs: ['text'], outputs: ['text'] },
  },
  models: { explain: 'caro', filo_chat: 'caro', filo_tab_triage: 'deepseek' },
};

test('Modelli predefiniti: la colonna leggera parte dal profilo di partenza e salva lo slug scelto', async ({ openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab(GESTIONE);
  await page.addInitScript((cfg) => {
    const fake = { apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false, ...cfg };
    Object.defineProperty(fake, 'excludedProviders', {
      get: () => ((window.SN_CONST && window.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS) || []).slice(),
    });
    const rt = window.chrome && window.chrome.runtime;
    const vero = rt.sendMessage.bind(rt);
    window.__salvati = [];
    rt.sendMessage = async (msg) => {
      if (msg && msg.type === 'defaults_get') return { ok: true, config: fake };
      if (msg && msg.type === 'defaults_update') { window.__salvati.push(msg.config); return { ok: true, config: fake }; }
      return vero(msg);
    };
  }, CONFIG);
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });

  const chat = page.locator('.mg-leggera-scelta[data-action="filo_chat"]');
  await expect(chat).toHaveValue('anthropic/claude-haiku-5.5');
  await expect(chat.locator('option:checked')).toHaveText('Haiku 5.5');
  await expect(page.locator('.mg-leggera-scelta[data-action="filo_tab_triage"]')).toHaveValue('spenta');
  await expect(page.locator('.mg-leggera-scelta[data-action="spellcheck_semantic"]')).toHaveValue('meno');
  await expect(page.locator('.mg-leggera-scelta[data-action="safebrowse_judge"]')).toHaveValue('');

  // Il tasto destro sulla riga spiega la scelta di partenza e offre le stesse scelte.
  const riga = page.locator('.mg-leggera').filter({ has: chat });
  await expect(chat).toHaveAttribute('title', /Di partenza Haiku/);
  await chat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/3148-predefiniti-leggero.png' });
  await riga.locator('.mg-leggera-nome').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Come il normale', { timeout: 5_000 });
  await page.keyboard.press('Escape');

  await chat.selectOption('deepseek/deepseek-v4-pro');
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__salvati.length), { timeout: 10_000 }).toBeGreaterThan(0);
  const salvato = await page.evaluate(() => window.__salvati[window.__salvati.length - 1]);
  expect(salvato.profiloLeggero.filo_chat).toBe('deepseek/deepseek-v4-pro');
  expect(salvato.profiloLeggero.filo_tab_triage).toBe('spenta');
  expect(salvato.profiloLeggero.explain).toBe('anthropic/claude-haiku-5.5');
});

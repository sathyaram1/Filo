// #1694.1 — Nei Modelli predefiniti si sceglie per chi usa la chiave di Filo: un modello che quella chiave non usa,
// scelto per una funzione di testo, porta sotto la catena l'avviso e accanto «solo con la tua chiave», anche se
// l'owner ha una sua chiave. I due giudizi vengono dal main reale; solo la config condivisa è finta (serve un admin).
// Senza il fix, con la chiave propria, accanto al modello c'era una cifra in dollari mentre l'avviso diceva che non parte.

import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

const CHIUSO = 'openai/gpt-5.2';
const CATALOGO = [
  { id: CHIUSO, pricing: { prompt: '0.00000125', completion: '0.00001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
];
const CONFIG = {
  modelRegistry: {
    chiuso: { provider: 'openrouter', model: CHIUSO, inputs: ['text'], outputs: ['text'] },
    deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro', inputs: ['text'], outputs: ['text'] },
  },
  models: { explain: 'chiuso', filo_chat: 'deepseek' },
};

async function listino(app) {
  await app.evaluate((_e, catalogo) => {
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        const data = url.includes('output_modalities') ? [] : catalogo;
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, CATALOGO);
}

// Solo la config condivisa è finta: avviso e stima li chiede al main vero.
async function apriPredefiniti(openTab, config) {
  const page = await openTab(GESTIONE);
  await page.addInitScript((cfg) => {
    const fake = { apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false, ...cfg };
    Object.defineProperty(fake, 'excludedProviders', {
      get: () => ((window.SN_CONST && window.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS) || []).slice(),
    });
    const rt = window.chrome && window.chrome.runtime;
    const vero = rt.sendMessage.bind(rt);
    rt.sendMessage = async (msg) => {
      if (msg && msg.type === 'defaults_get') return { ok: true, config: fake };
      return vero(msg);
    };
  }, config);
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

function cellaDi(page, action) {
  return page.evaluate((a) => window.SN_MODEL_CHAIN.actionLabels().findIndex(([x]) => x === a), action)
    .then((idx) => page.locator('#modelsGrid > div').nth(idx));
}

test('Modelli predefiniti, owner con la sua chiave: un modello GPT per una funzione di testo porta l\'avviso e «solo con la tua chiave»', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await listino(app);
  // Con la chiave propria nelle Opzioni paga lui: è il caso in cui cifra e avviso si contraddicevano.
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-mia' } }));
  const page = await apriPredefiniti(openTab, CONFIG);

  const spiega = await cellaDi(page, 'explain');
  await expect(spiega.locator('.sn-chain-warn')).toHaveText(
    'Con «chiuso» questa funzione non parte con la chiave di Filo: per usarlo metti una tua chiave OpenRouter nella pagina Uso di Filo.',
    { timeout: 10_000 },
  );
  const cifra = spiega.locator('.sn-chain-cost').first();
  await expect(cifra).toHaveText('solo con la tua chiave', { timeout: 10_000 });
  await expect(cifra).toHaveAttribute('title', /^Con la chiave di Filo questo modello non si usa/);

  // Un modello che i crediti pagano tiene la sua cifra, in crediti, e niente avviso.
  const chat = await cellaDi(page, 'filo_chat');
  await expect(chat.locator('.sn-chain-cost').first()).toHaveText(/^≈ [\d,.]+ credit/, { timeout: 10_000 });
  await expect(chat.locator('.sn-chain-warn')).toBeHidden();

  await spiega.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/1694-1-predefiniti-crediti.png' }).catch(() => {});
});

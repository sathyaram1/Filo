// Verifica #1857, giro 1: aprendo Modelli predefiniti con la lista di serie e un catalogo coi nomi veri di OpenRouter,
// nessuna voce di serie è segnata come nome sconosciuto; un nome inventato aggiunto a mano sì.
import { test, expect } from './../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

const CATALOGO = ['Google AI Studio', 'Google Vertex', 'OpenAI', 'xAI', 'Meta', 'Mistral', 'Cohere', 'Z.AI',
  'Moonshot AI', 'Alibaba', 'DeepSeek', 'Minimax', 'NovitaAI', 'Together', 'Fireworks', 'Groq']
  .map((name) => ({ name, slug: name.toLowerCase().replace(/[^a-z]+/g, '-') }));

async function apri(openTab) {
  const page = await openTab(GESTIONE);
  await page.addInitScript((catalogo) => {
    const config = {
      apiKeysPresent: { openrouter: true, tavily: false },
      safeBrowsingKeyPresent: false,
      modelRegistry: {},
      models: {},
    };
    Object.defineProperty(config, 'excludedProviders', {
      get: () => (window.SN_CONST && window.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS) || [],
    });
    const stub = async (msg) => {
      switch (msg.type) {
        case 'defaults_get': return { ok: true, config };
        case 'default_providers_list': return { ok: true, items: catalogo };
        case 'default_models_list': return { ok: true, provider: msg.provider, items: [] };
        default: return { ok: true };
      }
    };
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, CATALOGO);
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

test('le voci di serie non sono segnate, un nome inventato e uno minuscolo inventato sì', async ({ openTab }) => {
  const page = await apri(openTab);
  const righe = page.locator('#excludedList .sn-excluded-row');
  const nomi = await righe.locator('.sn-excluded-name').evaluateAll((els) => els.map((e) => e.value));
  expect(nomi).toContain('Qwen');
  // Il catalogo arriva dopo l'apertura: si aspetta che un nome inventato venga segnato, poi si contano le righe di serie.
  await page.click('#addExcludedRow');
  const nuova = righe.last();
  await nuova.locator('.sn-excluded-name').fill('Laboratorio Inesistente');
  await expect(nuova.locator('.sn-model-row-msg')).not.toBeEmpty();
  await expect(page.locator('#excludedList .sn-excluded-row.sn-row-invalid')).toHaveCount(1);
  await expect(righe.nth(nomi.indexOf('Qwen')).locator('.sn-model-row-msg')).toBeEmpty();

  // Scritta a mano in minuscolo, la voce di serie resta riconosciuta.
  await nuova.locator('.sn-excluded-name').fill('qwen');
  await expect(nuova.locator('.sn-model-row-msg')).toBeEmpty();
  await expect(page.locator('#excludedList .sn-excluded-row.sn-row-invalid')).toHaveCount(0);
});

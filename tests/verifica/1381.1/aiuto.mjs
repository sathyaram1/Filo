// #1381.1 giro 1: modelli finti e conversazioni scritte nel magazzino, per le prove della Chat pura di questo giro.

import { expect } from '../../fixtures/electron.mjs';

export const CHAT_PURA = 'filo://chatpura/chatpura.html';

export async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.CHAT_PURA]: '' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__v_chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const a = attempts[0];
      globalThis.__v_chiamate.push({ model: a.model, messages: JSON.parse(JSON.stringify(messages)) });
      const text = `Risposta di ${a.model}`;
      if (onDelta) onDelta(text);
      return { model: a.model, provider: a.provider, servedBy: 'HostFinto', usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    globalThis.SN_CHAT_PURA_SVC.leggiCatalogo = async () => [];
    const M = globalThis.SN_FILO_MEMORY;
    if (M && M.setMemory) await M.setMemory({ PROFILO: 'Si chiama Zorro e vive a Bologna' });
  });
}

export const chiamate = (app) => app.evaluate(() => globalThis.__v_chiamate || []);

// Una conversazione coi turni dati ([domanda, risposta]), scritta con le regole di SN_CHAT_PURA.
export async function conversazione(app, titolo, turni) {
  return app.evaluate(async (_e, a) => {
    const L = globalThis.SN_CHAT_PURA;
    const ora = Date.now();
    const id = `cp${ora.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    let c = L.nuova({ id, modelli: [{ ref: 'deepseek', nome: 'DeepSeek' }], ora });
    a.turni.forEach(([d, r], i) => {
      c = L.aggiungiTurno(c, { id: `t${i}`, domanda: d, ora: ora + i }).conv;
      c = L.scriviRisposta(c, `t${i}`, 'deepseek', { stato: 'ok', testo: r }, ora + i).conv;
    });
    c = L.applica(c, { op: 'rinomina', titolo: a.titolo }, ora).conv;
    const k = globalThis.SN_CONST.STORAGE_KEYS.CHAT_PURA;
    const tutte = (await chrome.storage.local.get(k))[k] || {};
    await chrome.storage.local.set({ [k]: { ...tutte, [id]: c } });
    return id;
  }, { titolo, turni });
}

export async function apriPronta(openTab, hash) {
  const page = await openTab(`${CHAT_PURA}${hash ? `#${hash}` : ''}`);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  return page;
}

export async function chiedi(page, testo) {
  await page.locator('#domanda').fill(testo);
  await page.locator('#domanda').press('Enter');
}

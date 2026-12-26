// #4022: la parte fissa detta accanto alla soglia di compattazione è quella che la chat manda davvero, e uno strumento
// in più la alza da sé, in una pagina riaperta e dopo un messaggio vero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const listino = (app) => app.evaluate(async () => {
  const data = Object.values(globalThis.SN_TEST_MODELS.registry).filter((v) => v && v.model)
    .map((v) => ({ id: v.model, pricing: { prompt: '0.000001', completion: '0.000005', input_cache_read: '0.0000001' } }));
  const vero = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String((input && input.url) || input);
    if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
      return new Response(JSON.stringify({ data: url.includes('output_modalities') ? [] : data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return vero(input, init);
  };
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  await globalThis.SN_HANDLE_MESSAGE({ type: 'stima_costo_modelli', forzaListino: true }, opzioni);
});

test('la parte fissa detta nelle Preferenze segue gli strumenti e coincide con la richiesta vera', async ({ app, openTab }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Eccomi.' }]);
  await listino(app);
  await app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ contestoFilo: { ...(s.contestoFilo || {}), soglia: 20000 } });
  });
  const leggi = async () => {
    const prefs = await openTab('filo://preferences/preferences.html');
    await prefs.reload();
    const stima = prefs.locator('#contestoSogliaStima');
    await expect(stima).toContainText('token fissi', { timeout: 15000 });
    const frase = await stima.textContent();
    return {
      frase,
      fissi: Number(/circa ([\d.]+) token fissi/.exec(frase)[1].replace(/\./g, '')),
      budget: await prefs.locator('#contestoBudgetStima').textContent(),
    };
  };
  // Parte di sistema e strumenti della prima richiesta: quello che la chat manda a ogni messaggio.
  const mandati = () => app.evaluate(() => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const sistema = globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'system');
    return Math.ceil((FC.caratteriDi(sistema) + JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()).length) / FC.CARATTERI_PER_TOKEN);
  });
  const prima = await leggi();
  try {
    await app.evaluate(() => {
      const T = globalThis.SN_ACTION_TOOLS;
      globalThis.__vere = T.definitions;
      const finto = { type: 'function', function: { name: 'finto', description: 'x'.repeat(6000 * globalThis.SN_FILO_CONTESTO.CARATTERI_PER_TOKEN) } };
      T.definitions = (...a) => [...globalThis.__vere(...a), finto];
    });
    const dopo = await leggi();
    console.log(JSON.stringify({ prima, dopo }, null, 1));
    expect(Math.abs(dopo.fissi - prima.fissi - 6000)).toBeLessThanOrEqual(1000);
    expect(dopo.budget).not.toBe(prima.budget);

    await chiedi(page, 'ciao');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBeGreaterThan(0);
    const veri = await mandati();
    const dopoIlMessaggio = await leggi();
    console.log(JSON.stringify({ veri, dopoIlMessaggio }, null, 1));
    expect(Math.abs(dopoIlMessaggio.fissi - veri), 'la cifra detta è quella mandata').toBeLessThanOrEqual(1000);
  } finally {
    await app.evaluate(() => { if (globalThis.__vere) globalThis.SN_ACTION_TOOLS.definitions = globalThis.__vere; });
    await ripristina(app);
  }
});

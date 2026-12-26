// Le prove del giro 5 (#3450): la home col modello finto, sempre dopo le 22 e a computer fermo.
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { expect } from '../../fixtures/electron.mjs';

export const impara = (valore, perche = 'La pagina che hai aperto dopo parla di quello.') => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca a vuoto', perche } });

export async function prepara(app, copione, { settings = {} } = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, { copione, settings }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, ...settings });
    globalThis.__rifl = { copione, chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, tools }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      const r = globalThis.__rifl;
      r.chiamate.push(JSON.parse(JSON.stringify({ messages, tools })));
      const giro = r.copione.shift();
      return { ...base, text: giro ? '' : 'fatto', toolCalls: (giro || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    };
    const R = globalThis.SN_RIFLESSIONE;
    const adesso = Date.now();
    const sera = R.apre(R.giornoDi(adesso), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, { copione, settings });
}
export const visita = (app, titolo, url = 'https://enel.example/fornitura') => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
export const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
export const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });
export const testoAlModello = (app) => app.evaluate(() => globalThis.__rifl.chiamate.map((c) => String(c.messages[1].content)).join('\n'));

// Un comando che Filo non conosce, scritto nella home: parte come messaggio e si ricorda per la riflessione.
export async function comandoInChat(app, testo) {
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non conosco questo comando.' }]);
  await casa.locator('#input').fill(testo);
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Non conosco questo comando.' }).first()).toBeVisible();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['barra'] }, { incognito: false })).length)).toBe(1);
  return casa;
}

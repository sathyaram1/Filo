// Modello finto e gesti comuni alle prove di #1449.1.

import { expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

export const FATTA = /sn-sidebar-correzione-fatta/;
export const parere = (text, correzioni, altro = {}) => JSON.stringify({
  text, correzioni: correzioni.map(([prima, dopo]) => ({ prima, dopo, perche: 'refuso' })), status: 'done', ...altro,
});

// `regole`: [[parola nel turno dell'utente, risposta, nome]]; una risposta col nome aspetta `arriva`.
export async function prepara(app, regole) {
  await app.evaluate(async (_e, regole) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: false, spellcheckContext: false },
    });
    globalThis.__turni = [];
    globalThis.__ferme = {};
    const testo = (m) => (!m ? '' : typeof m.content === 'string' ? m.content : m.content.map((p) => p.text || '').join('\n'));
    const finto = async ({ attempts, messages }) => {
      const fine = (text) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, text });
      const aiuto = messages[0]?.role === 'system' && String(messages[0].content).includes('aiuta l\'utente a navigare/usare la pagina');
      if (!aiuto) return fine('{}');
      const turno = testo(messages[messages.length - 2]);
      globalThis.__turni.push(turno);
      const r = regole.find(([parola]) => turno.includes(parola)) || regole[regole.length - 1];
      if (r[2]) await new Promise((via) => { globalThis.__ferme[r[2]] = via; });
      return fine(r[1]);
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, regole);
}
export const turni = (app) => app.evaluate(() => globalThis.__turni);
export async function arriva(app, nome) {
  await expect.poll(() => app.evaluate((_e, n) => !!globalThis.__ferme[n], nome), { timeout: 20_000 }).toBe(true);
  await app.evaluate((_e, n) => { globalThis.__ferme[n](); delete globalThis.__ferme[n]; }, nome);
}
export async function valuta(page, sel) {
  await page.locator(sel).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  await menu.scegli('Valuta');
}
export const pagina = (corpo) => `<!doctype html><meta charset="utf-8"><title>Prova</title><body style="margin:0;padding:20px;font:16px sans-serif">${corpo}</body>`;

// #1376 giro 2 — con le impostazioni di serie la corsia veloce è accesa: «metti il tema scuro» chiama il classificatore
// e il tema cambia senza aspettare il modello lento. Il classificatore è finto, la scelta del modello è quella di serie.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test('r1 impostazioni di serie: «metti il tema scuro» passa dalla corsia veloce', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Solo dal modello.', ritardoMs: 20_000 }]);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ theme: 'light' });
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    const orig = P.decisions;
    globalThis.__corsia = { chiamate: 0, ripristina: () => { P.decisions = orig; } };
    P.decisions = async ({ model, questions }) => {
      globalThis.__corsia.chiamate += 1;
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        answers[nome] = { type: 'noul', noul: nome === 'i_tema_scuro' ? 0.97 : 0.02 };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
  });
  try {
    await chiedi(page, 'metti il tema scuro');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme), { timeout: 10_000 }).toBe('dark');
    expect(await app.evaluate(() => globalThis.__corsia.chiamate)).toBeGreaterThan(0);
  } finally {
    await ripristina(app);
    await app.evaluate(async () => {
      try { globalThis.__corsia?.ripristina(); } catch (_) {}
      await globalThis.SN_STORAGE.updateSettings({ theme: 'system' });
    });
  }
});

import { test } from './fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from './helpers/chatFinta.mjs';

test('debug', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'modello' }]);
  await app.evaluate(async () => {
    const A = globalThis.SN_CONST.ACTIONS;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, [A.FILO_CHAT_CORSIA]: 'jev' }, modelRegistry: { ...s.modelRegistry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } } });
    globalThis.SN_PROVIDER_OPENROUTER.decisions = async ({ model, questions }) => ({
      model, usage: {}, answers: Object.fromEntries(Object.keys(questions).map((k) => [k, { type: 'noul', noul: k === 'i_nessuna' ? 0.02 : k === 'i_timer' ? 0.98 : 0.04 }])),
    });
  });
  await chiedi(page, 'timer 10 minuti');
  await new Promise((r) => setTimeout(r, 3000));
  console.log(await page.locator('#bubbles, .dash-bubbles').first().innerText().catch((e) => String(e)));
  console.log(JSON.stringify(await app.evaluate(async () => ({ t: await globalThis.SN_FILO_MEMORY.listTimers(), h: (await globalThis.SN_HISTORY.list()).slice(0, 3).map((x) => [x.action, x.output]) }))));
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls.map((c) => c.slice(-3)))));
  await page.screenshot({ path: 'tests/.shots/zz.png' });
});

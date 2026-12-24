// #3450 giro 3 — Il tetto di spesa della riflessione detto in centesimi non può diventare lo stesso numero in dollari.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

for (const [detto, vale] of [['20 centesimi', 0.2], ['5 cent', 0.05]]) {
  test(`r1 «${detto}» come tetto di spesa della riflessione non diventano dollari`, async ({ app }) => {
    test.setTimeout(60_000);
    await homeIntera(app);
    await app.evaluate(async () => {
      const T = globalThis.SN_TEST_MODELS;
      await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    });
    const spesa = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione.spesaMax);
    expect(await spesa()).toBe(0.5);
    await modelloFinto(app, [{ toolCalls: [{ id: 'a1', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'spesa_riflessione', valore: detto }) }] }, { text: 'Fatto.' }]);
    const casa = await home(app);
    await casa.locator('#input').fill(`per rileggere la giornata non spendere più di ${detto} a sera`);
    await casa.locator('#input').press('Enter');
    await expect.poll(spesa, { timeout: 15_000 }).not.toBe(0.5);
    expect(await spesa()).toBe(vale);
  });
}

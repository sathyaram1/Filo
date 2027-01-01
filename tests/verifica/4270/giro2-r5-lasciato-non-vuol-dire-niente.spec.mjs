import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer } from './aiuto.mjs';

test('r5: «ho password in giro?» con un file lasciato lì non risponde che non c\'è niente', async ({ app }) => {
  const pc = await computer(app);
  pc.scrivi('Desktop/password.txt', 'banca 1234');
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id }] = await pc.messaggi();
  await pc.rispondi(id, 'lascia');
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'trovati', gruppo: 'password' }) }] }, { text: 'Ho guardato.' }]);
  await casa.locator('#input').fill('ho password in giro?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ho guardato.' }).first()).toBeVisible();
  const esito = await app.evaluate(async () => {
    const A = process.mainModule.require(require('node:path').join(globalThis.__dirnameFilo || process.cwd(), 'src/main/services/azioni/salute.js'));
    const r = await A.SALUTE_COMPUTER({ operazione: 'trovati', gruppo: 'password' });
    return A.perModello(r.output);
  }).catch((e) => String(e));
  expect(esito).not.toMatch(/Niente da dire su questo/);
  expect(esito).toMatch(/lasciat/i);
});

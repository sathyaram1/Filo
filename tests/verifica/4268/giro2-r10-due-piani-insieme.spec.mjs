// #4268 giro 2, r10: con un lavoro fermato e uno concluso dopo, «sistema» detto dal modello non parte senza la conferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r10 il lavoro fermato non riparte da una tool call senza il riquadro di conferma', async ({ app }) => {
  test.setTimeout(90_000);
  const pc = await computer(app, { lento: 1000, avvii: [] });
  const casa = await home(app);
  await controlla(app);
  const primo = messaggio(casa, 'proposta').first();
  await primo.getByRole('button', { name: 'Sistema tutto' }).click();
  await primo.getByRole('button', { name: 'Ferma' }).click();
  await expect(primo.getByRole('button', { name: 'Continua' })).toBeVisible({ timeout: 15_000 });
  // Il piano nuovo toglie solo la cache, e si conclude: gli installatori restano nel piano fermato.
  await app.evaluate(async () => {
    const GB = 1024 ** 3;
    globalThis.SN_SALUTE_MAIN.imposta({ leggi: async () => ({ quando: Date.now(), disco: { liberi: 3 * GB, totali: 476 * GB }, avvii: [], programmi: [], file: [{ id: 'c-edge', tipo: 'cache', nome: 'Edge', programma: 'Edge', peso: 9 * GB, parti: [] }] }) });
    await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true });
  });
  const secondo = messaggio(casa, 'proposta').nth(1);
  await secondo.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toHaveCount(1, { timeout: 20_000 });
  expect(pc.c('Blender-setup.exe'), 'il lavoro fermato non ci è arrivato').toBe(true);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'computer', arguments: JSON.stringify({ azione: 'salute', operazione: 'sistema' }) }] }, { text: 'Comincio.' }]);
  await casa.locator('#input').fill('sistema tutto');
  await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(6000); // senza conferma il lavoro parte da solo in questo tempo
  expect(pc.c('Blender-setup.exe'), 'niente prima del sì').toBe(true);
});

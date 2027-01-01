// #4268 giro 2, r6: un programma riacceso con «Rimetti» è una risposta, come quello riacceso da Windows.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r6 riacceso da Preferenze, il piano dopo non lo propone più', async ({ app, openTab }) => {
  await computer(app);
  const casa = await home(app);
  await controlla(app);
  await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 20_000 });
  const pref = await openTab('filo://preferences/preferences.html#sec-salute');
  await pref.locator('.salute-tolta', { hasText: 'Spotify' }).getByRole('button', { name: 'Rimetti' }).click();
  await expect(pref.locator('.salute-tolta', { hasText: 'Spotify' })).toHaveCount(0);
  const nomi = await app.evaluate(async () => { const r = await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }); return r.piano ? r.piano.voci.map((v) => v.nome) : []; });
  expect(nomi).not.toContain('Spotify');
});

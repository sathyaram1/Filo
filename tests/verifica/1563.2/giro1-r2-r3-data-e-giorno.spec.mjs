import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, correggi, sezione } from './semina.mjs';

test('r2 un giorno corretto con una frase che comincia da un\'ora tiene la sua data', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  await correggi(page, 'relatore', '10:30 mail al relatore, 15:00 volo per Lisbona');
  expect(await sezione(app)).toMatch(/\d+\/\d+: ?10:30 mail al relatore/);
});

test('r2 un\'ora corretta con una frase che comincia da un prezzo tiene la sua ora', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  await correggi(page, 'Pepe', '12.50 euro spesi dal veterinario');
  expect(await sezione(app)).toMatch(/00:00 12\.50 euro/);
});

test('r3 «dimentica» una cosa di un giorno non porta via il resto di quel giorno senza chiederlo', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await semina(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'mail al relatore' }) }] },
      { text: 'Tolta.' },
    ]);
    await chiedi(casa, 'dimentica che ho scritto al relatore');
    await expect.poll(async () => !!(await confirmText(casa)) || await casa.locator('.dash-bubble').filter({ hasText: 'Tolta.' }).count() > 0, { timeout: 15_000 }).toBe(true);
    expect(await sezione(app)).toContain('prenotato il volo per Lisbona');
  } finally { await ripristina(app); }
});

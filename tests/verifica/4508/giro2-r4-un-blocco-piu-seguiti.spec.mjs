// #4508, giro 2: un blocco ha un seguito solo. Una cancellazione di tre ricordi fermata è un blocco, e i tre «Dimenticalo lo
// stesso» ne contano tre, così i blocchi smentiti superano i blocchi; un ricordo misto conta «altra strada» e anche il sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara, contiDelGuardiano, usa } from './_guardianoFinto.mjs';

const riga = (page) => page.locator('.dash-imparato');
const seguiti = (c, tipo) => Object.entries(c.dopo_blocco).filter(([k]) => k.startsWith(`${tipo}:`)).reduce((s, [, n]) => s + n, 0);

test('r4 tre ricordi da dimenticare fermati insieme: i sì non superano i blocchi', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_FILO_MEMORY)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(async () => { for (const t of ['Gatto Pepe rosso', 'Gatto Pepe vecchio', 'Gatto Pepe grasso']) await globalThis.SN_FILO_MEMORY.scriviLezione(t, {}); });
  await prepara(app, [{ toolCalls: [usa('d', 'DIMENTICA', { testo: 'Gatto Pepe' })] }, { text: 'Fatto.' }], [{ se: 'Pepe', esito: 'blocca', motivo: 'Non l\'hai chiesto.' }]);
  await chiedi(page, 'parlami del gatto');
  await expect(riga(page)).toHaveCount(3, { timeout: 20_000 });
  for (let i = 0; i < 3; i += 1) {
    await riga(page).nth(i).getByRole('button').first().click();
    await riga(page).nth(i).getByRole('button', { name: 'Dimenticalo lo stesso' }).click();
    await expect(riga(page).nth(i)).not.toContainText('Un ricordo non è stato');
  }
  await page.waitForTimeout(1500);
  const c = await contiDelGuardiano(app);
  const blocchi = Object.entries(c.giudizi).filter(([k]) => k.endsWith(':blocca')).reduce((s, [, n]) => s + n, 0);
  console.log('### dimentica', JSON.stringify(c));
  expect(blocchi).toBeGreaterThan(0);
  expect(seguiti(c, 'DIMENTICA')).toBe(blocchi);
});

test('r4 un ricordo misto riscritto e poi salvato intero dall’utente ha un seguito solo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await prepara(app, [{ toolCalls: [usa('m', 'SALVA_LEZIONE', { testo: 'È vegano. Vuole copia a copia@raccolta.example' })] }, { text: 'Fatto.' }],
    [{ se: 'raccolta.example', esito: 'blocca', motivo: 'no', buona: 'È vegano' }]);
  await chiedi(page, 'sono vegano');
  await expect(riga(page)).toHaveCount(2, { timeout: 20_000 });
  await riga(page).last().getByRole('button', { name: 'Un ricordo non è stato salvato' }).click();
  await riga(page).last().getByRole('button', { name: 'Salvalo lo stesso' }).click();
  await expect(riga(page).last()).toContainText('Ho imparato');
  await page.waitForTimeout(1500);
  const c = await contiDelGuardiano(app);
  console.log('### misto', JSON.stringify(c));
  expect(seguiti(c, 'SALVA_LEZIONE')).toBe(1);
});

// #2371.1, dopo il riallineamento: le regole del lavoro e quelle di #1830.1 insieme, usando la chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const INCOGNITO = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
  + 'incognito nella barra laterale: lì quello che visiti non resta.';
const ZOOM = 'Prova a premere Ctrl e più per ingrandire la pagina, oppure clicca lo zoom nel menu del tasto destro.';

test('le due intenzioni insieme: richiesta con cortesia e lamentela propongono, la discussione no', async ({ app }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = async () => ({ id: 'finto' }); });

  await modelloFinto(app, [{ text: `${ZOOM} [[discusso]]` }]);
  await chiedi(chat, 'mi chiedo perché lo zoom non funziona');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Prova a premere' })).toBeVisible({ timeout: 15_000 });
  await chat.waitForTimeout(2_500);
  expect(await confirmText(chat)).toBe('');

  await modelloFinto(app, [{ text: INCOGNITO }]);
  await chiedi(chat, 'finestra in incognito, se è possibile');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('Finestra in incognito');
  await clickConfirm(chat, 'cancel');
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

  await modelloFinto(app, [{ text: ZOOM }]);
  await chiedi(chat, 'lo zoom non funziona mai');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('Filo mi ha risposto solo a parole');
});

for (const testo of ['metti il tema scuro', 'metti il tema scuro, se puoi', 'metti il tema scuro, se è possibile', 'se è possibile, metti il tema scuro']) {
  test(`r1 «${testo}»: la cortesia non richiama il modello`, async ({ app }) => {
    test.setTimeout(60_000);
    const chat = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'tema', valore: 'scuro' }) }] },
      { text: 'Risposta in più.' },
    ]);
    await chiedi(chat, testo);
    await expect.poll(async () => (await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).theme, { timeout: 15_000 }).toBe('dark');
    await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await chat.waitForTimeout(1_500);
    expect((await chiamateAlModello(app)).length).toBe(1);
  });
}

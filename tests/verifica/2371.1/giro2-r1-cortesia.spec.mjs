// #2371.1, dopo il riallineamento: le regole del lavoro e quelle di #1830.1 insieme, usando la chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const INCOGNITO = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
  + 'incognito nella barra laterale: lì quello che visiti non resta.';
const ZOOM = 'Prova a premere Ctrl e più per ingrandire la pagina, oppure clicca lo zoom nel menu del tasto destro.';

// Una proposta per conversazione: ogni caso ha la sua chat.
for (const { testo, risposta, atteso } of [
  { testo: 'mi chiedo perché lo zoom non funziona', risposta: `${ZOOM} [[discusso]]`, atteso: '' },
  { testo: 'finestra in incognito, se è possibile', risposta: INCOGNITO, atteso: 'Finestra in incognito' },
  { testo: 'lo zoom non funziona mai', risposta: ZOOM, atteso: 'Filo mi ha risposto solo a parole' },
]) {
  test(`«${testo}» ${atteso ? 'propone' : 'non propone'} la segnalazione`, async ({ app }) => {
    test.setTimeout(60_000);
    const chat = await home(app);
    await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = async () => ({ id: 'finto' }); });
    await modelloFinto(app, [{ text: risposta }]);
    await chiedi(chat, testo);
    if (atteso) {
      await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain(atteso);
      return;
    }
    await expect(chat.locator('.dash-bubble-filo', { hasText: 'Prova a premere' })).toBeVisible({ timeout: 15_000 });
    await chat.waitForTimeout(3_000);
    expect(await confirmText(chat)).toBe('');
  });
}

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

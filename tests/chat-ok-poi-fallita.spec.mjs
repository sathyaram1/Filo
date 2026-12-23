// #1783.1 — un OK dato e finito male: al messaggio dopo il modello sa che l'OK c'è stato e che l'azione non è riuscita,
// anche se la ripresa si è chiusa muta. Modello finto e nessuna rete.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from './helpers/confirm.mjs';

const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const ultimaDomanda = (messaggi) => testoDi(messaggi.filter((m) => m.role === 'user').at(-1));

test('prova', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(() => {
    globalThis.__submitVero = globalThis.SN_FEEDBACK.submit;
    globalThis.SN_FEEDBACK.submit = async () => { throw new Error('fetch failed'); };
  });
  try {
    await livelloAutonomia(app, 'conservativo');
    const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };
    await modelloFinto(app, [{ text: '', toolCalls: [FEEDBACK] }, { text: '' }, { text: 'Ok.' }]);
    await chiedi(page, 'segnala che il timer non suona');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(2);
    await page.waitForTimeout(1500);
    await chiedi(page, 'fatto?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
    const ch = await chiamateAlModello(app);
    console.log('RIPRESA', JSON.stringify(ch[1].slice(1), null, 1));
    console.log('DOPO', JSON.stringify(ch[2].slice(1), null, 1));
    console.log(ultimaDomanda(ch[2]));
  } finally {
    await app.evaluate(() => { if (globalThis.__submitVero) globalThis.SN_FEEDBACK.submit = globalThis.__submitVero; });
    await ripristina(app);
  }
});

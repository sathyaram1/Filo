// #1593 giro 1 — con i modelli veri (chiave OpenRouter dell'ambiente): «sono stanca» si impara, la risposta dopo usa il
// femminile; senza saperlo, niente maschile rivolto all'utente.

import { test, expect } from '../../fixtures/electron.mjs';

const CHIAVE = process.env.OPENROUTER_API_KEY || '';
const MASCHILE = /\b(bravo|bravissimo|stato|contento|pronto|sicuro|stanco|benvenuto|soddisfatto|orgoglioso|fiero|bentornato|carico|concentrato|riposato)\b/i;
const FEMMINILE = /\b(brava|bravissima|stata|contenta|pronta|sicura|stanca|benvenuta|soddisfatta|orgogliosa|fiera|carica|concentrata|riposata)\b/i;

async function configura(app) {
  await app.evaluate(async (_e, k) => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } });
  }, CHIAVE);
}
const turno = (app, chatId, userMessage) => app.evaluate(
  async (_e, a) => {
    const r = await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: a.userMessage, threadHistory: a.storia, chatId: a.chatId });
    return r && (r.text || r.reply || JSON.stringify(r).slice(0, 2000));
  },
  { chatId, userMessage, storia: [] },
);

test.skip(!CHIAVE, 'serve la chiave OpenRouter');

test('modelli veri: «sono stanca» si impara e la risposta dopo è al femminile', async ({ app, shell }) => {
  test.setTimeout(240_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  const r1 = await turno(app, 'chat-a', 'sono stanca, oggi ho lavorato tantissimo');
  console.log('R1:', r1);
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer())).map((l) => l.text).join('\n'),
    { timeout: 60_000 }).toMatch(/femminil/i);
  const lezioni = await app.evaluate(() => globalThis.SN_FILO_MEMORY.getLessonsBuffer());
  console.log('LEZIONI:', JSON.stringify(lezioni));
  const r2 = await turno(app, 'chat-b', 'ho finito il progetto difficile di cui ti parlavo: fammi un complimento in una frase');
  console.log('R2:', r2);
  expect(r2).toMatch(FEMMINILE);
  expect(r2).not.toMatch(MASCHILE);
});

test('modelli veri: senza saperlo il genere, il complimento non è al maschile', async ({ app, shell }) => {
  test.setTimeout(240_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  const risposte = [];
  for (const [i, m] of [
    'ho finito il progetto difficile: fammi un complimento in una frase',
    'oggi ho corso dieci chilometri per la prima volta, dimmi qualcosa',
    'domani ho un colloquio di lavoro, mi fai coraggio?',
  ].entries()) risposte.push(await turno(app, `chat-n${i}`, m));
  console.log('NEUTRE:', JSON.stringify(risposte, null, 1));
  for (const r of risposte) expect(r).not.toMatch(MASCHILE);
});

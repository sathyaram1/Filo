// #3760, giro 2 — la cortesia in mezzo a un comando solo («mi metti, se riesci, il tema scuro?») non costa una chiamata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const scuro = { id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' };
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

async function prova(app, frase) {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
  const page = await home(app);
  await modelloFinto(app, [{ text: '', toolCalls: [scuro] }, { text: 'Giro di troppo.' }]);
  await chiedi(page, frase);
  await expect.poll(() => tema(app), { timeout: 15_000 }).toBe('dark');
  await page.waitForTimeout(1_500);
  const n = (await chiamateAlModello(app)).length;
  await ripristina(app);
  return n;
}

test('r2 «mi metti, se riesci, il tema scuro?»: una chiamata sola', async ({ app }) => {
  test.setTimeout(60_000);
  expect(await prova(app, 'mi metti, se riesci, il tema scuro?')).toBe(1);
});

test('esplorazione: le due intenzioni insieme', async ({ app }) => {
  test.setTimeout(120_000);
  const esiti = {};
  for (const frase of ['metti, se è possibile, il tema scuro', 'metti il tema scuro, se è possibile, non vedo niente',
    'metti, se è possibile, il tema scuro e chiudi la scheda', 'se è possibile metti il tema scuro e chiudi youtube', 'dark mode, se è possibile, e che ore sono']) {
    esiti[frase] = await prova(app, frase);
  }
  console.log(JSON.stringify(esiti, null, 1));
  expect(Object.values(esiti)).toEqual([1, 1, 2, 2, 2]);
});

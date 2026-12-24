// #2371.2, giro 1: un comando più una richiesta a parole deve avere la sua risposta, qualunque sia il verbo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

async function rispostaDopoIlTema(app, frasi) {
  const chat = await home(app);
  const mute = [];
  let n = 0;
  for (const frase of frasi) {
    n += 1;
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    await modelloFinto(app, [chiama(`t${n}`, 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }), { text: `Risposta numero ${n}.` }]);
    await chiedi(chat, frase);
    await expect.poll(() => tema(app), { timeout: 15_000, message: frase }).toBe('dark');
    const arrivata = await chat.locator('.dash-bubble-filo', { hasText: `Risposta numero ${n}.` })
      .waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false);
    if (!arrivata) mute.push(frase);
  }
  return mute;
}

test('r1 la seconda richiesta che comincia con scrivi, fammi, crea, trova… ha la sua risposta', async ({ app }) => {
  test.setTimeout(120_000);
  expect(await rispostaDopoIlTema(app, [
    'metti il tema scuro e fammi una lista di film',
    'metti il tema scuro e scrivi una lettera di auguri',
    'metti il tema scuro e crea un quiz',
    'metti il tema scuro e trova un sinonimo di bello',
    'metti il tema scuro e ripeti la risposta',
    'metti il tema scuro e in breve spiega il feedback',
    'metti il tema scuro e la ricetta della carbonara',
  ]), 'il tema cambia e la seconda richiesta resta senza risposta').toEqual([]);
});

test('r2 il comando detto senza verbo, o con un refuso, non zittisce la seconda richiesta', async ({ app }) => {
  test.setTimeout(120_000);
  expect(await rispostaDopoIlTema(app, [
    'modalità notte e racconta una barzelletta',
    'meti il tema scuro e racconta una barzelletta',
    'oscura tutto e spiega il feedback di prima',
  ]), 'il tema cambia e la seconda richiesta resta senza risposta').toEqual([]);
});

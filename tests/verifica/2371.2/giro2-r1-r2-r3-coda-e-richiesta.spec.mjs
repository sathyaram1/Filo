// #2371.2, giro 2: la coda di un comando solo non richiama il modello; la richiesta a parole che resta sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const TEMA = ['IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }];

async function richiamato(app, chat, frase, azioni, n) {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
  await modelloFinto(app, [{ toolCalls: azioni.map(([nome, args], i) => chiama(`t${n}-${i}`, nome, args)) }, { text: `Risposta numero ${n}.` }]);
  await chiedi(chat, frase);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000, message: frase }).toBeGreaterThan(0);
  return chat.locator('.dash-bubble-filo', { hasText: `Risposta numero ${n}.` })
    .waitFor({ state: 'visible', timeout: 4_000 }).then(() => true, () => false);
}

test('r1 l\'ora detta a parole e la coda di un comando solo non costano una chiamata in più', async ({ app }) => {
  test.setTimeout(120_000);
  const chat = await home(app);
  const inPiu = [];
  let n = 0;
  for (const [frase, azione] of [
    ['svegliami alle 7 e un quarto', ['SVEGLIA', { orario: '07:15' }]],
    ['metti una sveglia alle 6 e 30 per la palestra', ['SVEGLIA', { orario: '06:30', etichetta: 'palestra' }]],
    ['svegliami alle 8 e venti', ['SVEGLIA', { orario: '08:20' }]],
    ['metti un timer di un\'ora e un quarto', ['TIMER', { secondi: 4500 }]],
  ]) {
    n += 1;
    if (await richiamato(app, chat, frase, [azione], n)) inPiu.push(frase);
  }
  expect(inPiu, 'il comando era già fatto e il modello è stato richiamato').toEqual([]);
});

test('r2 la richiesta dopo due comandi detti insieme, o con una parola di Filo dentro, ha la sua risposta', async ({ app }) => {
  test.setTimeout(120_000);
  const chat = await home(app);
  const mute = [];
  const due = [['NAVIGA', { url: 'filo://history' }], ['NAVIGA', { url: 'filo://options' }]];
  let n = 0;
  for (const [frase, azioni] of [
    ['apri youtube e gmail e crea un quiz', due],
    ['apri youtube e gmail e la ricetta della carbonara', due],
    ['metti il tema scuro e un tema su Dante', [TEMA]],
    ['metti il tema scuro e programma la settimana', [TEMA]],
  ]) {
    n += 1;
    if (!(await richiamato(app, await home(app), frase, azioni, n))) mute.push(frase);
  }
  expect(chat).toBeTruthy();
  expect(mute, 'i comandi sono fatti e la richiesta resta senza risposta').toEqual([]);
});

test('r3 un comando che la regola non riconosce non zittisce la richiesta che lo segue', async ({ app }) => {
  test.setTimeout(120_000);
  const chat = await home(app);
  const mute = [];
  let n = 0;
  for (const frase of ['dark mode e che ore sono', 'dark mode e la ricetta della carbonara', 'oscura tutto e un\'altra barzelletta', 'dark mode e quanto fa 15 per 23']) {
    n += 1;
    if (!(await richiamato(app, chat, frase, [TEMA], n))) mute.push(frase);
  }
  expect(mute, 'il tema cambia e la richiesta resta senza risposta').toEqual([]);
});

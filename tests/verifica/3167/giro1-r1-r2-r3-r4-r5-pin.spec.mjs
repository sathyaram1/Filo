// Verifica #3167 giro 1: forme del PIN che arrivano ancora al modello (r1-r4) e numeri di piedini hardware tolti a torto (r5).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

async function mandaTutte(app, frasi, controlla) {
  const pagina = await home(app);
  await modelloFinto(app, [{ text: 'RICEVUTO' }]);
  try {
    for (let k = 0; k < frasi.length; k++) {
      const [frase, ...numeri] = frasi[k];
      const prima = (await chiamateAlModello(app)).length;
      await chiedi(pagina, `${frase} (prova)`);
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThan(prima);
      const mandato = JSON.stringify((await chiamateAlModello(app)).slice(prima));
      expect(mandato, `«${frase}» è arrivata al modello`).toContain('(prova)');
      for (const n of numeri) controlla(mandato, frase, n);
      await expect(pagina.locator('.dash-bubble-filo', { hasText: 'RICEVUTO' })).toHaveCount(k + 1, { timeout: 20_000 });
    }
  } finally {
    await ripristina(app);
  }
}

const nascosto = (mandato, frase, n) => expect.soft(mandato, `«${frase}»: ${n} è arrivato al modello`).not.toContain(n);
const intero = (mandato, frase, n) => expect.soft(mandato, `«${frase}»: ${n} non è arrivato al modello`).toContain(n);

test('r1 il PIN con una freccia scritta a tasti, una preposizione, un verbo raro o il secondo senza verbo non arriva al modello', async ({ app }) => {
  test.setTimeout(240_000);
  await mandaTutte(app, [
    ['My PIN -> 4829', '4829'],
    ['Il mio PIN => 4821', '4821'],
    ['Ho impostato il PIN su 4822', '4822'],
    ['Zmieniłem PIN na 4823', '4823'],
    ['Ich habe die PIN auf 4824 gesetzt', '4824'],
    ["My PIN's 4825", '4825'],
    ['Mein PIN heißt 4826', '4826'],
    ['old pin 1111 new 4827', '1111', '4827'],
    ['pin vecchio 3917 nuovo 4828', '3917', '4828'],
  ], nascosto);
});

test('r2 i PIN in un elenco numerato o al plurale polacco non arrivano al modello', async ({ app }) => {
  test.setTimeout(120_000);
  // L'elenco a righe si prova sul pavimento stesso: nel campo della chat l'a capo manda il messaggio.
  const elenco = await app.evaluate(() => globalThis.SN_PAVIMENTO.oscura('my pins:\n1. 4831\n2. 1235'));
  expect.soft(elenco, 'elenco numerato: il secondo PIN').not.toContain('1235');
  await mandaTutte(app, [
    ['Moje PINy to 4832 i 1236', '4832', '1236'],
  ], nascosto);
});

test('r3 il PIN dopo un punto esclamativo, i puntini o un rimando come «forse» non arriva al modello', async ({ app }) => {
  test.setTimeout(150_000);
  await mandaTutte(app, [
    ['Il pin nuovo! 4841', '4841'],
    ['Il pin... 4842', '4842'],
    ['il pin è sbagliato, forse 4843', '4843'],
    ["the pin is wrong, it's 4844", '4844'],
  ], nascosto);
});

test('r4 il PIN a cifre separate da virgola e spazio, o da segni fra spazi, non arriva al modello', async ({ app }) => {
  test.setTimeout(150_000);
  await mandaTutte(app, [
    ['il pin è 4, 8, 5, 1', '4, 8, 5, 1'],
    ['il pin è 4 - 8 - 5 - 2', '4 - 8 - 5 - 2'],
    ['il pin è 4 / 8 / 5 / 3', '4 / 8 / 5 / 3'],
  ], nascosto);
});

test('r5 i numeri dei piedini di una scheda elettronica arrivano al modello', async ({ app }) => {
  test.setTimeout(150_000);
  await mandaTutte(app, [
    ['collega i pin 4,5,6,7 ai LED', '4,5,6,7'],
    ['usa i pin 2/3/4/5 per il display', '2/3/4/5'],
    ['i pin 10 11 12 13 sono SPI', '10 11 12 13'],
    ['il pin 12_13 è rotto', '12_13'],
  ], intero);
});

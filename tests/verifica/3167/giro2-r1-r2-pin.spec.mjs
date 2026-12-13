// Verifica #3167 giro 2: forme del PIN che arrivano ancora al modello (r1) e numeri tolti a torto quando «pin» è senza articolo (r2).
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

test('r1 il PIN con una parola, un segno o un rimando fuori elenco non arriva al modello', async ({ app }) => {
  test.setTimeout(300_000);
  const elenco = await app.evaluate(() => globalThis.SN_PAVIMENTO.oscura('my pins:\na) 4851\nb) 1251'));
  expect.soft(elenco, 'elenco a lettere: il primo PIN').not.toContain('4851');
  expect.soft(elenco, 'elenco a lettere: il secondo PIN').not.toContain('1251');
  await mandaTutte(app, [
    ['Il mio PIN è ormai 4852', '4852'],
    ['Il mio PIN è tipo 4853', '4853'],
    ['My PIN is probably 4854', '4854'],
    ['Il mio PIN è uguale a 4855', '4855'],
    ['Mój PIN to obecnie 4856', '4856'],
    ['My PIN > 4857', '4857'],
    ['Il pin nuovo?? 4858', '4858'],
    ['il pin nuovo, 4859', '4859'],
    ['il pin è 4;8;6;1', '4;8;6;1'],
    ['il pin è 4:8:6:2', '4:8:6:2'],
    ['il pin è 48_63', '48_63'],
    ['PIN jest zły, spróbuj 4864', '4864'],
    ['il pin è sbagliato, oppure 4865', '4865'],
  ], nascosto);
});

test('r2 orari, date e piedini dopo «pin» senza articolo arrivano al modello', async ({ app }) => {
  test.setTimeout(200_000);
  await mandaTutte(app, [
    ['PIN cambiato alle 10 30', '10 30'],
    ['pin bloccato alle 18 45', '18 45'],
    ['pin cambiato il 12 03', '12 03'],
    ['collega pin 4,5,6,7 ai LED', '4,5,6,7'],
    ['usa pin 2/3/4/5 per il display', '2/3/4/5'],
    ['Arduino: pin 2, 3, 4, 5 come uscite', '2, 3, 4, 5'],
    ['pin the tweet at 10 30', '10 30'],
  ], intero);
});

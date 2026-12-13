// Verifica #3167 giro 3: forme che il correttore toglie e gli altri modelli ricevono (r1), elenchi senza segno d'elenco
// (r2), il secondo PIN o codice scritto a coppie di cifre (r3).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const inJson = (n) => JSON.stringify(n).slice(1, -1);

async function mandaTutte(app, frasi) {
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
      for (const n of numeri) expect.soft(mandato, `«${frase}»: ${n} è arrivato al modello`).not.toContain(inJson(n));
      await expect(pagina.locator('.dash-bubble-filo', { hasText: 'RICEVUTO' })).toHaveCount(k + 1, { timeout: 20_000 });
    }
  } finally {
    await ripristina(app);
  }
}

test('r1 il PIN che il correttore toglie non arriva nemmeno agli altri modelli', async ({ app }) => {
  test.setTimeout(300_000);
  await mandaTutte(app, [
    ['Il mio PIN fa 4871', '4871'],
    ['Mój PIN był 4872', '4872'],
    ['My PIN reads 4873', '4873'],
    ['Il mio PIN è da oggi 4874', '4874'],
    ['il pin ovvero 4875', '4875'],
    ['Il mio PIN ⟶ 4876', '4876'],
    ['My PIN -- 4877', '4877'],
    ['Il mio PIN: → 4878', '4878'],
    ['il pin è 4|8|7|9', '4|8|7|9'],
    ['il pin è 4\\8\\8\\1', '4\\8\\8\\1'],
    ['il pin è 4+8+8+2', '4+8+8+2'],
    ['il pin è 4•8•8•3', '4•8•8•3'],
    ['il mio pin, cioè 4884', '4884'],
    ['Ho impostato 4885 come pin', '4885'],
    ['il pin è 4 , 8 , 8 , 6', '4 , 8 , 8 , 6'],
    ['il pin è 4. 8. 8. 7', '4. 8. 8. 7'],
  ]);
});

test('r2 in un elenco a righe senza segno d\'elenco, o con una riga vuota fra le voci, si toglie ogni PIN', async ({ app }) => {
  const esiti = await app.evaluate(() => [
    'my pins:\n4891\n1291',
    'i miei pin:\n4892\n1292',
    'Pins:\n4893\n1293\n5693',
    'my pins:\n- 4894\n\n- 1294',
  ].map((t) => [t, globalThis.SN_PAVIMENTO.oscura(t)]));
  for (const [t, fuori] of esiti) {
    for (const n of t.match(/\d{4}/g)) expect.soft(fuori, `${JSON.stringify(t)}: ${n}`).not.toContain(n);
  }
});

test('r3 il secondo PIN o codice scritto a coppie di cifre non arriva al modello', async ({ app }) => {
  test.setTimeout(200_000);
  await mandaTutte(app, [
    ['il pin di casa è 1111 e quello della banca 48 95', '48 95'],
    ['My old PIN is 1111, the new one is 48 96', '48 96'],
    ['il pin del cancello è 48 29, quello del box 13 57', '13 57'],
    ['the gate code is 48 29, the garage one is 13 58', '13 58'],
    ['il codice vecchio è 4897, il nuovo è 1359', '4897'],
    ['il codice vecchio è 48 98', '48 98'],
  ]);
});

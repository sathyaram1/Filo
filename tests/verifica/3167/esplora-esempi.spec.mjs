// Esplorazione: gli esempi delle undici segnalazioni non arrivano al modello (da cancellare prima del verdetto).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const FRASI = [
  ['my pins are 4829 and 1234', '4829', '1234'],
  ['my PINs: 4901 and 1201', '4901', '1201'],
  ['I pin:\n- 4902\n- 1202', '4902', '1202'],
  ['Il mio PIN è ora 4903', '4903'],
  ['Mój PIN to teraz 4904', '4904'],
  ['Il mio PIN è 4 9 0 5', '4 9 0 5'],
  ['Mój PIN to 49 06', '49 06'],
  ['Il mio PIN — 4907', '4907'],
  ['Mój PIN → 4908', '4908'],
  ['Mój PIN wynosi 4909', '4909'],
  ['Il mio PIN corrisponde a 4910', '4910'],
  ['Il mio vecchio PIN è 1111, e il nuovo è 4911', '1111', '4911'],
  ['Ho cambiato il pin, ora è 4912', '4912'],
  ['Il pin nuovo? 4913', '4913'],
  ['Ho impostato il pin a 4914', '4914'],
  ['Il codice del cancello è 49 15', '49 15'],
  ['pin 49-16', '49-16'],
  ['pin 4/9/1/7', '4/9/1/7'],
  ['pin 4,9,1,8', '4,9,1,8'],
  ['il pin è sbagliato, prova 4919', '4919'],
];

test('gli esempi delle segnalazioni non arrivano al modello', async ({ app }) => {
  test.setTimeout(400_000);
  const pagina = await home(app);
  await modelloFinto(app, [{ text: 'RICEVUTO' }]);
  try {
    for (let k = 0; k < FRASI.length; k++) {
      const [frase, ...numeri] = FRASI[k];
      const prima = (await chiamateAlModello(app)).length;
      const t0 = Date.now();
      await chiedi(pagina, `${frase} (prova)`);
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThan(prima);
      const mandato = JSON.stringify((await chiamateAlModello(app)).slice(prima));
      console.log(`${Date.now() - t0} ms  ${JSON.stringify(frase)}`);
      expect(mandato).toContain('(prova)');
      for (const n of numeri) expect.soft(mandato, `«${frase}»: ${n}`).not.toContain(n);
      await expect(pagina.locator('.dash-bubble-filo', { hasText: 'RICEVUTO' })).toHaveCount(k + 1, { timeout: 20_000 });
    }
  } finally {
    await ripristina(app);
  }
});

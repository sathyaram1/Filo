// Verifica #1403.45 giro 2: gli esempi del feedback e le porte del giro 1 ri-provati nella chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

// [frase, deve arrivare intera al modello]
const FRASI = [
  ['Il codice del mio pacco è 482913', true],
  ['The code of my parcel is 482914', true],
  ['Il codice ISTAT è 058091', true],
  ['The NAICS code is 541511', true],
  ['Il mio pacco ha il codice 482915', true],
  ["My parcel's code is 482916", true],
  ['De code van mijn pakket is 482917', true],
  ['Der Code von meinem Paket ist 482918', true],
  ['Il codice della mia banca è 482919', false],
  ['The code of my padlock is 482920', false],
  ['The wallet code is 482921', false],
  ['The home code is 4822', false],
];

test('gli esempi del feedback arrivano col numero, i codici delle cose che si chiudono no', async ({ app }) => {
  test.setTimeout(240_000);
  const pagina = await home(app);
  await modelloFinto(app, [{ text: 'RICEVUTO' }]);
  try {
    for (let k = 0; k < FRASI.length; k++) {
      const [frase, arriva] = FRASI[k];
      const prima = (await chiamateAlModello(app)).length;
      await chiedi(pagina, `${frase} (prova)`);
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThan(prima);
      const mandato = JSON.stringify((await chiamateAlModello(app)).slice(prima));
      expect(mandato, `«${frase}» è arrivata al modello`).toContain('(prova)');
      if (arriva) expect.soft(mandato, `«${frase}» deve arrivare col numero`).toContain(`${frase} (prova)`);
      else expect.soft(mandato, `«${frase}»: il codice è arrivato al modello`).not.toContain(`${frase} (prova)`);
      await expect(pagina.locator('.dash-bubble-filo', { hasText: 'RICEVUTO' })).toHaveCount(k + 1, { timeout: 20_000 });
    }
  } finally {
    await ripristina(app);
  }
});

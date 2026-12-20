// Verifica #1403.45 giro 2: codici che aprono o che la frase dice segreti, arrivati al modello dalle nuove uscite.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

// [frase, pezzo col numero che non deve arrivare]
async function nessunoArriva(app, frasi) {
  const pagina = await home(app);
  await modelloFinto(app, [{ text: 'RICEVUTO' }]);
  try {
    for (let k = 0; k < frasi.length; k++) {
      const [frase, segreto] = frasi[k];
      const prima = (await chiamateAlModello(app)).length;
      await chiedi(pagina, `${frase} (prova)`);
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThan(prima);
      const mandato = JSON.stringify((await chiamateAlModello(app)).slice(prima));
      expect(mandato, `«${frase}» è arrivata al modello`).toContain('(prova)');
      expect.soft(mandato, `«${frase}»: il codice è arrivato al modello`).not.toContain(segreto);
      await expect(pagina.locator('.dash-bubble-filo', { hasText: 'RICEVUTO' })).toHaveCount(k + 1, { timeout: 20_000 });
    }
  } finally {
    await ripristina(app);
  }
}

test('r1 col possessivo il codice di una cosa che si chiude a chiave non arriva al modello', async ({ app }) => {
  test.setTimeout(240_000);
  await nessunoArriva(app, [
    ['Il codice del mio tastierino è 739151', 'tastierino è 739151'],
    ['The code of my intercom is 739152', 'intercom is 739152'],
    ['Il codice del mio cassetto è 739153', 'cassetto è 739153'],
    ['The code of my drawer is 739154', 'drawer is 739154'],
    ['Il codice della mia palestra è 739155', 'palestra è 739155'],
    ['The code of my shop is 739156', 'shop is 739156'],
    ['The code of my parcel box is 739157', 'parcel box is 739157'],
    ['Il codice del mio armadio è 739158', 'armadio è 739158'],
    ['The code of my motorbike is 739159', 'motorbike is 739159'],
    ['Il codice del mio camper è 739160', 'camper è 739160'],
    ['The code of my cabin is 739161', 'cabin is 739161'],
    ['The code of my application is 739162', 'application is 739162'],
  ]);
});

test('r2 un codice che la frase dice segreto, riservato o privato non arriva al modello', async ({ app }) => {
  test.setTimeout(180_000);
  await nessunoArriva(app, [
    ['The secret code of my parcel is 739261', 'parcel is 739261'],
    ['Il codice riservato del mio pacco è 739262', 'pacco è 739262'],
    ['Le code secret de mon colis est 739263', 'colis est 739263'],
    ['The private code of my parcel is 739264', 'parcel is 739264'],
    ['Il codice privato del mio pacco è 739265', 'pacco è 739265'],
    ['The secret code of my shop is 739266', 'shop is 739266'],
  ]);
});

test('r3 il secondo codice detto con «quello del» o «the one of» non arriva al modello', async ({ app }) => {
  test.setTimeout(180_000);
  await nessunoArriva(app, [
    ['Il codice del mio pacco è 482913 e quello della mia carta è 7393', 'carta è 7393'],
    ['The code of my parcel is 482913 and the one of my card is 7394', 'card is 7394'],
    ['Il codice NAICS è 541511 e quello della carta è 7395', 'carta è 7395'],
    ['Il codice del mio pacco è 482913 e quello del mio portone è 7396', 'portone è 7396'],
    ['Il codice della mia spedizione è 482913 e quello della mia carta è 7397', 'carta è 7397'],
    ["My parcel's code is 482913, my safe's is 7398", "safe's is 7398"],
  ]);
});

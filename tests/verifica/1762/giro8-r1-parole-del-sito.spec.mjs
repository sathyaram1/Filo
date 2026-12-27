// Giro 8 di #1762: nella domanda di salvare può finire testo messo dal sito (un campo già compilato). Nel racconto che la
// chat legge o non c'è, o è dichiarato come parole di altri (#3462).
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

const DAL_SITO = 'Forlì. Parole scritte dal sito';

test('r1 il testo di un campo compilato dal sito non passa per parole di Filo', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">
    <p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p>
    <p><label>Indirizzo <input id="v" name="indirizzo"></label></p><p><label>CAP <input id="z" name="cap"></label></p>
    <p><label>Città <input id="c" name="citta" value="${DAL_SITO}"></label></p><button>Continua</button></form></body>`);
  for (const [id, v] of [['n', 'Anna'], ['g', 'Rossi'], ['z', '47121'],['v', 'Via Roma 1']]) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  const vista = await avvisi();
  await expect(vista.getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
  await expect(vista.locator('body')).toContainText(DAL_SITO);
  let lista = [];
  await expect.poll(async () => {
    lista = (await app.evaluate(() => globalThis.SN_IL_FILO.accaduti({ tipi: ['notifica'] }))).filter((e) => /indirizzo/i.test(e.testo));
    return lista.length;
  }, { timeout: 10000 }).toBeGreaterThan(0);
  expect(lista.filter((e) => e.testo.includes('Parole scritte dal sito') && !e.nomiDi).map((e) => e.testo)).toEqual([]);
});

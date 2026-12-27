// r3, r4, r5, r8, r9: il cerca bonus davanti a un comune scritto con la sigla, una data in un altro formato, un confronto non
// riuscito, un portachiavi che per un momento non risponde, e un bonus escluso.
import { test, expect } from '../../fixtures/electron.mjs';
import { fileURLToPath } from 'node:url';
import { prepara, copione, chiamate, fatto, compito, avviaBonus, s, PAGINA, INPS } from './aiuto.mjs';

const PROFILO = { comune: 'Torino', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli' };
const UNICO = { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000 };
const SI = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }];
const PROFILO_JS = fileURLToPath(new URL('../../../src/main/services/profiloBonus.js', import.meta.url));

test('r3 il comune detto «Torino (TO)»: i bonus del suo sito compaiono', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, { comune: 'Torino (TO)' }, [{ titolo: 'Mensa scolastica', cosa: 'Sconto.', ente: 'Comune di Torino', fonte: 'https://www.comune.torino.it/mensa', requisiti: ['Residenza a Torino'] }]);
});

test('r4 l’ultimo giorno scritto 31/01/2027: passato quello, «Ti spetta» non c’è più', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [{ ...UNICO, scadenza: '31 gennaio 2027', scade_il: '31/01/2027' }], SI);
  await expect(page.locator('.ric-spetta')).toHaveCount(1);
  await app.evaluate(() => { globalThis.__ric.scarto = Date.parse('2027-07-15T12:00:00Z') - Date.now(); });
  await page.reload();
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  await expect(page.locator('.ric-spetta')).toHaveCount(0);
});

test('r5 cambiato un dato e il confronto non riesce: Filo lo dice o ci riprova, non lascia «manca da verificare»', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO], SI);
  await expect(page.locator('.ric-spetta')).toHaveCount(1);
  await copione(app, 'avvio', [[s('profilo', { famiglia: 'tre bambini piccoli' })], 'Segnato.']);
  await copione(app, 'confronto', ['rotto', [s('valuta', SI[0])]]);
  await page.getByRole('button', { name: 'Cambia i dati' }).click();
  await page.locator('#bonusDetto').fill('i bambini sono tre');
  await page.locator('#bonusDetto').press('Enter');
  await expect.poll(async () => (await chiamate(app, 'confronto')).length, { timeout: 15_000 }).toBeGreaterThan(1);
  await fatto(page);
  await expect.poll(async () => (await page.locator('.ric-spetta').count()) || /non (è )?riuscit|riprov/i.test(await page.locator('main').innerText()), { timeout: 30_000 }).toBeTruthy();
});

test('r8 un portachiavi che non risponde durante un giro non fa perdere i dati del cerca bonus', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO], SI);
  await app.evaluate(async ({ safeStorage }, f) => {
    const P = process.mainModule.require(f);
    const vero = safeStorage.decryptString;
    P._dimentica();
    safeStorage.decryptString = () => { throw new Error('portachiavi chiuso'); };
    await globalThis.SN_COMPITI_RICORRENTI_MAIN.corri('bonus');
    safeStorage.decryptString = vero;
    P._dimentica();
  }, PROFILO_JS);
  await page.reload();
  await expect(compito(page, 'Bonus')).toBeVisible();
  await expect(page.locator('.ric-dato')).toHaveCount(3);
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
});

test('r9 un bonus escluso dice quale requisito lo esclude', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [{ ...UNICO, titolo: 'Carta anziani', requisiti: ['Avere almeno 67 anni'], isee_massimo: 8000 }], [{ bonus: 0, requisiti: [{ i: 0, esito: 'non_so' }] }]);
  await page.locator('.ric-esclusi summary').click();
  await expect(page.locator('.ric-esclusi')).toContainText('ISEE fino a 8.000 €');
});

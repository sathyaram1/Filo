import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { prepara, copione, chiamate, compiti, fatto, compito, menuSu, tema, avviaBonus, s, SHOTS, PAGINA, INPS } from './aiuto.mjs';

const BONUS = [
  { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, scadenza: '28 febbraio' },
];
const PROFILO = { comune: 'Torino', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli' };
const VALUTA = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }];

test('E molti compiti: cliccando in fondo si vede la scheda?', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_COMPITI_RICORRENTI_MAIN;
    for (let i = 0; i < 20; i++) await M.crea({ titolo: `Compito numero ${i}`, testo: 'Cerca.', cadenza: 'mese' });
  });
  const page = await openTab(PAGINA);
  await compito(page, 'Compito numero 19').scrollIntoViewIfNeeded();
  await compito(page, 'Compito numero 19').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/molti-in-fondo.png` });
  console.log('E titolo in vista', await page.locator('#scheda h2').evaluate((n) => { const r = n.getBoundingClientRect(); return [n.textContent, r.top, innerHeight]; }));
});

test('F confronto rotto dopo un cambio di dati', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, BONUS, VALUTA);
  await expect(page.locator('.ric-spetta')).toHaveCount(1);
  await copione(app, 'avvio', [[s('profilo', { famiglia: 'tre bambini piccoli' })], 'Segnato.']);
  await copione(app, 'confronto', ['rotto']);
  await page.getByRole('button', { name: 'Cambia i dati' }).click();
  await page.locator('#bonusDetto').fill('i bambini sono tre');
  await page.locator('#bonusDetto').press('Enter');
  await page.waitForTimeout(4000);
  console.log('F confronti', (await chiamate(app, 'confronto')).length, await page.locator('.ric-risultato').allTextContents());
  await page.screenshot({ path: `${SHOTS}/confronto-rotto.png`, fullPage: true });
  // Cambiare tutto e poi guasto di un giro intero
  await copione(app, 'bonus', ['rotto']);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await page.waitForTimeout(1500); await fatto(page);
  console.log('F giro rotto', await compito(page, 'Bonus').textContent());
  await page.screenshot({ path: `${SHOTS}/giro-rotto.png`, fullPage: true });
});

test('G file non decifrabile per un momento', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, BONUS, VALUTA);
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const file = join(cartella, 'profilo-bonus.bin');
  console.log('G prima', existsSync(file), readFileSync(file).length);
  const { fileURLToPath } = await import('node:url');
  await app.evaluate(({ safeStorage }, f) => {
    process.mainModule.require(f)._dimentica();
    globalThis.__dec = safeStorage.decryptString;
    safeStorage.decryptString = () => { throw new Error('portachiavi chiuso'); };
  }, fileURLToPath(new URL('../../../src/main/services/profiloBonus.js', import.meta.url)));
  await copione(app, 'bonus', ['niente']);
  const r = await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.corri('bonus'));
  console.log('G giro', JSON.stringify(r));
  await app.evaluate(({ safeStorage }) => { safeStorage.decryptString = globalThis.__dec; });
  await app.evaluate((_e, f) => { process.mainModule.require(f)._dimentica(); }, fileURLToPath(new URL('../../../src/main/services/profiloBonus.js', import.meta.url)));
  await page.reload();
  await page.waitForTimeout(800);
  console.log('G dati dopo', await page.locator('.ric-dato').count(), 'bonus', await page.locator('.ric-risultato').count());
});

test('H cosa sa chi scrive un compito; correttore nella casella dei bonus; comune con la sigla', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(() => { const v = globalThis.SN_PROVIDERS.completeWithFallback; globalThis.__altre = []; globalThis.SN_PROVIDERS.completeWithFallback = async (x) => { globalThis.__altre.push(JSON.stringify(x.messages).slice(-500)); return v(x); }; });
  const page = await openTab(PAGINA);
  await copione(app, 'scrittura', [[s('compito', { titolo: 'Bonus per la famiglia', testo: 'Cerca i bonus per una famiglia con ISEE 12.300 e un figlio disabile.', cadenza: 'settimana' })]]);
  await page.locator('#detto').fill('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await page.locator('#detto').press('Enter');
  await expect(compito(page, 'Bonus per la famiglia')).toHaveCount(1);
  console.log('H sa del cerca bonus?', /cerca bonus|ricorrenti\.html/i.test(JSON.stringify((await chiamate(app, 'scrittura'))[0])));
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  await page.waitForTimeout(1500);
  const { readdirSync } = await import('node:fs');
  console.log('H in chiaro in', readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).filter((f) => { try { return /figlio disabile/.test(readFileSync(join(f.parentPath || f.path, f.name), 'latin1')); } catch (_) { return false; } }).map((f) => f.name));

  await compito(page, 'Bonus che ti spettano').click();
  await app.evaluate(() => { globalThis.__altre.length = 0; });
  await page.locator('#bonusDetto').click();
  await page.keyboard.type('Vivo a Torrino con mio filio dissabile e il mio stipendo xx basso. ', { delay: 20 });
  await page.waitForTimeout(5000);
  console.log('H altre chiamate', await app.evaluate(() => globalThis.__altre));
  await page.locator('#bonusDetto').fill('');
  const COM = 'https://www.comune.torino.it/mensa';
  await copione(app, 'avvio', [[s('profilo', { comune: 'Torino (TO)', famiglia: 'due bambini' })], 'Segnato.']);
  await page.locator('#bonusDetto').fill('vivo a Torino (TO), due bambini');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(2);
  await copione(app, 'bonus', [[s('leggi', { url: COM })], [s('bonus', { titolo: 'Mensa scolastica', cosa: 'Sconto.', ente: 'Comune di Torino', fonte: COM, requisiti: ['Residenza a Torino'] })]]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(compito(page, 'Bonus che ti')).toContainText('Prossima corsa', { timeout: 30000 }); await fatto(page);
  console.log('H bonus del comune', await page.locator('.ric-risultato').count(), (await chiamate(app, 'bonus')).at(-1).messages.filter((m) => m.role === 'tool').map((m) => String(m.content).slice(0, 200)));
  await page.screenshot({ path: `${SHOTS}/comune-sigla.png` });
});

test('I scadenza scritta male, home e clic sulla riga dei bonus, incognito', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [{ ...BONUS[0], scadenza: '31 gennaio 2027', scade_il: '31/01/2027' }], VALUTA);
  await app.evaluate(() => { globalThis.__ric.scarto = 200 * 86400e3; });
  await page.reload();
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  console.log('I dopo 200 giorni', await page.locator('.ric-risultato').textContent());
  await page.screenshot({ path: `${SHOTS}/scaduto.png` });
  await app.evaluate(() => { globalThis.__ric.scarto = 0; });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti a Torino.', cadenza: 'settimana' }));
  await compito(page, 'Concerti').click();
  await openTab('filo://newtab/');
  const casa = await home(app);
  const riga = casa.locator('.dash-riflessione');
  await riga.locator('.dash-pagine-testa').click();
  await casa.screenshot({ path: `${SHOTS}/casa-bonus.png` });
  await riga.locator('.dash-riflessione-voce a').click();
  await page.waitForTimeout(1200);
  console.log('I scelto dopo il clic dalla home', await page.locator('#scheda h2').textContent());
  console.log('I schede ricorrenti', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : []))));
});

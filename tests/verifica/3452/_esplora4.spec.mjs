import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { prepara, metti, copione, chiamate, compiti, fatto, compito, menuSu, PAGINA, INPS, s, scrive } from './_banco.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';

const OUT = 'tests/.shots/v3452';
mkdirSync(OUT, { recursive: true });
const dico = (...x) => console.log('>>', ...x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))));

test('M testo non inviato, correttore, notte a pezzi', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(() => {
    globalThis.__tutte = [];
    for (const k of ['completeWithFallback', 'streamCompleteWithFallback']) {
      const v = globalThis.SN_PROVIDERS[k];
      globalThis.SN_PROVIDERS[k] = (o) => { globalThis.__tutte.push({ k, zdr: o.attempts.map((a) => a.providerRouting), m: JSON.stringify(o.messages) }); return v(o); };
    }
  });
  const page = await openTab(`${PAGINA}#bonus`);
  await davanti(app, page);
  await page.locator('#bonusDetto').click();
  await page.keyboard.type('vivo a torino e facio il casiere, isee 12300', { delay: 15 });
  await page.waitForTimeout(4000);
  dico('chiamate mentre scrive', (await app.evaluate(() => globalThis.__tutte.filter((c) => /casiere/.test(c.m)))).length);
  await copione(app, 'bonus', ['niente']);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await page.waitForTimeout(1500); await fatto(page);
  dico('dopo Comincia: dati', await page.locator('.ric-dato').count(), 'casella', await page.locator('#bonusDetto').count(), 'chiamate avvio', (await chiamate(app, 'avvio')).length, 'ricerca col', (await chiamate(app, 'bonus')).map((c) => c.messages[1].content.match(/Dove vive.*/)[0]));
  await page.screenshot({ path: `${OUT}/m-non-inviato.png` });
  await page.getByRole('button', { name: 'Aggiungi i tuoi dati' }).click().catch((e) => dico('nessun Aggiungi'));
  dico('la casella dopo', await page.locator('#bonusDetto').inputValue().catch(() => '-'));
  await page.screenshot({ path: `${OUT}/m-riaperta.png` });
});

test('N la notte: errore, settimana, aggiornamento mentre si scrive', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(async () => { for (const t of ['Uno', 'Due']) await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: t, testo: 'x', cadenza: 'settimana' }); });
  const page = await openTab(PAGINA);
  await copione(app, 'giro', ['rotto', 'niente']);
  dico('notte', await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla()));
  await page.waitForTimeout(500);
  dico(await page.locator('#compiti').innerText());
  dico('ancora', await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla()));
  dico((await compiti(app)).map((c) => [c.titolo, c.corsa, c.tentativi, c.ultimo && c.ultimo.esito]));
  // scrivo una correzione mentre un altro compito gira
  await compito(page, 'Due').click();
  await page.locator('.ric-testo').click();
  await page.locator('#scheda textarea').fill('anche a Milano');
  await copione(app, 'giro', [{ dopo: 1500, poi: 'niente' }]);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.lancia(globalThis.SN_COMPITI_RICORRENTI.BONUS));
  await page.waitForTimeout(500);
  dico('correzione resta', await page.locator('#scheda textarea').inputValue());
  await compito(page, 'Uno').click(); await compito(page, 'Due').click(); await page.locator('.ric-testo').click();
  dico('dopo aver cambiato compito', await page.locator('#scheda textarea').inputValue());
  const casa = await home(app).catch(() => null);
  if (casa) dico('home', await casa.locator('.dash-riflessione').allInnerTexts());
});

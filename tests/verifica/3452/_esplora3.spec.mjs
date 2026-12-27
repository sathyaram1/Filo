import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { prepara, metti, copione, chiamate, compiti, fatto, compito, tema, menuSu, PAGINA, INPS, s, scrive } from './_banco.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';
import { confirmText, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const OUT = 'tests/.shots/v3452';
mkdirSync(OUT, { recursive: true });
const dico = (...x) => console.log('>>', ...x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))));
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : [])));

test('H chat dei bonus, comando, stretta', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca concerti a Torino.', cadenza: 'settimana' }));
  const casa = await home(app);
  const T = async (nome, args) => {
    await app.evaluate(() => { globalThis.__chatFinta_restore?.(); });
    await modelloFinto(app, [{ text: '', toolCalls: [{ id: `c${nome}`, name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', ...args }) }] }, { text: 'Ecco fatto.' }]);
    await chiedi(casa, `prova ${nome}`); await casa.waitForTimeout(2000);
    const btn = casa.locator('.dash-bubble-filo .dash-action-btn:not([disabled])');
    let conf = null;
    if (await btn.count()) { const b = btn.last(); const t = await b.innerText(); await b.click({ timeout: 3000 }); await casa.waitForTimeout(500); conf = [t, await confirmText(casa)]; if (await confirmState(casa)) await clickConfirm(casa, 'ok').catch((e) => dico(String(e).slice(0, 200))); await casa.waitForTimeout(1500); }
    const calls = await app.evaluate(() => globalThis.__chatFinta_calls);
    await casa.screenshot({ path: `${OUT}/h-${nome}.png` });
    dico(nome, '| conferma:', conf, '| esito:', calls.length > 1 ? calls.at(-1).filter((m) => m.role === 'tool').at(-1)?.content : '-', '|', (await compiti(app)).map((c) => [c.titolo, c.cadenza, c.stato, !!c.tolto]));
  };
  await T('lancia', { operazione: 'lancia', etichetta: 'concerti' });
  await T('lancia-bonus', { operazione: 'lancia', etichetta: 'bonus' });
  await T('elimina', { operazione: 'elimina', etichetta: 'concerti' });
  await T('elimina-bonus', { operazione: 'elimina', etichetta: 'bonus' });
  await T('rimetti-bonus', { operazione: 'rimetti', etichetta: 'bonus' });
  await casa.locator('#input').fill('/ricorrenti'); await casa.waitForTimeout(500);
  await casa.screenshot({ path: `${OUT}/h-comando.png` });
  await casa.locator('#input').press('Enter'); await casa.waitForTimeout(1500);
  dico('schede', await schede(app));
});

test('I pagina stretta, riflessione spenta, tasto della home, menu, titoli', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca concerti a Torino.', cadenza: 'settimana' }));
  await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); await globalThis.SN_STORAGE.updateSettings({ riflessione: { ...(s.riflessione || {}), acceso: false } }); });
  const casa = await home(app);
  await casa.locator('text=Ricorrenti').first().click(); await casa.waitForTimeout(1500);
  dico('schede dopo il tasto', await schede(app));
  const page = app.context().pages().find((p) => p.url().startsWith(PAGINA)) || await openTab(PAGINA);
  await davanti(app, page);
  await page.waitForTimeout(500);
  dico('spenta', await page.locator('#spenta').innerText(), 'stato', await compito(page, 'Concerti').innerText());
  await page.screenshot({ path: `${OUT}/i-spenta.png` });
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(640, 700); });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/i-stretta.png` });
  dico('trabocca', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
  await page.setViewportSize({ width: 380, height: 700 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/i-stretta2.png` });
  dico('trabocca', await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
});

test('L bonus scaduto, risposta senza requisiti, tetto del confronto', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  const B = 'https://www.agenziaentrate.gov.it/bonus-mobili';
  await metti(app, { cerca: [INPS, B], pagine: { [INPS]: ['Assegno', 'Spetta a chi ha figli.'], [B]: ['Bonus mobili', 'Per chi ristruttura casa.'] } });
  const page = await openTab(`${PAGINA}#bonus`);
  await copione(app, 'avvio', [[s('profilo', { isee: 'fra 10.000 e 15.000 €' })], 'Segnato.']);
  await page.locator('#bonusDetto').fill('isee 12300'); await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(1);
  await copione(app, 'bonus', [[s('leggi', { url: INPS }), s('leggi', { url: B })], [
    s('bonus', { titolo: 'Senza requisiti', cosa: 'x', ente: 'INPS', fonte: INPS, requisiti: [], isee_massimo: 40000 }),
    s('bonus', { titolo: 'Bonus mobili', cosa: 'x', ente: 'AdE', fonte: B, requisiti: ['Avere una ristrutturazione in corso'], scadenza: '31 dicembre 2026' })]]);
  await copione(app, 'confronto', [[s('valuta', { bonus: 0, requisiti: [] }), s('valuta', { bonus: 1, requisiti: [{ i: 0, esito: 'si', campo: 'isee' }] })]]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(2, { timeout: 30_000 }); await fatto(page);
  dico('risultati', await page.locator('.ric-risultato').allInnerTexts());
  await metti(app, { scarto: 200 * 86400e3 });
  await copione(app, 'bonus', ['niente']);
  await page.getByRole('button', { name: 'Lancia adesso' }).click(); await page.waitForTimeout(800); await fatto(page);
  dico('dopo 200 giorni', await page.locator('.ric-risultato').allInnerTexts(), (await compiti(app))[0].corsa);
});

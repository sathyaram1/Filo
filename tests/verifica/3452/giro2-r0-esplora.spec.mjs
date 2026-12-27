import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { prepara, copione, chiamate, compiti, fatto, compito, menuSu, tema, avviaBonus, s, SHOTS, PAGINA, INPS } from './aiuto.mjs';

const chat = (operazione, altro) => ({ text: '', toolCalls: [{ id: `c${Math.random()}`, name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione, ...altro }) }] });
const COMUNE = 'https://www.comune.torino.it/mensa';
const BONUS = [
  { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, scadenza: '28 febbraio' },
  { titolo: 'Mensa scolastica', cosa: 'Sconto mensa.', ente: 'Comune di Torino', fonte: COMUNE, requisiti: ['Essere residente a Torino'] },
  { titolo: 'Assegno di invalidità', cosa: 'x', ente: 'INPS', fonte: 'https://www.inps.it/invalidita', requisiti: ['Avere una invalidità'] },
];
const PROFILO = { comune: 'Torino', regione: 'Piemonte', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', disabilita: 'un figlio' };
const VALUTA = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }, { bonus: 1, requisiti: [{ i: 0, esito: 'si', campo: 'comune' }] }, { bonus: 2, requisiti: [{ i: 0, esito: 'no', campo: 'disabilita' }] }];

test('A foto per segnalazione', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, BONUS, VALUTA);
  await page.screenshot({ path: `${SHOTS}/bonus-tutti.png`, fullPage: true });
  await page.locator('.ric-esclusi summary').click();
  await page.screenshot({ path: `${SHOTS}/bonus-esclusi.png`, fullPage: true });
  await davanti(app, page);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(800);
  const { writeFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const f = await app.evaluate(async ({ BrowserWindow }, file) => {
    const F = process.mainModule.require(file);
    const t = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.view.webContents.getURL().includes('ricorrenti'));
    const r = await F.fotoPerSegnalazione(t.view.webContents);
    return r.ok ? r.img.toDataURL() : JSON.stringify(r);
  }, fileURLToPath(new URL('../../../src/main/services/fotoDellaPagina.js', import.meta.url)));
  writeFileSync(`${SHOTS}/foto-segnalazione.png`, Buffer.from(f.split(',')[1] || '', 'base64'));

  // La chat della home legge la scheda aperta?
  await openTab('filo://newtab/');
  const casa = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'a1', name: 'web', arguments: JSON.stringify({ azione: 'leggi', url: `${PAGINA}#bonus` }) }] },
    { text: '', toolCalls: [{ id: 'a2', name: 'scheda', arguments: JSON.stringify({ azione: 'leggi' }) }] },
    chat('elenca'),
    { text: 'Fatto tutto.' },
  ]);
  await chiedi(casa, 'cosa c’è nella scheda ricorrenti?');
  await expect(casa.locator('.dash-bubble', { hasText: 'Fatto tutto.' }).first()).toBeVisible({ timeout: 40_000 });
  const visto = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).slice(-8));
  console.log('CHAT', JSON.stringify(visto, null, 1).slice(0, 6000));
  console.log('PROFILO IN CHAT', /due bambini|15\.000|un figlio/.test(JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls))));
  await casa.screenshot({ path: `${SHOTS}/casa.png` });
});

test('B chat: modifiche a vuoto, bonus, doppioni', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti a Torino.', cadenza: 'settimana' }));
  const casa = await home(app);
  await modelloFinto(app, [
    chat('modifica', { etichetta: 'bonus', testo: 'Cerca solo quelli per i figli.' }),
    chat('modifica', { etichetta: 'inesistente', testo: 'x' }),
    chat('crea', { titolo: 'concerti', testo: 'x' }),
    chat('crea', { titolo: 'Y' }),
    chat('crea', { titolo: 'Z'.repeat(90), testo: 'x' }),
    { text: 'Ecco finito.' },
  ]);
  await chiedi(casa, 'cambia il cerca bonus: solo quelli per i figli');
  await casa.waitForTimeout(4000);
  await casa.screenshot({ path: `${SHOTS}/chat-bonus-modifica.png` });
  const btn = casa.locator('.dash-bubble-filo .dash-action-btn');
  console.log('BOTTONI', await btn.allTextContents());
  if (await btn.count()) { await btn.last().click(); await casa.waitForTimeout(500); try { console.log('CONFERMA', await confirmText(casa)); await clickConfirm(casa, 'ok'); } catch (e) { console.log(e.message); } }
  await casa.waitForTimeout(6000);
  await casa.screenshot({ path: `${SHOTS}/chat-bonus-modifica2.png` });
  const visto = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').map((m) => m.content));
  console.log('ESITI', JSON.stringify(visto, null, 1));
  console.log('COMPITI', JSON.stringify(await compiti(app)));
});

test('C strette, lunghe, HTML, scure', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_COMPITI_RICORRENTI_MAIN;
    await M.crea({ titolo: '<img src=x onerror=alert(1)> 🎸'.padEnd(80, 'W'), testo: `<b>ciao</b>\n${'parola '.repeat(500)}`, cadenza: 'giorno' });
    for (let i = 0; i < 25; i++) await M.crea({ titolo: `Compito numero ${i}`, testo: 'Cerca.', cadenza: 'mese' });
  });
  const page = await openTab(PAGINA);
  await compito(page, '<img').click();
  await page.screenshot({ path: `${SHOTS}/lungo.png` });
  await page.screenshot({ path: `${SHOTS}/lungo-full.png`, fullPage: true });
  await tema(page, 'dark');
  await page.goto(`${PAGINA}#bonus`); await page.reload();
  await page.setViewportSize?.({ width: 600, height: 700 }).catch(() => {});
  await page.screenshot({ path: `${SHOTS}/scuro-bonus-stretto.png` });
  // fuoco della tastiera sulle cadenze
  await compito(page, 'Compito numero 0').click();
  await page.locator('.ric-cadenze input').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  console.log('FUOCO dopo freccia', await page.evaluate(() => `${document.activeElement.tagName} ${document.activeElement.name || ''}`));
  await page.locator('#compiti [aria-selected=true]').focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  console.log('FUOCO lista', await page.evaluate(() => document.activeElement.textContent));
});

test('D due schede e cancella', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const uno = await openTab(`${PAGINA}#bonus`);
  await copione(app, 'avvio', [[s('profilo', PROFILO)], 'Segnato.']);
  await uno.locator('#bonusDetto').fill('ISEE 12.300 e due bambini');
  await uno.locator('#bonusDetto').press('Enter');
  await expect(uno.locator('.ric-dato')).toHaveCount(5);
  await app.evaluate((_e, u) => { void u; }, '');
  const due = await openTab(`${PAGINA}?x=1#bonus`);
  await expect(due.locator('.ric-dato')).toHaveCount(5);
  await due.getByRole('button', { name: 'Cancella i miei dati' }).click();
  await clickConfirm(due, 'ok');
  await expect(due.locator('.ric-dato')).toHaveCount(0);
  await expect(uno.locator('.ric-dato')).toHaveCount(0);
  console.log('CONVERSAZIONE NELLA PRIMA', await uno.locator('.ric-chat [data-di]').allTextContents());
});

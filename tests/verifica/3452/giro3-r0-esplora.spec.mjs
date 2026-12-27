// Esplorazione del giro 3 (esce prima della registrazione).
import { test, expect } from '../../fixtures/electron.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { prepara, copione, chiamate, compiti, fatto, avviaBonus, compito, menuSu, tema, s, PAGINA, INPS, SHOTS } from './aiuto.mjs';

const PROFILO = { comune: 'Torino', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', disabilita: 'un figlio con sordità' };
const UNICO = { titolo: 'Assegno unico', cosa: 'Un assegno.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: '57 €', scadenza: '28 febbraio' };
const SI = [{ bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }];

async function altre(app) {
  await app.evaluate(() => {
    globalThis.__altre = [];
    const f = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => { globalThis.__altre.push(JSON.stringify({ m: x.messages, zdr: x.attempts.map((a) => a.providerRouting?.zdr) })); return f(x); };
  });
}
const quali = async (app, re) => { const l = await app.evaluate(() => globalThis.__altre); for (const d of l) { const i = d.search(re); console.log('  chiamata', d.length, d.slice(-60), i >= 0 ? `DATO: ${d.slice(Math.max(0, i - 200), i + 80)}` : 'senza dati'); } };

test('e1 tasto destro sui dati e sulla casella dei bonus', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO], SI);
  await altre(app);
  await davanti(app, page);
  await page.locator('.ric-dato').nth(3).evaluate((n) => { const r = document.createRange(); r.selectNodeContents(n); const g = getSelection(); g.removeAllRanges(); g.addRange(r); });
  await page.locator('.ric-dato').nth(3).click({ button: 'right' });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${SHOTS}/e1-menu-dato.png` });
  await quali(app, /sordit|due bambini/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.getByRole('button', { name: 'Cambia i dati' }).click();
  await page.locator('#bonusDetto').fill('mio fglio ha una sordità grave e facio il cassiere');
  await page.waitForTimeout(3000);
  await page.locator('#bonusDetto').click({ button: 'right', position: { x: 60, y: 14 } });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${SHOTS}/e1-menu-casella.png` });
  console.log('--- casella');
  await quali(app, /cassiere|facio/);
});

test('e4 un giro a cui una pagina fa leggere pagine di Filo, file e rete di casa', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const url = testServer.html('<html><body><p>SEGRETO-DI-CASA</p></body></html>');
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' }));
  const page = await openTab(PAGINA);
  await copione(app, 'giro', [[s('leggi', { url: `${PAGINA}#bonus` }), s('leggi', { url: 'file:///etc/passwd' }), s('leggi', { url }), s('leggi', { url: 'http://192.168.1.1/' }), s('leggi', {}), s('cerca', {})]]);
  await compito(page, 'Concerti').click();
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await fatto(page);
  await expect(compito(page, 'Concerti')).toContainText('niente di nuovo', { timeout: 30_000 });
  console.log((await chiamate(app, 'giro')).at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content.slice(0, 400)));
});

test('e5 togli due risultati, rimetti; gemelli; elimina con riga della home', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const url = testServer.html(`<html><body><main><h1>Concerti</h1><p>${'Il 3 marzo suona A. '.repeat(20)}</p></main></body></html>`, { pubblico: true });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  const nov = (titolo) => s('novita', { titolo, testo: 'Al palazzetto.', perche: 'Hai chiesto i concerti.', fonte: url });
  await copione(app, 'giro', [[s('leggi', { url })], [nov('A suona'), nov('B suona'), nov('C suona')]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(3, { timeout: 30_000 });
  await fatto(page);
  await menuSu(app, page, page.locator('.ric-risultato', { hasText: 'A suona' }), 'Togli');
  await expect(page.locator('.ric-risultato')).toHaveCount(2);
  await menuSu(app, page, page.locator('.ric-risultato', { hasText: 'B suona' }), 'Togli');
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  await page.waitForTimeout(500);
  console.log('RIMETTI', await page.getByRole('button', { name: /Rimetti/ }).allInnerTexts());
  await page.reload();
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  console.log('RIMETTI dopo ricarica', await page.getByRole('button', { name: /Rimetti/ }).allInnerTexts());
  await openTab('filo://newtab/');
  const casa = await home(app);
  console.log('HOME', await casa.locator('.dash-riflessione').innerText().catch(() => 'niente riga'));
  await menuSu(app, page, compito(page, 'Concerti'), 'Elimina');
  await expect(compito(page, 'Concerti')).toHaveCount(0);
  await casa.waitForTimeout(800);
  console.log('HOME dopo elimina', await casa.locator('.dash-riflessione').innerText().catch(() => 'niente riga'));
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Altro.', cadenza: 'giorno' }));
  await page.locator('#eliminati').evaluate((n) => { n.open = true; });
  await page.locator('#eliminati').getByRole('button', { name: 'Rimetti' }).click();
  await page.waitForTimeout(500);
  console.log('GEMELLI', (await compiti(app)).filter((c) => !c.tolto).map((c) => [c.titolo, c.testo]));
});

test('e6 bonus: elimina dalla chat, crediti finiti, un file dei dati in memoria', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO], SI);
  // Aggiornato con un requisito nuovo: il giudizio non resta.
  await copione(app, 'bonus', [[s('leggi', { url: INPS })], [s('bonus', { ...UNICO, requisiti: ['Avere figli minorenni', 'Residenza da 5 anni'], aggiorna: 1, cambiato: 'Un requisito in più.' })]]);
  await copione(app, 'confronto', [[s('valuta', { bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }, { i: 1, esito: 'non_so' }] })]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(page.locator('.ric-forse')).toContainText('Residenza da 5 anni', { timeout: 30_000 });
  await fatto(page);
  await page.screenshot({ path: `${SHOTS}/e6-aggiornato.png`, fullPage: true });
  console.log(await page.locator('.ric-risultati').innerText());
  await openTab('filo://newtab/');
  const casa = await home(app);
  await casa.waitForTimeout(1000);
  console.log('HOME', await casa.locator('.dash-riflessione').innerText().catch(() => 'niente'));
  await casa.locator('.dash-riflessione .dash-pagine-testa').click();
  await casa.screenshot({ path: `${SHOTS}/e6-home.png` });
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'elenca' }) }] },
    { text: '', toolCalls: [{ id: 'c2', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'elimina', etichetta: 'cerca bonus' }) }] },
    { text: '', toolCalls: [{ id: 'c3', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'elimina', etichetta: 'bonus' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(casa, 'elimina il cerca bonus');
  await casa.waitForTimeout(4000);
  console.log('TOOL', await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').map((m) => m.content.slice(0, 900))));
  await casa.screenshot({ path: `${SHOTS}/e6-chat.png` });
  const b = casa.locator('.dash-bubble-filo .dash-action-btn').last();
  if (await b.count()) { await b.click(); await casa.waitForTimeout(800); console.log('CONFERMA', await confirmText(casa).catch(() => '')); await clickConfirm(casa, 'ok').catch(() => {}); await casa.waitForTimeout(1500); }
  console.log('PAGINA', (await page.locator('main').innerText()).slice(0, 600));
  console.log('HOME dopo', await casa.locator('.dash-riflessione').innerText().catch(() => 'niente'));
});

test('e7 giro che fallisce e pagina stretta coi bonus', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await avviaBonus(app, page, PROFILO, [UNICO], SI);
  await copione(app, 'bonus', ['rotto']);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(compito(page, 'Bonus')).toContainText('non è riuscito', { timeout: 20_000 });
  console.log(await compito(page, 'Bonus').innerText());
  await page.setViewportSize({ width: 620, height: 900 });
  await page.screenshot({ path: `${SHOTS}/e7-stretta.png`, fullPage: true });
  await tema(page, 'dark');
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.screenshot({ path: `${SHOTS}/e7-scuro.png`, fullPage: true });
});

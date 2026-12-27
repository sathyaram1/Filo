import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { prepara, metti, copione, chiamate, compiti, fatto, compito, tema, menuSu, PAGINA, INPS, s, scrive } from './_banco.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';

const OUT = 'tests/.shots/v3452';
mkdirSync(OUT, { recursive: true });
const dico = (...x) => console.log('>>', ...x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))));
const scheda = (p) => p.locator('#scheda').innerText();
const lista = (p) => p.locator('#compiti').innerText();

test('A pagina: stress della creazione', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  const page = await openTab(PAGINA);
  await expect(compito(page, 'Bonus')).toBeVisible();
  await page.screenshot({ path: `${OUT}/a0.png` });
  dico('lista', await lista(page)); dico('scheda', await scheda(page));
  const d = page.locator('#detto');
  await d.press('Enter'); await d.fill('    '); await d.press('Enter');
  await page.waitForTimeout(400);
  dico('vuoto: chiamate', (await chiamate(app, 'scrittura')).length, 'errore', await page.locator('#errore').textContent(), await page.locator('#errore').isVisible());
  // doppio invio in fretta
  await copione(app, 'scrittura', [{ dopo: 800, poi: scrive('<b>Uno</b><img src=x onerror=alert(1)>', 'Testo <script>x</script> &amp; 🙂') }, scrive('Due', 'secondo')]);
  await d.fill('controlla una cosa'); await d.press('Enter'); await d.press('Enter');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/a1-attesa.png` });
  await page.waitForTimeout(2000);
  dico('doppio invio', (await compiti(app)).map((c) => c.titolo));
  await page.screenshot({ path: `${OUT}/a2-html.png` });
  // lunghissimo
  await d.fill('controlla '.repeat(3000)); await d.press('Enter');
  await page.waitForTimeout(800);
  dico('lunghissimo', await page.locator('#errore').textContent(), await page.locator('#errore').isVisible(), (await compiti(app)).length, 'valore rimasto', (await d.inputValue()).length);
  await page.screenshot({ path: `${OUT}/a3-lungo.png` });
  // il modello risponde solo a parole (chiede chiarimento)
  await copione(app, 'scrittura', ['Quale strada intendi?']);
  await d.fill('controlla la strada'); await d.press('Enter');
  await page.waitForTimeout(800);
  dico('a parole', await page.locator('#errore').textContent(), await d.inputValue());
  // modello con testo lunghissimo e titolo lunghissimo
  await copione(app, 'scrittura', [scrive('T'.repeat(300), 'parola '.repeat(600), 'anno')]);
  await d.fill('controlla tutto ogni anno'); await d.press('Enter');
  await page.waitForTimeout(800);
  dico('lunghi', await page.locator('#errore').textContent(), (await compiti(app)).map((c) => [c.titolo.length, (c.testo || '').length, c.cadenza]));
  await page.screenshot({ path: `${OUT}/a4-lunghi.png` });
  // tanti
  await app.evaluate(async () => { for (let i = 0; i < 45; i += 1) await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: `Compito ${i}`, testo: 'Guarda.', cadenza: 'giorno' }); });
  await page.waitForTimeout(800);
  dico('tanti', (await compiti(app)).length, await page.locator('.ric-compito').count());
  await page.screenshot({ path: `${OUT}/a5-tanti.png` });
  await page.locator('.ric-compito').last().scrollIntoViewIfNeeded();
  await page.locator('.ric-compito').last().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/a6-tanti-fondo.png` });
  dico('ultimo giro', await page.evaluate(() => chrome.runtime.sendMessage({ type: Object.values(self.SN_MSG.MSG).find((x) => /RICORR/i.test(x)) })).catch((e) => String(e)));
  dico('msg', await page.evaluate(() => Object.entries(self.SN_MSG.MSG).filter(([k]) => /RICORR|COMPIT/i.test(k))));
});

test('B giro: fonti finte, tetto, errore, chiusura', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  await prepara(app);
  const u = testServer.html('<html><head><title>Notizia</title></head><body><article><h1>Notizia</h1><p>' + 'Notizia vera del giorno. '.repeat(20) + '</p></article></body></html>', { pubblico: true });
  await metti(app, { cerca: [u] });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Prova', testo: 'Cerca notizie.', cadenza: 'giorno' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Prova').click();
  const giro = async (nome, copioni) => {
    await copione(app, 'giro', copioni);
    await page.getByRole('button', { name: 'Lancia adesso' }).click();
    await page.waitForTimeout(700); await fatto(page); await page.waitForTimeout(300);
    const c = (await compiti(app)).find((x) => x.titolo === 'Prova');
    dico(nome, c.ultimo, 'ris', c.risultati.length, '|', (await compito(page, 'Prova').innerText()).replace(/\n/g, ' '));
    await page.screenshot({ path: `${OUT}/b-${nome}.png` });
    await app.evaluate(() => { globalThis.__ric.copioni.giro = []; });
  };
  await giro('nonletta', [[s('novita', { titolo: 'Inventata', testo: '', perche: 'x', fonte: 'https://inventata.it/x' })], [s('novita', { titolo: 'JS', fonte: 'javascript:alert(1)', perche: 'x' })]]);
  dico('risposta al modello', (await chiamate(app, 'giro')).at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content));
  dico('strumenti del giro', (await chiamate(app, 'giro')).at(-1).tools);
  dico('messaggio', (await chiamate(app, 'giro')).at(-1).messages.slice(0, 2));
  await giro('rete', ['rotto']);
  await giro('valida', [[s('leggi', { url: u })], [s('novita', { titolo: 'Vera', testo: 'Testo '.repeat(300), perche: 'x', fonte: u, data: 'ieri' }), s('novita', { titolo: 'Vera due <i>x</i>', testo: 'altro', perche: 'y', fonte: u, data: 'ieri' })]]);
  await metti(app, { costo: 0.2 });
  await giro('tetto', Array.from({ length: 40 }, () => [s('cerca', { query: 'a' })]));
  dico('chiamate col tetto', (await chiamate(app, 'giro')).length);
  await metti(app, { costo: 0.0001 });
  await giro('infinito', Array.from({ length: 200 }, () => [s('cerca', { query: 'a' })]));
  dico('chiamate infinito', (await chiamate(app, 'giro')).length);
  dico(await page.locator('.ric-risultato').first().innerText());
});

test('C chat: strumenti, elenco, sospendi, elimina, comando', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca concerti.', cadenza: 'settimana' }));
  const casa = await home(app);
  await casa.screenshot({ path: `${OUT}/c0-home.png` });
  const id = (await compiti(app)).find((c) => c.tipo === 'utente').id;
  const T = async (nome, args, fine = 'Ecco fatto.') => {
    await app.evaluate(() => { globalThis.__chatFinta_restore?.(); });
    await modelloFinto(app, [{ text: '', toolCalls: [{ id: `c${nome}`, name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', ...args }) }] }, { text: fine }]);
    await chiedi(casa, `prova ${nome}`);
    await casa.waitForTimeout(2500);
    const btn = casa.locator('.dash-bubble-filo .dash-action-btn').last();
    const chiede = (await btn.count()) ? await btn.innerText() : '';
    await casa.screenshot({ path: `${OUT}/c-${nome}.png` });
    const calls = await app.evaluate(() => globalThis.__chatFinta_calls);
    const esito = calls.length > 1 ? calls.at(-1).filter((m) => m.role === 'tool').at(-1)?.content : '(nessun secondo giro)';
    dico(nome, 'chiede:', chiede, '| esito:', esito, '|', (await compiti(app)).map((c) => [c.titolo, c.cadenza, c.stato, !!c.tolto, c.testo]));
  };
  await T('elenco', { operazione: 'elenco' });
  await T('elenca', { operazione: 'elenca' });
  await T('sospendi', { operazione: 'sospendi', compito: 'concerti' });
  await T('riprendi', { operazione: 'riprendi', compito: 'Concerti a Torino' });
  await T('modifica', { operazione: 'modifica', compito: 'Concerti a Torino', testo: 'Anche a Milano', cadenza: 'giorno' });
  await T('nonc', { operazione: 'sospendi', compito: 'meteo' });
  await T('lancia', { operazione: 'lancia', compito: 'Concerti a Torino' });
  await T('elimina', { operazione: 'elimina', compito: 'Concerti a Torino' });
  await T('crea-senza-testo', { operazione: 'crea', titolo: 'Vuoto' });
  dico('id', id);
  const tool = await app.evaluate(() => JSON.stringify((globalThis.SN_ACTION_TOOLS && Object.keys(globalThis.SN_ACTION_TOOLS)) || null));
  dico(tool);
  await casa.locator('#input').fill('/ricorr');
  await casa.waitForTimeout(500);
  await casa.screenshot({ path: `${OUT}/c-comando.png` });
  await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(1500);
  dico('schede', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : []))));
});

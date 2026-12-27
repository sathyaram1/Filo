import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepara, metti, copione, chiamate, compiti, fatto, compito, tema, menuSu, PAGINA, INPS, s, scrive } from './_banco.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';
import { confirmText, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const OUT = 'tests/.shots/v3452';
mkdirSync(OUT, { recursive: true });
const dico = (...x) => console.log('>>', ...x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y))));
const profiloDetto = [[s('profilo', { comune: 'Torino', regione: 'Piemonte', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', lavoro: 'cassiere' })], 'Segnato. C’è altro?'];

async function bonusFatto(app, page) {
  await metti(app, { cerca: [INPS], pagine: { [INPS]: ['Assegno unico', 'Spetta a chi ha figli minorenni.'] } });
  await copione(app, 'avvio', profiloDetto);
  await page.locator('#bonusDetto').fill('vivo a Torino, ISEE 12.300, due bambini piccoli, faccio il cassiere');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(5);
  await copione(app, 'bonus', [[s('cerca', { query: 'bonus figli Torino' })], [s('leggi', { url: INPS })], [
    s('bonus', { titolo: 'Assegno unico', cosa: 'Un assegno ogni mese.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: 'da 57 a 199 €', scadenza: '28 febbraio', serve: 'SPID' })]]);
  await copione(app, 'confronto', [[s('valuta', { bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] })]]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(1, { timeout: 30_000 });
  await fatto(page);
}
const foto = (app, nome) => app.evaluate(async ({ BrowserWindow }, file) => {
  const F = process.mainModule.require(file);
  const t = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.view.webContents.getURL().includes('ricorrenti'));
  const r = await F.fotoPerSegnalazione(t.view.webContents);
  return r.ok ? r.img.toDataURL() : `no:${JSON.stringify(r)}`;
}, fileURLToPath(new URL('../../../src/main/services/fotoDellaPagina.js', import.meta.url))).then((u) => { if (u.startsWith('data:')) writeFileSync(`${OUT}/${nome}.png`, Buffer.from(u.split(',')[1], 'base64')); else dico(nome, u); });

test('D elimina senza conferma, aggiornamento di un bonus, dischi, foto, home', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await copione(app, 'avvio', profiloDetto);
  await page.locator('#bonusDetto').fill('vivo a Torino, ISEE 12.300, due bambini piccoli, faccio il cassiere');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(5);
  await page.locator('#bonusDetto').fill('e ho una invalidita');
  await davanti(app, page);
  await foto(app, 'd-foto-chat');
  // testo a metà mentre arriva un aggiornamento
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Altro', testo: 'x', cadenza: 'giorno' }));
  await page.waitForTimeout(500);
  dico('testo a metà resta:', await page.locator('#bonusDetto').inputValue());
  await menuSu(app, page, compito(page, 'Bonus'), 'Elimina');
  await page.waitForTimeout(700);
  dico('conferma per elimina da spento con dati:', await confirmState(page), 'profilo dopo:', await page.locator('.ric-dato').count());
  await page.screenshot({ path: `${OUT}/d-elimina-spento.png` });
  if (await confirmState(page)) await clickConfirm(page, 'cancel');
  const r = page.locator('#eliminati').getByRole('button', { name: 'Rimetti' });
  if (await r.count()) { await r.click(); await page.waitForTimeout(500); }
  await compito(page, 'Bonus').click();
  dico('dopo rimetti dati:', await page.locator('.ric-dato').count(), 'turni in chat', await page.locator('.ric-chat [data-di]').allInnerTexts());
  await page.screenshot({ path: `${OUT}/d-rimesso.png` });
});

test('E bonus: aggiornamento, cambio dati, disco, home, foto', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await bonusFatto(app, page);
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  await page.waitForTimeout(1500);
  const cerca = (re) => readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => { try { const t = readFileSync(join(f.parentPath || f.path, f.name), 'latin1'); const m = t.match(re); return m ? `${f.name}: ${t.slice(Math.max(0, m.index - 80), m.index + 120).replace(/[^\x20-\x7e]+/g, '.')}` : ''; } catch (_) { return ''; } }).filter(Boolean);
  dico('sul disco Torino/Piemonte:', cerca(/Torino|Piemonte/));
  dico('sul disco Assegno unico:', cerca(/Assegno unico/i));
  dico('sul disco inps:', cerca(/inps\.it/i));
  await davanti(app, page);
  await foto(app, 'e-foto-risultati');
  // tolgo la famiglia: «ti spetta» deve cadere
  await page.getByRole('button', { name: 'Togli famiglia' }).click();
  await page.waitForTimeout(400);
  dico('senza famiglia:', await page.locator('.ric-risultato').allInnerTexts());
  await page.screenshot({ path: `${OUT}/e-tolto.png` });
  await page.getByRole('button', { name: 'Rimetti famiglia' }).click();
  await page.waitForTimeout(400);
  dico('rimessa famiglia:', await page.locator('.ric-risultato').allInnerTexts());
  // la settimana dopo la scadenza è prorogata
  await copione(app, 'bonus', [[s('leggi', { url: INPS })], [
    s('bonus', { titolo: 'Assegno unico', cosa: 'Un assegno ogni mese.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: 'da 57 a 199 €', scadenza: '30 giugno', serve: 'SPID', cambiato: 'domanda prorogata al 30 giugno' })]]);
  await copione(app, 'confronto', [[s('valuta', { bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }), s('valuta', { bonus: 1, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] })]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await page.waitForTimeout(900); await fatto(page);
  dico('dopo la proroga:', await page.locator('.ric-risultato').allInnerTexts());
  await page.screenshot({ path: `${OUT}/e-proroga.png`, fullPage: true });
  await tema(page, 'dark'); await page.screenshot({ path: `${OUT}/e-proroga-scuro.png`, fullPage: true }); await tema(page, 'light');
  // menu di un risultato
  await davanti(app, page);
  await page.locator('.ric-risultato').first().click({ button: 'right', position: { x: 300, y: 60 } });
  await page.waitForTimeout(500); dico('menu risultato', await menuDi(page).scritte());
  await page.keyboard.press('Escape');
  await page.locator('.ric-dato').first().click({ button: 'right' }); await page.waitForTimeout(500);
  dico('menu su un dato', await menuDi(page).scritte().catch((e) => String(e).slice(0, 80)));
  await page.keyboard.press('Escape');
  // home
  await openTab('filo://newtab/');
  const casa = await home(app);
  const riga = casa.locator('.dash-riflessione');
  dico('home', await riga.allInnerTexts());
  await riga.locator('.dash-pagine-testa').click(); await casa.waitForTimeout(300);
  await casa.screenshot({ path: `${OUT}/e-home.png` });
  await riga.locator('.dash-riflessione-voce').first().click({ button: 'right' }); await casa.waitForTimeout(500);
  dico('menu voce', await menuDi(casa).scritte());
  await casa.keyboard.press('Escape');
  await riga.locator('.dash-pagine-testa').click({ button: 'right' }); await casa.waitForTimeout(500);
  dico('menu riga', await menuDi(casa).scritte());
  await menuDi(casa).scegli('Non farlo più'); await casa.waitForTimeout(700);
  dico('dopo non farlo più', (await compiti(app)).map((c) => [c.titolo, c.stato]));
  await casa.screenshot({ path: `${OUT}/e-home-spento.png` });
  // La chat della home che legge la pagina aperta
  await app.evaluate(() => { globalThis.__chatFinta_restore?.(); });
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'l1', name: 'web', arguments: JSON.stringify({ azione: 'leggi', url: `${PAGINA}#bonus` }) }, { id: 'l2', name: 'computer', arguments: JSON.stringify({ azione: 'guarda' }) }, { id: 'l3', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'elenca' }) }] }, { text: 'Ecco.' }]);
  await chiedi(casa, 'che bonus mi spettano?'); await casa.waitForTimeout(4000);
  const visto = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.map((m) => m.slice(-5))));
  dico('chat: vede', /bambini|cassiere|10\.000/.test(await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls))), visto.slice(-2500));
  await casa.screenshot({ path: `${OUT}/e-chat.png` });
});

test('F strette, scure, tastiera, molti risultati dalla stessa pagina, chat vera', async ({ app, openTab, testServer }) => {
  test.setTimeout(240_000);
  await prepara(app);
  const u = testServer.html('<html><head><title>Concerti</title></head><body><article><h1>Concerti</h1><p>' + 'Il 3 marzo suona A. Il 4 marzo suona B. Il 5 marzo suona C. '.repeat(10) + '</p></article></body></html>', { pubblico: true });
  await metti(app, { cerca: [u] });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca concerti a Torino.', cadenza: 'settimana' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  const nov = (t) => s('novita', { titolo: t, testo: 'Al palazzetto.', perche: 'Hai chiesto i concerti.', fonte: u });
  await copione(app, 'giro', [[s('leggi', { url: u })], [nov('Suona A il 3 marzo'), nov('Suona B il 4 marzo'), nov('Suona C il 5 marzo')]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click(); await page.waitForTimeout(800); await fatto(page);
  dico('tre concerti sulla stessa pagina:', await page.locator('.ric-risultato').allInnerTexts(), 'nuovi', (await compiti(app))[0].ultimo);
  dico('risposte', (await chiamate(app, 'giro')).at(-1).messages.filter((m) => m.role === 'tool').slice(-3).map((m) => m.content));
  await page.screenshot({ path: `${OUT}/f-tre.png` });
  // tastiera sulle cadenze
  await page.locator('.ric-cadenze input').first().focus();
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(600);
  dico('fuoco dopo la freccia', await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(600);
  dico('cadenza', (await compiti(app)).find((c) => c.tipo === 'utente').cadenza);
  // chat con etichetta
  const casa = await (async () => { await openTab('filo://newtab/'); return home(app); })();
  const T = async (nome, args) => {
    await app.evaluate(() => { globalThis.__chatFinta_restore?.(); });
    await modelloFinto(app, [{ text: '', toolCalls: [{ id: `c${nome}`, name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', ...args }) }] }, { text: 'Ecco fatto.' }]);
    await chiedi(casa, `prova ${nome}`); await casa.waitForTimeout(2000);
    const btn = casa.locator('.dash-bubble-filo .dash-action-btn').last();
    const n = await btn.count();
    let conf = null;
    if (n) { const t = await btn.innerText(); await btn.click(); await casa.waitForTimeout(500); conf = [t, await confirmText(casa)]; if (await confirmState(casa)) await clickConfirm(casa, 'ok'); await casa.waitForTimeout(1500); }
    const calls = await app.evaluate(() => globalThis.__chatFinta_calls);
    const esito = calls.length > 1 ? calls.at(-1).filter((m) => m.role === 'tool').at(-1)?.content : '(nessun secondo giro)';
    await casa.screenshot({ path: `${OUT}/f-chat-${nome}.png` });
    dico(nome, '| conferma:', conf, '| esito:', esito, '|', (await compiti(app)).map((c) => [c.titolo, c.cadenza, c.stato, !!c.tolto, c.testo.slice(0, 40)]));
  };
  await T('sospendi', { operazione: 'sospendi', etichetta: 'concerti' });
  await T('riprendi', { operazione: 'riprendi', etichetta: 'concerti' });
  await T('modifica', { operazione: 'modifica', etichetta: 'concerti', testo: 'Cerca concerti a Torino e Milano.', cadenza: 'giorno' });
  await T('modifica-ignoto', { operazione: 'modifica', etichetta: 'meteo', testo: 'x' });
  await T('crea-doppio', { operazione: 'crea', titolo: 'Concerti a Torino', testo: 'Cerca concerti.', cadenza: 'settimana' });
  await T('crea-senza', { operazione: 'crea', titolo: 'Meteo' });
  await T('crea-lungo', { operazione: 'crea', titolo: 'Meteo '.repeat(20), testo: 'x', cadenza: 'settimana' });
  await T('lancia-bonus', { operazione: 'lancia', etichetta: 'bonus' });
  await T('elimina', { operazione: 'elimina', etichetta: 'concerti' });
  await T('elimina-bonus', { operazione: 'elimina', etichetta: 'bonus' });
  // comando della home, scritto intero
  await casa.locator('#input').fill('/ricorrenti'); await casa.waitForTimeout(400);
  await casa.screenshot({ path: `${OUT}/f-comando.png` });
  await casa.locator('#input').press('Enter'); await casa.waitForTimeout(1200);
  dico('schede', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : []))));
  // finestra stretta
  await davanti(app, page);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(620, 700); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/f-stretta.png` });
});

test('G senza portachiavi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await app.evaluate(({ safeStorage }) => { safeStorage.isEncryptionAvailable = () => false; safeStorage.getSelectedStorageBackend = () => 'basic_text'; });
  const page = await openTab(`${PAGINA}#bonus`);
  await copione(app, 'avvio', profiloDetto);
  await page.locator('#bonusDetto').fill('vivo a Torino'); await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(5);
  await page.screenshot({ path: `${OUT}/g-senza-chiave.png`, fullPage: true });
  await copione(app, 'avvio', ['rotto']);
  await page.locator('#bonusDetto').fill('ho la 104'); await page.locator('#bonusDetto').press('Enter');
  await page.waitForTimeout(600);
  dico('errore avvio', await page.locator('.ric-errore').allInnerTexts(), await page.locator('#bonusDetto').inputValue());
  await page.getByRole('button', { name: 'Cancella i miei dati' }).click(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/g-cancella.png` });
});

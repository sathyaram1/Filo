// Giro 1 di #3452: i rilievi visti dall'app, rossi finché restano. Il numero nel titolo è il posto nella critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, metti, copione, compiti, fatto, compito, menuSu, PAGINA, INPS, s } from './_banco.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmState } from '../../helpers/confirm.mjs';

const DATI = { comune: 'Torino', regione: 'Piemonte', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', lavoro: 'cassiere' };
async function dai(app, page) {
  await copione(app, 'avvio', [[s('profilo', DATI)], 'Segnato.']);
  await page.locator('#bonusDetto').fill('vivo a Torino, due bambini, cassiere, ISEE 12.300');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(5);
}
const assegno = (altro) => s('bonus', { titolo: 'Assegno unico', cosa: 'Un assegno ogni mese.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, ...altro });
const si = (n) => s('valuta', { bonus: n, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] });
async function primoGiro(app, page, altro) {
  await metti(app, { cerca: [INPS], pagine: { [INPS]: ['Assegno unico', 'Spetta a chi ha figli minorenni.'] } });
  await copione(app, 'bonus', [[s('leggi', { url: INPS })], [assegno(altro)]]);
  await copione(app, 'confronto', [[si(0)]]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-spetta')).toHaveCount(1, { timeout: 30_000 });
  await fatto(page);
}
async function rilancia(page) {
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await page.waitForTimeout(800);
  await fatto(page);
}

test('r1 il testo scritto nella casella dei bonus non si perde premendo «Comincia a cercare»', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await copione(app, 'avvio', [[s('profilo', DATI)], 'Segnato.']);
  await page.locator('#bonusDetto').fill('vivo a Torino, due bambini, cassiere, ISEE 12.300');
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  // O i dati si segnano prima di cercare, o la frase resta nella casella.
  await expect.poll(async () => (await page.locator('.ric-dato').count()) > 0
    || (await page.locator('#bonusDetto').inputValue({ timeout: 300 }).catch(() => '')).includes('Torino'), { timeout: 8000 }).toBe(true);
});

test('r3 una proroga aggiorna il bonus: non restano due schede «Ti spetta» uguali con due scadenze', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await dai(app, page);
  await primoGiro(app, page, { scadenza: '28 febbraio' });
  await copione(app, 'bonus', [[s('leggi', { url: INPS })], [assegno({ scadenza: '30 giugno', cambiato: 'domanda prorogata al 30 giugno' })]]);
  await copione(app, 'confronto', [[si(0)]]);
  await rilancia(page);
  await expect(page.locator('.ric-risultati')).toContainText('30 giugno');
  await expect(page.locator('.ric-risultati')).toContainText('prorogata');
  await expect(page.locator('.ric-risultato', { hasText: 'Scadenza: 28 febbraio' })).toHaveCount(0);
});

test('r2 un bonus scaduto da mesi non si legge più come «Ti spetta»', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await dai(app, page);
  await primoGiro(app, page, { scadenza: '31 dicembre 2026' });
  await metti(app, { scarto: 200 * 86400e3 });
  await rilancia(page);
  await expect(page.locator('.ric-spetta')).toHaveCount(0);
});

test('r4 tre novità lette nella stessa pagina arrivano tutte e tre', async ({ app, openTab, testServer }) => {
  await prepara(app);
  const u = testServer.html(`<html><head><title>Concerti</title></head><body><article><h1>Concerti a Torino</h1><p>${'Il 3 marzo suona A. Il 4 marzo suona B. Il 5 marzo suona C. '.repeat(10)}</p></article></body></html>`, { pubblico: true });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca i concerti annunciati a Torino.', cadenza: 'settimana' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  const nov = (t) => s('novita', { titolo: t, testo: 'Al palazzetto.', perche: 'Hai chiesto i concerti.', fonte: u });
  await copione(app, 'giro', [[s('leggi', { url: u })], [nov('A suona il 3 marzo'), nov('B suona il 4 marzo'), nov('C suona il 5 marzo')]]);
  await rilancia(page);
  await expect(page.locator('.ric-risultato')).toHaveCount(3);
});

test('r6 togliere un dato e rimetterlo riporta il giudizio di prima', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await dai(app, page);
  await primoGiro(app, page);
  await copione(app, 'confronto', [[si(0)], [si(0)]]);
  await page.getByRole('button', { name: 'Togli lavoro' }).click();
  await page.getByRole('button', { name: 'Rimetti lavoro' }).click();
  await expect(page.locator('.ric-dato')).toHaveCount(5);
  await expect(page.locator('.ric-spetta')).toHaveCount(1, { timeout: 8000 });
});

test('r7 «Elimina» sul cerca bonus non ancora avviato chiede prima di cancellare i dati già dati', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  await dai(app, page);
  await menuSu(app, page, compito(page, 'Bonus'), 'Elimina');
  await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 4000 }).toBe(true);
});

test('r8 dalla chat non si chiede conferma di un compito che non si può creare o cambiare', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti.', cadenza: 'settimana' }));
  const casa = await home(app);
  for (const [nome, args] of Object.entries({
    ignoto: { operazione: 'modifica', etichetta: 'meteo', testo: 'x' },
    doppio: { operazione: 'crea', titolo: 'Concerti', testo: 'Cerca i concerti.', cadenza: 'settimana' },
    senzaTesto: { operazione: 'crea', titolo: 'Meteo' },
  })) {
    await app.evaluate(() => { globalThis.__chatFinta_restore?.(); });
    await modelloFinto(app, [{ text: '', toolCalls: [{ id: `c${nome}`, name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', ...args }) }] }, { text: `Risposta ${nome}.` }]);
    await chiedi(casa, `prova ${nome}`);
    await expect.poll(() => app.evaluate(() => globalThis.__chatFinta_calls.length), { timeout: 10_000 }).toBeGreaterThan(1);
    const esito = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').at(-1).content);
    expect.soft(esito, nome).toContain('Niente di fatto');
  }
  expect((await compiti(app)).filter((c) => c.tipo === 'utente')).toHaveLength(1);
});

test('r9 con la riflessione spenta la pagina non promette una corsa che non parte', async ({ app, openTab }) => {
  await prepara(app);
  await app.evaluate(async () => {
    await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti.', cadenza: 'settimana' });
    const st = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ riflessione: { ...(st.riflessione || {}), acceso: false } });
  });
  const page = await openTab(PAGINA);
  await expect(page.locator('#spenta')).toBeVisible();
  await expect(compito(page, 'Concerti')).not.toContainText('Prossima corsa');
  await expect(page.locator('#scheda')).not.toContainText('parte da solo');
});

test('r10 un giro fermato dal numero di passi non dà la colpa alla spesa', async ({ app, openTab }) => {
  await prepara(app);
  await metti(app, { costo: 0.0001 });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti.', cadenza: 'settimana' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  await copione(app, 'giro', Array.from({ length: 40 }, () => [s('cerca', { query: 'a' })]));
  await rilancia(page);
  await expect(compito(page, 'Concerti')).toContainText('Oggi');
  await expect(compito(page, 'Concerti')).not.toContainText('limite di spesa');
});

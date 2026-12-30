// Dove i dati salvati non devono restare o arrivare (#1762): al modello che legge la scheda, negli appunti e a schermo dopo
// un minuto, nelle immagini delle schede, e nella traccia d'uso quando si naviga in incognito.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from './helpers/cassaforte.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { driverFinto } from './helpers/cuaDriverFinto.mjs';
import { clickConfirm, confirmState, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';

const S = 'Gatto-Blu-47!';
const UN_MINUTO = 60 * 1000;

const letta = async (app) => JSON.stringify(await app.evaluate(async ({ webContents }) => {
  const M = process.getBuiltinModule('module');
  const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]motorePagina\.js$/.test(x))]?.exports || process.mainModule.require('./services/motorePagina');
  return m.leggi(webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL())));
}));

async function scegli(app, page, id) {
  await page.click('body', { position: { x: 5, y: 5 } });
  await page.click(id);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await ferma(app);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
  await expect(page.locator(id)).not.toHaveValue('');
}

test('un campo riempito da Filo il modello lo vede riempito, mai cosa c’è dentro, qualunque nome o forma abbia', async ({ app, openTab, testServer }) => {
  await riempi(app, {
    accessi: [{ origine: testServer.origin, utente: 'anna', password: 'gattone' }],
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segreta 7', citta: 'Forlì', cap: '47121', provincia: 'FC', telefono: '3331234567' }],
    carte: [{ nome: 'Intestataria Rara', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px">
    <form onsubmit="return false"><p><input id="v" name="street" placeholder="Via"></p><p><input id="z" name="zip" placeholder="CAP"></p><p><input id="t" name="city" placeholder="Città"></p>
      <p><input id="h" autocomplete="tel" placeholder="Telefono"></p><p><select id="r" name="provincia" aria-label="Provincia"><option value="">—</option><option>Forlì-Cesena</option></select></p></form>
    <form onsubmit="return false"><p><input id="k" autocomplete="cc-number"></p><p><input id="i" name="intestatario" placeholder="Intestatario"></p></form>
    <form onsubmit="return false"><p><input id="p" type="password" placeholder="Segreto"><button type="button" id="o" onclick="p.type='text'">occhio</button></p></form>
    <p><input id="mio" placeholder="Nota" value="scritta da me"></p>`);
  for (const id of ['#v', '#z', '#t', '#h', '#r', '#k', '#i', '#p']) await scegli(app, page, id);
  await page.click('#o');
  const t = await letta(app);
  for (const v of ['Telefono', 'occhio', 'scritta da me', 'riempito Filo']) expect.soft(t, v).toContain(v);
  for (const v of ['Via Segreta 7', '47121', '3331234567', '4111111111111111', 'Intestataria Rara', 'gattone']) expect.soft(t, v).not.toContain(v);
  // La pagina non può chiedere a Filo quali campi ha riempito.
  expect(await page.evaluate(() => { let visto = 0; document.addEventListener('filo:riempito', () => { visto++; }, true);
    const e = new Event('filo:riempito', { bubbles: true, composed: true, cancelable: true }); document.getElementById('v').dispatchEvent(e); return visto; })).toBe(0);
});

// Il minuto si aspetta in mezzo secondo, e si prova che era proprio un minuto.
const accorcia = ([min, dopo]) => {
  const vero = globalThis.setTimeout;
  globalThis.__chiesti = [];
  globalThis.setTimeout = (f, ms, ...r) => { if (ms === min) { globalThis.__chiesti.push(ms); return vero(f, dopo, ...r); } return vero(f, ms, ...r); };
};

test('la password copiata sparisce dagli appunti dopo un minuto, se c’è ancora; quella mostrata si ricopre da sola', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  const campo = page.locator('input[name="password"]');
  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());

  await app.evaluate((_e, a) => { const [min, dopo] = a; const vero = globalThis.setTimeout; globalThis.__chiesti = [];
    globalThis.setTimeout = (f, ms, ...r) => { if (ms === min) globalThis.__chiesti.push(ms); return vero(f, ms === min ? dopo : ms, ...r); }; }, [UN_MINUTO, 1500]);
  await page.getByTitle('Copia').last().click();
  await expect.poll(appunti).toBe(S);
  await expect.poll(appunti, { timeout: 5000 }).toBe('');
  expect(await app.evaluate(() => globalThis.__chiesti.length)).toBeGreaterThan(0);
  // Copiata un'altra cosa nel frattempo, quella resta.
  await page.getByTitle('Copia').last().click();
  await expect.poll(appunti).toBe(S);
  await app.evaluate(({ clipboard }) => clipboard.writeText('la lista della spesa'));
  await page.waitForTimeout(2500);
  expect(await appunti()).toBe('la lista della spesa');

  await page.evaluate(accorcia, [UN_MINUTO, 1500]);
  await page.getByTitle('Mostra').click();
  await expect(campo).toHaveValue(S);
  await expect(campo).toHaveValue('', { timeout: 5000 });
  await expect(campo).toHaveAttribute('type', 'password');
  expect(await page.evaluate(() => globalThis.__chiesti)).toContain(UN_MINUTO);
});

const D = process.platform === 'win32' ? null : driverFinto(test, 'filo-password-appunti-');
const elemento = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

test('una password copiata e fatta incollare da Filo in un’altra applicazione la vede l’utente, non il modello né la chat salvata', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'il driver finto è uno script sh');
  test.setTimeout(120_000);
  const DEBOLE = 'gattonero';
  const TITOLO = 'Accesso - Gioco';
  D.scena([{ id: 4242, app: 'Gioco', titolo: TITOLO }], [elemento(0, 'Window', TITOLO), elemento(1, 'Edit', 'Chiave', { value: '', focused: true })]);
  D.azzera();
  await riempi(app, { accessi: [{ origine: 'https://gioco.example', utente: 'anna', password: DEBOLE }] });
  const pw = await openTab('filo://password/password.html');
  await pw.waitForSelector('body[data-pronto="1"]');
  await pw.locator('.pw-riga', { hasText: 'gioco.example' }).click();
  await pw.getByTitle('Copia').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(DEBOLE);

  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { Gioco: 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase, { timeout: 20_000 }).toBe('pronto');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'i1', name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, gesto: 'tasto', tasto: 'ctrl+v', ruolo: 'Edit', nome: 'Chiave' }) }] },
    { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }, { text: 'Fatto.' },
  ]);
  await chiedi(page, 'incolla nel gioco quello che ho copiato');
  const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary', { hasText: 'Incollare' });
  await expect(bottone).toBeVisible({ timeout: 15_000 });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  // Ogni file dei dati di Filo, ovunque stia la chat salvata.
  const suDisco = () => readdirSync(dati, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.json(l|\.bak)?$/.test(f.name))
    .map((f) => { try { return readFileSync(join(f.parentPath, f.name), 'utf8'); } catch (_) { return ''; } }).join('\n');
  await expect.poll(suDisco, { timeout: 15_000 }).toContain('Incollare nel campo «Chiave»');
  expect(suDisco()).not.toContain(DEBOLE);
  await bottone.click();
  await expect.poll(async () => (await confirmState(page))?.text || '', { timeout: 10_000 }).toContain(DEBOLE);
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => D.atti().length, { timeout: 15_000 }).toBeGreaterThan(0);
  await chiedi(page, 'ci sei riuscito?');
  const alModello = async () => (await chiamateAlModello(app)).flat().filter((m) => m.role !== 'system').map((m) => JSON.stringify(m)).join('\n');
  await expect.poll(alModello, { timeout: 20_000 }).toContain('ci sei riuscito');
  expect(await alModello()).toContain('negli appunti');
  expect(await alModello()).not.toContain(DEBOLE);
  await expect.poll(suDisco, { timeout: 15_000 }).toContain('ci sei riuscito');
  expect(suDisco()).not.toContain(DEBOLE);
});

test('passata dietro, la pagina Password si ricopre, e di lei non resta nessuna immagine', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await page.getByTitle('Mostra').click();
  const campo = page.locator('input[name="password"]');
  await expect(campo).toHaveValue(S);
  // La miniatura di «apri per dopo», con la password a schermo; un'altra pagina invece ce l'ha.
  const miniatura = (inizio) => app.evaluate(({ BrowserWindow }, u) => {
    const M = process.getBuiltinModule('module');
    const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]miniature\.js$/.test(x))].exports;
    const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.view && t.view.webContents).find((w) => w && w.getURL().startsWith(u));
    return m.dallaScheda(wc).then((x) => x.slice(0, 11));
  }, inizio);
  expect(await miniatura('filo://password/')).toBe('');
  const altra = await openTab('filo://novita/novita.html');
  await altra.waitForLoadState();
  await expect(campo).toHaveValue('', { timeout: 5000 });
  await expect(campo).toHaveAttribute('type', 'password');
  await expect.poll(() => miniatura('filo://novita/'), { timeout: 10000 }).toBe('data:image/');
  await altra.waitForTimeout(1500);
  expect(await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.anteprime.get(tm.tabs.find((t) => t.view && t.view.webContents.getURL().startsWith('filo://password/')).id);
  }), 'nella carta della scheda').toBe(null);
});

test('in incognito le voci salvate si propongono e si scrivono, e non resta traccia di quale è servita', async ({ app, shell, openTab, testServer }) => {
  const [id] = await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const usato = async () => (await salvate(app)).accessi.find((x) => x.id === id).usato || 0;
  const prima = await usato();
  const html = '<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="return false"><p><input id="u" name="username"></p><p><input id="p" type="password" name="password"></p></form>';
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
  const url = testServer.html(`${html}<!-- privata -->`);
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.openTab(u); }, url);
  await expect.poll(() => app.windows().some((w) => w.url() === url), { timeout: 15000 }).toBe(true);
  const privata = app.windows().find((w) => w.url() === url);
  await privata.waitForSelector('#p');
  const proposta = () => app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.propostaEmail;
    return p.mostrata ? { testi: p.c.righe.map((r) => r.testo), evidenziata: p.c.evidenziata } : null;
  });
  const premi = (k) => app.evaluate(({ BrowserWindow }, keyCode) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode });
  }, k);
  await privata.click('#p');
  await expect.poll(async () => (await proposta())?.testi, { timeout: 8000 }).toEqual(['anna']);
  await ferma(app, { incognito: true });
  await premi('Down');
  await expect.poll(async () => (await proposta())?.evidenziata).toBe(0);
  await premi('Return');
  await expect(privata.locator('#p')).toHaveValue(S);
  await privata.waitForTimeout(500);
  expect(await usato()).toBe(prima);

  // Nella finestra normale l'uso si annota: a tacere era l'incognito.
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs).close(); });
  const page = await testServer.openReady(openTab, html);
  await scegli(app, page, '#p');
  await expect.poll(usato).toBeGreaterThan(prima);
});

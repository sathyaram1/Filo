// Il tasto destro sui campi di password, indirizzi e carte (#1762), gli interruttori in Preferenze, e la pagina Password
// dove non si può salvare. La pagina per esteso sta in password-pagina.spec.mjs.
import { test, expect } from './fixtures/electron.mjs';
import { riempi, righe, salvate, mostrata, tasto, impostazioni } from './helpers/cassaforte.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SEGRETO = 'Gatto-Blu-47!';
const modulo = `<!doctype html><title>Accedi</title><body style="margin:0;padding:40px;font-family:sans-serif">
  <form onsubmit="return false">
    <p><input id="u" name="username" style="width:320px;height:32px"></p>
    <p><input id="p" name="password" type="password" style="width:320px;height:32px"></p>
    <p><input id="cap" name="cap" autocomplete="postal-code" style="width:320px;height:32px"></p>
  </form>
  <p><input id="cerca" name="q" type="search" style="width:320px;height:32px"></p>`;
const valore = (page, id) => page.evaluate((i) => document.getElementById(i).value, id);
const destro = (page, id) => page.locator(`#${id}`).click({ button: 'right', position: { x: 120, y: 14 } });
// La risposta del main su cosa c'è salvato arriva dopo il gesto: si riapre finché la voce c'è.
async function apriCon(page, id, voce) {
  await expect(async () => {
    await page.keyboard.press('Escape');
    await destro(page, id);
    await expect(menuDi(page).voce(voce).first()).toBeAttached({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
}
const schedaDavanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.getURL();
});

test('«Inserisci» apre la proposta anche su un campo già pieno, e la scelta lo sostituisce', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: SEGRETO }] });
  const page = await testServer.openReady(openTab, modulo);
  await page.fill('#p', 'sbagliata');
  await apriCon(page, 'p', 'Inserisci');
  await page.screenshot({ path: 'tests/.shots/password-tasto-destro.png' });
  await menuDi(page).superficie.screenshot({ path: 'tests/.shots/password-tasto-destro-menu.png' });
  await menuDi(page).scegli('Inserisci');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await page.waitForTimeout(700);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(() => valore(page, 'p')).toBe(SEGRETO);
  // Un campo che non c'entra non ha niente di tutto questo.
  await page.keyboard.press('Escape');
  await destro(page, 'cerca');
  await expect(menuDi(page).primaVoce).toBeVisible();
  const nomi = await menuDi(page).nomi();
  expect(nomi.filter((n) => /Inserisci|password|indirizzo|carta/i.test(n))).toEqual([]);
});

test('senza niente di salvato si aggiunge da lì, col sito già scritto; «Non salvare mai» si toglie dallo stesso posto', async ({ app, openTab, testServer, avvisi }) => {
  await riempi(app);
  const page = await testServer.openReady(openTab, modulo);
  await apriCon(page, 'p', 'Aggiungi la password di questo sito');
  await menuDi(page).variante('Aggiungi la password di questo sito', 'Non salvare mai per questo sito');
  await expect.poll(async () => (await salvate(app)).mai).toEqual([testServer.origin]);
  await expect((await avvisi()).getByText('non te lo chiedo più')).toBeVisible({ timeout: 8000 });

  await expect(async () => {
    await apriCon(page, 'p', 'Aggiungi la password di questo sito');
    await menuDi(page).variante('Aggiungi la password di questo sito', 'Chiedi di nuovo di salvare su questo sito');
    expect((await salvate(app)).mai).toEqual([]);
  }).toPass({ timeout: 20000 });

  await apriCon(page, 'cap', 'Aggiungi un indirizzo');
  await page.keyboard.press('Escape');
  await apriCon(page, 'p', 'Aggiungi la password di questo sito');
  await menuDi(page).scegli('Aggiungi la password di questo sito');
  await expect.poll(() => schedaDavanti(app), { timeout: 10000 }).toMatch(/^filo:\/\/password\//);
  const mia = app.windows().find((w) => w.url().startsWith('filo://password/'));
  await expect(mia.locator('input[name="origine"]')).toHaveValue(testServer.origin);
});

test('da Preferenze si spegne, e il campo non propone più; si riaccende da lì', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: SEGRETO }] });
  const pref = await openTab('filo://preferences/preferences.html#sec-compilazione');
  await expect(pref.locator('#compilaPassword')).toBeChecked();
  await pref.locator('#sec-compilazione').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/password-preferenze.png' });
  await pref.locator('#compilaPassword').click();
  const page = await testServer.openReady(openTab, modulo);
  await page.click('#u');
  await page.waitForTimeout(1500);
  expect(await mostrata(app)).toBe(false);
  await impostazioni(app, { compilazione: { password: true } });
  await expect(pref.locator('#compilaPassword')).toBeChecked();
  await page.click('#cerca');
  await page.click('#u');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
});

test('la pagina Password senza portachiavi dice perché e non offre di salvare; col tema scuro si legge', async ({ app, openTab }) => {
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await expect(page.locator('body')).toContainText('portachiavi');
  await page.screenshot({ path: 'tests/.shots/password-senza-portachiavi.png' });
  await expect(page.getByRole('button', { name: 'Importa da Chrome' })).toBeHidden();
  await expect(page.locator('#cerca'), 'niente da cercare').toBeHidden();

  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: SEGRETO, note: 'PIN 5521' }], carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }] });
  await impostazioni(app, { theme: 'dark' });
  const scura = await openTab('filo://password/password.html');
  await scura.waitForSelector('body[data-pronto="1"]');
  await scura.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await scura.screenshot({ path: 'tests/.shots/password-pagina-scura.png' });
  // Copiata dal campo scoperto: vale come il pulsante, fuori dalla cronologia degli appunti.
  await scura.getByTitle('Mostra').click();
  const campo = scura.locator('input[name="password"]');
  await expect(campo).toHaveValue(SEGRETO);
  await campo.evaluate((el) => { el.focus(); el.select(); document.execCommand('copy'); });
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(SEGRETO);
  await scura.waitForTimeout(1500);
  expect(JSON.stringify(await app.evaluate(async () => {
    const { STORAGE_KEYS } = globalThis.SN_CONST;
    return globalThis.SN_STORAGE.getRaw(STORAGE_KEYS.CLIPBOARD_HISTORY, []);
  }))).not.toContain(SEGRETO);
  // Le strade verso un modello, chieste da quella pagina, sono chiuse nel main.
  for (const type of ['ai_request', 'chat_accanto', 'capture_visible_tab']) {
    expect(await scura.evaluate((t) => chrome.runtime.sendMessage({ type: t, text: 'x' }), type)).toMatchObject({ ok: false, code: 'forbidden' });
  }
});

test('in incognito la pagina mostra e copia, ma non cambia niente', async ({ app, shell }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: SEGRETO }] });
  await shell.evaluate(() => window.filoShell.openIncognito());
  const pronta = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs));
  await expect.poll(pronta, { timeout: 15000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.openTab('filo://password/password.html'); });
  await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://password/')), { timeout: 15000 }).toBe(true);
  const page = app.windows().find((w) => w.url().startsWith('filo://password/'));
  await page.waitForSelector('body[data-pronto="1"]');
  await expect(page.locator('.pw-riga', { hasText: 'banca.example' })).toContainText('anna');
  const id = (await salvate(app)).accessi[0].id;
  for (const m of [{ op: 'togli', tipo: 'accessi', id }, { op: 'scrivi', tipo: 'accessi', dati: { origine: 'https://b.example', password: 'x' } }]) {
    expect(await page.evaluate((x) => chrome.runtime.sendMessage({ type: 'password_pagina', ...x }), m)).toMatchObject({ ok: false, code: 'incognito' });
  }
  expect((await salvate(app)).accessi.map((x) => x.utente)).toEqual(['anna']);
});

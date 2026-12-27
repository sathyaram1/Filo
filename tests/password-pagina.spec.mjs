// La pagina filo://password (#1762): vedere, mostrare a richiesta, modificare, cancellare e rimettere, importare il CSV.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { riempi, salvate } from './helpers/cassaforte.mjs';
import { cartellaInCasa, cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const SEGRETO = 'Gatto-Blu-47!';
// A pezzi: intera, accanto a «password:», il cancello la prende per una chiave vera.
const NUOVA = ['Nuova', 'Di', 'Zecca', '1'].join('-');
const VOCI = {
  accessi: [
    { origine: 'https://banca.example', utente: 'anna', password: SEGRETO, note: 'PIN di riserva 5521' },
    { origine: 'https://www.posta.example', utente: 'anna@posta.example', password: 'Altra-Cosa-9' },
  ],
  indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia' }],
  carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }],
};
async function apri(openTab, ancora = '') {
  const page = await openTab(`filo://password/password.html${ancora}`);
  await page.waitForSelector('body[data-pronto="1"]');
  return page;
}
const riga = (page, testo) => page.locator('.pw-riga', { hasText: testo });
const tutto = (page) => page.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll('input,textarea')].map((e) => e.value).join('\n'));
const conferma = (page, nome) => page.evaluate((n) => new Promise((ok, no) => {
  const fine = Date.now() + 8000;
  (function cerca() {
    const c = window.__conferme.shift();
    if (c) { c.rispondi(n); ok(c.testo); } else if (Date.now() > fine) no(new Error('nessuna conferma')); else setTimeout(cerca, 50);
  })();
}), nome);
// Il riquadro di conferma sta in uno Shadow DOM chiuso: qui se ne prende il posto, il testo resta quello vero.
const catturaConferme = (page) => page.evaluate(() => {
  window.__conferme = [];
  window.SN_CONFIRM_UI.confirm = (o) => new Promise((ok) => window.__conferme.push({ testo: `${o.title}\n${o.text}\n${o.okLabel}|${o.altroLabel || ''}`, rispondi: ok }));
});

test('le voci si vedono senza segreti; Mostra li scopre, la modifica si salva uscendo dal campo e la password di prima si ritrova', async ({ app, openTab }) => {
  await riempi(app, VOCI);
  const page = await apri(openTab);
  await expect(riga(page, 'banca.example')).toContainText('anna');
  await expect(riga(page, 'posta.example')).toBeVisible();
  await expect(riga(page, 'Visa •••• 1111')).toContainText('07/31');
  await expect(riga(page, 'Anna Rossi').first()).toContainText('Via Roma 1');
  await riga(page, 'banca.example').click();
  for (const s of [SEGRETO, '5521', '4111111111111111']) expect(await tutto(page)).not.toContain(s);
  await page.screenshot({ path: 'tests/.shots/password-pagina.png' });

  await page.getByTitle('Mostra').click();
  const campo = page.locator('input[name="password"]');
  await expect(campo).toHaveValue(SEGRETO);
  await expect(campo).toHaveAttribute('type', 'text');
  await expect(page.locator('textarea[name="note"]')).toHaveValue('PIN di riserva 5521');
  await page.getByTitle('Nascondi').click();
  expect(await tutto(page)).not.toContain(SEGRETO);

  // Scritta senza guardarla: il resto della voce non cambia.
  await campo.fill('Nuova-Di-Zecca-1');
  await campo.press('Enter');
  await expect.poll(async () => (await salvate(app)).accessi.find((x) => x.utente === 'anna')).toMatchObject({ password: 'Nuova-Di-Zecca-1', note: 'PIN di riserva 5521' });
  await expect(page.locator('#sez-cancellate')).toContainText('banca.example');
  expect((await salvate(app)).cestino.map((c) => c.voce.password)).toEqual([SEGRETO]);

  await page.locator('input[name="origine"]').fill('non è un sito');
  await page.locator('input[name="origine"]').press('Enter');
  await expect(page.getByRole('alert')).toContainText('indirizzo del sito');
});

test('col www e senza sono due siti: scrivendo si vede per quale vale, e in elenco si distinguono', async ({ app, openTab }) => {
  await riempi(app, VOCI);
  const page = await apri(openTab, '#nuova=accessi');
  const sito = page.locator('input[name="origine"]');
  await sito.fill('posta.example');
  await expect(page.locator('.pw-vale')).toHaveText('Vale solo per posta.example, non per www.posta.example.');
  await page.screenshot({ path: 'tests/.shots/password-pagina-vale.png' });
  await page.locator('input[name="utente"]').fill('anna@posta.example');
  await page.locator('input[name="password"]').fill('Senza-Www-2');
  await sito.fill('posta');
  await expect(page.locator('.pw-vale')).toHaveText('');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('indirizzo del sito');
  await sito.fill('posta.example');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  const voci = page.locator('#sez-accessi .pw-riga', { hasText: 'posta.example' });
  await expect(voci).toHaveCount(2);
  const due = await voci.allInnerTexts();
  expect(new Set(due).size, 'le due voci si leggono diverse').toBe(2);
  expect(due.filter((t) => t.includes('www.posta.example'))).toHaveLength(1);
});

test('aggiungere, cancellare con Annulla, tasto destro, ricerca e siti esclusi',async ({ app, openTab }) => {
  await riempi(app, VOCI);
  const page = await apri(openTab, '#nuova=accessi&sito=https%3A%2F%2Fnuovo.example');
  await catturaConferme(page);
  await expect(page.locator('input[name="origine"]')).toHaveValue('https://nuovo.example');
  await page.locator('input[name="utente"]').fill('zoe');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Manca la password');
  await page.locator('input[name="password"]').fill('Zeta-Zeta-3');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(riga(page, 'nuovo.example')).toContainText('zoe');

  await riga(page, 'nuovo.example').click({ button: 'right' });
  await expect(page.locator('.pw-menu [role="menuitem"]')).toHaveText(['Copia il nome utente', 'Copia la password', 'Apri il sito', 'Modifica', 'Cancella']);
  await page.screenshot({ path: 'tests/.shots/password-pagina-menu.png' });
  await page.locator('.pw-menu [role="menuitem"]', { hasText: 'Copia la password' }).click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Zeta-Zeta-3');
  await expect(page.locator('#flash')).toContainText('per un minuto');

  await riga(page, 'nuovo.example').click({ button: 'right' });
  await page.locator('.pw-menu [role="menuitem"]', { hasText: 'Cancella' }).click();
  await expect(page.locator('#sez-accessi .pw-riga', { hasText: 'nuovo.example' })).toHaveCount(0);
  await page.locator('#flash button', { hasText: 'Annulla' }).click();
  await expect(page.locator('#sez-accessi .pw-riga', { hasText: 'nuovo.example' })).toHaveCount(1);
  expect((await salvate(app)).accessi.find((x) => x.utente === 'zoe').password).toBe('Zeta-Zeta-3');

  await page.fill('#cerca', 'forli');
  await expect(page.locator('.pw-riga:visible')).toHaveCount(1);
  await page.fill('#cerca', 'niente di simile');
  await expect(page.locator('#vuoto')).toContainText('Niente con');
  await page.fill('#cerca', '');

  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte().escludi('https://mai.example');
  });
  await expect(page.locator('#sez-esclusi')).toContainText('mai.example');
  await page.getByTitle('Chiedi di nuovo').click();
  await expect(page.locator('#sez-esclusi')).toBeHidden();

  await riga(page, 'Visa').click({ button: 'right' });
  await page.locator('.pw-menu [role="menuitem"]', { hasText: 'Cancella' }).click();
  await page.locator('#sez-cancellate').getByTitle('Elimina per sempre').click();
  expect(await conferma(page, true)).toContain('Visa •••• 1111');
  await expect.poll(async () => { const d = await salvate(app); return [d.carte.length, d.cestino.length]; }).toEqual([0, 0]);
});

test('il CSV di Chrome: prima si vede cosa entra, poi si importa senza coprire, e il file si può buttare', async ({ app, openTab }) => {
  await riempi(app, VOCI);
  const cartella = cartellaTemporanea('csv-password-');
  const file = join(cartella, 'Password di Chrome.csv');
  writeFileSync(file, `name,url,username,password,note\r\nbanca,https://banca.example/login,anna,Diversa-Nel-File-8,\r\nposta,https://www.posta.example/,anna@posta.example,Altra-Cosa-9,\r\nnuova,https://nuova.example/a,ugo,"Con ""virgolette"", e virgola",nota\r\napp,android://x@com.app/,ugo,abc,\r\nvuota,https://vuota.example,ugo,,\r\n`);
  await app.evaluate(({ dialog, shell }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    shell.trashItem = async (f) => { process.getBuiltinModule('node:fs').rmSync(f); };
  }, file);
  const page = await apri(openTab);
  await catturaConferme(page);
  await page.getByRole('button', { name: 'Importa da Chrome' }).click();
  const detto = await conferma(page, true);
  expect(detto).toContain('1 password nuova da aggiungere.');
  expect(detto).toContain('1 c’è già, uguale.');
  expect(detto).toContain('1 c’è già ma nel file è diversa.');
  expect(detto).toContain('2 righe saltate: 1 senza un sito web, 1 senza password.');
  expect(await conferma(page, true)).toContain('in chiaro');
  await expect.poll(() => existsSync(file)).toBe(false);
  const d = await salvate(app);
  expect(d.accessi.find((x) => x.utente === 'ugo')).toMatchObject({ origine: 'https://nuova.example', password: 'Con "virgolette", e virgola', note: 'nota' });
  expect(d.accessi.find((x) => x.utente === 'anna').password, 'la sua resta').toBe(SEGRETO);
});

test('il CSV buttato torna con «rimettilo dov\'era», e se il cestino non lo prende la pagina dice di cancellarlo a mano', async ({ app, openTab }) => {
  test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');
  const cartella = cartellaInCasa('filo-csv-password-');
  const nome = `Password di Chrome ${Date.now()}.csv`;
  const file = join(cartella, nome);
  const testo = 'name,url,username,password,note\r\nnuova,https://nuova.example/a,ugo,Con-Un-Numero-7,\r\n';
  writeFileSync(file, testo);
  const butta = async (page) => {
    await page.getByRole('button', { name: 'Importa da Chrome' }).click();
    await conferma(page, true);
    expect(await conferma(page, true)).toContain('in chiaro');
  };
  try {
    await riempi(app, VOCI);
    await app.evaluate(({ dialog, shell }, p) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
      const vero = shell.trashItem;
      shell.trashItem = async () => { shell.trashItem = vero; throw new Error('niente cestino'); };
    }, file);
    const page = await apri(openTab);
    await catturaConferme(page);
    await butta(page);
    await expect(page.locator('#flash')).toContainText('cancellalo tu, dentro ci sono le password in chiaro');
    expect(existsSync(file)).toBe(true);

    await butta(page);
    await expect(page.locator('#flash')).toContainText('File nel cestino.');
    expect(existsSync(file)).toBe(false);

    const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RIMETTI_FILE' }, {}));
    expect(r.output.rimessi, JSON.stringify(r)).toEqual([{ nome, cartella }]);
    expect(readFileSync(file, 'utf8')).toBe(testo);
  } finally {
    const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
    rmSync(join(cestino, 'files', nome), { force: true });
    rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
    togliCartella(cartella);
  }
});

test('solo la sua pagina chiede:un sito e un\'altra pagina di Filo non ricevono niente, e lì non girano i content script', async ({ app, openTab, testServer }) => {
  const [id] = await riempi(app, VOCI);
  const page = await apri(openTab);
  expect(await page.evaluate(() => typeof window.SN_ACTIONS + typeof window.SN_SIDEBAR + typeof window.SN_EXTRACT)).toBe('undefinedundefinedundefined');
  const altra = await openTab('filo://novita/novita.html');
  for (const op of ['elenco', 'mostra', 'copia']) {
    const r = await altra.evaluate(([o, i]) => chrome.runtime.sendMessage({ type: 'password_pagina', op: o, tipo: 'accessi', id: i, campo: 'password' }), [op, id]);
    expect(r).toEqual({ ok: false, code: 'forbidden', error: 'forbidden' });
  }
  await testServer.openReady(openTab, '<h1>sito</h1>');
  // Quello che un sito può chiedere non porta mai una voce.
  const dal = await app.evaluate(async ({ webContents }, i) => {
    const M = process.getBuiltinModule('module');
    const h = M._cache[Object.keys(M._cache).find((x) => /services[\\/]handlers\.js$/.test(x))].exports;
    const wc = webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL()));
    return h.handleMessage({ type: 'password_pagina', op: 'mostra', tipo: 'accessi', id: i }, { url: wc.getURL(), wc, frame: wc.mainFrame, interna: false, tab: { url: wc.getURL() } }).catch((e) => ({ ok: false, code: String(e.code || 'errore') }));
  }, id);
  expect(dal.ok).toBe(false);
  expect(JSON.stringify(dal)).not.toContain(SEGRETO);
});

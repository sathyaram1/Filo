// #1435 — l'Editor apre i file di codice del computer: vista codice, salvataggio sul file, annulla che arriva al disco,
// file cambiato fuori, Aiuto, Esegui, e «Apri i file di codice con Filo» che spenta non tocca il sistema. Si asserisce
// quello che trova l'utente: il testo nel file su disco.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { confirmState, clickConfirm, fillConfirmInput } from './helpers/confirm.mjs';
import { writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const JS = 'const saluto = "ciao";\nfunction somma(a, b) {\n  return a + b;\n}\n';
const leggi = (p) => readFileSync(p, 'utf8');
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});

async function conDialogo(app, percorsi) {
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, percorsi);
}

// Dal menu dei documenti dell'Editor, «Apri un file dal computer…»: la stessa scheda passa alla vista codice.
async function apriDalMenu(app, openTab, percorso) {
  await conDialogo(app, [percorso]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  const t0 = Date.now();
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  await expect(page.locator('.cd-testo')).toHaveValue(leggi(percorso).replace(/\r\n/g, '\n'));
  return { page, ms: Date.now() - t0 };
}

test('apre un .js dal disco, colorato coi numeri di riga; una modifica arriva al file e annullare la riporta indietro', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'somma.js');
  writeFileSync(file, JS);
  const { page, ms } = await apriDalMenu(app, openTab, file);
  console.log(`[misura] dal clic alla vista codice: ${ms} ms`);
  expect(ms).toBeLessThan(5000);

  await expect(page).toHaveTitle('somma.js — Filo');
  await expect(page.locator('.cd-colori .tk-k').first()).toHaveText('const');
  await expect(page.locator('.cd-colori .tk-s').first()).toHaveText('"ciao"');
  await expect(page.locator('.cd-colori .tk-f').first()).toHaveText('somma');
  await expect(page.locator('.cd-n')).toHaveText(['1', '2', '3', '4', '5']);
  await scatta(page, 'editor-codice-chiaro');
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await scatta(page, 'editor-codice-scuro');
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'light'; });

  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('// fine');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(`${JS}// fine`);
  await expect(page.locator('#saveState')).not.toHaveText(/Non salvato|Salvataggio/);

  // Le battute di fila si annullano insieme, e l'annullo arriva al file.
  await page.keyboard.press('Control+z');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(JS);
  await page.keyboard.press('Control+y');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(`${JS}// fine`);

  // Riaperto dal menu dell'Editor, il file è fra quelli già aperti.
  await page.goto('filo://editor/editor.html');
  await page.click('#docSwitch');
  await expect(page.locator('.ed-file-item', { hasText: 'somma.js' })).toBeVisible();
  await page.locator('.ed-file-item', { hasText: 'somma.js' }).click();
  await page.waitForURL(/codice\.html\?f=/);
  await expect(page.locator('.cd-testo')).toHaveValue(`${JS}// fine`);
});

test('dal sistema: il file si apre in una scheda sua; Tab e Invio fanno i rientri; gli a capo di Windows restano', async ({ app }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'conta.py');
  writeFileSync(file, 'def conta(x):\r\n    return x\r\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(path.join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/editor\/codice\.html\?f=/.test(w.url()), 'la scheda del file non è nata');
  await page.waitForSelector('.cd-testo');
  await expect(page.locator('.cd-testo')).toHaveValue('def conta(x):\n    return x\n');
  await expect(page.locator('.cd-colori .tk-k').first()).toHaveText('def');

  await page.locator('.cd-testo').focus();
  // In fondo alla prima riga, che finisce coi due punti: Invio rientra di un passo (quattro spazi, come nel file).
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('y = 1');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('def conta(x):\r\n    y = 1\r\n    return x\r\n');
  // Maiusc+Tab toglie il rientro della riga, Tab a inizio riga lo rimette.
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('def conta(x):\r\ny = 1\r\n    return x\r\n');
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('def conta(x):\r\n    y = 1\r\n    return x\r\n');
});

test('Ctrl+F apre Cerca a fianco, il tasto destro aggiunge Sostituisci; «Tutto» cambia il file e l\'Annulla lo rimette', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'nomi.js');
  writeFileSync(file, 'let nome = 1;\nnome = nome + 1;\n');
  const { page } = await apriDalMenu(app, openTab, file);
  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+f');
  const cerca = page.locator('#fianco [data-sr="find"]');
  await expect(cerca).toBeFocused();
  await cerca.fill('nome');
  await expect(page.locator('#fianco [data-sr="count"]')).toHaveText(/\/3$/);
  await expect(page.locator('.cd-colori .cd-segno')).toHaveCount(3);
  await page.locator('#colonna [data-elemento="search-replace"]').click({ button: 'right' });
  await menuDi(page).scegli('Sostituisci');
  await page.locator('#fianco [data-sr="repl"]').fill('valore');
  await page.locator('#fianco [data-sr="all"]').click();
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('let valore = 1;\nvalore = valore + 1;\n');
  await scatta(page, 'editor-codice-cerca');
  await page.locator('.ed-toast .ed-toast-action').click();
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe('let nome = 1;\nnome = nome + 1;\n');
});

test('un file cambiato fuori da Filo si ricarica, e l\'Aiuto lo cambia con una modifica annullabile', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'somma.js');
  writeFileSync(file, JS);
  const { page } = await apriDalMenu(app, openTab, file);
  const fuori = JS.replace('ciao', 'salve');
  writeFileSync(file, fuori);
  await page.evaluate(() => window.__filoCodice.guardaDisco());
  await expect(page.locator('.cd-testo')).toHaveValue(fuori);

  const letto = await page.evaluate(() => window.SN_AIUTO_APP.documento());
  expect(letto.tipo).toBe('codice');
  expect(letto.lingua).toBe('JavaScript');
  expect(letto.testo).toContain('salve');
  const toccati = await page.evaluate((id) => window.SN_AIUTO_APP.applica([{ op: 'sostituisci', cerca: 'return a + b;', con: 'return a - b;' }], id), letto.id);
  expect(toccati).toBe(1);
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(fuori.replace('a + b', 'a - b'));
  // Un pezzo che compare due volte, o non c'è, non si tocca.
  expect(await page.evaluate((id) => window.SN_AIUTO_APP.applica([{ op: 'sostituisci', cerca: 'a', con: 'z' }], id), letto.id)).toBe(0);
  expect(await page.evaluate(() => window.SN_AIUTO_APP.applica([{ op: 'sostituisci', cerca: 'x', con: 'y' }], 'un-altro-file'))).toBe(null);
  await page.locator('.ed-toast', { hasText: 'return a - b;' }).locator('.ed-toast-action').click();
  await expect.poll(() => leggi(file), { timeout: 5000 }).toBe(fuori);
});

test('un salvataggio che non riesce lo dice, tiene il testo e riprova', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const sotto = join(dir, 'progetto');
  mkdirSync(sotto);
  const file = join(sotto, 'a.js');
  writeFileSync(file, 'let a = 1;\n');
  const { page } = await apriDalMenu(app, openTab, file);
  rmSync(sotto, { recursive: true, force: true });
  await page.locator('.cd-testo').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('a++;');
  await expect(page.locator('#avvisoSalva')).toBeVisible();
  await expect(page.locator('#avvisoSalva')).toContainText('La cartella del file non c\'è più');
  await expect(page.locator('#saveState')).toHaveText('Non salvato');
  await scatta(page, 'editor-codice-non-salvato');
  mkdirSync(sotto);
  await page.locator('#avvisoSalva button').click();
  await expect.poll(() => (existsSync(file) ? leggi(file) : ''), { timeout: 5000 }).toBe('let a = 1;\na++;');
  await expect(page.locator('#avvisoSalva')).toBeHidden();
});

test('testo semplice senza numeri né colori; un file che non è testo si rifiuta col motivo', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const txt = join(dir, 'lista.txt');
  writeFileSync(txt, 'pane\nlatte\n');
  const { page } = await apriDalMenu(app, openTab, txt);
  await expect(page.locator('.cd-host')).toHaveClass(/cd-prosa/);
  await expect(page.locator('.cd-numeri')).toBeHidden();

  const png = join(dir, 'foto.png');
  writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]));
  await conDialogo(app, [png]);
  await page.keyboard.press('Control+o');
  await expect(page.locator('.ed-toast', { hasText: '«foto.png» non è un file di testo' })).toBeVisible();
  await expect(page).toHaveURL(/codice\.html/);
  await expect(page.locator('.cd-testo')).toHaveValue('pane\nlatte\n');
});

test('Esegui lancia il file dalla sua cartella e mostra quello che scrive', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'ciao.js');
  writeFileSync(file, 'console.log("ciao da " + require("node:path").basename(process.cwd()));\n');
  const { page } = await apriDalMenu(app, openTab, file);
  await page.locator('#colonna [data-elemento="esegui"]').click();
  const pannello = page.locator('#fianco');
  await expect(pannello.locator('.cd-comando')).toHaveValue(/^node ["']ciao\.js["']$/);
  const t0 = Date.now();
  await pannello.locator('[data-c="via"]').click();
  // Le stesse conferme del terminale della home: i livelli di Filo decidono se chiedere prima di lanciare.
  await expect.poll(async () => (await confirmState(page)) || (await pannello.locator('.cd-uscita').textContent()), { timeout: 10000 }).toBeTruthy();
  const domanda = await confirmState(page);
  if (domanda) {
    expect(`${domanda.title}\n${domanda.text}`).toContain('ciao.js');
    if (domanda.hasInput) { await fillConfirmInput(page, 'conferma'); await clickConfirm(page, 'danger'); } else await clickConfirm(page, 'ok');
  }
  await expect(pannello.locator('.cd-uscita')).toContainText(`ciao da ${dir.split(/[\\/]/).pop()}`, { timeout: 15000 });
  await expect(pannello.locator('.cd-esito')).toHaveText('Finito.');
  console.log(`[misura] Esegui, dal clic alla fine: ${Date.now() - t0} ms`);
  await scatta(page, 'editor-codice-esegui');
});

// #1909.7 — un comando che cancella chiede un OK se lo si scrive qui a mano; incollato vuole la parola «conferma», anche
// riaprendo il file, perché il comando resta salvato con lui.
test('Esegui: una cancellazione scritta a mano chiede un OK, incollata la parola, anche dopo aver riaperto il file', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'ciao.js');
  writeFileSync(file, 'console.log("ciao");\n');
  const bersaglio = join(dir, 'via');
  mkdirSync(bersaglio);
  const comando = process.platform === 'win32' ? 'Remove-Item -Recurse -Force "via"' : 'rm -r "via"';
  const { page } = await apriDalMenu(app, openTab, file);
  const cmd = page.locator('#fianco .cd-comando');
  const apriEsegui = async () => {
    await page.evaluate(() => window.__filoCodice.colonna().apri('esegui'));
    await expect(cmd).toBeVisible({ timeout: 8000 });
  };
  const domanda = async () => {
    await cmd.press('Enter');
    await expect.poll(() => confirmState(page), { timeout: 10000 }).toBeTruthy();
    return confirmState(page);
  };
  const incolla = async () => {
    await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), comando);
    await cmd.fill('');
    await cmd.focus();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(cmd).toHaveValue(comando);
  };

  await apriEsegui();
  await incolla();
  const incollato = await domanda();
  expect(incollato.hasInput, `incollato: ${incollato.text}`).toBe(true);
  expect(incollato.text, 'non dice «hai scritto» a chi ha incollato').toMatch(/^Il comando da lanciare nel terminale/);
  await clickConfirm(page, 'cancel');

  await page.reload();
  await page.waitForSelector('.cd-testo');
  await apriEsegui();
  await expect(cmd, 'il comando resta salvato col file').toHaveValue(comando);
  expect((await domanda()).hasInput, 'riaperto il file, resta incollato').toBe(true);
  await clickConfirm(page, 'cancel');
  expect(existsSync(bersaglio)).toBe(true);

  await cmd.fill('');
  await cmd.pressSequentially(comando);
  const aMano = await domanda();
  expect(aMano.hasInput, `scritto a mano: ${aMano.text}`).toBe(false);
  await clickConfirm(page, 'cancel');
  await page.reload();
  await page.waitForSelector('.cd-testo');
  await apriEsegui();
  expect((await domanda()).hasInput, 'riaperto il file, resta scritto a mano').toBe(false);
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(bersaglio), { timeout: 15000 }).toBe(false);
});

test('le porte del disco rispondono solo all\'Editor', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-codice-');
  const file = join(dir, 'x.js');
  writeFileSync(file, 'let x;\n');
  const { page } = await apriDalMenu(app, openTab, file);
  const id = new URL(page.url()).searchParams.get('f');
  const prefs = await openTab('filo://preferences/preferences.html');
  const r = await prefs.evaluate((fid) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.CODICE_LEGGI, id: fid }), id);
  expect(r && r.code).toBe('forbidden');
  const w = await prefs.evaluate((fid) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.CODICE_SCRIVI, id: fid, testo: 'rotto' }), id);
  expect(w && w.code).toBe('forbidden');
  expect(leggi(file)).toBe('let x;\n');
  // Dall'Editor si apre per percorso (la strada del trascinamento), nella stessa scheda il primo.
  const altro = join(dir, 'y.py');
  writeFileSync(altro, 'print(1)\n');
  const a = await page.evaluate((p) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.CODICE_APRI_PERCORSI, percorsi: [p], qui: true }), altro);
  expect(a.ok).toBe(true);
  expect(typeof a.primo).toBe('string');
  const letto = await page.evaluate((fid) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.CODICE_LEGGI, id: fid }), a.primo);
  expect(letto.testo).toBe('print(1)\n');
});

test('con la scelta spenta Filo non si registra come programma per i file di codice; accesa sì, e spenta si toglie', async ({ app, openTab }) => {
  const registro = () => app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/associazioniCodice.js')).registro.map((r) => r.acceso);
  });
  const prefs = await openTab('filo://preferences/preferences.html');
  const scelta = prefs.locator('#editorCodicePredefinito');
  await expect(scelta).not.toBeChecked();
  expect(await registro()).toEqual([]);
  // L'interruttore non si vede: si clicca la riga, che dice chi apre quei file.
  await prefs.locator('#doppioClicTesti').click();
  await expect(scelta).toBeChecked();
  await expect.poll(registro, { timeout: 5000 }).toEqual([true]);
  await prefs.locator('#doppioClicTesti').click();
  await expect.poll(registro, { timeout: 5000 }).toEqual([true, false]);
});

// #3496 — un archivio scaricato si apre in Filo: se ne vede l'elenco, se ne apre un file senza estrarlo, si estrae e si
// annulla, si cerca nei testi. Un archivio protetto chiede la password, un programma la conferma, un file sconosciuto dice
// cos'è. I conti e i limiti dell'estrazione: tests/unit/archivi.test.mjs.

import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { archivio, zipGrezzo } from './helpers/archivi.mjs';
import { pdf, docx, odt } from './helpers/documentiFinti.mjs';
import { xlsx } from './helpers/fogliFinti.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});
const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avviso = (page, testo) => page.locator('.ct-avviso', { hasText: testo });

// Come il doppio clic dal sistema con Filo già acceso.
async function apri(app, file) {
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), `${file} non si è aperto in Filo`);
  await page.waitForLoadState('domcontentloaded');
  return page;
}
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));

// Le copie dei file aperti da un archivio: stanno fuori dalla cartella dei dati (archivi/registro.js, cartellaCopie).
const COPIE = join(process.platform === 'linux' ? process.env.XDG_CACHE_HOME || join(homedir(), '.cache') : tmpdir(), 'filo-archivi');
const copieDi = (nome) => (existsSync(COPIE) ? readdirSync(COPIE) : []).map((d) => join(COPIE, d, nome)).filter((p) => existsSync(p));

const PRATICA = {
  'pratica/ALL_03_def_v2.pdf': pdf([['Relazione geologica del 14 marzo 2026, terreno argilloso']]),
  'pratica/lettera.txt': 'Gentile cliente, le mando la pratica.',
  'pratica/tavole/pianta.pdf': pdf([['Pianta del piano terra']]),
};

test('uno zip scaricato: dai Download all\'elenco, un file aperto senza estrarlo, estrarre e annullare', async ({ app, shell, openTab }) => {
  const zip = await archivio(join(cartellaTemporanea('filo-arc-'), 'pratica_2231.zip'), PRATICA);
  const srv = createServer((q, r) => {
    const b = readFileSync(zip);
    r.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': b.length, 'Content-Disposition': 'attachment; filename="pratica_2231.zip"' });
    r.end(b);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${srv.address().port}/pratica_2231.zip`);
    const lista = () => shell.evaluate(() => window.filoShell.downloads.list());
    await expect.poll(async () => ((await lista()).items[0] || {}).state, { timeout: 15_000 }).toBe('completed');
    const scaricato = (await lista()).items[0].savePath;
    const dl = await openTab('filo://downloads/downloads.html');
    await dl.getByText('pratica_2231.zip').first().click();
    const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'lo zip non si è aperto in Filo');

    // Una cartella sola: si parte da dentro.
    await expect(riga(page, 'pratica/ALL_03_def_v2.pdf')).toBeVisible();
    await expect(page.locator('#passi')).toContainText('pratica_2231.zip');
    await scatta(page, 'archivi-elenco');

    // Si cerca anche dentro i testi: il nome non dice «geologica».
    await page.keyboard.press('ControlOrMeta+f');
    await page.locator('#cerca').fill('geologica');
    await expect(riga(page, 'pratica/ALL_03_def_v2.pdf').locator('.ct-brano')).toContainText('14 marzo', { timeout: 15_000 });
    await scatta(page, 'archivi-cerca');
    await page.keyboard.press('Escape');

    await riga(page, 'pratica/ALL_03_def_v2.pdf').click();
    await aspettaFinestra(app, (w) => /^file:.*ALL_03_def_v2\.pdf/.test(w.url()), 'il PDF dell\'archivio non si è aperto');
    expect(existsSync(join(scaricato, '..', 'ALL_03_def_v2.pdf')), 'aprirlo non lo estrae').toBe(false);

    const dove = join(scaricato, '..', 'pratica_2231');
    await page.locator('[data-elemento="estrai"]').click();
    await expect(avviso(page, 'Estratti 3 file in «pratica_2231»')).toBeVisible({ timeout: 15_000 });
    expect(readFileSync(join(dove, 'lettera.txt'), 'utf8')).toBe(PRATICA['pratica/lettera.txt']);
    expect(existsSync(join(dove, 'tavole', 'pianta.pdf'))).toBe(true);
    await scatta(page, 'archivi-estratto');

    // Annulla toglie ciò che ha messo, e lascia ciò che l'utente ha cambiato. Anche dopo aver riaperto la pagina.
    appendFileSync(join(dove, 'lettera.txt'), ' Saluti.');
    await page.reload();
    await expect(riga(page, 'pratica/lettera.txt')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(avviso(page, 'Un file che avevi cambiato è rimasto')).toBeVisible({ timeout: 15_000 });
    expect(readdirSync(dove, { recursive: true }).filter((n) => /\.(pdf|txt)$/.test(n))).toEqual(['lettera.txt']);
  } finally { srv.closeAllConnections?.(); await new Promise((ok) => srv.close(ok)); }
});

test('un archivio dentro l\'archivio si apre come una cartella, e dal percorso si torna indietro', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const dentro = await archivio(join(dir, 'x', 'tavole.7z'), { 'pianta.txt': 'La pianta', 'sezione.txt': 'La sezione' });
  const zip = await archivio(join(dir, 'tutto.zip'), { 'leggimi.txt': 'ciao', 'tavole.7z': readFileSync(dentro) });
  const page = await apri(app, zip);
  await riga(page, 'tavole.7z').click();
  await expect(riga(page, 'pianta.txt')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#passi')).toContainText('tutto.zip');
  await page.locator('.ct-passo', { hasText: 'tutto.zip' }).click();
  await expect(riga(page, 'leggimi.txt')).toBeVisible();
});

test('un archivio protetto: la password sbagliata lo dice, quella giusta lo apre e lo estrae', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const file = await archivio(join(dir, 'segreto.7z'), { 'uno.txt': 'primo', 'due.txt': 'secondo' }, ['-pgiusta', '-mhe=on']);
  const page = await apri(app, file);
  const campo = page.locator('.ct-password input');
  await expect(campo).toBeFocused({ timeout: 15_000 });
  await campo.fill('sbagliata');
  await campo.press('Enter');
  await expect(page.locator('.ct-sbagliata')).toBeVisible({ timeout: 15_000 });
  await scatta(page, 'archivi-password');
  await campo.fill('giusta');
  await campo.press('Enter');
  await expect(riga(page, 'uno.txt')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-elemento="estrai"]').click();
  await expect(avviso(page, 'Estratti 2 file')).toBeVisible({ timeout: 15_000 });
  expect(readFileSync(join(dir, 'segreto', 'due.txt'), 'utf8')).toBe('secondo');
});

test('ogni archivio tiene la sua scheda, e un doppio clic su un file lo apre una volta sola', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const tante = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`cartella/nota ${i}.txt`, 'uno']));
  const page = await apri(app, await archivio(join(dir, 'primo.zip'), { ...tante, 'relazione.pdf': pdf([['Relazione']]) }));
  await riga(page, 'relazione.pdf').dblclick();
  await aspettaFinestra(app, (w) => /^file:.*relazione\.pdf/.test(w.url()), 'il PDF non si è aperto');
  await riga(page, 'cartella').dblclick();
  await expect(riga(page, 'cartella/nota 0.txt')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(riga(page, 'cartella/nota 0.txt'), 'il secondo clic non la richiude').toBeVisible();

  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, await archivio(join(dir, 'secondo.zip'), { 'x.txt': 'uno', 'y.txt': 'due' }));
  const aperte = (che) => indirizzi(app).then((l) => l.filter((u) => u.includes(che)).length);
  await expect.poll(() => aperte('filo://contenuto/'), { timeout: 15_000 }).toBe(2);
  expect(await aperte('relazione.pdf')).toBe(1);
  await expect(riga(page, 'relazione.pdf'), 'il primo archivio resta dov\'era').toBeVisible();

  // Il tasto dell'Aiuto apre la chat di questa pagina, che conosce i documenti, non quella della home.
  const secondo = app.windows().find((w) => w !== page && w.url().startsWith('filo://contenuto/'));
  await expect(riga(secondo, 'x.txt')).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => globalThis.__filoShortcuts.dispatch('open-help-sidebar', BrowserWindow.getAllWindows().find((w) => w._filoTabs)));
  await expect(secondo.locator('html > .sn-sidebar')).toBeVisible();
});

test('la ricerca legge ciò che Filo sa aprire, e dice cosa non ha letto', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const page = await apri(app, await archivio(join(dir, 'a.zip'), {
    dispense_finali: pdf([['Equazioni differenziali']]), 'fattura.xml': '<Fattura><Causale>consulenza</Causale></Fattura>',
    'verbale.html': '<p>assemblea straordinaria</p>', 'ALL_07.pdf': pdf([[]]),
  }));
  await page.keyboard.press('ControlOrMeta+f');
  for (const [testo, nome] of [['differenziali', 'dispense_finali'], ['consulenza', 'fattura.xml'], ['straordinaria', 'verbale.html']]) {
    await page.locator('#cerca').fill(testo);
    await expect(riga(page, nome), testo).toBeVisible({ timeout: 15_000 });
  }
  await page.locator('#cerca').fill('geologica');
  await expect(page.locator('.ct-niente')).toHaveText('Nessun file con queste parole fra quelli che ho letto.', { timeout: 15_000 });
  await expect(page.locator('.ct-fuori')).toHaveText('Non ho letto una scansione.');
  await expect(page.locator('.ct-fuori')).toHaveAttribute('title', /ALL_07\.pdf/);
  await scatta(page, 'archivi-non-letti');
});

test('ciò che non si apre in Filo ha un\'altra strada: il suo programma, o cercarne uno', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  await app.evaluate(({ shell }) => { shell.openPath = async () => 'nessun programma'; });
  const pptx = readFileSync(await archivio(join(dir, 'x', 'l.zip'), { '[Content_Types].xml': '<x/>', 'ppt/presentation.xml': '<x/>' }));
  const zip = await archivio(join(dir, 'a.zip'), { 'lezione.pptx': pptx, 'registro.txt': 'riga di registro\n'.repeat(800_000) });
  const page = await apri(app, zip);
  await riga(page, 'registro.txt').click();
  await expect(avviso(page, 'qui si aprono file fino a').getByText('Apri col suo programma')).toBeVisible({ timeout: 15_000 });
  await riga(page, 'lezione.pptx').click();
  await expect(avviso(page, 'non ha un programma').getByText('Cerca un programma per aprirlo')).toBeVisible({ timeout: 15_000 });
  await scatta(page, 'archivi-altra-strada');
  expect(readdirSync(dir).sort(), 'niente copie lasciate accanto').toEqual(['a.zip', 'x']);
});

test('«Copia» mette il file negli appunti', async ({ app }) => {
  test.skip(process.platform !== 'linux', 'Windows e Mac hanno un comando del sistema, che qui non si rilegge');
  const page = await apri(app, await archivio(join(cartellaTemporanea('filo-arc-'), 'a.zip'), { 'uno.txt': 'uno', 'due.txt': 'due' }));
  await riga(page, 'uno.txt').click({ button: 'right' });
  await menuDi(page).scegli('Copia');
  await expect(avviso(page, 'Copiato: incollalo dove vuoi.')).toBeVisible({ timeout: 15_000 });
  const copiato = await app.evaluate(async ({ clipboard }) => {
    const [c] = await clipboard.read();
    return (await c.getType('text/uri-list')).text();
  });
  expect(readFileSync(new URL(copiato.trim()), 'utf8')).toBe('uno');
});

test('una modifica a un file dell\'archivio non si perde: Filo dice che lì non si salva, ed esce con «Salva una copia»', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const page = await apri(app, await archivio(join(dir, 'a.zip'), { 'nota.txt': 'prima', 'altro.txt': 'x' }));
  await riga(page, 'nota.txt').click();
  const editor = await aspettaFinestra(app, (w) => w.url().startsWith('filo://editor/codice.html'), 'il testo non si è aperto nell\'Editor');
  await editor.locator('.cd-testo').fill('prima e dopo');
  await expect(editor.getByText('Questo file sta dentro un archivio, che non cambia.')).toBeVisible({ timeout: 15_000 });
  await expect(editor.locator('#saveState')).toHaveText('Non salvato');
  await editor.reload();
  await expect(editor.locator('.cd-testo')).toHaveValue('prima e dopo');
  const copia = join(dir, 'nota mia.txt');
  await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, copia);
  await editor.locator('.cd-testo').press('End');
  await editor.keyboard.type('.');
  await editor.getByRole('button', { name: 'Salva una copia' }).click();
  await expect.poll(() => existsSync(copia) && readFileSync(copia, 'utf8')).toBe('prima e dopo.');
});

test('un Word, un LibreOffice, un foglio e un CSV dentro un archivio si aprono nei lettori di Filo, e l\'archivio resta solo', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-arc-');
  await app.evaluate(({ shell: s }) => { globalThis.__aperti = []; s.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const interno = readFileSync(await archivio(join(dir, 'x', 'i.zip'), { 'verbale.odt': odt(['Verbale di assemblea']), 'nota.txt': 'x' }));
  const page = await apri(app, await archivio(join(dir, 'pratica.zip'), {
    'contratto.docx': docx(['Contratto di affitto']), relazione: docx(['Relazione senza estensione']), 'allegati.zip': interno,
    'listino.xlsx': xlsx([{ nome: 'Prezzi', righe: [['Voce', 'Prezzo'], ['Sedia', 12]] }]), 'spese.csv': 'Voce;Importo\nLuce;30\n',
  }));
  const conTesto = async (dove, testo) => {
    let p = null;
    await expect.poll(async () => {
      for (const w of app.windows().filter((x) => x.url().startsWith(dove))) if ((await w.locator('body').innerText().catch(() => '')).includes(testo)) p = w;
      return !!p;
    }, { message: `«${testo}» non si legge in ${dove}`, timeout: 20_000 }).toBe(true);
    return p;
  };
  await riga(page, 'contratto.docx').click();
  const contratto = await conTesto('filo://documento/', 'Contratto di affitto');
  await scatta(contratto, 'archivi-word');
  await riga(page, 'relazione').click();
  await conTesto('filo://documento/', 'Relazione senza estensione');
  await riga(page, 'spese.csv').click();
  await conTesto('filo://foglio/', 'Luce');
  await riga(page, 'listino.xlsx').click();
  const listino = await conTesto('filo://foglio/', 'Sedia');
  expect(readdirSync(dir).sort(), 'aprirli non li estrae').toEqual(['pratica.zip', 'x']);
  expect(await app.evaluate(() => globalThis.__aperti)).toEqual([]);

  // Al suo programma va una copia accanto all'archivio: quella che Filo mostra se ne va, con le modifiche fatte lì.
  await listino.getByText('Sedia').click({ button: 'right' });
  await menuDi(listino).scegli('Apri col suo programma');
  await expect(listino.getByText('Ne ho messo una copia nella cartella')).toBeVisible({ timeout: 15_000 });
  expect(await app.evaluate(() => globalThis.__aperti)).toEqual([join(dir, 'listino.xlsx')]);

  // Ciò che si scrive nel documento si ritrova riaprendolo dall'archivio, anche se la copia non c'è più.
  await contratto.locator('.dc-p').first().click();
  await contratto.keyboard.press('End');
  await contratto.keyboard.type(' a Pisa');
  await expect(contratto.locator('.dc-p').first()).toHaveText('Contratto di affitto a Pisa');
  await shell.evaluate(async (u) => { const t = (await window.filoShell.tabs.snapshot()).tabs.find((x) => x.url === u); await window.filoShell.tabs.close(t.id); }, contratto.url());
  await expect.poll(() => indirizzi(app).then((l) => l.filter((u) => u.startsWith('filo://documento/')).length)).toBe(1);
  for (const c of copieDi('contratto.docx')) rmSync(c, { force: true });
  await riga(page, 'contratto.docx').click();
  await conTesto('filo://documento/', 'Contratto di affitto a Pisa');

  await riga(page, 'allegati.zip').click();
  await riga(page, 'verbale.odt').click();
  await conTesto('filo://documento/', 'Verbale di assemblea');
});

test('il bottone di un archivio trovato in chat lo apre in Filo', async ({ app }) => {
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Pratiche');
  const zip = await archivio(join(dir, 'pratica_2231.zip'), PRATICA);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'd1', name: 'CERCA_DOCUMENTI', arguments: JSON.stringify({ cosa: 'pratica_2231' }) }] },
    { text: 'È pratica_2231.zip, nei Download.' },
  ]);
  const chat = await home(app);
  await chiedi(chat, 'dov\'è la pratica_2231?');
  const bottone = chat.locator(`.dash-file-btn[data-percorso="${zip.replace(/\\/g, '\\\\')}"]`);
  await bottone.click({ timeout: 20_000 });
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'il bottone non ha aperto l\'archivio');
  await expect(riga(page, 'pratica/lettera.txt')).toBeVisible();
});

test('di un archivio aperto in incognito non resta niente quando la finestra si chiude', async ({ app, shell }) => {
  const nome = `visita-${Date.now()}.txt`;
  const zip = await archivio(join(cartellaTemporanea('filo-arc-'), 'analisi riservate.zip'), { [nome]: 'referto riservato', 'altro.txt': 'x' });
  const ricordati = () => app.evaluate(async () => JSON.stringify((await globalThis.__filoStorage.get('sn_contenuti_aperti')) || {}));
  await shell.evaluate(() => window.filoShell.openIncognito());
  const segreta = await aspettaFinestra(app, (w) => w.url().includes('incognito=1'), 'la finestra in incognito non si è aperta');
  await expect(segreta.locator('.tab')).toHaveCount(1, { timeout: 15_000 });
  const b = await segreta.locator('#tabs').boundingBox();
  const s = await segreta.context().newCDPSession(segreta);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: b.x + b.width - 30, y: b.y + b.height / 2, data: { items: [], files: [zip], dragOperationsMask: 1 } });
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'l\'archivio non si è aperto in incognito');
  await riga(page, nome).click();
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://editor/codice.html'), 'il file non si è aperto');
  expect(copieDi(nome), 'la copia che si sta guardando c\'è').toHaveLength(1);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close(); });
  await expect.poll(() => copieDi(nome), { timeout: 10_000 }).toEqual([]);
  expect(await ricordati()).not.toContain('analisi riservate');

  // Fuori dall'incognito l'elenco lo ricorda: il controllo qui sopra guarda il posto giusto.
  await apri(app, zip);
  await expect.poll(ricordati).toContain('analisi riservate');
});

test('ciò che esce da un archivio con password non resta in chiaro sul disco quando si chiude', async ({ app, shell }) => {
  const word = `contratto-${Date.now()}.docx`;
  const file = await archivio(join(cartellaTemporanea('filo-arc-'), 'segreto.7z'), { 'uno.pdf': pdf([['Segreto']]), [word]: docx(['Segreto']), 'due.txt': 'x' }, ['-pgiusta']);
  const page = await apri(app, file);
  await expect(riga(page, 'uno.pdf')).toBeVisible({ timeout: 15_000 });
  await riga(page, 'uno.pdf').click();
  await page.locator('.ct-password input').fill('giusta');
  await page.keyboard.press('Enter');
  const doc = await aspettaFinestra(app, (w) => /^file:.*uno\.pdf/.test(w.url()), 'il PDF non si è aperto');
  const copia = fileURLToPath(doc.url().split('#')[0]);
  expect(existsSync(copia)).toBe(true);
  await riga(page, word).click();
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), 'il Word non si è aperto');
  const chiudi =(che) => shell.evaluate(async (c) => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes(c)) await window.filoShell.tabs.close(t.id); }, che);
  await chiudi('filo://contenuto/');
  await expect.poll(() => indirizzi(app).then((l) => l.some((u) => u.includes('filo://contenuto/')))).toBe(false);
  await new Promise((r) => setTimeout(r, 1500));
  expect(existsSync(copia), 'il documento aperto si legge ancora').toBe(true);
  expect(copieDi(word), 'anche il Word').toHaveLength(1);
  await chiudi('uno.pdf');
  await expect.poll(() => existsSync(copia), { timeout: 10_000 }).toBe(false);
  await chiudi('filo://documento/');
  await expect.poll(() => copieDi(word), { timeout: 10_000 }).toEqual([]);
});

test('un programma dentro l\'archivio non si estrae e non si apre senza la domanda', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const file = await archivio(join(dir, 'giochi.zip'), { 'setup.exe': `MZ${'z'.repeat(2000)}`, 'leggimi.txt': 'ciao' });
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const page = await apri(app, file);
  await expect(riga(page, 'setup.exe')).toContainText('Programma');
  await page.locator('[data-elemento="estrai"]').click();
  await expect.poll(() => confirmText(page)).toContain('setup.exe');
  await clickConfirm(page, 'cancel');
  expect(readdirSync(dir)).toEqual(['giochi.zip']);
  await riga(page, 'setup.exe').click();
  await expect.poll(() => confirmText(page)).toContain('setup.exe');
  await clickConfirm(page, 'cancel');
  expect(await app.evaluate(() => globalThis.__aperti)).toEqual([]);
  expect(readdirSync(dir)).toEqual(['giochi.zip']);
});

test('un programma che si traveste nell\'archivio, nel nome o nel contenuto, fa la domanda lo stesso', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const dati = `MZ${'z'.repeat(2000)}`;
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const aperti = () => app.evaluate(() => globalThis.__aperti);
  // Un segno che sparisce scrivendo il file: sul disco sarebbe «fattura.exe», e da solo si aprirebbe senza un clic.
  const nome = 'fattura.e\u007fxe';
  const page = await apri(app, zipGrezzo(join(dir, 'a.zip'), [{ nome, dati }]));
  await expect(riga(page, nome)).toContainText('Programma');
  await riga(page, nome).click();
  await expect.poll(() => confirmText(page)).toContain('fattura.exe');
  await clickConfirm(page, 'cancel');
  await page.locator('[data-elemento="estrai"]').click();
  await expect.poll(() => confirmText(page)).toContain('Estrarre un programma?');
  await clickConfirm(page, 'cancel');
  expect(await aperti()).toEqual([]);
  expect(readdirSync(dir)).toEqual(['a.zip']);

  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, await archivio(join(dir, 'b.zip'), { 'bolletta.pdf': dati, 'nota.txt': 'x' }));
  const altra = await aspettaFinestra(app, (w) => w !== page && w.url().startsWith('filo://contenuto/'), 'b.zip non si è aperto');
  await riga(altra, 'bolletta.pdf').click();
  await expect.poll(() => confirmText(altra)).toContain('Aprire un programma?');
  expect(await aperti()).toEqual([]);
  await clickConfirm(altra);
  await expect.poll(aperti).toEqual([join(dir, 'bolletta.pdf')]);
});

test('ciò che la chat apre fuori da Filo aspetta il sì dell\'utente; ciò che si apre in Filo no', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const aperti = () => app.evaluate(() => globalThis.__aperti);
  const docx = readFileSync(await archivio(join(dir, 'x', 'l.zip'), { '[Content_Types].xml': '<x/>', 'word/document.xml': '<w:document/>' }));
  const page = await apri(app, await archivio(join(dir, 'a.zip'), { 'contratto.docm': docx, 'pianta.pdf': pdf([['Pianta']]) }));
  await expect(riga(page, 'contratto.docm')).toBeVisible();
  // Le azioni che il modello manda alla pagina con la sua risposta.
  const chiede = (azione) => page.evaluate((a) => window.SN_AIUTO_APP.applica([a], new URLSearchParams(location.search).get('id')), azione);
  for (const op of ['apri', 'programma']) {
    expect(await chiede({ op, nome: 'contratto.docm' })).toBe(1);
    await expect.poll(() => confirmText(page), op).toContain('contratto.docm');
    expect(await aperti(), op).toEqual([]);
    await clickConfirm(page, 'cancel');
  }
  expect(readdirSync(dir).sort()).toEqual(['a.zip', 'x']);
  await chiede({ op: 'apri', nome: 'contratto.docm' });
  await expect.poll(() => confirmText(page)).toContain('contratto.docm');
  await clickConfirm(page);
  await expect.poll(aperti).toEqual([join(dir, 'contratto.docm')]);
  await chiede({ op: 'apri', nome: 'pianta.pdf' });
  await aspettaFinestra(app, (w) => /^file:.*pianta\.pdf/.test(w.url()), 'il PDF non si è aperto');

  // Un archivio interno si apre in Filo, e il suo unico file da solo: la domanda resta.
  const interno = readFileSync(await archivio(join(dir, 'x', 'i.zip'), { 'accordo.docm': docx }));
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, await archivio(join(dir, 'b.zip'), { 'allegato.zip': interno, 'leggimi.txt': 'x' }));
  const altra = await aspettaFinestra(app, (w) => w !== page && w.url().startsWith('filo://contenuto/'), 'b.zip non si è aperto');
  await expect(riga(altra, 'allegato.zip')).toBeVisible();
  await altra.evaluate(() => { window.SN_AIUTO_APP.applica([{ op: 'apri', nome: 'allegato.zip' }], new URLSearchParams(location.search).get('id')); });
  await expect.poll(() => confirmText(altra).catch(() => ''), { timeout: 15_000 }).toContain('accordo.docm');
  expect(await aperti()).toEqual([join(dir, 'contratto.docm')]);
  await clickConfirm(altra);
  await expect.poll(aperti).toEqual([join(dir, 'contratto.docm'), join(dir, 'accordo.docm')]);
});

test('un file col nome sbagliato si apre lo stesso; uno sconosciuto dice cos\'è', async ({ app }) => {
  const dir = cartellaTemporanea('filo-arc-');
  const senza = join(dir, 'dispense_finali');
  writeFileSync(senza, pdf([['Dispense del corso']]));
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, senza);
  await aspettaFinestra(app, (w) => /^file:.*dispense_finali\.pdf/.test(w.url()), 'il PDF senza estensione non si è aperto come PDF');
  expect(readdirSync(dir), 'l\'originale non si rinomina').toEqual(['dispense_finali']);

  // Uno nuovo, ancora vuoto, si apre per scriverci.
  const nuovo = join(dir, 'appunti nuovi.txt');
  writeFileSync(nuovo, '');
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, nuovo);
  await expect.poll(() => indirizzi(app).then((l) => l.join(' ')), { timeout: 15_000 }).toContain('filo://editor/codice.html');

  const dwg = join(dir, 'pianta.dwg');
  writeFileSync(dwg, Buffer.concat([Buffer.from('AC1032'), Buffer.alloc(4000, 7)]));
  const page = await apri(app, dwg);
  await expect(page.locator('.ct-frase')).toContainText('pianta.dwg');
  await expect(page.locator('.ct-frase .filo-spiega')).toContainText('AutoCAD');
  await scatta(page, 'archivi-sconosciuto');
  await page.locator('.ct-frase').click({ button: 'right', position: { x: 5, y: 10 } });
  await expect(menuDi(page).voce('Copia').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await app.evaluate(({ shell }) => { shell.openPath = async () => 'nessun programma'; });
  await page.locator('.ct-tasto', { hasText: 'Apri col suo programma' }).click();
  await expect(page.locator('.ct-tasto', { hasText: 'Cerca un programma per aprirlo' })).toBeVisible();
  expect(basename(dwg)).toBe('pianta.dwg');
});

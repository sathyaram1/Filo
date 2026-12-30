// #3496, giro 4: nomi con le barre di Windows, schede, scelte, p7m trascinato, file ignoti.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio, zipGrezzo } from '../../helpers/archivi.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { xlsx } from '../../helpers/fogliFinti.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avviso = (page) => page.locator('.ct-avviso').first();
const estrai = (page) => page.locator('[data-strumento="estrai"]').click();
const apriCon = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const paginaDelContenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await apriCon(app, file); return paginaDelContenuto(app); }
async function cerca(page, testo) { await page.keyboard.press('ControlOrMeta+f'); await page.locator('#cerca').fill(testo); }

test('r1 uno zip coi nomi scritti con le barre rovesciate si estrae intero e i suoi file si aprono', async ({ app }) => {
  const dir = cartellaInCasa('filo-v4-');
  const zip = join(dir, 'pratica.zip');
  zipGrezzo(zip, [{ nome: 'doc\\relazione.pdf', dati: pdf([['Terreno argilloso']]) }, { nome: 'doc\\sub\\nota.txt', dati: 'ciao' }, { nome: 'leggimi.txt', dati: 'ciao' }]);
  const page = await apri(app, zip);
  await expect(riga(page, 'doc/relazione.pdf')).toBeVisible();
  await estrai(page);
  await expect(avviso(page)).toContainText('Estratti 3 file');
  expect(existsSync(join(dir, 'pratica', 'doc', 'relazione.pdf'))).toBe(true);
  await riga(page, 'doc/relazione.pdf').click();
  await aspettaFinestra(app, (w) => /^file:.*relazione\.pdf/.test(w.url()), 'il PDF non si è aperto');
});

test('r2 uno zip lasciato sulla fila delle schede si apre in una scheda', async ({ app, shell }) => {
  const zip = await archivio(join(cartellaInCasa('filo-v4-'), 'roba.zip'), { 'a/uno.txt': '1', 'b/due.txt': '2' });
  await home(app);
  const s = await shell.context().newCDPSession(shell);
  const box = await shell.locator('.tab').first().boundingBox();
  const data = { items: [], files: [zip], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data });
  await paginaDelContenuto(app);
});

test('r3 scelti un file e uno dentro un archivio interno, «Estrai» li porta fuori tutti e due', async ({ app }) => {
  const dir = cartellaInCasa('filo-v4-');
  const interno = await archivio(join(dir, 'x', 'interno.zip'), { 'dentro.txt': 'argilloso', 'k.txt': 'x' });
  const page = await apri(app, await archivio(join(dir, 'misto.zip'), { 'fuori.txt': 'argilloso', 'interno.zip': readFileSync(interno), 'altro.txt': 'x' }));
  await expect(riga(page, 'fuori.txt')).toBeVisible();
  await cerca(page, 'argilloso');
  for (const n of ['fuori.txt', 'interno.zip › dentro.txt']) await riga(page, n).click({ modifiers: ['ControlOrMeta'], timeout: 15_000 });
  await estrai(page);
  await expect(avviso(page)).toContainText('Estratti 2 file');
});

test('r4 con una scelta nascosta dalla ricerca, «Estrai» non la tocca di nascosto', async ({ app }) => {
  const dir = cartellaInCasa('filo-v4-');
  const page = await apri(app, await archivio(join(dir, 'due.zip'), { 'fuori.txt': 'uno', 'altro.txt': 'due' }));
  await riga(page, 'altro.txt').click({ modifiers: ['ControlOrMeta'] });
  await cerca(page, 'fuori');
  await expect(riga(page, 'altro.txt')).toHaveCount(0);
  await expect(riga(page, 'fuori.txt')).toBeVisible();
  await estrai(page);
  await expect(avviso(page)).toContainText(/Estratt/);
  await expect(avviso(page)).not.toContainText('Estratto «altro.txt»');
});

test('r5 un documento firmato trascinato dall\'elenco esce leggibile', async ({ app }) => {
  const dir = cartellaInCasa('filo-v4-');
  const f = (n) => join(dir, n);
  writeFileSync(f('d.pdf'), pdf([['Domanda']]));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('k.pem'), '-out', f('c.pem'), '-days', '9', '-subj', '/CN=Mario Rossi'], { stdio: 'ignore' });
  execFileSync('openssl', ['smime', '-sign', '-binary', '-nodetach', '-outform', 'DER', '-in', f('d.pdf'), '-signer', f('c.pem'), '-inkey', f('k.pem'), '-out', f('d.p7m')], { stdio: 'ignore' });
  const page = await apri(app, await archivio(f('pratica.zip'), { 'domanda.pdf.p7m': readFileSync(f('d.p7m')), 'nota.txt': 'x' }));
  await expect(riga(page, 'domanda.pdf.p7m')).toBeVisible();
  await app.evaluate(({ webContents }) => { globalThis.__tr = []; for (const wc of webContents.getAllWebContents()) wc.startDrag = (x) => { globalThis.__tr.push(...(x.files || [x.file])); }; });
  const b = await riga(page, 'domanda.pdf.p7m').boundingBox();
  await page.mouse.move(b.x + 60, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 90, b.y + 60, { steps: 6 });
  await expect.poll(() => app.evaluate(() => globalThis.__tr.length)).toBe(1);
  await page.mouse.up();
  expect(await app.evaluate(() => globalThis.__tr[0])).toMatch(/domanda\.pdf$/);
});

for (const [cosa, dati] of [['di pochi byte', Buffer.from([1, 2, 3, 0, 5])], ['con del testo dentro', Buffer.from(`${'giocatore Marco livello 3 '.repeat(100)}\0\0\0fine`)]]) {
  test(`r6 un file non riconosciuto ${cosa} mostra la pagina che dice cos'è`, async ({ app }) => {
    const file = join(cartellaInCasa('filo-v4-'), 'partita.zzz');
    writeFileSync(file, dati);
    const page = await apri(app, file);
    await expect(page.locator('body')).toContainText('Non riconosco');
  });
}

const FOGLIO = xlsx([{ nome: 'Lavori', righe: [['Voce', 'Prezzo'], ['Massetto', { n: 850.5, s: 1 }]] }]);
for (const [nome, dati, dentro] of [['listino.xlsx', FOGLIO, 'Massetto'], ['spese.csv', 'Voce;Euro\nPane;10\nLatte;20\n', 'Latte']]) {
  test(`r8 ${nome} dentro un archivio si apre nel lettore dei fogli`, async ({ app }) => {
    await app.evaluate(({ shell }) => { shell.openPath = async () => ''; });
    const page = await apri(app, await archivio(join(cartellaInCasa('filo-v4-'), 'pratica.zip'), { [nome]: dati, 'nota.txt': 'ciao' }));
    await riga(page, nome).click();
    const foglio = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foglio/'), `${nome} non si è aperto nel lettore dei fogli`);
    await expect(foglio.locator('.fg-corpo')).toContainText(dentro);
  });
}

test('r9 un PDF scaricato col nome di un foglio si apre come PDF', async ({ app, shell, openTab }) => {
  const srv = createServer((q, r) => {
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="fattura.xlsx"' });
    r.end(pdf([['Fattura di marzo']]));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${srv.address().port}/fattura.xlsx`);
    await expect.poll(async () => ((await shell.evaluate(() => window.filoShell.downloads.list())).items[0] || {}).state, { timeout: 15_000 }).toBe('completed');
    const dl = await openTab('filo://downloads/downloads.html');
    await dl.getByText('fattura.xlsx').first().click();
    await aspettaFinestra(app, (w) => /^file:.*fattura.*\.pdf/.test(w.url()), 'il PDF col nome di un foglio non si è aperto come PDF');
  } finally { srv.close(); }
});

test('r7 un file rovinato in un archivio che si legge: il clic non dà la colpa all\'archivio intero', async ({ app }) => {
  const zip = join(cartellaInCasa('filo-v4-'), 'mezzo.zip');
  zipGrezzo(zip, [{ nome: 'buono.txt', dati: 'sano' }, { nome: 'guasto.txt', dati: 'QUIGUASTO' }]);
  const b = readFileSync(zip);
  b.write('XXXX', b.indexOf('QUIGUASTO'));
  writeFileSync(zip, b);
  const page = await apri(app, zip);
  await riga(page, 'guasto.txt').click();
  await expect(avviso(page)).toContainText('guasto.txt');
});

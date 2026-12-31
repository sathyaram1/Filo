// #3496, giro 6: esplorazione, seconda parte.

import { existsSync, readFileSync, readdirSync, writeFileSync, rmSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio, zipGrezzo } from '../../helpers/archivi.mjs';
import { pdf, docx, zip as zipFinto } from '../../helpers/documentiFinti.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { modelloFinto, home, chiedi } from '../../helpers/chatFinta.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avviso = (page) => page.locator('.ct-avviso').first();
const estrai = (page) => page.locator('[data-elemento="estrai"]').click();
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/g6-${nome}.png` }).catch(() => {});
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const righe = (page) => page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome));
const avvisiDi = async (page) => JSON.stringify(await page.locator('.ct-avviso').allInnerTexts());
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const dove = () => cartellaInCasa('g6-');
const EXE = `MZ${'x'.repeat(2000)}`;
const domanda = (p) => confirmText(p).catch(() => '-');

test('y1 tema scuro, scelta, «+», riavvio della pagina, hover', async ({ app }) => {
  const d = dove();
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'relazione geologica.pdf': pdf([['a']]), 'setup.exe': EXE, 'foto/casa.png': readFileSync('assets/icons/icon-32.png'), 'foto/b.txt': 'x', 'note.txt': 'x' }));
  await expect(riga(page, 'foto/b.txt')).toBeVisible();
  await riga(page, 'note.txt').click({ modifiers: ['ControlOrMeta'] });
  await riga(page, 'foto/b.txt').hover();
  await pausa(900);
  await scatta(page, 'scuro');
  await page.locator('.cs-piu').click();
  await pausa(300);
  await scatta(page, 'scuro-piu');
  await page.keyboard.press('Escape');
  await riga(page, 'foto').click();
  await expect(riga(page, 'foto/b.txt')).toHaveCount(0);
  await pausa(800);
  await page.reload();
  await expect(riga(page, 'note.txt')).toBeVisible();
  console.log('Y1 cartella resta chiusa', (await righe(page)).includes('foto/b.txt') === false, 'hover', await riga(page, 'note.txt').getAttribute('title'));
});

test('y2 un epub e un pptx veri, .docx con un nome sbagliato dentro', async ({ app }) => {
  const d = dove();
  const avvisi = await spiaAvvisiDellaBarra(app);
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  zipGrezzo(join(d, 'libro.epub'), [{ nome: 'mimetype', dati: 'application/epub+zip' }, { nome: 'META-INF/container.xml', dati: '<x/>' }, { nome: 'OEBPS/a.xhtml', dati: '<p>x</p>' }]);
  zipGrezzo(join(d, 'libro'), [{ nome: 'mimetype', dati: 'application/epub+zip' }, { nome: 'META-INF/container.xml', dati: '<x/>' }]);
  for (const n of ['libro.epub', 'libro']) {
    await lancia(app, join(d, n));
    await pausa(3000);
    const w = app.windows().filter((x) => x.url().startsWith('filo://contenuto/')).pop();
    console.log('Y2', n, await indirizzi(app), w ? JSON.stringify((await w.locator('body').innerText()).slice(0, 200)) : '', JSON.stringify((await avvisi.tutti()).map((a) => a.text)));
  }
  console.log('Y2 aperti', await app.evaluate(() => globalThis.__aperti));
});

test('y3 dalla chat: estrarre, copiare, aprire un programma chiede; nome inventato lo dice', async ({ app }) => {
  const d = dove();
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'setup.exe': EXE, 'nota.txt': 'x', 'c/uno.txt': '1', 'c/due.txt': '2' }));
  await expect(riga(page, 'nota.txt')).toBeVisible();
  const chiede = (azione) => page.evaluate((a) => Promise.race([window.SN_AIUTO_APP.applica([a], new URLSearchParams(location.search).get('id')), new Promise((r) => setTimeout(() => r('…'), 1500))]), azione);
  for (const a of [{ op: 'estrai' }, { op: 'estrai', nomi: ['setup.exe'] }, { op: 'copia', nomi: ['setup.exe'] }, { op: 'apri', nome: 'setup.exe' }, { op: 'programma', nome: 'nota.txt' }, { op: 'apri', nome: 'non esiste.txt' }, { op: 'estrai', nomi: ['non esiste.txt'] }, { op: 'estrai', nomi: ['c'] }, { op: 'cerca', testo: 'uno' }, { op: 'ordina', per: 'nome' }, { op: 'boh' }]) {
    const r = await chiede(a);
    await pausa(600);
    console.log('Y3', JSON.stringify(a), '=>', JSON.stringify(r), '| domanda:', JSON.stringify(await domanda(page)), '|', await avvisiDi(page), readdirSync(d), await app.evaluate(() => globalThis.__aperti));
    await clickConfirm(page, 'cancel').catch(() => {});
    await pausa(300);
  }
});

test('y4 password: estrai, cerca, trascina, annulla, riprova', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 's.zip'), { 'uno.txt': 'geologica', 'due.txt': 'x', 'c/tre.txt': 'y' }, ['-pgiusta']));
  await expect(riga(page, 'uno.txt')).toBeVisible();
  await estrai(page);
  await pausa(800);
  await scatta(page, 'password');
  console.log('Y4', JSON.stringify(await page.locator('body').innerText()));
  await page.keyboard.press('Escape');
  await pausa(400);
  console.log('Y4 dopo Esc', JSON.stringify(await page.locator('body').innerText()), await righe(page));
  if (!(await page.locator('.ct-password input').count())) await estrai(page);
  const campo = page.locator('.ct-password input');
  await campo.fill(''); await campo.press('Enter'); await pausa(500);
  await campo.fill('sbagliata'); await campo.press('Enter'); await pausa(1500);
  console.log('Y4 sbagliata', JSON.stringify(await page.locator('body').innerText()), readdirSync(d));
  await campo.fill('giusta'); await campo.press('Enter');
  await pausa(2500);
  console.log('Y4 giusta', await avvisiDi(page), readdirSync(d, { recursive: true }));
  await page.keyboard.press('ControlOrMeta+f'); await page.locator('#cerca').fill('geologica');
  await expect(riga(page, 'uno.txt')).toBeVisible({ timeout: 10_000 });
});

test('y5 incognito, chiudi e riapri scheda, riavvio della pagina a file sparito e cambiato', async ({ app, shell }) => {
  const d = dove();
  const z = await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  const page = await apri(app, z);
  await expect(riga(page, 'uno.txt')).toBeVisible();
  await shell.evaluate(async () => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes('filo://contenuto/')) await window.filoShell.tabs.close(t.id); });
  await pausa(800);
  await app.evaluate(({ BrowserWindow }) => globalThis.__filoShortcuts.dispatch('reopen-tab', BrowserWindow.getAllWindows().find((w) => w._filoTabs)));
  await pausa(2000);
  console.log('Y5 riaperta', await indirizzi(app));
  const p2 = app.windows().find((w) => w.url().startsWith('filo://contenuto/'));
  if (p2) {
    console.log('Y5', await righe(p2));
    writeFileSync(z, readFileSync(await archivio(join(d, 'x', 'b.zip'), { 'nuovo.txt': 'n', 'altro.txt': 'a' })));
    await p2.reload(); await pausa(1500);
    console.log('Y5 cambiato', await righe(p2));
    rmSync(z);
    await riga(p2, (await righe(p2))[0]).click(); await pausa(1200);
    console.log('Y5 sparito clic', await avvisiDi(p2));
    await p2.reload(); await pausa(1500);
    console.log('Y5 sparito', JSON.stringify(await p2.locator('body').innerText()));
    await scatta(p2, 'sparito');
  }
});

test('y6 la chat della home e una pagina «Archivi» spenta', async ({ app }) => {
  const d = dove();
  const z = await archivio(join(d, 'dati.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  const h = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'scheda', arguments: JSON.stringify({ azione: 'apri', url: z }) }] },
    { text: 'Aperto.' },
  ]);
  await chiedi(h, `apri ${z}`);
  const p = await contenuto(app);
  await expect(riga(p, 'uno.txt')).toBeVisible();
  const chiavi = await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return Object.keys(s).filter((k) => /archiv|contenut/i.test(k)).map((k) => [k, s[k]]); });
  console.log('Y6', JSON.stringify(chiavi));
});

test('y7 tastiera: frecce, Invio, Tab; clic centrale e Maiusc', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'a.pdf': pdf([['a']]), 'b.txt': '1', 'c.txt': '2', 'd.txt': '3' }));
  await expect(riga(page, 'b.txt')).toBeVisible();
  await page.keyboard.press('Tab'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  console.log('Y7 fuoco', await page.evaluate(() => document.activeElement.outerHTML.slice(0, 200)));
  await riga(page, 'b.txt').click({ modifiers: ['ControlOrMeta'] });
  await riga(page, 'd.txt').click({ modifiers: ['Shift'] });
  await pausa(300);
  console.log('Y7 scelti', await page.locator('.ct-riga').evaluateAll((l) => l.map((x) => [x.dataset.nome, x.className, x.getAttribute('aria-selected')])));
  await scatta(page, 'scelti');
  await estrai(page); await pausa(1200);
  console.log('Y7', await avvisiDi(page), readdirSync(d, { recursive: true }));
});

test('y8 file da un archivio interno cambiato nell\'Editor; annulla dopo aver spostato', async ({ app }) => {
  const d = dove();
  const interno = readFileSync(await archivio(join(d, 'x', 'i.zip'), { 'dentro.txt': 'argilloso', 'k.docx': docx(['Verbale argilloso']) }));
  const page = await apri(app, await archivio(join(d, 'fuori.zip'), { 'i.zip': interno, 'z.txt': 'x' }));
  await expect(riga(page, 'z.txt')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+f'); await page.locator('#cerca').fill('argilloso');
  await pausa(3000);
  console.log('Y8', await righe(page));
  await scatta(page, 'cerca-interno');
  await riga(page, 'i.zip › k.docx').click();
  await pausa(3000);
  console.log('Y8', await indirizzi(app), await avvisiDi(page), readdirSync(d));
});

test('y9 un .docx dei Download si apre nella pagina dei documenti, uno dentro lo zip no', async ({ app }) => {
  const d = dove();
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'contratto.docx': docx(['Contratto di prova']), 'nota.odt': 'x', 'n.txt': 'x' }));
  await riga(page, 'contratto.docx').click();
  await pausa(3000);
  console.log('Y9', await indirizzi(app), await avvisiDi(page), await app.evaluate(() => globalThis.__aperti), readdirSync(d));
  await scatta(page, 'docx-avviso');
});

test('y10 due strade insieme: aprire mentre estrae, doppio Estrai veloce, Annulla due volte', async ({ app }) => {
  const d = dove();
  const f = {}; for (let i = 0; i < 300; i++) f[`c${i % 7}/f ${i}.txt`] = `riga ${i}`;
  const page = await apri(app, await archivio(join(d, 'a.zip'), f));
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  const e = page.locator('[data-elemento="estrai"]');
  await e.dblclick(); await pausa(3000);
  console.log('Y10', readdirSync(d), await avvisiDi(page));
  const a = page.getByRole('button', { name: 'Annulla' }).first();
  await a.dblclick().catch(() => {}); await pausa(2500);
  console.log('Y10', readdirSync(d), await avvisiDi(page));
  await page.keyboard.press('ControlOrMeta+z'); await pausa(2000);
  console.log('Y10', readdirSync(d), await avvisiDi(page));
});

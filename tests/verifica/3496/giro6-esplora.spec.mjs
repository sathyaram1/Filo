// #3496, giro 6: esplorazione.

import { existsSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { crc32 } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio, zipGrezzo } from '../../helpers/archivi.mjs';
import { pdf, docx } from '../../helpers/documentiFinti.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avviso = (page) => page.locator('.ct-avviso').first();
const estrai = (page) => page.locator('[data-elemento="estrai"]').click();
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/g6-${nome}.png` }).catch(() => {});
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const testo = (page) => page.locator('body').innerText();
const righe = (page) => page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const dove = () => cartellaInCasa('g6-');

// Un RAR5 senza compressione, scritto a mano.
function vint(n) { const o = []; do { let b = n & 127; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return Buffer.from(o); }
function blocco(corpo, dati = Buffer.alloc(0)) {
  const conMisura = Buffer.concat([vint(corpo.length), corpo]);
  const c = Buffer.alloc(4); c.writeUInt32LE(crc32(conMisura));
  return Buffer.concat([c, conMisura, dati]);
}
function rar(percorso, file) {
  const p = [Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0]), blocco(Buffer.concat([vint(1), vint(0), vint(0)]))];
  for (const [nome, d] of Object.entries(file)) {
    const dati = Buffer.from(d); const n = Buffer.from(nome); const c = Buffer.alloc(4); c.writeUInt32LE(crc32(dati));
    p.push(blocco(Buffer.concat([vint(2), vint(2), vint(dati.length), vint(4), vint(dati.length), vint(0o100644), c, vint(0), vint(1), vint(n.length), n]), dati));
  }
  p.push(blocco(Buffer.concat([vint(5), vint(0), vint(0)])));
  writeFileSync(percorso, Buffer.concat(p));
  return percorso;
}

test('x1 un rar: elenco, apertura, estrazione', async ({ app }) => {
  const d = dove();
  const page = await apri(app, rar(join(d, 'pratica.rar'), { 'a/relazione.pdf': pdf([['Terreno argilloso']]), 'a/nota è bella.txt': 'ciao', 'b.txt': 'b' }));
  await expect(riga(page, 'a/relazione.pdf')).toBeVisible({ timeout: 15_000 });
  await scatta(page, 'rar');
  await riga(page, 'a/relazione.pdf').click();
  await aspettaFinestra(app, (w) => /^file:.*relazione\.pdf/.test(w.url()), 'il PDF non si è aperto');
  await estrai(page);
  await expect(avviso(page)).toContainText('Estratti 3 file');
  console.log('X1', await avviso(page).innerText(), readdirSync(join(d, 'pratica'), { recursive: true }));
});

test('x2 archivi strani: tar.gz, tar, gz, vuoto, troncato, 7z in parti', async ({ app }) => {
  const d = dove();
  execFileSync('sh', ['-c', `mkdir t && echo uno > t/uno.txt && echo due > t/due.txt && tar czf dati.tar.gz t && tar cf dati.tar t && cp t/uno.txt nota.txt && gzip nota.txt && tar cjf dati.tar.bz2 t || true`], { cwd: d });
  zipGrezzo(join(d, 'vuoto.zip'), []);
  const z = readFileSync(await archivio(join(d, 'intero.zip'), { 'uno.pdf': pdf([['uno']]), 'grosso.bin': randomBytes(300000), 'z.txt': 'fine' }));
  writeFileSync(join(d, 'tronco.zip'), z.subarray(0, 200000));
  const s = await archivio(join(d, 'p.7z'), { 'uno.txt': 'primo', 'grosso.bin': randomBytes(300000) });
  const b = readFileSync(s);
  writeFileSync(join(d, 'parti.7z.001'), b.subarray(0, 100000)); writeFileSync(join(d, 'parti.7z.003'), b.subarray(200000));
  writeFileSync(join(d, 'tutte.7z.001'), b.subarray(0, 100000)); writeFileSync(join(d, 'tutte.7z.002'), b.subarray(100000, 200000)); writeFileSync(join(d, 'tutte.7z.003'), b.subarray(200000));
  const viste = new Set();
  for (const f of ['dati.tar.gz', 'dati.tar', 'nota.txt.gz', 'vuoto.zip', 'tronco.zip', 'parti.7z.001', 'tutte.7z.001']) {
    if (!existsSync(join(d, f))) continue;
    await lancia(app, join(d, f));
    await pausa(3000);
    const w = app.windows().filter((x) => x.url().startsWith('filo://contenuto/') && !viste.has(x)).pop();
    if (w) { viste.add(w); console.log('X2', f, '=>', JSON.stringify(await righe(w)), JSON.stringify((await testo(w)).slice(0, 300))); await scatta(w, `strano-${f}`); } else console.log('X2', f, '=> nessuna pagina', await indirizzi(app));
  }
});

test('x3 un archivio da 140 MB: tempi', async ({ app }) => {
  const d = dove();
  const f = {};
  for (let i = 0; i < 60; i++) f[`pratica/c${i % 6}/doc ${i}.${i % 3 ? 'bin' : 'pdf'}`] = i % 3 ? randomBytes(3.4e6) : pdf([[`Documento ${i} relazione`]]);
  const z = await archivio(join(d, 'pratica_2231.zip'), f, ['-mx=1']);
  console.log('X3 MB', statSync(z).size / 1e6);
  await app.evaluate(() => 1);
  const t = Date.now();
  await lancia(app, z);
  const page = await contenuto(app);
  await expect(page.locator('.ct-riga').first()).toBeVisible({ timeout: 20_000 });
  console.log('X3 elenco ms', Date.now() - t);
  const t2 = Date.now();
  await estrai(page);
  await expect(avviso(page)).toContainText('Estratti 60 file', { timeout: 60_000 });
  console.log('X3 estratto ms', Date.now() - t2);
});

test('x4 nomi: HTML, emoji, lunghi, due uguali, «..», assoluti', async ({ app }) => {
  const d = dove();
  const z = zipGrezzo(join(d, 'n.zip'), [
    { nome: '<img src=x onerror=alert(1)>.txt', dati: 'a' }, { nome: '😀 festa.txt', dati: 'b' }, { nome: `${'lungo '.repeat(60)}.txt`, dati: 'c' },
    { nome: 'doppio.txt', dati: 'd1' }, { nome: 'doppio.txt', dati: 'd2' }, { nome: '../../fuori.txt', dati: 'e' }, { nome: '/etc/assoluto.txt', dati: 'f' }, { nome: 'C:\\Windows\\win.txt', dati: 'g' }, { nome: 'Doppio.TXT', dati: 'h' }, { nome: ' .txt', dati: 'i' }, { nome: 'con.txt', dati: 'l' },
  ]);
  const page = await apri(app, z);
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  console.log('X4', JSON.stringify(await righe(page)));
  await scatta(page, 'nomi');
  await estrai(page);
  await expect(avviso(page)).toContainText('Estratti', { timeout: 15_000 });
  console.log('X4', await avviso(page).innerText(), readdirSync(d, { recursive: true }));
  await scatta(page, 'nomi-estratti');
  await page.keyboard.press('ControlOrMeta+z');
  await pausa(1500);
  console.log('X4 dopo annulla', await avviso(page).innerText(), readdirSync(d, { recursive: true }));
});

test('x5 estrarre due volte, un file solo dal menu, «Estrai in…», annulla dalla pagina', async ({ app }) => {
  const d = dove(); const e = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'c/due.txt': '2' }));
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, e);
  await estrai(page); await pausa(1200); await estrai(page); await pausa(1200);
  console.log('X5', readdirSync(d), JSON.stringify(await page.locator('.ct-avviso').allInnerTexts()));
  await riga(page, 'uno.txt').click({ button: 'right' });
  await pausa(500);
  console.log('X5 menu file', await menuDi(page).nomi());
  await scatta(page, 'menu-file');
  await menuDi(page).scegli('Estrai in…');
  await pausa(1500);
  console.log('X5', readdirSync(e), JSON.stringify(await page.locator('.ct-avviso').allInnerTexts()));
  await riga(page, 'c').click({ button: 'right' });
  await pausa(500);
  console.log('X5 menu cartella', await menuDi(page).nomi());
  await page.keyboard.press('Escape');
  await page.locator('.ct-passo').first().click({ button: 'right' });
  await pausa(500);
  console.log('X5 menu nome', await menuDi(page).nomi());
  await page.keyboard.press('Escape');
});

test('x6 un file da dentro un archivio con lettori nuovi: docx, foto, video, html', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'lettera.docx': docx(['Gentile cliente']), 'pag/index.html': '<h1>Ciao</h1><img src="f.png"><a href="b.html">b</a>', 'pag/b.html': '<h1>B</h1>', 'pag/f.png': readFileSync('assets/icons/icon-32.png'), 'x.epub': 'PK' }));
  await expect(riga(page, 'lettera.docx')).toBeVisible();
  for (const n of ['lettera.docx', 'pag/index.html', 'pag/f.png']) {
    if (!(await riga(page, n).count())) await riga(page, 'pag').click();
    const prima = (await indirizzi(app)).length;
    await riga(page, n).click();
    await pausa(3500);
    const dopo = await indirizzi(app);
    console.log('X6', n, dopo.slice(prima), JSON.stringify(await page.locator('.ct-avviso').allInnerTexts()), readdirSync(d));
    await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs.find((x) => x.url.startsWith('filo://contenuto/')).id); });
  }
  const doc = app.windows().find((w) => w.url().startsWith('filo://documento/'));
  if (doc) await scatta(doc, 'docx-da-zip');
});

test('x7 p7m fuori e dentro, e la riga di firma', async ({ app }) => {
  const d = dove(); const f = (n) => join(d, n);
  writeFileSync(f('d.pdf'), pdf([['Domanda']]));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f('k.pem'), '-out', f('c.pem'), '-days', '9', '-subj', '/CN=Mario Rossi'], { stdio: 'ignore' });
  execFileSync('openssl', ['smime', '-sign', '-binary', '-nodetach', '-outform', 'DER', '-in', f('d.pdf'), '-signer', f('c.pem'), '-inkey', f('k.pem'), '-out', f('domanda.pdf.p7m')], { stdio: 'ignore' });
  const avvisi = await spiaAvvisiDellaBarra(app);
  await lancia(app, f('domanda.pdf.p7m'));
  await pausa(4000);
  console.log('X7', await indirizzi(app), JSON.stringify((await avvisi.tutti()).map((a) => a.text)));
  for (const w of app.windows()) if (/domanda|contenuto/.test(w.url())) await scatta(w, `p7m-${w.url().slice(0, 8).replace(/\W/g, '')}`);
  writeFileSync(f('rotto.pdf.p7m'), 'non sono una firma');
  await lancia(app, f('rotto.pdf.p7m'));
  await pausa(3000);
  console.log('X7 rotto', await indirizzi(app), JSON.stringify((await avvisi.tutti()).map((a) => a.text)));
});

test('x8 file sconosciuti: vuoto, binario, senza nome, ppt vecchio, epub, pptx', async ({ app }) => {
  const d = dove(); const f = (n) => join(d, n);
  const avvisi = await spiaAvvisiDellaBarra(app);
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  writeFileSync(f('vuoto.pdf'), ''); writeFileSync(f('boh'), randomBytes(5000)); writeFileSync(f('misterioso.qwe'), randomBytes(5000));
  writeFileSync(f('vecchio.ppt'), Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(4000)]));
  await archivio(f('l.zip'), { mimetype: 'application/epub+zip', 'META-INF/container.xml': '<x/>' });
  writeFileSync(f('libro.epub'), readFileSync(f('l.zip')));
  await archivio(f('p.zip'), { '[Content_Types].xml': '<x/>', 'ppt/presentation.xml': '<x/>' });
  writeFileSync(f('lezione.pptx'), readFileSync(f('p.zip')));
  const viste = new Set();
  for (const n of ['vuoto.pdf', 'boh', 'misterioso.qwe', 'vecchio.ppt', 'libro.epub', 'lezione.pptx']) {
    await lancia(app, f(n));
    await pausa(2500);
    const w = app.windows().filter((x) => x.url().startsWith('filo://contenuto/') && !viste.has(x)).pop();
    if (w) { viste.add(w); console.log('X8', n, JSON.stringify((await testo(w)).slice(0, 300))); await scatta(w, `ignoto-${n}`); } else console.log('X8', n, 'nessuna pagina', await indirizzi(app), JSON.stringify((await avvisi.tutti()).map((a) => a.text)));
  }
  console.log('X8 aperti', await app.evaluate(() => globalThis.__aperti));
});

test('x9 la casella: testi al modello, estrai, chiave di testo ostile', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'La estraggo.', highlight: null, choices: null, collapse: false, status: 'done', formatta: [{ op: 'estrai', nomi: ['relazione.pdf'] }] }) }]);
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'relazione.pdf': pdf([['Terreno argilloso di Pisa']]), 'x.txt': 'altro', 'scan.pdf': pdf([[]]) }));
  await expect(riga(page, 'relazione.pdf')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.locator('#domanda').fill('estrai la relazione');
  await page.locator('#domanda').press('Enter');
  await expect(avviso(page)).toContainText('Estratto', { timeout: 20_000 });
  const m = JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls));
  expect(m).toContain('argilloso');
  const i = m.indexOf('argilloso');
  console.log('X9', m.slice(Math.max(0, i - 2500), i + 1200));
  await pausa(800);
  await scatta(page, 'aiuto');
});

test('x10 tema scuro, aspetto, riavvio della pagina, scelta, ordina', async ({ app }) => {
  const d = dove();
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'relazione geologica.pdf': pdf([['a']]), 'setup.exe': `MZ${'x'.repeat(500)}`, 'foto/casa.png': readFileSync('assets/icons/icon-32.png'), 'foto/b.txt': 'x', 'interno.zip': 'PKx', 'note.txt': 'x' }));
  await expect(riga(page, 'note.txt')).toBeVisible();
  await riga(page, 'foto').click();
  await riga(page, 'note.txt').click({ modifiers: ['ControlOrMeta'] });
  await riga(page, 'foto/b.txt').hover();
  await pausa(600);
  await scatta(page, 'scuro');
  await page.locator('.cs-piu').click();
  await pausa(300);
  await scatta(page, 'scuro-piu');
  await page.setViewportSize?.({ width: 500, height: 600 }).catch(() => {});
  await page.reload();
  await expect(riga(page, 'foto/b.txt'), 'il punto si ritrova').toBeVisible();
  const h = await riga(page, 'note.txt').getAttribute('title');
  console.log('X10 hover', h);
});

test('x11 una bomba zip: si ferma prima e dice i numeri', async ({ app }) => {
  const d = dove();
  execFileSync('sh', ['-c', 'mkdir b && truncate -s 6G b/zero.bin && echo ciao > b/nota.txt && zip -q -1 -r bomba.zip b && rm -r b'], { cwd: d, timeout: 200000 });
  const page = await apri(app, join(d, 'bomba.zip'));
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  await estrai(page);
  await pausa(3000);
  console.log('X11', await confirmText(page).catch(() => '-'), JSON.stringify(await page.locator('.ct-avviso').allInnerTexts()));
  await scatta(page, 'bomba');
  await clickConfirm(page, 'cancel').catch(() => {});
  console.log('X11', readdirSync(d));
});

test('x12 in fretta: chiudo la scheda mentre estrae; cancello e riapro', async ({ app, shell }) => {
  const d = dove();
  const f = {};
  for (let i = 0; i < 40; i++) f[`doc ${i}.bin`] = randomBytes(3e6);
  const z = await archivio(join(d, 'g.zip'), f, ['-mx=1']);
  const page = await apri(app, z);
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  await estrai(page);
  await pausa(80);
  await scatta(page, 'durante');
  console.log('X12 durante', JSON.stringify(await page.locator('.ct-avviso').allInnerTexts()));
  await shell.evaluate(async () => { for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (t.url.includes('filo://contenuto/')) await window.filoShell.tabs.close(t.id); });
  await pausa(4000);
  console.log('X12', readdirSync(d), existsSync(join(d, 'g')) ? readdirSync(join(d, 'g')).length : 0);
});

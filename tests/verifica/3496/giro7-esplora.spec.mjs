// #3496, giro 7: esplorazione.

import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { pdf, docx } from '../../helpers/documentiFinti.mjs';
import { xlsx } from '../../helpers/fogliFinti.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avvisi = (page) => page.locator('.ct-avviso').allInnerTexts();
const estrai = (page) => page.locator('[data-elemento="estrai"]').click();
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/g7-${nome}.png` }).catch(() => {});
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const attiva = (app, inizio) => app.evaluate(({ BrowserWindow }, i) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs.find((x) => x.url.startsWith(i)).id); }, inizio);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const dove = () => cartellaInCasa('g7-');
const icona = () => readFileSync('assets/icons/icon-128.png');

test('y1 molti file in cartelle chiuse: Ctrl+A poi Estrai, e Ctrl+C', async ({ app }) => {
  const d = dove();
  const f = { 'primo.txt': '1', 'secondo.txt': '2' };
  for (let i = 0; i < 50; i++) f[`cartella/nota ${i}.txt`] = `n${i}`;
  const page = await apri(app, await archivio(join(d, 'tanti.zip'), f));
  await expect(riga(page, 'cartella')).toBeVisible();
  await riga(page, 'primo.txt').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await pausa(300);
  await scatta(page, 'ctrl-a');
  await estrai(page);
  await pausa(2500);
  console.log('Y1', JSON.stringify(await avvisi(page)), readdirSync(join(d, 'tanti'), { recursive: true }).length);
});

test('y2 una foto da dentro un archivio: quale lettore; e la stessa fuori', async ({ app }) => {
  const d = dove();
  writeFileSync(join(d, 'casa.png'), icona());
  await lancia(app, join(d, 'casa.png'));
  await pausa(3000);
  console.log('Y2 fuori', await indirizzi(app));
  const page = await apri(app, await archivio(join(d, 'foto.zip'), { 'mare.png': icona(), 'b.txt': 'x' }));
  await riga(page, 'mare.png').click();
  await pausa(3000);
  console.log('Y2 dentro', await indirizzi(app), JSON.stringify(await avvisi(page)));
  const w = app.windows().filter((x) => /mare/.test(x.url())).pop();
  if (w) await scatta(w, 'foto-da-zip');
});

test('y3 riferimenti nella risposta: si clicca il file nominato?', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Sì, è «pratica/ALL_03_def_v2.pdf», datata 14 marzo 2026.', highlight: null, choices: null, collapse: false, status: 'done' }) }]);
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'pratica/ALL_03_def_v2.pdf': pdf([['Relazione geologica del 14 marzo 2026']]), 'pratica/x.txt': 'altro' }));
  await expect(riga(page, 'pratica/x.txt')).toBeVisible();
  await page.locator('#domanda').fill('c\'è la relazione geologica?');
  await page.locator('#domanda').press('Enter');
  await expect(page.locator('html > .sn-sidebar')).toContainText('14 marzo', { timeout: 20_000 });
  await pausa(600);
  await scatta(page, 'risposta');
  const html = await page.locator('html > .sn-sidebar').evaluate((n) => { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let x; const o = []; while ((x = w.nextNode())) if (/ALL_03/.test(x.data)) o.push(x.parentElement.outerHTML.slice(0, 600)); return o; });
  console.log('Y3', html);
});

test('y4 dalla home: «cosa c\'è in pratica.zip», percorso in chat, file trascinato in chat', async ({ app }) => {
  const d = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'P');
  mkdirSync(d, { recursive: true });
  const zip = await archivio(join(d, 'pratica.zip'), { 'relazione.pdf': pdf([['Relazione geologica del 14 marzo 2026']]), 'x.txt': 'altro' });
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'd1', name: 'LEGGI_FILE', arguments: JSON.stringify({ percorso: zip }) }] },
    { text: '', toolCalls: [{ id: 'd2', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: zip }) }] },
    { text: 'fine' },
  ]);
  const chat = await home(app);
  await chiedi(chat, `cosa c'è in ${zip}?`);
  await pausa(6000);
  const m = await app.evaluate(() => globalThis.__chatFinta_calls);
  console.log('Y4 giri', m.length, JSON.stringify(m[m.length - 1].filter((x) => x.role === 'tool')).slice(0, 1500));
  await scatta(chat, 'home-zip');
});

test('y5 un Word con password dentro, un .doc, un .xls, un archivio con password dentro un altro', async ({ app }) => {
  const d = dove();
  const ole = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(6000)]);
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return 'no'; }; });
  const seg = readFileSync(await archivio(join(d, 'x', 's.7z'), { 'segreto.txt': 'codice 4711', 'altro.txt': 'x' }, ['-pgiusta', '-mhe=on']));
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'vecchio.doc': ole, 'conti.xls': ole, 'segreti.7z': seg, 'vuoto.txt': '', 'riga.txt': 'x' }));
  await expect(riga(page, 'riga.txt')).toBeVisible();
  for (const n of ['vecchio.doc', 'conti.xls', 'vuoto.txt']) {
    const prima = await indirizzi(app);
    await attiva(app, 'filo://contenuto/');
    await riga(page, n).click();
    await pausa(2500);
    const dopo = await indirizzi(app);
    console.log('Y5', n, dopo.filter((x) => !prima.includes(x)), JSON.stringify(await avvisi(page)), page.url() === prima.find((x) => x.startsWith('filo://contenuto')) ? '' : (await page.locator('body').innerText()).slice(0, 200));
    await scatta(page, `y5-${n}`);
    if (!(await riga(page, 'riga.txt').count())) await page.goBack();
    await expect(riga(page, 'riga.txt')).toBeVisible();
  }
  await page.keyboard.press('ControlOrMeta+f');
  await page.locator('#cerca').fill('4711');
  await pausa(2000);
  console.log('Y5 cerca', (await page.locator('#corpo').innerText()).slice(0, 300));
  await page.keyboard.press('Escape');
  await riga(page, 'segreti.7z').click();
  await expect(page.locator('.ct-password input')).toBeVisible({ timeout: 15_000 });
  await page.locator('.ct-password input').fill('giusta');
  await page.keyboard.press('Enter');
  await expect(riga(page, 'segreto.txt')).toBeVisible({ timeout: 15_000 });
  await scatta(page, 'y5-interno');
  await estrai(page);
  await pausa(1500);
  console.log('Y5 estratto', JSON.stringify(await avvisi(page)), readdirSync(d));
});

test('y6 impostazione spenta: un archivio va al suo programma da ogni strada', async ({ app }) => {
  const d = dove();
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ archivi: { inFilo: false } }); });
  const spia = await spiaAvvisiDellaBarra(app);
  const zip = await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  await lancia(app, zip);
  await pausa(2500);
  console.log('Y6', await indirizzi(app), JSON.stringify(await spia.tutti()), await app.evaluate(() => globalThis.__aperti));
});

test('y7 modifica nel Word dentro l\'archivio, «Salva una copia» dove va; colonna: menu, hover, scambio', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'contratto.docx': docx(['Contratto di affitto']), 'nota.txt': 'x' }));
  await page.locator('[data-elemento="estrai"]').click({ button: 'right' });
  await pausa(400);
  console.log('Y7 destro estrai', await menuDi(page).nomi());
  await page.keyboard.press('Escape');
  await page.locator('[data-elemento="cerca"]').hover();
  await pausa(900);
  await scatta(page, 'colonna-hover');
  console.log('Y7 titolo', await page.locator('[data-elemento="cerca"]').evaluate((n) => n.outerHTML.slice(0, 300)));
  await riga(page, 'contratto.docx').click();
  const doc = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), 'il Word non si è aperto');
  await doc.locator('.dc-p').first().click();
  await doc.keyboard.press('End');
  await doc.keyboard.type(' a Pisa');
  await pausa(800);
  const doveSalva = await app.evaluate(({ dialog }) => { globalThis.__sal = []; dialog.showSaveDialog = async (...a) => { globalThis.__sal.push(a[a.length - 1]); return { canceled: true }; }; });
  await doc.locator('[data-elemento="manda"]').click({ button: 'right' }).catch((e) => console.log('Y7', e.message.slice(0, 200)));
  await pausa(400);
  console.log('Y7 destro manda', await menuDi(doc).nomi().catch(() => '-'));
  await menuDi(doc).scegli('Salva una copia').catch((e) => console.log('Y7', e.message.slice(0, 200)));
  await pausa(1500);
  console.log('Y7 salva', await app.evaluate(() => globalThis.__sal), readdirSync(d), (await doc.locator('body').innerText()).slice(-300), doveSalva);
  await scatta(doc, 'word-manda');
});

test('y8 foto e fogli: il titolo della scheda e «Mostra nella cartella»', async ({ app }) => {
  const d = dove();
  await app.evaluate(({ shell }) => { globalThis.__mostrati = []; shell.showItemInFolder = (p) => { globalThis.__mostrati.push(p); }; });
  const page = await apri(app, await archivio(join(d, 'p.zip'), { 'c/listino.xlsx': xlsx([{ nome: 'P', righe: [['Voce'], ['Sedia']] }]), 'z.txt': 'x' }));
  await riga(page, 'c/listino.xlsx').click();
  const f = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foglio/'), 'niente foglio');
  await expect(f.locator('body')).toContainText('Sedia');
  await scatta(f, 'foglio-da-zip');
  console.log('Y8', await f.title());
  await attiva(app, 'filo://contenuto/');
  await page.locator('.ct-passo').first().click({ button: 'right' });
  await pausa(300);
  await menuDi(page).scegli('Mostra nella cartella');
  await pausa(500);
  console.log('Y8', await app.evaluate(() => globalThis.__mostrati));
});

test('y9 in fretta: cinque file diversi cliccati di fila; un clic mentre estrae; Estrai due volte subito', async ({ app }) => {
  const d = dove();
  const f = { 'grosso.bin': randomBytes(6e7) };
  for (let i = 0; i < 5; i++) f[`doc ${i}.pdf`] = pdf([[`Doc ${i}`]]);
  const page = await apri(app, await archivio(join(d, 'a.zip'), f, ['-mx=1']));
  await expect(riga(page, 'doc 0.pdf')).toBeVisible();
  await estrai(page); await estrai(page);
  for (let i = 0; i < 5; i++) await riga(page, `doc ${i}.pdf`).click({ noWaitAfter: true });
  await pausa(5000);
  console.log('Y9', (await indirizzi(app)).filter((u) => u.includes('doc')).length, JSON.stringify(await avvisi(page)), readdirSync(d));
});

test('y10 i nomi scelti e poi cercati, e la casella: un file dell\'elenco trascinato fuori, poi un testo nella casella', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' }));
  await app.evaluate(({ webContents }) => { for (const wc of webContents.getAllWebContents()) wc.startDrag = () => {}; });
  const b = await riga(page, 'uno.txt').boundingBox();
  await page.mouse.move(b.x + 60, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 90, b.y + 60, { steps: 6 }); await page.mouse.up();
  await pausa(800);
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData('text/plain', 'un testo scelto altrove');
    const t = document.getElementById('domanda');
    for (const k of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  console.log('Y10', JSON.stringify(await page.locator('#domanda').inputValue()));
});

test('y11 aspetto: chiaro e scuro, elenco ricco, stretto', async ({ app }) => {
  const d = dove();
  const f = {
    'pratica/ALL_03_def_v2.pdf': pdf([['a']]), 'pratica/setup.exe': `MZ${'x'.repeat(500)}`, 'pratica/foto/casa.png': icona(), 'pratica/foto/un nome davvero molto lungo che non finisce mai e continua ancora per vedere come si taglia nella riga dell elenco.txt': 'x', 'pratica/interno.zip': 'PKx', 'pratica/note.txt': 'x',
  };
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    const page = await apri(app, await archivio(join(d, 'pratica.zip'), f));
    await expect(riga(page, 'pratica/note.txt')).toBeVisible();
    await riga(page, 'pratica/note.txt').click({ modifiers: ['ControlOrMeta'] });
    await riga(page, 'pratica/setup.exe').hover();
    await pausa(500);
    await scatta(page, `elenco-${tema}`);
    await page.locator('.cs-piu').click();
    await pausa(300);
    await scatta(page, `piu-${tema}`);
    await page.locator('.cs-piu').click();
  }
  const dwg = join(d, 'pianta.dwg');
  writeFileSync(dwg, Buffer.concat([Buffer.from('AC1032'), Buffer.alloc(4000, 7)]));
  await lancia(app, dwg);
  await pausa(2500);
  const w = app.windows().filter((x) => x.url().startsWith('filo://contenuto/')).pop();
  await scatta(w, 'dwg-scuro');
});

test('y12 lo zip dei Download interrotto a metà: la frase e «Riscarica»', async ({ app }) => {
  const d = dove();
  const z = readFileSync(await archivio(join(d, 'x', 'i.zip'), { 'uno.pdf': pdf([['uno']]), 'grosso.bin': randomBytes(300000) }));
  writeFileSync(join(d, 'mezzo.zip'), z.subarray(0, 200));
  writeFileSync(join(d, 'finto.zip'), '<html><body>Errore 404: sessione scaduta</body></html>');
  for (const n of ['mezzo.zip', 'finto.zip']) {
    await lancia(app, join(d, n));
    await pausa(2500);
    const w = app.windows().filter((x) => x.url().startsWith('filo://contenuto/')).pop();
    console.log('Y12', n, await indirizzi(app), w ? (await w.locator('body').innerText()).slice(0, 250) : '-');
  }
});

test('y13 nomi non UTF-8 (zip di Windows italiano) e un tar.gz grande', async ({ app }) => {
  const d = dove();
  execFileSync('python3', ['-c', `
import zipfile,sys
z=zipfile.ZipFile(sys.argv[1],'w')
i=zipfile.ZipInfo('XXXXXX.txt'); z.writestr(i,'ciao'); z.writestr('b.txt','x'); z.close()
b=open(sys.argv[1],'rb').read().replace(b'XXXXXX',b'perch\\x8a')
open(sys.argv[1],'wb').write(b)
`, join(d, 'win.zip')]);
  const page = await apri(app, join(d, 'win.zip'));
  await expect(page.locator('.ct-riga').first()).toBeVisible();
  console.log('Y13', await page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome)));
  await estrai(page); await pausa(1200);
  console.log('Y13', existsSync(join(d, 'win')) && readdirSync(join(d, 'win')), JSON.stringify(await avvisi(page)), await confirmText(page).catch(() => '-'));
});

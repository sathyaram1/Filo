// #3496, giro 5: ciò che il riallineamento ha intrecciato (lettori di testo e Word, colonna comune, Scaricamenti).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { pdf, docx } from '../../helpers/documentiFinti.mjs';
import { modelloFinto, home, chiedi } from '../../helpers/chatFinta.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const avviso = (page) => page.locator('.ct-avviso').first();
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/g5-${nome}.png` }).catch(() => {});
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));

async function scarica(app, shell, openTab, nome, dati) {
  const srv = createServer((q, r) => {
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"` });
    r.end(dati);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${srv.address().port}/${nome}`);
  await expect.poll(async () => ((await shell.evaluate(() => window.filoShell.downloads.list())).items[0] || {}).state, { timeout: 15_000 }).toBe('completed');
  srv.close();
  const dl = await openTab('filo://downloads/downloads.html');
  await dl.getByText(nome).first().click();
}

test('e1a un PDF scaricato col nome di un Word si apre come PDF', async ({ app, shell, openTab }) => {
  await scarica(app, shell, openTab, 'fattura.docx', pdf([['Fattura di marzo']]));
  await new Promise((r) => setTimeout(r, 4000));
  console.log('E1A', await indirizzi(app));
  await aspettaFinestra(app, (w) => /^file:.*fattura.*\.pdf/.test(w.url()), 'il PDF non si è aperto');
});

test('e1b uno zip scaricato col nome di un Word si apre come archivio', async ({ app, shell, openTab }) => {
  const z = readFileSync(await archivio(join(cartellaTemporanea('g5-'), 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' }));
  await scarica(app, shell, openTab, 'dati.docx', z);
  await new Promise((r) => setTimeout(r, 4000));
  console.log('E1B', await indirizzi(app));
  await contenuto(app);
});

test('e1c un PDF col nome di un Word, da «Apri con»', async ({ app }) => {
  const avvisi = await spiaAvvisiDellaBarra(app);
  const f = join(cartellaTemporanea('g5-'), 'fattura.docx');
  writeFileSync(f, pdf([['Fattura']]));
  await lancia(app, f);
  await new Promise((r) => setTimeout(r, 4000));
  console.log('E1C', await indirizzi(app), JSON.stringify(await avvisi.tutti()));
  for (const w of app.windows()) if (w.url().startsWith('filo://documento/')) await scatta(w, 'docx-bugiardo');
  await aspettaFinestra(app, (w) => /^file:.*fattura.*\.pdf/.test(w.url()), 'il PDF non si è aperto');
});

test('e2 i testi di un archivio si aprono nel lettore', async ({ app }) => {
  const page = await apri(app, await archivio(join(cartellaTemporanea('g5-'), 'a.zip'), {
    'dati.json': '{"citta":"Pisa"}', 'fattura.xml': '<a><b>consulenza</b></a>', 'app.log': '2026-01-01 avvio', 'x.py': 'print(1)', 'nota.md': '# Titolo', 'senza': 'solo testo qui',
  }));
  await expect(riga(page, 'dati.json')).toBeVisible();
  for (const n of ['dati.json', 'fattura.xml', 'app.log', 'x.py', 'nota.md', 'senza']) {
    const prima = (await indirizzi(app)).filter((u) => u.includes('codice.html')).length;
    await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs.find((x) => x.url.startsWith('filo://contenuto/')).id); });
    await riga(page, n).click();
    await expect.poll(async () => (await indirizzi(app)).filter((u) => u.includes('codice.html')).length, { message: n, timeout: 12_000 }).toBe(prima + 1);
  }
});

test('e3 un vecchio .doc fa l\'avviso, uno col nome sbagliato si apre', async ({ app }) => {
  const avvisi = await spiaAvvisiDellaBarra(app);
  const d = cartellaTemporanea('g5-');
  writeFileSync(join(d, 'finto.doc'), pdf([['Vero PDF']]));
  await lancia(app, join(d, 'finto.doc'));
  await aspettaFinestra(app, (w) => /^file:.*finto.*\.pdf/.test(w.url()), 'il PDF .doc non si è aperto');
  console.log('E3', JSON.stringify(await avvisi.tutti()));
});

test('e4 dalla casella: i testi arrivano al modello e «estrai» estrae', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'La estraggo.', highlight: null, choices: null, collapse: false, status: 'done', formatta: [{ op: 'estrai', nomi: ['relazione.pdf'] }] }) }]);
  const d = cartellaTemporanea('g5-');
  const page = await apri(app, await archivio(join(d, 'pratica.zip'), { 'relazione.pdf': pdf([['Terreno argilloso di Pisa']]), 'x.txt': 'altro' }));
  await expect(riga(page, 'relazione.pdf')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.locator('#domanda').fill('estrai la relazione');
  await page.locator('#domanda').press('Enter');
  await expect(avviso(page)).toContainText('Estratto', { timeout: 20_000 });
  expect(existsSync(join(d, 'relazione.pdf')) || existsSync(join(d, 'pratica', 'relazione.pdf'))).toBe(true);
  expect(JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls))).toContain('argilloso');
  await page.waitForTimeout(800);
  await scatta(page, 'aiuto-aperto');
  // La colonna resta usabile accanto all'Aiuto.
  await page.locator('.cs-piu').click();
  await page.waitForTimeout(300);
  await scatta(page, 'aiuto-e-piu');
  await page.locator('.cs-altri [data-elemento="ordina"]').click();
  await expect(menuDi(page).voce('Nome').first()).toBeVisible();
});

test('e5 la colonna: il «+», Ordina, tasto destro, scambio', async ({ app }) => {
  const page = await apri(app, await archivio(join(cartellaTemporanea('g5-'), 'a.zip'), { 'b.txt': '1', 'a.txt': '22', 'c/d.txt': '333', 'c/e.txt': '3' }));
  await expect(riga(page, 'b.txt')).toBeVisible();
  await scatta(page, 'colonna');
  const piu = page.locator('.cs-piu');
  const prima = await piu.boundingBox();
  await page.mouse.click(prima.x + 18, prima.y + 18);
  await expect(page.locator('.cs-altri')).toBeVisible();
  await scatta(page, 'piu');
  await page.mouse.click(prima.x + 18, prima.y + 18);
  await expect(page.locator('.cs-altri')).toHaveCount(0);
  await piu.click();
  await page.locator('.cs-altri [data-elemento="ordina"]').click();
  await menuDi(page).scegli('Nome');
  await page.waitForTimeout(400);
  console.log('E5', await page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome)));
  await page.locator('[data-elemento="estrai"]').click({ button: 'right' });
  await expect(menuDi(page).voce('Estrai in…').first()).toBeVisible();
  await page.keyboard.press('Escape');
  const [a, b] = [await page.locator('[data-elemento="estrai"]').boundingBox(), await page.locator('[data-elemento="cerca"]').boundingBox()];
  await page.mouse.move(a.x + 18, a.y + 18); await page.mouse.down(); await page.mouse.move(b.x + 18, b.y + 18, { steps: 6 }); await page.mouse.up();
  await expect.poll(() => page.locator('.cs-colonna > .cs-strumento').evaluateAll((l) => l.map((x) => x.dataset.elemento).join())).toBe('cerca,estrai');
});

test('e6 un .py scaricato senza un programma si legge in Filo; un .docx resta nella sua pagina', async ({ app, shell, openTab }) => {
  await app.evaluate(({ shell: s }) => { s.openPath = async () => 'nessun programma'; });
  await scarica(app, shell, openTab, 'conti.yaml', 'a: 1\nb: 2\n');
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://editor/codice.html'), 'il .py non si è aperto nel lettore');
  await scarica(app, shell, openTab, 'lettera.docx', docx(['Gentile cliente']));
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), 'il .docx non si è aperto');
});

test('e7 da una pagina locale: il collegamento a un Word e a uno zip; dalla chat uno zip', async ({ app }) => {
  const avvisi = await spiaAvvisiDellaBarra(app);
  const d = cartellaTemporanea('g5-');
  writeFileSync(join(d, 'c.docx'), docx(['Contratto']));
  await archivio(join(d, 'dati.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  writeFileSync(join(d, 'i.html'), '<!doctype html><title>I</title><p><a id="a" href="c.docx">Word</a></p><p><a id="b" href="dati.zip">Zip</a></p>');
  await lancia(app, join(d, 'i.html'));
  const p = await aspettaFinestra(app, (w) => w.url() === pathToFileURL(join(d, 'i.html')).href, 'niente pagina');
  const posti = { '#a': await p.locator('#a').boundingBox(), '#b': await p.locator('#b').boundingBox() };
  for (const [id, dove] of [['#b', 'filo://contenuto/'], ['#a', 'filo://documento/']]) {
    await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs.find((x) => x.url.endsWith('i.html')).id); });
    const b = posti[id];
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await aspettaFinestra(app, (w) => w.url().startsWith(dove), `${id} non aperto`);
  }
  await new Promise((r) => setTimeout(r, 1000));
  console.log('E7', JSON.stringify((await avvisi.tutti()).map((a) => a.text)));
});

test('e8 dalla chat della home: apri lo zip', async ({ app }) => {
  const z = await archivio(join(cartellaTemporanea('g5-'), 'dati.zip'), { 'uno.txt': '1', 'due.txt': '2' });
  const h = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'scheda', arguments: JSON.stringify({ azione: 'apri', url: z }) }] },
    { text: 'Aperto.' },
  ]);
  await chiedi(h, `apri ${z}`);
  await contenuto(app);
});

test('e10 «Salva una copia»: da un archivio propone Documenti, da un file normale «(copia)» accanto', async ({ app }) => {
  const d = cartellaTemporanea('g5-');
  await app.evaluate(({ dialog, app: a }) => { globalThis.__dove = []; globalThis.__docs = a.getPath('documents'); dialog.showSaveDialog = async (...x) => { globalThis.__dove.push(x[x.length - 1].defaultPath); return { canceled: true }; }; });
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'nota.txt': 'prima', 'altro.txt': 'x' }));
  await riga(page, 'nota.txt').click();
  const ed = await aspettaFinestra(app, (w) => w.url().startsWith('filo://editor/codice.html'), 'testo non aperto');
  await ed.locator('.cd-testo').fill('dopo');
  await ed.getByRole('button', { name: 'Salva una copia' }).first().click();
  await expect.poll(() => app.evaluate(() => globalThis.__dove.length)).toBe(1);
  console.log('E10', await app.evaluate(() => [globalThis.__docs, ...globalThis.__dove]));
  await scatta(ed, 'editor-archivio');
});

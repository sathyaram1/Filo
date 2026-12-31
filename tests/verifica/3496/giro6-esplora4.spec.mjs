// #3496, giro 6: esplorazione, quarta parte: i rilievi del giro 2 ancora da vedere, l'incognito.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';

const riga = (page, nome) => page.locator(`.ct-riga[data-nome="${nome}"]`);
const lancia = (app, file) => app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
const contenuto = (app) => aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
async function apri(app, file) { await lancia(app, file); return contenuto(app); }
const indirizzi = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const dove = () => cartellaInCasa('g6-');

test('w1 annulla la prima di due estrazioni', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'uno.txt': '1', 'due.txt': '2', 'tre.txt': '3' }));
  for (const n of ['uno.txt', 'due.txt']) {
    await riga(page, n).click({ modifiers: ['ControlOrMeta'] });
    await page.locator('[data-elemento="estrai"]').click(); await pausa(1200);
    await riga(page, n).click({ modifiers: ['ControlOrMeta'] });
  }
  console.log('W1', readdirSync(d), await page.locator('.ct-avviso').allInnerTexts());
  await page.getByRole('button', { name: 'Annulla' }).first().click(); await pausa(1500);
  console.log('W1', readdirSync(d), await page.locator('.ct-avviso').allInnerTexts());
});

test('w2 una pagina con immagine e collegamento; un .ggb', async ({ app }) => {
  const d = dove();
  const page = await apri(app, await archivio(join(d, 'a.zip'), { 'p/i.html': '<h1>x</h1><img id=i src="f.png"><a href="b.html">b</a>', 'p/f.png': readFileSync('assets/icons/icon-32.png'), 'p/b.html': '<h1>bbb</h1>', 'z.txt': '' }));
  await riga(page, 'p/i.html').click();
  const w = await aspettaFinestra(app, (x) => /i\.html/.test(x.url()), 'niente html');
  await pausa(800);
  console.log('W2 larghezza immagine', await w.locator('#i').evaluate((i) => i.naturalWidth));
  await w.locator('a').click(); await pausa(1200);
  console.log('W2', await indirizzi(app));
  await archivio(join(d, 'x.zip'), { 'geogebra.xml': '<x/>', 'a.js': 'x' });
  writeFileSync(join(d, 'es.ggb'), readFileSync(join(d, 'x.zip')));
  await lancia(app, join(d, 'es.ggb')); await pausa(2500);
  for (const p of app.windows().filter((x) => x.url().startsWith('filo://contenuto/'))) console.log('W2', JSON.stringify((await p.locator('body').innerText()).slice(0, 200)));
});

test('w3 su main era: un .docx dai Download si apre in Filo', async ({ app }) => {
  const d = dove();
  writeFileSync(join(d, 'c.docx'), docx(['ciao']));
  await lancia(app, join(d, 'c.docx'));
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), 'il .docx non si è aperto');
  expect(readdirSync(d)).toEqual(['c.docx']);
});

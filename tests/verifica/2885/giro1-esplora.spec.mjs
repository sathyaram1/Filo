// Esplorazione della verifica di #2885: documenti dal disco lunghi letti dalla chat di Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { modelloConFinestra } from '../../helpers/modelloConFinestra.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { pdf, docx } from '../../helpers/documentiFinti.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const NEWTAB = 'filo://newtab/';
const modello = (app, o) => modelloConFinestra(app, { ...o, marchi: ['INIZIO', 'FINE'] });
let CASA;
test.beforeAll(() => { CASA = cartellaInCasa('filo-verifica-2885-'); });
test.afterAll(() => { if (CASA) rmSync(CASA, { recursive: true, force: true }); });

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}
const ultimaRichiesta = async (app) => (await app.evaluate(() => globalThis.__accettate)).at(-1);
const riga = (p, i) => `Pagina ${p} riga ${i}: movimento del conto con data, importo e causale.`;

test('un PDF di 80 pagine col saldo in fondo arriva intero', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const pagine = Array.from({ length: 80 }, (_, p) => Array.from({ length: 40 }, (_, i) => riga(p, i)));
  pagine[0].unshift('MARCHIO_INIZIO');
  pagine[79].push('MARCHIO_FINE saldo finale 9.876,54 euro');
  const percorso = join(CASA, 'estratto.pdf');
  writeFileSync(percorso, pdf(pagine));
  await modello(app, { posto: 400000, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'LETTO' }] });
  const t0 = Date.now();
  await chiedi(page, 'qual è il saldo finale?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'LETTO' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  console.log('PDF ms', Date.now() - t0);
  await expect(bolla).toContainText('visti: INIZIO, FINE');
  await expect(bolla).not.toContainText('Il documento è lungo');
  const ultima = await ultimaRichiesta(app);
  expect(ultima).toContain('80 pagine');
  expect(ultima).toContain('9.876,54');
});

test('un Word lungo col dato in fondo arriva intero', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const righe = Array.from({ length: 2000 }, (_, i) => `Articolo ${i}: clausola del contratto di locazione con canone e scadenze.`);
  const percorso = join(CASA, 'contratto.docx');
  writeFileSync(percorso, docx(['MARCHIO_INIZIO', ...righe, 'MARCHIO_FINE firma']));
  await modello(app, { posto: 400000, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'LETTO' }] });
  const t0 = Date.now();
  await chiedi(page, 'cosa dice in fondo il contratto?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'LETTO' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  console.log('DOCX ms', Date.now() - t0);
  await expect(bolla).toContainText('visti: INIZIO, FINE');
  await expect(bolla).not.toContainText('Il documento è lungo');
});

test('un seguito chiesto oltre la fine non rompe il turno e non promette altro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'corto.txt');
  writeFileSync(percorso, 'MARCHIO_INIZIO poche righe MARCHIO_FINE');
  await modello(app, { posto: 200000, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso, da: 999999 } }] }, { finale: 'FINITO' }] });
  await chiedi(page, 'leggi il seguito');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'FINITO' });
  await expect(bolla).toBeVisible({ timeout: 40_000 });
  await expect(bolla).not.toContainText('Il documento è lungo');
  const ultima = await ultimaRichiesta(app);
  expect(ultima).toContain('non c\'è altro da leggere');
});

test('documento più lungo della finestra del modello: la riga sotto la risposta lo dice', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'lungo.txt');
  writeFileSync(percorso, `MARCHIO_INIZIO ${'Movimento del conto con data, importo e causale. '.repeat(4000)} MARCHIO_FINE`);
  await modello(app, { posto: 60000, listino: true, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'STRETTO' }] });
  await chiedi(page, 'qual è il saldo finale?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'STRETTO' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  console.log('BOLLA', await bolla.innerText());
  await bolla.screenshot({ path: 'tests/.shots/verifica-2885-stretto.png' });
  await expect(bolla).toContainText('solo l\'inizio');
});

// Casi della pagina di disegno, dall'inizio alla fine (#977): solo esplorazione.
import fs from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { mockScryfall, mazzo, chiedi, leggi, un } from './aiuti.mjs';

const dì = (k, v) => console.log(`>>> ${k}:`, typeof v === 'string' ? v : JSON.stringify(v));
const testo = async (b) => (await b.innerText()).replace(/\s+/g, ' ');
const carte = async (page, id) => (await leggi(page, id)).carte.map((c) => `${c.qty}${c.scryfall_id}[${c.tags}]`).join(' ');

test('casi veri', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const cartella = cartellaTemporanea('filo-v977-');
  await app.evaluate((_e, d) => { process.env.FILO_DOWNLOAD_DIR = d; }, cartella);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Prova', { raggruppamento: 'tag' });
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }] }));
  dì('N togli', await testo(await chiedi(page, 'togli anche ristic')));
  await giriMazzi(app, [{ toolCalls: [{ name: 'annulla_modifica', arguments: { finito: false } }, { name: 'togli_carte', arguments: { carte: [{ nome: 'Hatchery Spider' }], finito: true } }] }]);
  const due = await chiedi(page, 'no, rimettila e togli il drago da 7');
  dì('N rimetti e togli', [await testo(due), await carte(page, id), (await giriVisti(app)).length]);
  await page.locator('[data-annulla]').last().click();
  await page.waitForTimeout(600);
  dì('N annullo la seconda', await carte(page, id));
  // riferimento e contesto
  dì('N sistema', (await giriVisti(app))[0][0].content.split('MAZZO CORRENTE')[1].slice(0, 900));
  // tutto in fila: tag, vista, nome, file
  await giriMazzi(app, [{ toolCalls: [
    { name: 'cambia_tag', arguments: { carte: [{ nome: 'Solemn Simulacrum' }], aggiungi: ['ramp'], togli: ['draw'] } },
    { name: 'cambia_vista', arguments: { per: 'colore' } },
    { name: 'rinomina_mazzo', arguments: { nome: 'Tutto' } },
    { name: 'duplica_mazzo', arguments: {} },
    { name: 'altro_mazzo', arguments: { carte: [{ nome: 'Shock' }], a: 'Tutto (copia)', sposta: true } },
    { name: 'esporta_mazzo', arguments: { solo_testo: false, finito: true } },
  ] }]);
  const tre = await chiedi(page, 'tutto insieme');
  dì('N tutto', [await testo(tre), fs.readdirSync(cartella), fs.readFileSync(`${cartella}/Tutto.txt`, 'utf8')]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/v977-N.png' });
  await tre.locator('[data-annulla]').click();
  await page.waitForTimeout(800);
  dì('N annullo tutto', [await testo(tre), await carte(page, id), (await leggi(page, id)).nome]);
  // ferma a metà
  await giriMazzi(app, [{ toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Shock' }] } }, { name: 'esporta_mazzo', arguments: { solo_testo: false } }] }, { ritardoMs: 4000, text: 'fatto' }]);
  await page.fill('#chatInput', 'togli e esporta');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(1500);
  await page.click('#chatStop');
  await page.waitForTimeout(3500);
  dì('N ferma', [await carte(page, id), fs.readdirSync(cartella), await testo(page.locator('.dk-msg-bot').last())]);
  await expect(page.locator('#chatInput')).toBeEditable();
});

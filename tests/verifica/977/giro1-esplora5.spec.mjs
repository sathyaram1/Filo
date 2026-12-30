// Le azioni senza prova nel ramo (#977): solo esplorazione.
import { test } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { mockScryfall, mazzo, chiedi, leggi, riga, un } from './aiuti.mjs';

const dì = (k, v) => console.log(`>>> ${k}:`, typeof v === 'string' ? v : JSON.stringify(v));
const testo = async (b) => (await b.innerText()).replace(/\s+/g, ' ');
const carte = async (page, id) => (await leggi(page, id)).carte.map((c) => `${c.qty}${c.scryfall_id}[${c.tags}]`).join(' ');

test('copia, apri mazzo, parere, scryfall, annulla dopo ricarica', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const b = await mazzo(page, 'Mazzo B', { carte: [] });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, un('altro_mazzo', { carte: [{ nome: 'Solemn Simulacrum' }], a: 'mazzo b', sposta: false }));
  dì('P copia', [await testo(await chiedi(page, 'copia solemn nel mazzo b')), await carte(page, b), await carte(page, id)]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1200);
  await page.locator('[data-annulla]').click();
  await page.waitForTimeout(700);
  dì('P annullata dopo ricarica', [await carte(page, b), await page.locator('[data-annulla]').innerText()]);
  await giriMazzi(app, un('apri_carta', { nome: 'Shock', dove: 'parere' }));
  dì('P parere', await testo(await chiedi(page, 'che ne pensi di shock')));
  await page.waitForTimeout(1500);
  dì('P colonna', (await testo(page.locator('body'))).split('Parere')[1]?.slice(0, 200) || 'niente');
  await giriMazzi(app, un('apri_carta', { nome: 'Shock', dove: 'scryfall' }));
  dì('P scryfall', await testo(await chiedi(page, 'aprila su scryfall')));
  dì('P schede', await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((w) => w.getURL().slice(0, 60)).filter((u) => /scryfall|chrome-error/.test(u))));
  await giriMazzi(app, un('apri_mazzo', { mazzo: 'Mazzo B' }));
  await page.fill('#chatInput', 'apri il mazzo b');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(2500);
  dì('P aperto', [await page.locator('#deckNameText').innerText(), await riga(page, 'bolt').count()]);
});

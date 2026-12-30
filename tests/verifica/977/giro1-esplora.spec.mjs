// Esplorazione del giro 1 (#977): stampa cosa succede, non asserisce.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi, giriVisti } from '../../helpers/mazziFinti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { mockScryfall, mazzo, chiedi, leggi, riga, un, apri, manda } from './aiuti.mjs';

const dì = (k, v) => console.log(`>>> ${k}:`, typeof v === 'string' ? v : JSON.stringify(v));
const testo = async (b) => (await b.innerText()).replace(/\s+/g, ' ');
const carte = async (page, id) => (await leggi(page, id)).carte.map((c) => `${c.qty}${c.scryfall_id}[${c.tags}]`).join(' ');

async function pagina({ app, openTab }) {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('A nomi di soli simboli', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const altro = await mazzo(page, '🔥🔥');
  const questo = await mazzo(page, 'Prova');
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }], mazzo: '🔥🔥' }));
  dì('A togli da 🔥🔥', await testo(await chiedi(page, 'togli shock dal mazzo 🔥🔥')));
  dì('A altro', await carte(page, altro));
  dì('A questo', await carte(page, questo));
  await giriMazzi(app, un('cambia_tag', { carte: [{ nome: 'Lightning Bolt' }], aggiungi: ['⭐'] }));
  dì('A tag ⭐', await testo(await chiedi(page, 'tag ⭐ a bolt')));
  await giriMazzi(app, un('cambia_tag', { carte: [{ nome: 'Solemn Simulacrum' }], aggiungi: ['🔥'] }));
  dì('A tag 🔥', await testo(await chiedi(page, 'tag 🔥 a solemn')));
  dì('A questo dopo', await carte(page, questo));
  await giriMazzi(app, un('cambia_vista', { per: 'tag', chiudi: ['⭐'] }));
  dì('A chiudi ⭐', await testo(await chiedi(page, 'chiudi ⭐')));
  await giriMazzi(app, [{ toolCalls: [{ name: 'elimina_mazzo', arguments: { mazzo: '🔥🔥' } }] }, { text: '' }]);
  await page.fill('#chatInput', 'elimina 🔥🔥');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(2500);
  dì('A conferma', await confirmText(page));
  await clickConfirm(page, 'cancel');
});

test('B svuota la chat e una modifica insieme', async ({ app, openTab }) => {
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, [{ toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Shock' }] } }, { name: 'svuota_chat', arguments: {} }] }, { text: '' }]);
  await page.fill('#chatInput', 'togli shock e svuota la chat');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(3000);
  dì('B conferma', await confirmText(page));
  dì('B bolla', await testo(page.locator('.dk-msg-bot').last()));
  dì('B carte', await carte(page, id));
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(800);
  dì('B carte dopo', await carte(page, id));
});

test('C due schede, trascina in chat, tasti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const id = await mazzo(page, 'Prova');
  const due = await openTab('filo://decks/decks.html');
  await due.waitForLoadState('domcontentloaded');
  await apri(due, id);
  await expect(riga(due, 'shock')).toBeVisible();
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Shock' }] }));
  await chiedi(page, 'togli shock');
  await due.waitForTimeout(1000);
  dì('C seconda scheda: shock righe', await riga(due, 'shock').count());
  dì('C seconda scheda: tasti Annulla', await due.locator('[data-annulla]').allInnerTexts());
  await due.locator('[data-annulla]').click();
  await due.waitForTimeout(800);
  dì('C prima scheda dopo annulla dall altra', [await riga(page, 'shock').count(), await page.locator('[data-annulla]').allInnerTexts()]);
  // doppio clic
  await page.locator('[data-annulla]').dblclick();
  await page.waitForTimeout(800);
  dì('C dopo doppio clic', [await riga(page, 'shock').count(), await page.locator('[data-annulla]').allInnerTexts()]);
  // tasti: testo nella casella
  await page.fill('#chatInput', 'ciao');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  dì('C ctrl+z con testo', [await page.inputValue('#chatInput'), await riga(page, 'shock').count()]);
  await page.fill('#chatInput', '');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(600);
  dì('C ctrl+z senza fuoco', [await riga(page, 'shock').count(), await page.evaluate(() => location.href), await page.locator('[class*=toast]').allInnerTexts()]);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(600);
  dì('C ctrl+y', [await riga(page, 'shock').count(), await page.evaluate(() => location.href)]);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(300); }
  dì('C tanti ctrl+z', [await carte(page, id), (await leggi(page, id)).commander, await page.locator('[class*=toast]').allInnerTexts()]);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  dì('C ctrl+z a vuoto', await page.locator('[class*=toast]').allInnerTexts());
  // trascina vero nella casella
  const r = riga(page, 'bolt').first();
  if (await r.count()) {
    await r.dragTo(page.locator('#chatInput'));
    dì('C trascinata in chat', await page.inputValue('#chatInput'));
  }
});

test('D molti nomi, totale, menu, colori', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await pagina({ app, openTab });
  const grande = [...Array.from({ length: 40 }, (_, i) => ({ scryfall_id: `c${i}`, qty: 1, tags: [] })), { scryfall_id: 'counter', qty: 1, tags: [] }, { scryfall_id: 'krenko', qty: 1, tags: [] }, { scryfall_id: 'mountain', qty: 57, tags: [] }];
  const id = await mazzo(page, 'Grande <img src=x onerror="window.__xss=1">', { carte: grande });
  await giriMazzi(app, un('togli_carte', { carte: Array.from({ length: 12 }, (_, i) => ({ nome: `Goblin Numero ${i}` })) }));
  const b = await chiedi(page, 'via i primi 12');
  dì('D 12', await testo(b));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/v977-D1.png' });
  await b.locator('.dk-prose-card').first().click({ button: 'right' });
  await page.waitForTimeout(600);
  dì('D menu carta tolta', await menuDi(page).vociScritte());
  await page.keyboard.press('Escape');
  await b.locator('.dk-esito').click({ button: 'right' });
  await page.waitForTimeout(600);
  dì('D menu riga', await menuDi(page).vociScritte());
  await page.keyboard.press('Escape');
  await giriMazzi(app, un('imposta_commander', { nome: 'Krenko, Mob Boss', sostituisci: true }));
  dì('D commander nuovo', await testo(await chiedi(page, 'commander krenko')));
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain' }] }));
  dì('D 1 montagna', await testo(await chiedi(page, 'togli una montagna')));
  await giriMazzi(app, un('togli_carte', { carte: [{ nome: 'Mountain', quantita: 500 }, { nome: 'Black Lotus' }] }));
  dì('D tutte + inesistente', await testo(await chiedi(page, 'togli le montagne e black lotus')));
  dì('D xss', await page.evaluate(() => window.__xss || 0));
  // scambio commander annullato a mazzo cambiato
  await page.locator('[data-annulla]').nth(1).click();
  await page.waitForTimeout(700);
  const d = await leggi(page, id);
  dì('D annullo il commander', [d.commander, d.nome, d.carte.length]);
  await page.screenshot({ path: 'tests/.shots/v977-D2.png' });
});

test('E esportare: nomi strani, file sparito, menu, appunti', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const cartella = cartellaTemporanea('filo-v977-');
  await app.evaluate(({ shell }, d) => { process.env.FILO_DOWNLOAD_DIR = d; globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; shell.showItemInFolder = (p) => { globalThis.__aperti.push(`cartella ${p}`); }; }, cartella);
  const page = await pagina({ app, openTab });
  for (const nome of ['../../a/b:c*?"<>|', 'CON', '🔥', 'x'.repeat(300), '   .  ']) {
    await mazzo(page, nome);
    await giriMazzi(app, un('esporta_mazzo', { solo_testo: false }));
    dì(`E ${nome.slice(0, 20)}`, (await testo(await chiedi(page, 'esportalo'))).slice(0, 400));
  }
  dì('E cartella', fs.readdirSync(cartella).map((f) => f.slice(0, 40)));
  const b = page.locator('.dk-msg-bot').last();
  await b.locator('[data-file-apri]').click();
  await page.waitForTimeout(500);
  dì('E aperti', await app.evaluate(() => globalThis.__aperti));
  await b.locator('.dk-file').click({ button: 'right' });
  await page.waitForTimeout(500);
  dì('E menu file', await menuDi(page).vociScritte());
  await page.keyboard.press('Escape');
  await b.locator('[data-file-copia]').click();
  await page.waitForTimeout(300);
  dì('E copiata', await app.evaluate(({ clipboard }) => clipboard.readText()));
  await page.screenshot({ path: 'tests/.shots/v977-E1.png' });
  // ricarica, poi sparisce
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1000);
  for (const f of fs.readdirSync(cartella)) fs.rmSync(path.join(cartella, f));
  await page.locator('[data-file-apri]').last().click();
  await page.waitForTimeout(800);
  dì('E sparito', [await testo(page.locator('.dk-msg-bot').last()), await page.locator('[class*=toast]').allInnerTexts()]);
  await page.locator('[data-file-rifai]').last().click();
  await page.waitForTimeout(800);
  dì('E rifatto', [await testo(page.locator('.dk-msg-bot').last()), fs.readdirSync(cartella)]);
  await giriMazzi(app, un('esporta_mazzo', { solo_testo: true }));
  dì('E solo testo', await testo(await chiedi(page, 'copiami la lista')));
  dì('E appunti', await app.evaluate(({ clipboard }) => clipboard.readText()));
  // cartella che non si scrive
  await app.evaluate(() => { process.env.FILO_DOWNLOAD_DIR = '/proc/niente'; });
  await giriMazzi(app, un('esporta_mazzo', { solo_testo: false }));
  dì('E non scrive', await testo(await chiedi(page, 'esporta')));
});

test('F vista, carte, mazzi, nome automatico', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await app.evaluate(({ shell }) => { shell.openExternal = async () => {}; });
  const page = await pagina({ app, openTab });
  const altro = await mazzo(page, 'Il mazzo della mamma');
  const id = await mazzo(page, '');
  dì('F nome auto', (await leggi(page, id)).nome);
  await giriMazzi(app, un('rinomina_mazzo', { nome: '  Il   mazzo della mamma ' }));
  dì('F rinomina doppio', await testo(await chiedi(page, 'chiamalo il mazzo della mamma')));
  await page.locator('[data-annulla]').last().click();
  await page.waitForTimeout(500);
  const d = await leggi(page, id);
  dì('F annullato nome', [d.nome, d.nomeAuto, await page.locator('#deckNameText').innerText()]);
  await giriMazzi(app, un('cambia_vista', { chiudi: ['terre'], apri: [] }));
  dì('F chiudi terre', await testo(await chiedi(page, 'chiudi le terre')));
  dì('F mountain visibile', await riga(page, 'mountain').isVisible().catch(() => false));
  await giriMazzi(app, un('cambia_vista', { chiudi: ['tutti'] }));
  dì('F chiudi tutti', await testo(await chiedi(page, 'chiudi tutto')));
  await giriMazzi(app, un('cambia_vista', { apri: ['tutti'], riquadro: 'curva' }));
  dì('F apri tutti', await testo(await chiedi(page, 'apri tutto e fammi vedere la curva')));
  await giriMazzi(app, un('apri_carta', { nome: 'Counterspell', dove: 'pannello' }));
  dì('F apri carta', await testo(await chiedi(page, 'fammi vedere counterspell')));
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/v977-F1.png' });
  await giriMazzi(app, un('sposta_carte', { carte: [{ nome: 'Lightning Bolt' }], vista: 'cmc', gruppo: '7+' }));
  dì('F sposta altra vista', await testo(await chiedi(page, 'bolt fra i 7+')));
  await giriMazzi(app, un('sposta_carte', { carte: [{ nome: 'Niv-Mizzet, Parun' }], vista: 'tipo', gruppo: 'Artefatti' }));
  dì('F sposta commander', await testo(await chiedi(page, 'commander fra artefatti')));
  await giriMazzi(app, un('annulla_modifica', { quali: [99] }));
  dì('F annulla 99', await testo(await chiedi(page, 'annulla la 99')));
  await giriMazzi(app, un('apri_mazzo', { nuovo: true, mazzo: 'Nuovo di zecca' }));
  await page.fill('#chatInput', 'crea un mazzo nuovo di zecca');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(2500);
  dì('F nuovo', [await page.locator('#deckNameText').innerText(), await page.evaluate(() => location.hash)]);
  await giriMazzi(app, un('annulla_modifica', {}));
  dì('F annulla su mazzo nuovo', await testo(await chiedi(page, 'annulla')));
  await giriMazzi(app, un('esporta_mazzo', { solo_testo: false }));
  dì('F esporta vuoto', await testo(await chiedi(page, 'esporta')));
  await giriMazzi(app, un('duplica_mazzo', { mazzo: 'Il mazzo della mamma' }));
  const dup = await chiedi(page, 'duplica quello della mamma');
  dì('F duplica altro', await testo(dup));
  await dup.locator('[data-annulla]').click();
  await page.waitForTimeout(600);
  dì('F dopo annulla copia', [await testo(dup), (await manda(page, 'DECKS_LIST')).decks.map((x) => x.nome)]);
  await dup.locator('[data-apri-mazzo]').click().catch((e) => dì('F apri copia', String(e).slice(0, 100)));
  await page.waitForTimeout(1000);
  dì('F apro la copia tolta', [await page.evaluate(() => location.hash), await page.locator('[class*=toast]').allInnerTexts(), await page.locator('#screenLibrary').isVisible(), await page.locator('#screenBuilder').isVisible()]);
  await apri(page, id);
  await giriMazzi(app, [{ toolCalls: [{ name: 'elimina_mazzo', arguments: { mazzo: 'della mamma' } }] }, { text: '' }]);
  await page.fill('#chatInput', 'elimina quello della mamma');
  await page.press('#chatInput', 'Enter');
  await page.waitForTimeout(2500);
  dì('F conferma', await confirmText(page));
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(1200);
  dì('F eliminato altro', [(await manda(page, 'DECKS_LIST')).decks.map((x) => x.nome), await page.evaluate(() => location.hash), await page.locator('#screenLibrary').isVisible(), await testo(page.locator('.dk-msg-bot').last()).catch(() => '')]);
  void altro; void giriVisti;
});

// Il blocco per categorie (#984) e le pagine che nessun elenco conosce (#985), visti dall'utente: un popup di una
// categoria si ferma col messaggio e «Apri comunque» carica davvero la pagina; la chat toglie una categoria solo dopo
// la parola scritta; un popup sconosciuto che il modello giudica bloccato non si vede mai; una pagina aperta da te si
// vede subito e si copre dopo. Rete finta: tests/helpers/reteFinta.mjs; il modello è finto (SN_CATEGORIE_MAIN.usaModello).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, schede, apri } from './helpers/reteFinta.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, scrollConfirmToEnd, fillConfirmInput } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

async function categorie(app, shell, siteBlock, liste = {}) {
  await shell.evaluate((sb) => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: sb } } }), siteBlock);
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate((_e, l) => {
    globalThis.SN_CATEGORIE_MAIN.perProve.liste(l);
    globalThis.SN_CATEGORIE_MAIN.perProve.svuota();
  }, liste);
}

// Il modello finto delle pagine: blocca gli host in `bloccati` dopo `ms`, conta le chiamate.
async function modelloPagine(app, bloccati, ms = 0) {
  await app.evaluate((_e, [b, attesa]) => {
    globalThis.__catChiamate = [];
    globalThis.SN_CATEGORIE_MAIN.usaModello(async (action, messages) => {
      const testo = messages.map((m) => m.content).join('\n');
      globalThis.__catChiamate.push({ action, testo });
      await new Promise((r) => setTimeout(r, attesa));
      const host = b.find((h) => testo.includes(`://${h}`));
      return JSON.stringify({ categoria: host ? 'violenza' : null });
    });
  }, [bloccati, ms]);
}

// Ogni webContents che ha mai mostrato una pagina di `host`, da adesso: «mai visibile» si guarda qui.
async function seguiHost(app, host) {
  await app.evaluate(({ webContents }, h) => {
    globalThis.__catViste = [];
    clearInterval(globalThis.__catTimer);
    globalThis.__catTimer = setInterval(() => {
      for (const wc of webContents.getAllWebContents()) {
        try { if (new URL(wc.getURL()).hostname === h && !globalThis.__catViste.includes(wc.id)) globalThis.__catViste.push(wc.id); } catch (_) {}
      }
    }, 20);
  }, host);
  return () => app.evaluate(() => globalThis.__catViste.slice());
}

const pagineNelFilo = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.url || ''));
// La finestra o scheda che mostra `testo`: il contenuto si legge davvero, non solo l'indirizzo.
const finestraCon = (app, testo) => Promise.all(app.windows().map(async (w) => {
  try { return (await w.evaluate((t) => !!document.body && document.body.innerText.includes(t), testo)) ? w : null; } catch (_) { return null; }
})).then((l) => l.find(Boolean) || null);

test('#984: un popup verso un sito di una categoria bloccata si ferma col messaggio, «Apri comunque» lo carica, e il filo non lo vede', async ({ app, shell, rete, avvisi }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['siti porno'], categorieElenchi: { 'siti porno': 'porn' }, categoriePagine: false }, { porn: ['blocked.test'] });
  const bersaglio = rete.pagina('blocked.test', '/video', '<h1>CONTENUTO DELLA CATEGORIA</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">apri</button>`);
  await apri(app, shell, pagina);
  const t0 = Date.now();
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  const card = (await avvisi()).locator('.shell-notif', { hasText: 'categoria che hai scelto di bloccare' });
  await expect(card).toBeVisible({ timeout: 6000 });
  test.info().annotations.push({ type: 'attesa', description: `notifica del blocco dopo ${Date.now() - t0} ms` });
  await expect(card).toContainText('blocked.test');
  expect((await schede(app)).filter((u) => u.includes('blocked.test'))).toEqual([]);
  expect((await pagineNelFilo(app)).filter((u) => u.includes('blocked.test'))).toEqual([]);

  await card.locator('.shell-notif-action', { hasText: 'Apri comunque' }).click();
  // La pagina si carica davvero: il suo contenuto si legge, non una scheda bianca (#590.1).
  await expect.poll(async () => !!(await finestraCon(app, 'CONTENUTO DELLA CATEGORIA')), { timeout: 10_000 }).toBe(true);
});

test('#984: un link verso la categoria si ferma anche con un motore di ricerca come provenienza, e anche a blacklist spenta', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { enabled: false, categorie: ['scommesse'], categoriePagine: false }, { gambling: ['blocked.test'] });
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>CASINO</h1>');
  const risultati = rete.pagina('www.ecosia.org', '/search', `<a id="r" href="${bersaglio}">risultato</a>`);
  await apri(app, shell, risultati);
  const tab = app.windows().find((w) => w.url().includes('www.ecosia.org/search'));
  await tab.evaluate(() => document.getElementById('r').click());
  await shell.waitForTimeout(1500);
  expect((await schede(app)).filter((u) => u.startsWith('http://blocked.test'))).toEqual([]);
  expect(tab.url()).toContain('www.ecosia.org/search');
});

test('#984 chat: aggiungere una categoria parte subito, toglierla solo dopo la parola «conferma»', async ({ app }) => {
  test.setTimeout(90_000);
  const scelte = async () => ((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).security.siteBlock.categorie || []);
  const page = await home(app);
  const chiamata = (id, valore) => ({ toolCalls: [{ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'categorie_bloccate', valore }) }] });
  try {
    await modelloFinto(app, [chiamata('a1', 'aggiungi scommesse'), { text: 'Bloccate.' }]);
    await chiedi(page, 'blocca i siti di scommesse');
    await expect.poll(scelte, { timeout: 10_000 }).toEqual(['scommesse']);
    // Il turno è finito quando torna il tasto d'invio al posto del quadrato.
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 30_000 });

    await modelloFinto(app, [chiamata('t1', 'togli scommesse'), { text: 'Tolta.' }]);
    await chiedi(page, 'togli la categoria scommesse');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
    expect((await confirmState(page)).hasInput).toBe(true);
    expect(await scelte(), 'prima della parola niente cambia').toEqual(['scommesse']);
    await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'danger');
    await expect.poll(scelte, { timeout: 8000 }).toEqual([]);
  } finally {
    await ripristina(app);
  }
});

test('#985: un popup verso un sito sconosciuto che il modello giudica bloccato non si vede mai, e compare il blocco', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, ['accorcia.test'], 800);
  const bersaglio = rete.pagina('accorcia.test', '/pop', '<title>Scene forti</title><h1>POPUP SCONOSCIUTO</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">film</button>`);
  await apri(app, shell, pagina);
  const viste = await seguiHost(app, 'accorcia.test');
  const t0 = Date.now();
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  // Mentre il modello decide, la scheda mostra la copertura.
  await expect.poll(() => app.windows().some((w) => /code=controllo/.test(w.url())), { timeout: 5000 }).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await app.windows().find((w) => /code=controllo/.test(w.url())).screenshot({ path: join(SHOTS, 'categorie-siti-copertura.png') }).catch(() => {});
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 12_000 }).toBe(true);
  test.info().annotations.push({ type: 'attesa', description: `popup coperto e bloccato dopo ${Date.now() - t0} ms (modello finto 800 ms)` });
  await shell.waitForTimeout(500);
  expect(await viste(), 'la pagina del popup non è mai arrivata a schermo').toEqual([]);
  const bloccata = app.windows().find((w) => PAGINA_BLOCCATA.test(w.url()));
  await expect(bloccata.locator('#err-hint')).toHaveText(/categoria che hai scelto di bloccare/);
  await expect(bloccata.locator('#err-retry')).toHaveText('Apri comunque');
  mkdirSync(SHOTS, { recursive: true });
  await bloccata.screenshot({ path: join(SHOTS, 'categorie-siti-bloccata.png') });
  // Il modello ha visto l'inizio della pagina, non solo l'indirizzo; una volta.
  const chiamate = await app.evaluate(() => globalThis.__catChiamate);
  const suPopup = chiamate.filter((c) => c.testo.includes('accorcia.test'));
  expect(suPopup).toHaveLength(1);
  expect(suPopup[0].testo).toContain('Scene forti');
  expect((await pagineNelFilo(app)).filter((u) => u.includes('accorcia.test'))).toEqual([]);

  // «Apri comunque» dalla pagina carica davvero il popup.
  await bloccata.click('#err-retry');
  await expect.poll(async () => !!(await finestraCon(app, 'POPUP SCONOSCIUTO')), { timeout: 10_000 }).toBe(true);
});

test('#985: un popup che il modello giudica libero si scopre e si carica', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, [], 300);
  const bersaglio = rete.pagina('libero.test', '/pop', '<h1>POPUP LIBERO</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">vai</button>`);
  await apri(app, shell, pagina);
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  await expect.poll(async () => !!(await finestraCon(app, 'POPUP LIBERO')), { timeout: 10_000 }).toBe(true);
  expect(app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()))).toBe(false);
});

test('#985: una pagina aperta dall\'utente verso un sito giudicato bloccato si vede subito, poi si copre', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true });
  await modelloPagine(app, ['tracker.test'], 1500);
  const url = rete.pagina('tracker.test', '/', '<h1>APERTA DA TE</h1>');
  const t0 = Date.now();
  await apri(app, shell, url);
  // Subito visibile: la pagina vera è caricata nella scheda, prima del verdetto.
  await expect.poll(async () => !!(await finestraCon(app, 'APERTA DA TE')), { timeout: 8000 }).toBe(true);
  // Poi coperta dalla pagina del blocco.
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 12_000 }).toBe(true);
  test.info().annotations.push({ type: 'attesa', description: `pagina coperta ${Date.now() - t0} ms dopo l'apertura (modello finto 1500 ms)` });
  expect((await pagineNelFilo(app)).filter((u) => u.includes('tracker.test'))).toEqual([]);
});

test('Sicurezza: una categoria si aggiunge, si spegne, si riaccende e si toglie; quella senza elenco lo dice', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => globalThis.SN_CATEGORIE_MAIN.usaModello(async () => '{"lista": null}'));
  const page = await (async () => {
    await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://security/')); return !!p; }, { timeout: 8000 }).toBe(true);
    return p;
  })();
  await page.waitForSelector('#sec-cat-input');
  const scelte = async () => ((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).security.siteBlock);
  await expect(page.locator('#sec-cat-pagine-row')).toBeHidden();
  await page.fill('#sec-cat-input', 'scommesse');
  await page.press('#sec-cat-input', 'Enter');
  await expect(page.locator('#sec-cat-list li')).toHaveCount(1);
  await expect(page.locator('#sec-cat-list li').first()).toContainText('Elenco dei siti di scommesse');
  await page.fill('#sec-cat-input', 'violenza');
  await page.click('#sec-cat-add');
  await expect(page.locator('#sec-cat-list li').nth(1)).toContainText('Nessun elenco la conosce: Filo la riconosce pagina per pagina', { timeout: 8000 });
  await expect(page.locator('#sec-cat-pagine-row')).toBeVisible();
  // La stima accanto all'opzione la calcola il modello scelto, come la pagina Modelli: niente cifra scritta a mano.
  await expect(page.locator('#sec-cat-pagine-stima')).toHaveText(/al mese.*risposta in circa 1 s/, { timeout: 15_000 });
  // Una doppia, o vuota, si rifiuta col perché.
  await page.fill('#sec-cat-input', 'Scommesse');
  await page.press('#sec-cat-input', 'Enter');
  await expect(page.locator('#sec-cat-error')).toContainText('già fra le categorie');
  expect((await scelte()).categorie).toEqual(['scommesse', 'violenza']);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-cat').screenshot({ path: join(SHOTS, 'categorie-siti-sicurezza.png') });

  const prima = page.locator('#sec-cat-list li').first();
  await prima.getByRole('button', { name: 'Spegni' }).click();
  await expect(prima).toContainText('Spenta');
  expect((await scelte()).categorieSpente).toEqual(['scommesse']);
  await prima.getByRole('button', { name: 'Accendi' }).click();
  await expect.poll(async () => (await scelte()).categorieSpente).toEqual([]);
  await prima.getByRole('button', { name: 'Togli' }).click();
  await expect(page.locator('#sec-cat-list li')).toHaveCount(1);
  expect((await scelte()).categorie).toEqual(['violenza']);
});

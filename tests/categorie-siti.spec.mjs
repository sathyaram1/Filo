// Il blocco per categorie (#984) e le pagine che nessun elenco conosce (#985), visti dall'utente: un popup di una
// categoria si ferma col messaggio e «Apri comunque» carica davvero la pagina; la chat toglie una categoria solo dopo
// la parola scritta; un popup sconosciuto che il modello giudica bloccato non si vede mai; una pagina aperta da te si
// vede subito e si copre dopo. Rete finta: tests/helpers/reteFinta.mjs; il modello è finto (SN_CATEGORIE_MAIN.usaModello).

import { mkdirSync, writeFileSync } from 'node:fs';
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
  // Mentre il modello decide, la finestra (ancora vuota, tenuta dalla pagina) dice che Filo la controlla.
  await expect.poll(async () => !!(await finestraCon(app, 'Filo controlla questa pagina')), { timeout: 5000 }).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  // La finestra intera, come la vede l'utente: la copertura dentro la scheda, con la barra di Filo.
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return (await win.webContents.capturePage()).toPNG().toString('base64');
  });
  writeFileSync(join(SHOTS, 'categorie-siti-copertura.png'), Buffer.from(png, 'base64'));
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

// Ogni copertura «Un attimo» comparsa da adesso in una scheda.
async function seguiCopertura(app) {
  await app.evaluate(({ webContents }) => {
    globalThis.__coperte = [];
    clearInterval(globalThis.__copTimer);
    globalThis.__copTimer = setInterval(() => {
      for (const wc of webContents.getAllWebContents()) {
        try { const u = wc.getURL(); if (/code=controllo/.test(u) && !globalThis.__coperte.includes(u)) globalThis.__coperte.push(u); } catch (_) {}
      }
    }, 20);
  });
  return () => app.evaluate(() => globalThis.__coperte.slice());
}

const VIOLENZA = { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true };

test('#985: la pagina aperta dall\'utente che rimbalza si vede subito, senza copertura, e si chiede al sito una volta', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, [], 4000);
  const coperte = await seguiCopertura(app);
  // Rinvio del server dentro lo stesso sito (la radice che porta alla lingua).
  rete.pagina('sito.test', '/it/', '<h1>PAGINA ITALIANA</h1>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), rete.rimbalzo('sito.test', '/', 'http://sito.test/it/'));
  await expect.poll(async () => !!(await finestraCon(app, 'PAGINA ITALIANA')), { timeout: 2500 }).toBe(true);
  // Salto della pagina dentro lo stesso sito, appena aperta.
  rete.pagina('articolo.test', '/it/', '<h1>ARTICOLO ITALIANO</h1>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), rete.pagina('articolo.test', '/', '<script>location.replace("/it/")</script>'));
  await expect.poll(async () => !!(await finestraCon(app, 'ARTICOLO ITALIANO')), { timeout: 2500 }).toBe(true);
  // Un collegamento che passa da un tracciatore verso un accesso che vale una volta: arriva intero.
  rete.pagina('libero.test', '/accesso', (n) => (n === 1 ? '<h1>ACCESSO RIUSCITO</h1>' : '<h1>LINK GIA USATO</h1>'));
  await shell.evaluate((u) => window.filoShell.tabs.open(u), rete.rimbalzo('tracker.test', '/c', 'http://libero.test/accesso'));
  await expect.poll(async () => !!(await finestraCon(app, 'ACCESSO RIUSCITO')), { timeout: 2500 }).toBe(true);
  expect(rete.colpi('libero.test', '/accesso')).toBe(1);
  expect(await coperte(), 'nessuna copertura sulle pagine aperte dall\'utente').toEqual([]);
});

test('#985: un salto che la pagina fa da sola verso un sito sconosciuto bloccato non si vede mai; subito dopo un modulo inviato sì', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 800);
  rete.pagina('accorcia.test', '/z', '<h1>SALTO SCONOSCIUTO</h1>');
  const partenza = rete.pagina('sito.test', '/', '<h1>partenza</h1>');
  await apri(app, shell, partenza);
  // Il giudizio della pagina di partenza, aperta dall'utente, finisce prima del salto.
  await expect.poll(() => app.evaluate(() => globalThis.__catChiamate.length), { timeout: 8000 }).toBe(1);
  await shell.waitForTimeout(1200);
  const viste = await seguiHost(app, 'accorcia.test');
  await app.windows().find((w) => w.url().startsWith('http://sito.test/')).evaluate(() => { location.href = 'http://accorcia.test/z'; });
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 12_000 }).toBe(true);
  expect(await viste(), 'il salto non è mai arrivato a schermo').toEqual([]);

  // Un salto subito dopo l'invio di un modulo è la risposta che l'utente ha chiesto: si vede subito.
  await modelloPagine(app, [], 4000);
  rete.pagina('libero.test', '/risposta', '<h1>RISPOSTA DEL MODULO</h1>');
  const modulo = rete.pagina('sito.test', '/modulo', '<h1>modulo</h1>');
  await apri(app, shell, modulo);
  const coperte = await seguiCopertura(app);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.tabs.find((t) => t.view.webContents.getURL().includes('sito.test/modulo'))._invioPagina = Date.now();
  });
  await app.windows().find((w) => w.url().includes('sito.test/modulo')).evaluate(() => { location.href = 'http://libero.test/risposta'; });
  await expect.poll(async () => !!(await finestraCon(app, 'RISPOSTA DEL MODULO')), { timeout: 2500 }).toBe(true);
  expect(await coperte()).toEqual([]);
});

test('#985: il popup tenuto dalla pagina resta suo anche mentre è coperto', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, [], 1500);
  const pop =rete.pagina('libero.test', '/pop', '<h1>FINESTRELLA</h1><script>window.opener && window.opener.postMessage("dal-popup", "*")</script>');
  const pagina = rete.pagina('sito.test', '/', `<p id="esito">-</p><button id="b" onclick="
    window.addEventListener('message', (e) => { document.getElementById('esito').textContent = 'RISPOSTA ' + e.data; });
    const w = window.open('${pop}', 'paga'); if (!w) document.getElementById('esito').textContent = 'NESSUNA FINESTRA';">paga</button>`);
  await apri(app, shell, pagina);
  const sito = app.windows().find((w) => w.url().includes('sito.test'));
  await sito.click('#b');
  await expect.poll(async () => !!(await finestraCon(app, 'Filo controlla questa pagina')), { timeout: 5000 }).toBe(true);
  expect(await finestraCon(app, 'FINESTRELLA'), 'coperta mentre il modello decide').toBeNull();
  await expect(sito.locator('#esito')).toHaveText('RISPOSTA dal-popup', { timeout: 12_000 });
});

test('#984: un elenco che arriva ferma le schede già aperte sui suoi siti; scaricato, si salva', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { categorie: ['scommesse'], categorieElenchi: { scommesse: 'gambling' }, categoriePagine: false });
  const url = rete.pagina('blocked.test', '/tavolo', '<h1>TAVOLO DA GIOCO</h1>');
  await apri(app, shell, url);
  await expect.poll(async () => !!(await finestraCon(app, 'TAVOLO DA GIOCO')), { timeout: 8000 }).toBe(true);
  const salvato = await app.evaluate(async () => {
    const Cat = globalThis.SN_CATEGORIE_MAIN;
    Cat.perProve.usaScaricamento(async () => '# elenco\n0.0.0.0 blocked.test\n');
    return Cat.perProve.scaricaLista('gambling');
  });
  expect(salvato).toBe(true);
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('blocked.test')), { timeout: 8000 }).toBe(true);
});

test('#985: di una pagina delicata al modello va solo l\'indirizzo', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, [], 0);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { pagineDelicate: { siti: ['tracker.test'] } } } }));
  await apri(app, shell, rete.pagina('tracker.test', '/conto', '<title>Il mio conto</title><h1>SALDO SEGRETO</h1>'));
  await expect.poll(() => app.evaluate(() => globalThis.__catChiamate.length), { timeout: 8000 }).toBe(1);
  const [chiamata] = await app.evaluate(() => globalThis.__catChiamate);
  expect(chiamata.testo).toContain('Indirizzo: http://tracker.test/conto');
  expect(chiamata.testo).not.toContain('SALDO SEGRETO');
  expect(chiamata.testo).not.toContain('Il mio conto');
});

test('#1811.1: spenta la casella in Sicurezza, il sito che il modello aveva bloccato si riapre e le sue pagine si aprono', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['tracker.test'], 300);
  await apri(app, shell, rete.pagina('tracker.test', '/a', '<h1>PRIMA PAGINA</h1>'));
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 12_000 }).toBe(true);

  await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
  let sicurezza = null;
  await expect.poll(() => { sicurezza = app.windows().find((w) => w.url().startsWith('filo://security/')); return !!sicurezza; }, { timeout: 8000 }).toBe(true);
  await expect(sicurezza.locator('#sec-cat-pagine')).toBeChecked({ timeout: 8000 });
  await sicurezza.locator('#sec-cat-pagine').uncheck();
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).security.siteBlock.categoriePagine, { timeout: 8000 }).toBe(false);

  // La scheda ferma torna sulla sua pagina, e un'altra pagina dello stesso sito si apre e resta.
  await expect.poll(async () => !!(await finestraCon(app, 'PRIMA PAGINA')), { timeout: 10_000 }).toBe(true);
  await apri(app, shell, rete.pagina('tracker.test', '/b', '<h1>SECONDA PAGINA</h1>'));
  await expect.poll(async () => !!(await finestraCon(app, 'SECONDA PAGINA')), { timeout: 8000 }).toBe(true);
  await shell.waitForTimeout(1500);
  expect((await schede(app)).filter((u) => PAGINA_BLOCCATA.test(u))).toEqual([]);
});

test('#1811.1: un popup che il server rimanda verso un sito sconosciuto bloccato resta coperto finché il modello decide', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 800);
  rete.pagina('accorcia.test', '/film', '<title>Scene forti</title><h1>FILM DOPO IL RINVIO</h1>');
  const passaggio = rete.rimbalzo('libero.test', '/vai', 'http://accorcia.test/film');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${passaggio}')">guarda</button>`);
  await apri(app, shell, pagina);
  const viste = await seguiHost(app, 'accorcia.test');
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 15_000 }).toBe(true);
  await shell.waitForTimeout(500);
  expect(await viste(), 'la pagina dopo il rinvio non è mai arrivata a schermo').toEqual([]);
  // Il sito del rinvio si giudica col suo inizio; quello di passaggio non prende il contenuto dell'altro.
  const chiamate = await app.evaluate(() => globalThis.__catChiamate);
  expect(chiamate.find((c) => c.testo.includes('Indirizzo: http://accorcia.test/film')).testo).toContain('Scene forti');
  expect(chiamate.find((c) => c.testo.includes('Indirizzo: http://libero.test/vai')).testo).not.toContain('Scene forti');
});

test('#2294.1: il secondo clic di un doppio clic, dato alla scheda del popup ancora vuota, non fa passare il rinvio del server per una scelta dell\'utente', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 800);
  rete.pagina('accorcia.test', '/film', '<title>Scene forti</title><h1>FILM DOPO IL RINVIO</h1>');
  const passaggio = rete.rimbalzo('libero.test', '/vai', 'http://accorcia.test/film', { ritardoMs: 4000 });
  // Il sito di passaggio è già giudicato: il popup parte scoperto, e a coprire la pagina d'arrivo resta solo il rinvio.
  await apri(app, shell, rete.pagina('libero.test', '/', '<h1>SITO DI PASSAGGIO</h1>'));
  await expect.poll(() => app.evaluate(() => globalThis.SN_CATEGORIE_MAIN.daGiudicare('http://libero.test/vai')), { timeout: 10_000 }).toBe(false);
  await apri(app, shell, rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${passaggio}')">guarda</button>`));
  const viste = await seguiHost(app, 'accorcia.test');
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  await expect.poll(() => rete.colpi('libero.test', '/vai'), { timeout: 10_000 }).toBeGreaterThan(0);
  const dati = await app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const wc = f.tabs.find((t) => t.id === f.activeId).view.webContents;
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
    return wc.mainFrame.url;
  });
  expect(dati, 'la scheda del popup, ancora senza pagina').not.toContain('http');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 15_000 }).toBe(true);
  expect(await viste(), 'la pagina dopo il rinvio non è mai arrivata a schermo').toEqual([]);
});

test('#1811.1: in Privacy massima il popup verso un sito sconosciuto bloccato nasce coperto e si ferma', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy' } } } }));
  await expect.poll(() => app.evaluate(() => globalThis.__filoCookies.currentMode(false)), { timeout: 5000 }).toBe('privacy');
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['accorcia.test'], 800);
  const bersaglio = rete.pagina('accorcia.test', '/pop', '<title>Scene forti</title><h1>POPUP IN PRIVACY</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${bersaglio}')">film</button>`);
  await apri(app, shell, pagina);
  const viste = await seguiHost(app, 'accorcia.test');
  const coperte = await seguiCopertura(app);
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('accorcia.test')), { timeout: 15_000 }).toBe(true);
  await shell.waitForTimeout(500);
  expect(await viste(), 'il popup non è mai arrivato a schermo').toEqual([]);
  // La copertura di una scheda nata staccata dalla pagina, non quella della finestra tenuta dalla pagina.
  expect((await coperte()).some((u) => u.includes('accorcia.test'))).toBe(true);
  const chiamate = await app.evaluate(() => globalThis.__catChiamate);
  expect(chiamate.find((c) => c.testo.includes('accorcia.test')).testo).toContain('Scene forti');
});

test('#1811.1: «Apri comunque» su un sito di una piattaforma vale per quel sito, non per gli altri della piattaforma', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['uno.jimdofree.com', 'due.jimdofree.com'], 300);
  rete.pagina('due.jimdofree.com', '/', '<h1>SECONDO SITO</h1>');
  await apri(app, shell, rete.pagina('uno.jimdofree.com', '/', '<h1>PRIMO SITO</h1><a id="l" href="http://due.jimdofree.com/">vicino</a>'));
  let bloccata = null;
  await expect.poll(() => { bloccata = app.windows().find((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('uno.jimdofree.com')); return !!bloccata; }, { timeout: 12_000 }).toBe(true);
  await bloccata.click('#err-retry');
  let primo = null;
  await expect.poll(async () => { primo = await finestraCon(app, 'PRIMO SITO'); return !!primo; }, { timeout: 10_000 }).toBe(true);
  await primo.click('#l');
  await expect.poll(() => app.windows().some((w) => PAGINA_BLOCCATA.test(w.url()) && w.url().includes('due.jimdofree.com')), { timeout: 12_000 }).toBe(true);
});

test('#984: un sito fermato da una categoria non lascia errori visti né notifiche contate, a differenza della lista', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categorie(app, shell, { enabled: true, blacklist: ['libero.test'], categorie: ['siti porno'], categorieElenchi: { 'siti porno': 'porn' }, categoriePagine: false }, { porn: ['blocked.test'] });
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__errori = [];
    globalThis.__avvisi = [];
    const M = globalThis.SN_CONTATORI_MAIN;
    const prima = M.erroreVisto.bind(M);
    M.erroreVisto = (tipo, o) => { globalThis.__errori.push(tipo); return prima(tipo, o); };
    const win = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const send = win.webContents.send.bind(win.webContents);
    win.webContents.send = (canale, dato) => { if (canale === 'shell:toast') globalThis.__avvisi.push(dato); return send(canale, dato); };
  });
  const bloccato = rete.pagina('blocked.test', '/a', '<h1>A</h1>');
  const inLista = rete.pagina('libero.test', '/b', '<h1>B</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="c" onclick="window.open('${bloccato}')">c</button><button id="l" onclick="window.open('${inLista}')">l</button>`);
  await apri(app, shell, pagina);
  const sito = app.windows().find((w) => w.url().includes('sito.test'));
  await sito.click('#c');
  await sito.click('#l');
  await expect.poll(() => app.evaluate(() => globalThis.__avvisi.length), { timeout: 8000 }).toBe(2);
  const avvisi = await app.evaluate(() => globalThis.__avvisi.map((a) => ({ testo: a.text, tipo: (a.opts && a.opts.tipo) || '' })));
  expect(avvisi.find((a) => a.testo.includes('categoria')).tipo).toBe('');
  expect(avvisi.find((a) => a.testo.startsWith('Sito bloccato')).tipo).toBe('sito_bloccato');
  // La pagina del blocco di una categoria (una pagina aperta da te, coperta al verdetto) non lascia l'errore visto.
  await categorie(app, shell, VIOLENZA);
  await modelloPagine(app, ['tracker.test'], 300);
  await apri(app, shell, rete.pagina('tracker.test', '/', '<h1>T</h1>'));
  await expect.poll(async () => (await schede(app)).some((u) => PAGINA_BLOCCATA.test(u) && u.includes('tracker.test')), { timeout: 8000 }).toBe(true);
  expect(await app.evaluate(() => globalThis.__errori.filter((t) => t === 'rete:bloccato').length)).toBe(0);
});

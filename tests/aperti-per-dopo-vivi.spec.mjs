// «Aperti per dopo» si aggiorna da sola (#839.3) e le pagine tolte si ritrovano (#844.1). La lista aperta vede comparire
// e sparire le pagine salvate, tolte o riaperte altrove, anche da un'altra finestra, senza ricaricare; una pagina tolta
// resta fra le «Tolte di recente» oltre l'avviso, la ricarica e il riavvio, e da lì torna in lista.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { test as testSenzaFixture } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDi, stratoConMenu } from './helpers/menuContestuale.mjs';
import { premiNellaBarra } from './helpers/barra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from './helpers/confirm.mjs';

const HOME = 'filo://home/home.html';
const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORA = Date.parse('2026-11-20T10:00:00Z');
const voce = (id, url, ore) => ({ id, url, title: `Pagina ${id.toUpperCase()}`, favicon: '', thumbnail: '', savedAt: new Date(ORA - ore * 3600e3).toISOString() });
const scheda = (home, id) => home.locator(`#grid .sn-card[data-page-id="${id}"]`);
const titoli = (home) => home.locator('#grid .sn-card-title').allTextContents();

async function semina(home, pagine, { tema = 'light' } = {}) {
  await home.evaluate(async ({ p, t }) => {
    await chrome.storage.local.set({ savedPages: p, savedPagesTolte: [] });
    await window.SN_STORAGE.updateSettings({ theme: t });
  }, { p: pagine, t: tema });
  await home.reload();
  await home.waitForLoadState('domcontentloaded');
}
// Un segno nel documento: se dopo c'è ancora, la pagina non si è ricaricata.
const segna = (home) => home.evaluate(() => { window.__senzaRicaricare = true; });
const nonRicaricata = (home) => home.evaluate(() => window.__senzaRicaricare === true);

// «Salva per dopo» per la pagina intera sta nella barra laterale dal #2555: è la strada del menu di allora.
test('i passi di #839.3: con la lista aperta, «Salva per dopo» da un\'altra scheda la fa comparire', async ({ app, openTab, testServer }) => {
  const home = await openTab(HOME);
  await semina(home, []);
  await expect(home.locator('#empty')).toBeVisible();
  await segna(home);

  const url = testServer.html('<!doctype html><title>Ricetta delle crespelle</title><body style="padding:40px"><p>Farina e uova.</p></body>');
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  const chiusa = page.waitForEvent('close', { timeout: 15_000 }).catch(() => {});
  await premiNellaBarra(app, 'saveForLater');
  await chiusa;

  await expect(home.locator('#grid .sn-card', { hasText: 'Ricetta delle crespelle' })).toHaveCount(1, { timeout: 8000 });
  await expect(home.locator('#empty')).toBeHidden();
  expect(await nonRicaricata(home)).toBe(true);
});

// La seconda finestra di Filo con «Aperti per dopo» davanti: quella che l'utente guarda affiancata.
async function listaInUnaSecondaFinestra(app) {
  await app.evaluate(async ({ BrowserWindow }, home) => {
    const rq = process.mainModule.require;
    const prima = new Set(BrowserWindow.getAllWindows().map((w) => w.id));
    const win = rq(rq('node:path').join(process.cwd(), 'src/main/window.js')).createMainWindow();
    const attendi = async (cond, cosa) => {
      const fine = Date.now() + 15_000;
      while (!cond()) {
        if (Date.now() > fine) throw new Error(cosa);
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    await attendi(() => !prima.has(win.id) && win._filoTabs && win._filoTabs.tabs.length > 0, 'la seconda finestra non ha schede');
    const tm = win._filoTabs;
    const nuova = tm.openTab(home);
    const id = (nuova && nuova.id) || nuova;
    if (id != null && tm.activeId !== id) tm.activate(id);
    const wc = () => { const t = tm.tabs.find((x) => x.id === tm.activeId); return t && t.view && t.view.webContents; };
    await attendi(() => wc() && wc().getURL().startsWith(home) && !wc().isLoading(), 'la seconda finestra non ha aperto la lista');
    await wc().executeJavaScript('window.__secondaFinestra = true');
  }, HOME);
  let lista = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      if (!w.url().startsWith(HOME)) continue;
      if (await w.evaluate(() => window.__secondaFinestra === true).catch(() => false)) { lista = w; return true; }
    }
    return false;
  }, { timeout: 15_000 }).toBe(true);
  return lista;
}

test('con la lista in un\'altra finestra: una pagina tolta, rimessa, riaperta o salvata altrove compare o sparisce subito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = { a: testServer.html('<title>A</title><p>A</p>'), b: testServer.html('<title>B</title><p>B</p>') };
  const qui = await openTab(HOME);
  await semina(qui, [voce('a', url.a, 1), voce('b', url.b, 2), voce('c', 'https://altro.example/c', 3)]);
  const la = await listaInUnaSecondaFinestra(app);
  await expect(la.locator('#grid .sn-card')).toHaveCount(3);
  await expect(la.locator('#openTolte')).toBeHidden();
  await segna(la);

  // Tolta qui: sparisce di là, dove compare la strada per ritrovarla.
  await scheda(qui, 'a').locator('.sn-card-action').click();
  await expect(scheda(la, 'a')).toHaveCount(0, { timeout: 5000 });
  await expect(la.locator('#openTolte')).toBeVisible();
  await expect(la.locator('#openTolte')).toHaveText('Tolte di recente');
  await la.screenshot({ path: 'tests/.shots/aperti-per-dopo-lista-con-tolte.png' });

  // «Annulla» qui: torna di là, al suo posto.
  await qui.locator('.home-annulla-btn').click();
  await expect.poll(() => titoli(la), { timeout: 5000 }).toEqual(['Pagina A', 'Pagina B', 'Pagina C']);
  await expect(la.locator('#openTolte')).toBeHidden();

  // Riaperta qui col clic: se ne va anche di là.
  await scheda(qui, 'b').click();
  await expect(scheda(la, 'b')).toHaveCount(0, { timeout: 5000 });

  // Salvata con Alt+S da una scheda di questa finestra: compare di là.
  const nuova = testServer.html('<!doctype html><title>Sentiero del Cucco</title><body style="padding:40px"><p>Anello.</p></body>');
  const page = await openTab(nuova);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await app.evaluate(({ BrowserWindow }, u) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.url === u));
    globalThis.__filoShortcuts.dispatch('save-for-later', win);
  }, nuova);
  await expect(la.locator('#grid .sn-card', { hasText: 'Sentiero del Cucco' })).toHaveCount(1, { timeout: 8000 });
  expect(await nonRicaricata(la)).toBe(true);

  // Un menu aperto di là su una pagina che resta non si chiude per un cambio altrove.
  await scheda(la, 'c').click({ button: 'right' });
  // Il menu sta nello strato della seconda finestra (#1055.1).
  const menuLa = menuDi(await stratoConMenu(la));
  await expect(menuLa.principale).toBeVisible();
  await scheda(qui, 'a').locator('.sn-card-action').click();
  await expect(scheda(la, 'a')).toHaveCount(0, { timeout: 5000 });
  await expect(menuLa.principale).toBeVisible();
  await la.keyboard.press('Escape');
  void shell;
});

test('le tolte di recente: tasto destro, rimetti in lista, togli per sempre, e la ricerca vale anche lì', async ({ openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const url = { a: testServer.html('<title>A</title><p>A</p>'), b: testServer.html('<title>B</title><p>B</p>') };
  const home = await openTab(HOME);
  await semina(home, [voce('a', url.a, 1), voce('b', url.b, 2), voce('c', 'https://altro.example/c', 3)], { tema: 'dark' });
  await expect(home.locator('#openTolte')).toBeHidden();
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-lista-prima.png' });

  for (const id of ['a', 'b', 'c']) {
    await scheda(home, id).locator('.sn-card-action').click();
    await expect(scheda(home, id)).toHaveCount(0);
  }
  await home.keyboard.press('Escape');
  await expect(home.locator('#empty')).toBeVisible();
  await home.locator('#openTolte').click();
  await expect(home.locator('#title')).toHaveText('Tolte di recente');
  await expect(home.locator('#back')).toBeVisible();
  // La più recente in cima, col giorno in cui è uscita.
  expect(await titoli(home)).toEqual(['Pagina C', 'Pagina B', 'Pagina A']);
  await expect(scheda(home, 'c').locator('.sn-card-action')).toHaveText('Rimetti in lista');
  await home.mouse.move(5, 5);
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-tolte-scuro.png' });

  // La ricerca filtra le tolte come la lista.
  await home.locator('#search').fill('pagina b');
  expect(await titoli(home)).toEqual(['Pagina B']);
  await home.locator('#search').fill('');

  // Il tasto destro di una tolta.
  await scheda(home, 'a').click({ button: 'right' });
  expect(await menuDi(home).vociScritte()).toEqual(['Rimetti in lista', 'Apri', 'Copia link', 'Togli per sempre']);
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-tolte-menu.png' });
  await menuDi(home).scegli('Togli per sempre');
  // #2556 — chiede prima, col nome della pagina: col no resta fra le tolte.
  await expect.poll(() => confirmText(home)).toContain('Pagina A');
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-togli-conferma.png' });
  await clickConfirm(home, 'cancel');
  await expect(home.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(scheda(home, 'a')).toHaveCount(1);
  await scheda(home, 'a').click({ button: 'right' });
  await menuDi(home).scegli('Togli per sempre');
  await clickConfirm(home);
  await expect(scheda(home, 'a')).toHaveCount(0);
  expect(await home.evaluate(async () => (await chrome.storage.local.get('savedPagesTolte')).savedPagesTolte.map((p) => p.id))).toEqual(['c', 'b']);

  // Il clic la apre e la lascia fra le tolte; «Rimetti in lista» la rimette, con l'avviso che dice dove è andata.
  await scheda(home, 'b').click();
  await expect.poll(() => shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url === u), url.b), { timeout: 8000 }).toBe(true);
  await home.bringToFront();
  await expect(scheda(home, 'b')).toHaveCount(1);
  await scheda(home, 'b').locator('.sn-card-action').click();
  await expect(scheda(home, 'b')).toHaveCount(0);
  await expect(home.locator('.sn-toast', { hasText: '«Pagina B» è di nuovo in lista.' })).toBeVisible();

  // L'ultima rimessa svuota le tolte: si torna alla lista, dove ci sono tutte e due.
  await scheda(home, 'c').locator('.sn-card-action').click();
  await expect(home.locator('#title')).toHaveText('Aperti per dopo');
  await expect(home.locator('#back')).toBeHidden();
  await expect(home.locator('#openTolte')).toBeHidden();
  expect(await titoli(home)).toEqual(['Pagina B', 'Pagina C']);
});

// #1282.1 — una pagina che si salva e si toglie spesso (la prima pagina di un giornale) sta fra le tolte una volta sola,
// e risalvata non resta anche lì.
test('salvata, tolta, risalvata e ritolta: fra le tolte di recente compare una volta, e «Rimetti in lista» la rimette', async ({ openTab, testServer }) => {
  test.setTimeout(60_000);
  const url = testServer.html('<title>Giornale</title><p>Oggi</p>');
  const home = await openTab(HOME);
  await semina(home, [voce('g', url, 1), voce('h', 'https://altro.example/h', 2)]);
  const risalva = () => home.evaluate((u) => chrome.runtime.sendMessage({ type: 'save_link', url: u, title: 'Pagina G' }), url);

  await scheda(home, 'g').locator('.sn-card-action').click();
  await expect(scheda(home, 'g')).toHaveCount(0);
  await risalva();
  await expect(scheda(home, 'g')).toHaveCount(1);
  await home.keyboard.press('Escape');
  // In lista non sta anche fra le tolte: il tasto delle tolte non ha niente da mostrare.
  await expect(home.locator('#openTolte')).toBeHidden();

  await scheda(home, 'g').locator('.sn-card-action').click();
  await expect(scheda(home, 'g')).toHaveCount(0);
  await home.keyboard.press('Escape');
  await home.locator('#openTolte').click();
  await expect(home.locator('#title')).toHaveText('Tolte di recente');
  expect(await titoli(home)).toEqual(['Pagina G']);
  await home.mouse.move(5, 5);
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-tolte-una-volta.png' });

  await scheda(home, 'g').locator('.sn-card-action').click();
  await expect(home.locator('.sn-toast', { hasText: '«Pagina G» è di nuovo in lista.' })).toBeVisible();
  await expect(home.locator('#title')).toHaveText('Aperti per dopo');
  expect(await titoli(home)).toEqual(['Pagina G', 'Pagina H']);
});

// #1282.2 — l'«Annulla» dell'avviso, mentre altrove la pagina si toglie per sempre: dice che non c'è più invece di
// tacere. Tolta per sempre, risalvata e ritolta, la rimette lo stesso (ha un altro id, lo stesso indirizzo).
test('l\'«Annulla» dell\'avviso: tolta per sempre nel frattempo dice che non c\'è più; risalvata e ritolta la rimette', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab(HOME);
  await semina(home, [voce('a', 'https://altro.example/a', 1), voce('b', 'https://altro.example/b', 2), voce('c', 'https://altro.example/c', 3)]);
  await scheda(home, 'a').locator('.sn-card-action').click();
  const avvisoA = home.locator('.home-annulla', { hasText: 'Pagina A' });
  await expect(avvisoA).toBeVisible();
  expect((await app.evaluate(() => globalThis.SN_SAVED_PAGES.dimentica('a'))).ok).toBe(true);
  await avvisoA.locator('.home-annulla-btn').click();
  await expect(home.locator('.sn-toast', { hasText: '«Pagina A» non c’è più fra le tolte di recente: non si può rimettere.' })).toBeVisible();
  await home.mouse.move(5, 5);
  await home.screenshot({ path: 'tests/.shots/aperti-per-dopo-annulla-sparita.png' });
  await expect(home.locator('.sn-toast', { hasText: 'riprova' })).toHaveCount(0);
  expect(await titoli(home)).toEqual(['Pagina B', 'Pagina C']);

  await scheda(home, 'b').locator('.sn-card-action').click();
  const avvisoB = home.locator('.home-annulla', { hasText: 'Pagina B' });
  await expect(avvisoB).toBeVisible();
  const nuovoId = await app.evaluate(async () => {
    const SP = globalThis.SN_SAVED_PAGES;
    await SP.dimentica('b');
    const v = await SP.save({ url: 'https://altro.example/b', title: 'Pagina B' });
    await SP.remove(v.id);
    return v.id;
  });
  expect(nuovoId).not.toBe('b');
  await avvisoB.locator('.home-annulla-btn').click();
  await expect.poll(() => titoli(home), { timeout: 5000 }).toEqual(['Pagina B', 'Pagina C']);
  await expect(home.locator('.sn-toast', { hasText: '«Pagina B» non c’è più' })).toHaveCount(0);
  await expect(home.locator('.sn-toast', { hasText: 'riprova' })).toHaveCount(0);
  await expect(home.locator('#openTolte')).toBeHidden();
});

// Le tolte vanno nel backup con la loro icona come immagine, come le salvate: il rimando alla copia di questo computer
// su un altro non porta a niente.
test('nel backup le tolte di recente portano l\'icona come immagine, come le pagine salvate', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const cartella = cartellaTemporanea('filo-tolte-backup-');
  const zip = join(cartella, 'backup.zip');
  try {
    const icone = await app.evaluate(async ({ dialog }, { png, z }) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: z });
      await globalThis.chrome.storage.local.set({ savedPages: [], savedPagesTolte: [] });
      const tenuta = await globalThis.SN_SAVED_PAGES.save({ url: 'https://tenuta.example/', title: 'Tenuta', favicon: png });
      const tolta = await globalThis.SN_SAVED_PAGES.save({ url: 'https://tolta.example/', title: 'Tolta', favicon: png });
      await globalThis.SN_SAVED_PAGES.remove(tolta.id);
      return { tenuta: tenuta.favicon, tolta: (await globalThis.SN_SAVED_PAGES.listaTolte())[0].favicon };
    }, { png: PNG, z: zip });
    // Sul computer la voce tiene il rimando alla copia, non l'immagine.
    expect(icone.tolta).toMatch(/^filo:\/\/icone\//);

    const sicurezza = await openTab('filo://security/');
    await sicurezza.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip), { timeout: 10_000 }).toBe(true);
    const dati = JSON.parse(execFileSync('unzip', ['-p', zip, 'data.json'], { encoding: 'utf8' }));
    const [salvata] = dati.savedPages;
    const [tolta] = dati.savedPagesTolte;
    expect(tolta.title).toBe('Tolta');
    const forma = (f) => (/^images\//.test(f || '') ? 'immagine nello zip' : /^data:image\//.test(f || '') ? 'immagine' : `rimando: ${f}`);
    expect(forma(salvata.favicon)).not.toMatch(/^rimando/);
    expect(forma(tolta.favicon)).toBe(forma(salvata.favicon));
  } finally {
    rmSync(cartella, { recursive: true, force: true });
  }
});

// Il criterio di #844.1: tolta, avviso scaduto, pagina ricaricata, Filo riavviato. La si ritrova e la si rimette.
testSenzaFixture('una pagina tolta si ritrova fra le tolte dopo l\'avviso scaduto, la ricarica e il riavvio di Filo', async () => {
  testSenzaFixture.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-tolte-riavvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const apriLista = async (app) => {
    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), HOME);
    let home = null;
    await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith(HOME)) || null; return !!home; }, { timeout: 15_000 }).toBe(true);
    await home.waitForLoadState('domcontentloaded');
    return home;
  };
  try {
    let app = await lancia();
    try {
      let home = await apriLista(app);
      await semina(home, [voce('a', 'https://campeggio.example/bolsena', 1), voce('b', 'https://altro.example/b', 2)]);
      await scheda(home, 'a').locator('.sn-card-action').click();
      await expect(home.locator('.home-annulla')).toBeVisible();
      // L'avviso con «Annulla» scade da solo.
      await expect(home.locator('.home-annulla')).toHaveCount(0, { timeout: 12_000 });
      await home.reload();
      await expect(home.locator('#grid .sn-card')).toHaveCount(1);
      await expect(home.locator('#openTolte')).toBeVisible();
      home = null;
    } finally {
      await chiudiApp(app);
    }

    app = await lancia();
    try {
      const home = await apriLista(app);
      await expect(home.locator('#openTolte')).toBeVisible({ timeout: 10_000 });
      await home.locator('#openTolte').click();
      await expect(scheda(home, 'a')).toHaveCount(1);
      await expect(scheda(home, 'a')).toContainText('campeggio.example');
      await scheda(home, 'a').locator('.sn-card-action').click();
      await expect(home.locator('#title')).toHaveText('Aperti per dopo');
      expect(await titoli(home)).toEqual(['Pagina A', 'Pagina B']);
    } finally {
      await chiudiApp(app);
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});

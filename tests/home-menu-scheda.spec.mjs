// #844 — In «Aperti per dopo» il tasto destro su una pagina salvata apre il SUO menu (non quello generale di
// Filo): Apri, Apri e tienila in lista, Copia link, Rimuovi con «Annulla» che la rimette dov'era. Lo stesso menu si
// apre e si percorre da tastiera. #979: niente riquadri per categoria né «Sposta in…», anche con i dati di prima.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const HOME = 'filo://home/home.html';
const ORA = Date.parse('2026-10-10T10:00:00Z');

function voce(id, url, ore, categoria) {
  return {
    id, url, title: `Pagina ${id.toUpperCase()}`, favicon: '', thumbnail: '',
    savedAt: new Date(ORA - ore * 3600e3).toISOString(),
    ...(categoria ? { categoryId: categoria.id, category: categoria.name } : {}),
  };
}

// `categorie`: i dati scritti quando le categorie automatiche c'erano (#979), con l'interruttore rimasto acceso.
async function semina(home, { pagine, categorie = null, tema = 'light' }) {
  await home.evaluate(async ({ pagine: p, categorie: c, tema: t }) => {
    await chrome.storage.local.set({ savedPages: p, savedPagesTolte: [], ...(c ? { categories: c } : {}) });
    await window.SN_STORAGE.updateSettings({ theme: t, ...(c ? { featureFlags: { categorize: true } } : {}) });
  }, { pagine, categorie, tema });
  await home.reload();
  await home.waitForLoadState('domcontentloaded');
}

const salvate = (home) => home.evaluate(async () => (await chrome.storage.local.get('savedPages')).savedPages || []);
// Il menu della scheda è a icone (#2555): le voci, ogni icona seguita dalle varianti del suo verbo.
async function vociScheda(home) {
  await expect(menuDi(home).principale).toBeVisible();
  return menuDi(home).vociScritte();
}
// Il menu sta nello strato sopra la scheda (#1055.1): il fuoco e i tasti sono i suoi.
const iconaFocalizzata = (home) => menuDi(home).valuta(() => document.activeElement?.getAttribute('aria-label') || '');
const tasto = (home, k) => menuDi(home).tastiera.press(k);
const scheda = (home, id) => home.locator(`#grid .sn-card[data-page-id="${id}"]`);
// Un avviso chiuso resta nel documento il tempo della dissolvenza.
const annullaVivo = (home) => home.locator('.home-annulla:not([data-sn-closing]) .home-annulla-btn');

test('tasto destro: copia link, rimuovi e Annulla, apri e tienila; le categorie di prima non contano più', async ({ app, shell, openTab, testServer }) => {
  const VIDEO = { id: 'c-video', name: 'Video da guardare' };
  const url = { a: testServer.html('<title>A</title><p>A</p>'), b: testServer.html('<title>B</title><p>B</p>'), c: testServer.html('<title>C</title><p>C</p>') };
  const home = await openTab(HOME);
  await semina(home, {
    pagine: [voce('a', url.a, 1), voce('b', url.b, 2, VIDEO), voce('c', url.c, 3), voce('d', 'https://altro.example/d', 4, { id: 'c-sparita', name: 'Sparita' })],
    categorie: [VIDEO],
  });

  // Una lista sola con la ricerca, anche con l'interruttore di prima acceso e le pagine categorizzate.
  await expect(home.locator('#grid .sn-card')).toHaveCount(4);
  await expect(home.locator('.sn-cat-tile')).toHaveCount(0);
  await expect(home.locator('#search')).toBeVisible();
  await expect(home.locator('#back')).toBeHidden();
  await expect(home.locator('#grid')).not.toContainText('Video da guardare');

  // Fuori da una scheda il tasto destro resta quello di Filo: è la prova che sulla scheda non lo è.
  await home.locator('#title').click({ button: 'right' });
  await expect(menuDi(home).locator('.sn-menu').first()).toBeVisible();
  await home.keyboard.press('Escape');
  await expect(menuDi(home).locator('.sn-menu:visible')).toHaveCount(0);

  // Il menu della scheda ha le voci della scheda, non quelle del menu generale di Filo, e niente «Sposta in…».
  await scheda(home, 'b').click({ button: 'right' });
  expect(await vociScheda(home)).toEqual(['Apri', 'Apri e tienila in lista', 'Copia link', 'Rimuovi']);
  await home.screenshot({ path: 'tests/.shots/home-menu-scheda.png' }).catch(() => {});
  await home.keyboard.press('Escape');

  // Copia link → negli appunti c'è l'indirizzo.
  await scheda(home, 'a').click({ button: 'right' });
  await menuDi(home).scegli('Copia link');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(url.a);
  // …e, per dove si scrive testo formattato, il collegamento col titolo della pagina (#2557).
  await expect.poll(() => app.evaluate(async ({ clipboard }) => {
    const v = (await clipboard.read()).find((x) => x.types.includes('text/html'));
    return v ? (await v.getType('text/html')).text() : '';
  })).toMatch(/<a href="http[^"]+">[^<]+<\/a>/);
  await expect(menuDi(home).pannelli).toHaveCount(0);

  // Rimuovi → «Annulla» rimette la pagina dov'era, con la sua data.
  const prima = (await salvate(home)).find((p) => p.id === 'a');
  await scheda(home, 'a').click({ button: 'right' });
  await menuDi(home).scegli('Rimuovi');
  await expect(scheda(home, 'a')).toHaveCount(0);
  expect((await salvate(home)).some((p) => p.id === 'a')).toBe(false);
  const annulla = home.locator('.home-annulla');
  await expect(annulla).toBeVisible();
  await expect(annulla).toContainText('«Pagina A» rimossa.');
  await expect(annulla).toHaveCSS('opacity', '1');
  await home.screenshot({ path: 'tests/.shots/home-annulla.png' }).catch(() => {});
  await annulla.locator('.home-annulla-btn').click();
  await expect(scheda(home, 'a')).toHaveCount(1);
  const rimessa = await salvate(home);
  expect(rimessa.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  expect(rimessa[0]).toEqual(prima);

  // Apri e tienila in lista → la pagina si apre in una scheda e resta fra le salvate.
  await scheda(home, 'a').click({ button: 'right' });
  await menuDi(home).scegli('Apri e tienila in lista');
  await expect.poll(async () => shell.evaluate(async (u) => {
    const snap = await window.filoShell.tabs.snapshot();
    return snap.tabs.some((t) => t.url === u);
  }, url.a), { timeout: 8_000 }).toBe(true);
  expect((await salvate(home)).some((p) => p.id === 'a')).toBe(true);
  await expect(scheda(home, 'a')).toHaveCount(1);
});

test('da tastiera: Maiusc+F10 e il tasto Menu aprono il menu, le frecce scelgono, Invio esegue, Annulla si raggiunge', async ({ shell, openTab, testServer }) => {
  const url = { a: testServer.html('<title>A</title><p>A</p>'), b: testServer.html('<title>B</title><p>B</p>') };
  const home = await openTab(HOME);
  await semina(home, { pagine: [voce('a', url.a, 1), voce('b', url.b, 2)], tema: 'dark' });
  await expect(home.locator('#grid .sn-card')).toHaveCount(2);

  await scheda(home, 'a').focus();
  await home.keyboard.press('Shift+F10');
  await expect(menuDi(home).principale).toBeVisible();
  expect(await menuDi(home).scritte()).toEqual(['Apri', 'Copia link', 'Rimuovi']);
  // Il fuoco parte dalla prima icona; le frecce scelgono fra le icone (#2555), Inizio torna alla prima.
  await expect.poll(() => iconaFocalizzata(home)).toBe('Apri');
  await tasto(home, 'ArrowRight');
  await expect.poll(() => iconaFocalizzata(home)).toMatch(/^(Apri|Copia link|Rimuovi)$/);
  await tasto(home, 'Home');
  await expect.poll(() => iconaFocalizzata(home)).toBe('Apri');
  await home.screenshot({ path: 'tests/.shots/home-menu-scheda-scuro.png' }).catch(() => {});
  await tasto(home, 'Escape');
  await expect(menuDi(home).pannelli).toHaveCount(0);
  await expect(scheda(home, 'a')).toBeFocused();

  // Tasto Menu, Fine → «Rimuovi», Invio: la scheda va via e il fuoco passa ad «Annulla».
  await home.keyboard.press('ContextMenu');
  await expect(menuDi(home).principale).toBeVisible();
  await tasto(home, 'End');
  await expect.poll(() => iconaFocalizzata(home)).toBe('Rimuovi');
  await tasto(home, 'Enter');
  await expect(scheda(home, 'a')).toHaveCount(0);
  await expect(annullaVivo(home)).toBeFocused();
  await expect(home.locator('.home-annulla')).toHaveCSS('opacity', '1');
  await home.screenshot({ path: 'tests/.shots/home-annulla-scuro.png' }).catch(() => {});

  // Invio su «Annulla» la rimette e le dà il fuoco.
  await home.keyboard.press('Enter');
  await expect(scheda(home, 'a')).toBeFocused();
  expect((await salvate(home)).map((p) => p.id)).toEqual(['a', 'b']);

  // Invio sul «Rimuovi» della scheda rimuove, non apre; Esc lascia l'avviso e torna all'elenco.
  await scheda(home, 'b').locator('.sn-card-action').focus();
  await home.keyboard.press('Enter');
  await expect(scheda(home, 'b')).toHaveCount(0);
  await expect(annullaVivo(home)).toBeFocused();
  await home.keyboard.press('Escape');
  await expect(scheda(home, 'a')).toBeFocused();
  await expect(home.locator('.home-annulla')).toHaveCount(0);
  expect((await salvate(home)).map((p) => p.id)).toEqual(['a']);
  await expect.poll(async () => shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url === u), url.b)).toBe(false);

  // «Apri» dal menu: come il clic, la apre e la toglie dalla lista. La lettera A è il tasto singolo di Apri, e lo
  // esegue (#2555).
  await scheda(home, 'a').focus();
  await home.keyboard.press('Shift+F10');
  await expect(menuDi(home).principale).toBeVisible();
  await tasto(home, 'a');
  await expect.poll(async () => shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url === u), url.a), { timeout: 8_000 }).toBe(true);
  await expect.poll(async () => (await salvate(home)).length).toBe(0);
});

test('in una lista lunga «Annulla» è sotto le dita di chi usa la tastiera e non scade finché ha il fuoco; col mouse il fuoco resta dov’era', async ({ openTab }) => {
  const home = await openTab(HOME);
  const pagine = Array.from({ length: 12 }, (_, i) => voce(`p${i + 1}`, `https://esempio${i + 1}.example/x`, i + 1));
  await semina(home, { pagine });
  await expect(home.locator('#grid .sn-card')).toHaveCount(12);

  await scheda(home, 'p1').focus();
  await home.keyboard.press('Shift+F10');
  await expect.poll(() => iconaFocalizzata(home)).toBe('Apri');
  await tasto(home, 'End');
  await tasto(home, 'Enter');
  await expect(scheda(home, 'p1')).toHaveCount(0);
  await expect(annullaVivo(home)).toBeFocused();
  // Oltre i sette secondi dell'avviso: col fuoco sopra resta.
  await home.waitForTimeout(8_000);
  await expect(annullaVivo(home)).toBeFocused();
  await home.keyboard.press('Enter');
  await expect(scheda(home, 'p1')).toBeFocused();
  expect((await salvate(home)).map((p) => p.id)).toEqual(pagine.map((p) => p.id));

  await home.locator('#search').focus();
  await scheda(home, 'p3').locator('.sn-card-action').click();
  await expect(scheda(home, 'p3')).toHaveCount(0);
  await expect(home.locator('.home-annulla:not([data-sn-closing])')).toBeVisible();
  await expect(annullaVivo(home)).not.toBeFocused();
});

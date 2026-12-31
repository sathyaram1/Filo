// #1476.1 — Ctrl/Cmd+L fa comparire sopra la scheda la barra col solo indirizzo, selezionato: Ctrl+C subito dopo lo copia,
// quello che si scrive prende il suo posto, e la pagina sotto non si muove. Vale da ogni strada e da ogni pagina.

import { test, expect } from './fixtures/electron.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { menuAperto } from './helpers/barra.mjs';
import { batti, CTRL_C, CTRL_L, paginaBarraIndirizzo, statoBarraIndirizzo as stato, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scriviAppunti = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);
const PAGINA = '<title>SITO</title><style>body{margin:0;background:#9cc}</style><h1 id="ok">Testo della pagina</h1><input id="c">';

// Apre la barra dalla pagina e aspetta il campo pronto.
async function apri(app) {
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L]);
  await expect.poll(() => stato(app).then((s) => s.pronta && s.visibile), { timeout: 10_000 }).toBe(true);
  return (await paginaBarraIndirizzo(app)).locator('#indirizzo');
}
const chiusa = (app) => expect.poll(() => stato(app).then((s) => [s.aperta, s.visibile])).toEqual([false, false]);

test('Ctrl+L e subito Ctrl+C copiano l\'indirizzo della pagina, che non si muove e resta dov\'era', async ({ app, openTab, testServer }, info) => {
  const url = testServer.html(PAGINA);
  const page = await openTab(`${url}?a=1&b=due#qui`);
  await page.waitForSelector('#ok');
  await scriviAppunti(app, 'roba di prima');
  await tastieraAllaPagina(app);
  const prima = await stato(app);

  // La prima volta la vista deve ancora nascere: i tasti battuti intanto sono già della barra.
  const t0 = Date.now();
  await batti(app, [CTRL_L, CTRL_C]);
  await expect.poll(() => appunti(app), { timeout: 10_000, intervals: [10] }).toBe(`${url}?a=1&b=due#qui`);
  info.annotations.push({ type: 'tempo', description: `prima apertura e copia in ${Date.now() - t0} ms` });

  const s = await stato(app);
  expect(s.visibile && s.sopra && s.aperta, 'si vede sopra la scheda').toBe(true);
  expect(s.tastiera).toBe('barra');
  expect(s.pagina, 'la pagina non si sposta').toEqual(prima.pagina);
  expect(s.schede, 'nessuna scheda nuova e nessuna navigazione').toEqual(prima.schede);
  // In alto, dentro la pagina e centrata.
  expect(s.bordi.y).toBe(s.pagina.y + 8);
  expect(Math.abs((s.bordi.x + s.bordi.width / 2) - (s.pagina.x + s.pagina.width / 2))).toBeLessThanOrEqual(1);
  const barra = await paginaBarraIndirizzo(app);
  await expect(barra.locator('#indirizzo')).toHaveValue(`${url}?a=1&b=due#qui`);
  expect(await barra.evaluate(() => document.querySelectorAll('body > :not(script)').length), 'solo l\'indirizzo').toBe(1);

  // Da calda: chiusa e riaperta.
  await batti(app, ['Escape']);
  await chiusa(app);
  await scriviAppunti(app, '');
  const t1 = Date.now();
  await batti(app, [CTRL_L, CTRL_C]);
  await expect.poll(() => appunti(app), { intervals: [10] }).toBe(`${url}?a=1&b=due#qui`);
  info.annotations.push({ type: 'tempo', description: `seconda apertura e copia in ${Date.now() - t1} ms` });
});

test('quello che si scrive subito dopo Ctrl+L prende il posto dell\'indirizzo e Invio ci va, nella stessa scheda', async ({ app, openTab, testServer }) => {
  const altro = testServer.html('<title>ALTRO</title><input id="c" autofocus><h1>altro</h1>');
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForSelector('#ok');
  await tastieraAllaPagina(app);
  const prima = await stato(app);
  const senzaSchema = altro.replace(/^http:\/\//, '');
  await batti(app, [CTRL_L, ...senzaSchema, 'Return']);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(altro);
  const dopo = await stato(app);
  expect(dopo.attiva).toBe(prima.attiva);
  expect(dopo.schede.length).toBe(prima.schede.length);
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera), { message: 'la tastiera torna alla pagina' }).toBe('pagina');
});

test('Esc chiude senza muovere niente: la tastiera torna nel campo della pagina, che di Esc non sente neanche il rilascio', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.locator('#c').click();
  await page.evaluate(() => { window.__t = []; for (const n of ['keydown', 'keyup']) addEventListener(n, (e) => window.__t.push(`${n}:${e.key}`), true); });
  const campo = await apri(app);
  await batti(app, [...'mezza parola']);
  await expect(campo).toHaveValue('mezza parola');
  await batti(app, ['Escape']);
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('pagina');
  await batti(app, [...'ciao']);
  await expect(page.locator('#c')).toHaveValue('ciao');
  expect((await page.evaluate(() => window.__t)).filter((x) => /Escape/.test(x))).toEqual([]);
  // Riaperta, mostra di nuovo l'indirizzo e non la mezza parola.
  await apri(app);
  await expect(campo).toHaveValue(page.url());
});

test('Invio a campo vuoto o di soli spazi chiude e basta; un testo libero è una ricerca, un sito scritto come nella home si apre', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  const campo = await apri(app);
  await campo.fill('   ');
  await batti(app, ['Return']);
  await chiusa(app);
  expect((await stato(app)).url).toBe(page.url());

  // La destinazione è decisa dalla stessa regola della home: qui si guarda dove si sarebbe andati, senza rete.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.__naviga = tm.navigate; globalThis.__dove = [];
    tm.navigate = (id, u) => { globalThis.__dove.push(globalThis.SN_URL_NAV.normalizeUrl(u)); };
  });
  const cerca = (t) => `https://www.google.com/search?q=${encodeURIComponent(t)}`;
  for (const [t, dove] of [
    ...['gatti & <b>cani</b> 🐈', 'x'.repeat(5000), '/un gatto'].map((x) => [x, cerca(x)]),
    // Scritto come nella home, con la barra davanti; un percorso resta il file.
    ['/example.com', 'https://example.com'], ['/localhost:3000', 'http://localhost:3000'], ['/home/u/a.txt', 'file:///home/u/a.txt'],
  ]) {
    await apri(app);
    await campo.fill(t);
    await batti(app, ['Return']);
    await chiusa(app);
    expect((await app.evaluate(() => globalThis.__dove)).at(-1)).toBe(dove);
  }
});

test('sulla home la barra è vuota e quello che c\'era scritto nella home resta', async ({ app, shell }) => {
  await shell.waitForLoadState('domcontentloaded');
  let id = null;
  await expect.poll(async () => (id = await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const a = t.tabs.find((x) => x.id === t.activeId);
    return a && String(a.url).startsWith('filo://newtab/') && !a.loading ? a.id : null;
  })), { timeout: 15_000 }).not.toBe(null);
  let home = null;
  await expect.poll(async () => Boolean(home = await paginaDellaScheda(app, id, (p) => p.url().startsWith('filo://newtab/'))), { timeout: 10_000 }).toBe(true);
  await home.locator('#input').fill('bozza da tenere');
  const campo = await apri(app);
  await expect(campo).toHaveValue('');
  await expect(campo).toBeFocused();
  await batti(app, [...'casa']);
  await expect(campo).toHaveValue('casa');
  expect(await home.locator('#input').inputValue()).toBe('bozza da tenere');
  await batti(app, ['Escape']);
  await chiusa(app);
  expect(await home.locator('#input').inputValue()).toBe('bozza da tenere');
});

test('una pagina di Filo mostra il suo indirizzo, e quella che non risponde il sito chiesto', async ({ app, openTab }) => {
  await openTab('filo://preferences/preferences.html');
  const campo = await apri(app);
  await expect(campo).toHaveValue(/^filo:\/\/preferences\//);
  await batti(app, ['Escape']);
  await chiusa(app);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.navigate(tm.activeId, 'http://127.0.0.1:9/pagina');
  });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    return t.view.webContents.getURL().includes('error') && !t.loading;
  }), { timeout: 20_000 }).toBe(true);
  await apri(app);
  await expect(campo).toHaveValue('http://127.0.0.1:9/pagina');
});

test('col testo scritto e non inviato nella pagina, l\'indirizzo nuovo si apre in una scheda accanto', async ({ app, openTab, testServer }) => {
  const altro = testServer.html('<title>ALTRO</title><h1>altro</h1>');
  const url = testServer.html('<title>Modulo</title><textarea id="t"></textarea>');
  const page = await openTab(url);
  await page.locator('#t').fill('una lettera lunga scritta a mano');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    return !!tm.tabs.find((t) => t.id === tm.activeId).formDirty;
  }), { timeout: 10_000 }).toBe(true);
  const prima = await stato(app);
  const campo = await apri(app);
  expect((await stato(app)).schede, 'aprire la barra non tocca le schede').toEqual(prima.schede);
  await campo.fill(altro);
  await batti(app, ['Return']);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(altro);
  const dopo = await stato(app);
  expect(dopo.schede.length).toBe(prima.schede.length + 1);
  expect(dopo.schede).toContain(url);
  await chiusa(app);
  await expect(page.locator('#t')).toHaveValue('una lettera lunga scritta a mano');
});

test('un secondo Ctrl+L riseleziona tutto; un clic nella pagina o un\'altra scheda la chiudono', async ({ app, openTab, testServer }) => {
  const url1 = testServer.html(PAGINA);
  await openTab(url1);
  const page = await openTab(testServer.html(PAGINA));
  const campo = await apri(app);
  await batti(app, ['End', 'x']);
  await expect(campo).toHaveValue(`${page.url()}x`);
  await batti(app, [CTRL_L]);
  await expect.poll(() => campo.evaluate((i) => [i.value, i.selectionStart, i.selectionEnd - i.value.length])).toEqual([`${page.url()}x`, 0, 0]);

  // Il clic vero nella pagina, sotto la barra.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 300, y: 300, button: 'left', clickCount: 1 });
  });
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('pagina');

  await apri(app);
  await batti(app, [{ k: 'PageUp', m: ['control'] }]);
  await expect.poll(() => stato(app).then((s) => s.url)).toBe(url1);
  await chiusa(app);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('pagina');
  await apri(app);
  await expect(campo).toHaveValue(url1);
  // I tasti del browser valgono anche dalla barra.
  const n = (await stato(app)).schede.length;
  await batti(app, [{ k: 'W', m: ['control'] }]);
  await expect.poll(() => stato(app).then((s) => s.schede.length)).toBe(n - 1);
  await chiusa(app);
});

test('la pagina che cambia indirizzo da sola aggiorna la barra, ma non sopra quello che si sta scrivendo', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  const campo = await apri(app);
  await page.evaluate(() => history.pushState({}, '', '?passo=2'));
  await expect(campo).toHaveValue(/\?passo=2$/);
  await batti(app, [CTRL_C]);
  await expect.poll(() => appunti(app)).toMatch(/\?passo=2$/);
  const nuova = testServer.html('<title>NUOVA</title><input autofocus><h1 id="n">n</h1>');
  await page.evaluate((u) => { location.href = u; }, nuova);
  await expect(campo).toHaveValue(nuova, { timeout: 10_000 });
  await expect.poll(() => stato(app).then((s) => s.tastiera), { message: 'la pagina nuova non si prende la tastiera' }).toBe('barra');
  await batti(app, [...'sto scrivendo']);
  await expect(campo).toHaveValue('sto scrivendo');
  await page.evaluate(() => history.pushState({}, '', '?passo=3'));
  await expect.poll(() => stato(app).then((s) => s.url)).toMatch(/passo=3$/);
  await expect(campo).toHaveValue('sto scrivendo');
});

test('la stessa barra dalla fila delle schede e dalla barra dei menu; il tasto destro copia, taglia e incolla', async ({ app, shell, openTab, testServer }) => {
  const url = testServer.html(PAGINA);
  await openTab(url);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.focus(); w.webContents.focus(); });
  await shell.keyboard.press('Control+l');
  await expect.poll(() => stato(app).then((s) => s.pronta && s.visibile && s.tastiera), { timeout: 10_000 }).toBe('barra');
  const barra = await paginaBarraIndirizzo(app);
  const campo = barra.locator('#indirizzo');
  await expect(campo).toHaveValue(url);
  await batti(app, ['Escape']);
  await chiusa(app);

  await app.evaluate(({ Menu }) => {
    const cerca = (voci) => voci.flatMap((v) => (v.submenu ? cerca(v.submenu.items) : [v]));
    cerca(Menu.getApplicationMenu().items).find((v) => v.label === 'Vai a un indirizzo').click();
  });
  await expect.poll(() => stato(app).then((s) => s.pronta && s.visibile)).toBe(true);
  await expect(campo).toHaveValue(url);

  const voce = async (azione) => {
    await campo.click({ button: 'right', position: { x: 60, y: 20 } });
    const menu = await menuAperto(app);
    const v = menu.locator(`[data-v="@action:barra-indirizzo:${azione}"]`);
    await expect(v).toHaveCount(1);
    await v.click();
    // Chiuso il menu, che è una finestra, il sistema ridà il fuoco a Filo: sullo schermo virtuale non lo fa nessuno.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).focus());
    expect((await stato(app)).aperta, 'il suo menu non la chiude').toBe(true);
  };
  await scriviAppunti(app, '');
  await batti(app, [CTRL_L]);
  await voce('copy');
  await expect.poll(() => appunti(app)).toBe(url);
  await expect.poll(() => stato(app).then((s) => s.tastiera)).toBe('barra');
  await batti(app, [CTRL_L]);
  await voce('cut');
  await expect(campo).toHaveValue('');
  await scriviAppunti(app, 'esempio.it');
  await voce('paste');
  await expect(campo).toHaveValue('esempio.it');
});

test('sopra l\'avviso di un sito pericoloso la barra si apre e porta altrove', async ({ app, openTab, testServer }) => {
  const altro = testServer.html('<title>ALTRO</title><h1>altro</h1>');
  await openTab(testServer.html(PAGINA));
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    w.focus();
    t.sbAvviso = { level: 'pericoloso', url: t.url, message: { title: 'Prova', body: 'Prova' } };
    tm.avvisoSito.posa();
  });
  await expect.poll(() => stato(app).then((s) => s.tastiera), { timeout: 10_000 }).toBe('altro');
  await batti(app, [CTRL_L]);
  await expect.poll(() => stato(app).then((s) => s.pronta && s.tastiera), { timeout: 10_000 }).toBe('barra');
  expect(await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const f = w.contentView.children;
    return f.indexOf(w._filoTabs.barraIndirizzo.vista) > f.indexOf(w._filoTabs.avvisoSito.vista);
  })).toBe(true);
  await batti(app, [...altro, 'Return']);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(altro);
});

test('a schermo intero le schede scese non si coprono con la barra: lei si sposta sotto, tiene la tastiera, e un clic lì la chiude', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForSelector('#ok');
  const fila = () => app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.filaSchermoIntero;
    return f.mostrata() ? f.vista.getBounds() : null;
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.setContentFullscreen(true));
  await expect.poll(() => stato(app).then((s) => s.pagina.y)).toBe(0);
  const campo = await apri(app);
  expect((await stato(app)).bordi.y).toBe(8);

  await page.mouse.move(100, 300);
  await page.mouse.move(100, 0);
  await expect.poll(fila, { timeout: 8000 }).not.toBeNull();
  const alta = (await fila()).height;
  await expect.poll(() => stato(app).then((s) => [s.bordi.y, s.sopra, s.tastiera])).toEqual([alta + 8, true, 'barra']);
  await batti(app, [...'esempio']);
  await expect(campo).toHaveValue('esempio');

  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.filaSchermoIntero.vista.webContents;
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 700, y: 20, button: 'left', clickCount: 1 });
  });
  await chiusa(app);
});

test('tema chiaro e scuro, finestra stretta',async ({ app, shell, openTab, testServer }) => {
  await openTab(`${testServer.html(PAGINA)}?${'un-indirizzo-lungo='.repeat(12)}`);
  const campo = await apri(app);
  const barra = await paginaBarraIndirizzo(app);
  await expect.poll(() => campo.evaluate((i) => [i.scrollWidth > i.clientWidth, i.scrollLeft]), { message: 'più lungo del campo, si legge dal sito' }).toEqual([true, 0]);
  const colori = {};
  for (const tema of ['light', 'dark']) {
    await shell.evaluate((t) => window.filoShell.message({ type: 'update_settings', settings: { theme: t } }), tema);
    await expect.poll(() => barra.evaluate(() => document.documentElement.dataset.snTheme), { message: 'segue il tema da aperta' }).toBe(tema);
    colori[tema] = await campo.evaluate((i) => [getComputedStyle(i).backgroundColor, getComputedStyle(i).color]);
    await barra.waitForTimeout(200);
    await barra.screenshot({ path: `tests/.shots/barra-indirizzo-${tema}.png`, omitBackground: true });
  }
  expect(colori.light).not.toEqual(colori.dark);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setMinimumSize(300, 300); w.setSize(480, 600); });
  await expect.poll(() => stato(app).then((s) => s.pagina.width < 500 && s.bordi.width === s.pagina.width - 16)).toBe(true);
});

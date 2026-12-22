// #2786.1 — il «+» aperto su una finestra bassa: la X è il «+» stesso, senza una riga sua, e i tasti fuori vista
// salgono in vista nella colonna invece di restare sotto il bordo.
import { test, expect } from './fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera, TASTO } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const fuori = (page, id) => page.locator(`#altroFuori .dash-altro-app[data-id="${id}"]`);

// Il punto al centro dell'elemento è lui (non coperto) e sta dentro la parte visibile della colonna.
const scoperto = (loc) => loc.evaluate((b) => {
  const r = b.getBoundingClientRect();
  const c = document.getElementById('right').getBoundingClientRect();
  const n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!n && b.contains(n) && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
});

async function casaBassa(app, alta, larga = 1280) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [larga, alta]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

// Canc su un tasto lo mette nel «+», come farebbe l'utente da tastiera.
async function nelPiu(page, ids) {
  for (const id of ids) {
    await page.locator(TASTO(id)).first().focus();
    await page.keyboard.press('Delete');
    await expect(page.locator(`.dash-altro-griglia.vista ${TASTO(id).replace('#altro ', '')}`)).toHaveCount(0);
  }
}

test('#2786.1 — su una finestra bassa il «+» aperto mostra i suoi tasti, e la sua X è il «+» stesso', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  await expect(page.locator('#altroPiu')).toHaveText(/4/);
  const piu = page.locator('#altroPiu');
  await expect(piu).toHaveAttribute('title', /^Fuori vista: /);

  await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  // Il Profilo si vede e si clicca senza scorrere a mano, e il «+» che lo richiude resta in vista anche lui.
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);
  // Nessuna riga solo per la X: sotto la linea comincia subito la prima riga di tasti.
  await expect(page.locator('#altroFuori .dash-pannello-x, #altroFuoriChiudi')).toHaveCount(0);
  const salto = await page.locator('#altroFuori').evaluate((p) => p.querySelector('.dash-altro-app').getBoundingClientRect().top - p.getBoundingClientRect().top);
  expect(salto).toBeLessThan(12);
  // Il «+» aperto è la X: ruotato di 45 gradi, e il suo nome lo dice (letto col puntatore fuori: sopra lo tiene
  // l'etichetta di Filo).
  await page.mouse.move(5, 5);
  await expect(piu).toHaveAttribute('title', 'Chiudi');
  await expect(piu).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => piu.locator('.dash-carta-ico').evaluate((n) => getComputedStyle(n).transform)).toMatch(/^matrix\(0\.70\d+, 0\.70\d+, -0\.70\d+, 0\.70\d+/);
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa.png') });

  await fuori(page, 'profilo').hover();
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-bassa-hover.png') });

  // La X (il «+») chiude, e il fuoco resta lì; da tastiera si riapre e il pannello torna in vista lo stesso.
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
  await expect(piu).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#right').evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('altroPiu');
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();

  // Il tasto destro del «+» fa lo stesso.
  await piu.click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Mostra i tasti fuori vista').first()).toBeVisible();
  await menu.scegli('Mostra i tasti fuori vista');
  await expect(page.locator('#altroFuori')).toBeVisible();
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await scoperto(piu)).toBe(true);

  // Tema scuro: la X ruotata e la linea si leggono anche lì.
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.mouse.move(10, 10);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, '2786-1-piu-aperto-scura.png') });
});

// #2372.2 — il «+» è la strada di ritorno: su un portatile (1366x768, anche ingrandito al 125% come 1093x582) si vede
// senza scorrere, coi nomi dei tasti interi, anche con tutte le carte di serie.
for (const [largo, alto] of [[1366, 728], [1093, 582]]) {
  test(`#2372.2 — in una finestra di ${largo}x${alto} il «+» e tutti i tasti si vedono senza scorrere`, async ({ app }) => {
    const page = await casaBassa(app, alto, largo);
    for (const id of ['editor', 'mazzi', 'suggerimenti']) await expect(page.locator(`#tieni .dash-carta[data-tipo="${id}"]`)).toHaveCount(1);
    expect(await page.evaluate(() => innerHeight), 'la finestra è bassa davvero').toBeLessThanOrEqual(alto);
    expect(await page.locator('#right').evaluate((c) => c.scrollTop)).toBe(0);
    await page.screenshot({ path: join(SHOTS, `2372-2-portatile-${largo}.png`) });
    expect(await scoperto(page.locator('#altroPiu'))).toBe(true);
    const app_ = page.locator('.dash-altro-griglia.vista .dash-altro-app');
    for (let i = 0; i < await app_.count(); i++) expect(await scoperto(app_.nth(i)), await app_.nth(i).getAttribute('data-id') || '').toBe(true);
  });
}

test('#2786.1 — con la finestra alta il «+» aperto non fa scorrere la colonna', async ({ app }) => {
  const page = await casaBassa(app, 800);
  await nelPiu(page, ['profilo']);
  await page.locator('#altroPiu').click();
  await expect(fuori(page, 'profilo')).toBeVisible();
  expect(await scoperto(fuori(page, 'profilo'))).toBe(true);
  expect(await page.locator('#right').evaluate((c) => c.scrollTop)).toBe(0);
});

// #2786.2 — con tutti i tasti nel «+» e la home ingrandita, il pannello aperto più il «+» non entrano nella colonna: la
// salita si ferma al «+», che è la X, e la X resta in vista anche se l'ultima riga del pannello resta sotto il bordo.
test('#2786.2 — su una finestra bassa con tanti tasti nel «+» la colonna sale solo fino al «+»', async ({ app }) => {
  const page = await casaBassa(app, 520);
  const ids = await page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"][data-id]')
    .evaluateAll((bs) => bs.map((b) => b.dataset.id));
  await nelPiu(page, ids);
  const piu = page.locator('#altroPiu');
  await expect(piu).toHaveText(new RegExp(String(ids.length)));
  // La finestra non scende sotto i 500 pixel: la colonna si accorcia ingrandendo la home, come col Ctrl +.
  await app.evaluate(({ webContents }, url) => webContents.getAllWebContents().find((w) => w.getURL() === url).setZoomFactor(2), page.url());
  await expect.poll(() => page.evaluate(() => document.getElementById('right').clientHeight)).toBeLessThan(300);
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeVisible();
  const misura = () => page.evaluate(() => {
    const c = document.getElementById('right').getBoundingClientRect();
    return {
      piu: document.getElementById('altroPiu').getBoundingClientRect().top - c.top,
      oltre: document.getElementById('altroFuori').getBoundingClientRect().bottom - c.bottom,
    };
  });
  // Il tetto scatta davvero: il pannello non entra tutto, e la colonna si ferma col «+» al bordo in alto.
  await expect.poll(async () => Math.round((await misura()).piu)).toBe(0);
  expect((await misura()).oltre).toBeGreaterThan(0);
  expect(await scoperto(piu)).toBe(true);
  // Lo scatto di Playwright non tiene conto dell'ingrandimento: la fotografia la fa la pagina stessa.
  const png = await app.evaluate(async ({ webContents }, url) => (await webContents.getAllWebContents().find((w) => w.getURL() === url).capturePage()).toPNG().toString('base64'), page.url());
  writeFileSync(join(SHOTS, '2786-2-piu-pieno-bassa.png'), Buffer.from(png, 'base64'));
  // La X è lì: un clic la chiude.
  await piu.click();
  await expect(page.locator('#altroFuori')).toBeHidden();
});

// #2786.2 — la salita segue le animazioni come il resto di Filo: tolte nelle Preferenze, o nel sistema, è immediata.
test('#2786.2 — senza animazioni (Preferenze o sistema) la colonna sale di colpo all’apertura del «+»', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  // Nello stesso istante del clic: con lo scorrimento morbido la colonna sarebbe ancora ferma.
  const salitaAlClic = () => page.evaluate(() => {
    const col = document.getElementById('right');
    col.scrollTop = 0;
    const p = document.getElementById('altroPiu');
    if (p.getAttribute('aria-expanded') === 'true') p.click();
    p.click();
    return col.scrollTop;
  });
  const prefs = (motion) => app.evaluate(async (_, m) => globalThis.__filoHandlers.handleMessage(
    { type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { themeTokens: { motion: m } } },
    { url: 'filo://preferences/preferences.html' },
  ), motion);
  const motion = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sn-motion').trim());

  // Con le animazioni la salita è morbida: al clic la colonna è ancora ferma, poi arriva.
  expect(await salitaAlClic()).toBe(0);
  await expect.poll(() => scoperto(fuori(page, 'profilo'))).toBe(true);

  await prefs('0');
  await expect.poll(motion, { timeout: 5_000 }).toBe('0');
  expect(await salitaAlClic()).toBeGreaterThan(0);
  expect(await scoperto(fuori(page, 'profilo'))).toBe(true);

  await prefs('1');
  await expect.poll(motion, { timeout: 5_000 }).toBe('1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await salitaAlClic()).toBeGreaterThan(0);
  expect(await scoperto(fuori(page, 'profilo'))).toBe(true);
});

// #2798 — il tasto destro su un tasto della griglia apre il menu e la colonna resta dov'è. Il gesto si fa col mouse vero:
// `locator.click` su un tasto che si sta muovendo (la sua transizione al fuoco) riprova scorrendo la colonna da sé.
test('#2798 — su una finestra bassa il tasto destro sui tasti della griglia non fa scorrere la colonna', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const col = page.locator('#right');
  const menu = menuDi(page);
  const ultimo = page.locator('.dash-altro-griglia.vista .dash-altro-app[data-tasto="1"]').last();
  const fermo = async (apri, voce, prepara) => {
    await page.keyboard.press('Escape');
    await col.evaluate((c) => { c.scrollTop = 0; });
    if (prepara) await prepara();
    const prima = await col.evaluate((c) => c.scrollTop);
    await apri();
    await expect(voce ? menu.voce(voce).first() : menu.pannelli.first()).toBeVisible();
    // Il difetto segnalato arrivava entro 300 ms dall'apertura.
    await page.waitForTimeout(300);
    expect(await col.evaluate((c) => c.scrollTop)).toBe(prima);
  };
  const destro = (loc) => async () => {
    const r = await loc.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  };
  const piu = page.locator('#altroPiu');
  expect(await col.evaluate((c) => c.scrollHeight > c.clientHeight)).toBe(true);

  await fermo(destro(piu), 'Mostra i tasti fuori vista');
  // Col fuoco già sul «+», come dopo averlo chiuso con Invio.
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  await fermo(destro(piu), 'Mostra i tasti fuori vista');
  // Da tastiera, col «+» tutto in vista, la colonna resta dov'è.
  await fermo(() => page.keyboard.press('Shift+F10'), 'Mostra i tasti fuori vista', () => piu.evaluate((b) => {
    b.scrollIntoView({ block: 'nearest' });
    b.focus({ preventScroll: true });
  }));
  // Mezzo coperto dal bordo, il browser lo porta in vista prima di aprirne il menu (#2985): la colonna sale solo di
  // quanto serve a scoprirlo, e niente di più.
  await page.keyboard.press('Escape');
  await col.evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  const coperto = await piu.evaluate((b) => b.getBoundingClientRect().bottom - document.getElementById('right').getBoundingClientRect().bottom);
  await page.keyboard.press('Shift+F10');
  await expect(menu.voce('Mostra i tasti fuori vista').first()).toBeVisible();
  await page.waitForTimeout(300);
  expect(await col.evaluate((c) => c.scrollTop)).toBeLessThanOrEqual(Math.max(0, Math.ceil(coperto)) + 1);
  await fermo(destro(ultimo));
  await expect(page.locator('#altroFuori')).toBeHidden();
});

// #2798.1 — il menu aperto mentre la colonna finisce uno scorrimento avviato da Filo resta: l'utente non ha scorso
// niente. La rotella dopo l'apertura invece lo chiude, come prima.
test('#2798.1 — il tasto destro sul «+» mentre la colonna sta ancora scorrendo apre il menu, e resta', async ({ app }) => {
  const page = await casaBassa(app, 520);
  await nelPiu(page, ['bacheca', 'impostazioni', 'profilo', 'cronologia']);
  const col = page.locator('#right');
  const piu = page.locator('#altroPiu');
  const menu = menuDi(page);
  const VOCE = 'Mostra i tasti fuori vista';
  await col.evaluate((c) => { c.scrollTop = 0; });
  await piu.evaluate((b) => b.focus({ preventScroll: true }));
  // Apri e chiudi il «+» da tastiera, poi subito il tasto destro col mouse vero, mentre la colonna sale ancora.
  await page.keyboard.press('Enter');
  await page.waitForTimeout(40);
  await page.keyboard.press('Enter');
  await expect(page.locator('#altroFuori')).toBeHidden();
  const primaDelMenu = await col.evaluate((c) => c.scrollTop);
  // Il «+» sale sotto il puntatore fermo mentre la colonna scorre: preso in alto, il clic ha quasi tutto il tasto di
  // margine prima di cadere sulle carte sotto (#2985.1: in basso ne restava una dozzina di pixel).
  const r = await piu.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height * 0.15, { button: 'right' });
  await expect(menu.voce(VOCE).first()).toBeVisible();
  // Sotto carico la salita può finire prima che il menu si veda (#2985): uno scorrimento di Filo, senza un gesto
  // davanti, parte comunque a menu aperto.
  const allApertura = await col.evaluate((c) => {
    const t = c.scrollTop;
    c.scrollBy({ top: t > 60 ? -60 : 60, behavior: 'smooth' });
    return t;
  });
  await page.waitForTimeout(600);
  const ferma = await col.evaluate((c) => c.scrollTop);
  console.log('colonna', primaDelMenu, allApertura, ferma);
  expect(ferma, 'la colonna stava ancora scorrendo da sé dopo l\'apertura del menu').not.toBe(allApertura);
  await expect(menu.voce(VOCE).first(), 'il menu resta aperto mentre la colonna finisce di scorrere').toBeVisible();
  await page.screenshot({ path: join(SHOTS, '2798-1-menu-dopo-lo-scorrimento.png') });

  // La rotella dell'utente sulla colonna, fuori dal menu, lo chiude.
  const c = await col.boundingBox();
  await page.mouse.move(c.x + c.width - 10, c.y + 10);
  await page.mouse.wheel(0, ferma > 0 ? -200 : 200);
  await expect(menu.principale).toHaveCount(0);
});

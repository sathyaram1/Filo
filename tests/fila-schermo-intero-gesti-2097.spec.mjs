// #2097 — la fila scesa a schermo intero si usa come quella di sempre: la X chiude anche mentre un'altra scheda si
// aggiorna, più X di fila cadono nello stesso punto, la rotella scorre, il clic centrale chiude, i nomi sono gli stessi.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const ICONA = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="teal"/></svg>');
const pagina = (titolo, testa = '') => `<!doctype html><html><head><title>${titolo}</title>${testa}</head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1></body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const f = tm.filaSchermoIntero;
  return { giu: !!(f && f.mostrata()), ids: tm.tabs.map((x) => x.id), carica: tm.tabs.some((t) => t.loading) };
});
const quante = async (app) => (await stato(app)).ids.length;
const altre = (app, url, n) => app.evaluate(({ BrowserWindow }, { url, n }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const a = tm.activeId;
  for (let i = 0; i < n; i++) tm.openTab(`${url}?n=${i}`, { activate: false });
  tm.activate(a);
}, { url, n });

// Schermo intero, puntatore contro il bordo alto: torna la vista della fila scesa.
async function filaScesa(app, page) {
  await expect.poll(async () => (await stato(app)).carica, { timeout: 30_000 }).toBe(false);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true);
  });
  await page.waitForTimeout(800);
  await expect.poll(async () => {
    if (!(await stato(app)).giu) { await page.mouse.move(400, 300); await page.mouse.move(400, 0); await page.waitForTimeout(500); }
    return (await stato(app)).giu;
  }, { timeout: 15_000, message: 'la fila non è scesa' }).toBe(true);
  let fila = null;
  await expect.poll(() => {
    fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!fila;
  }, { timeout: 8000 }).toBe(true);
  await expect(fila.locator('.tab')).toHaveCount(await quante(app));
  await fila.waitForTimeout(400);
  return fila;
}
const croce = (p, i) => p.evaluate((i) => {
  const r = [...document.querySelectorAll('.tab .close')].at(i).getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
}, i);

test('la X chiude dodici volte su dodici mentre un\'altra scheda cambia titolo sotto il clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const viva = await testServer.openReady(openTab, pagina('Viva'));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 12);
  const fila = await filaScesa(app, page);
  const n = await quante(app);
  for (let i = 1; i <= 12; i++) {
    const b = await croce(fila, -1);
    await fila.mouse.move(b.x, b.y);
    await fila.mouse.down();
    await viva.evaluate((t) => { document.title = t; }, `Viva (${i})`);
    // Il rilascio arriva dopo che il titolo nuovo è partito verso la fila.
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.map((t) => t.title)), { timeout: 4000 }).toContain(`Viva (${i})`);
    await fila.waitForTimeout(150);
    await fila.mouse.up();
    await expect.poll(() => quante(app), { timeout: 4000, message: `la X numero ${i} non ha chiuso` }).toBe(n - i);
    await expect(fila.locator('.tab')).toHaveCount(n - i);
    await expect(fila.locator('.tab .title', { hasText: `Viva (${i})` }), 'e il titolo nuovo si vede').toHaveCount(1, { timeout: 4000 });
  }
});

test('sei X di fila col puntatore fermo chiudono sei schede; andato via il puntatore le larghezze si rifanno', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 16);
  const fila = await filaScesa(app, page);
  const n = await quante(app);
  const b = await croce(fila, 4);
  const larga = () => fila.evaluate(() => document.querySelectorAll('.tab')[3].getBoundingClientRect().width);
  const prima = await larga();
  await fila.mouse.move(b.x, b.y);
  for (let i = 1; i <= 6; i++) {
    await fila.mouse.down();
    await fila.waitForTimeout(80);
    await fila.mouse.up();
    await expect.poll(() => quante(app), { timeout: 4000, message: `il clic numero ${i} nello stesso punto non ha chiuso` }).toBe(n - i);
    await fila.waitForTimeout(250);
  }
  expect(Math.abs((await larga()) - prima), 'col puntatore sulla fila le schede restano larghe uguali').toBeLessThan(1);
  await page.mouse.move(400, 300);
  await expect.poll(async () => (await stato(app)).giu, { timeout: 6000 }).toBe(false);
  await filaScesa(app, page);
  expect(await larga(), 'la fila di nuovo giù usa tutto lo spazio').toBeGreaterThan(prima + 5);
});

test('la rotella scorre le schede che non ci stanno, e un titolo che cambia non riporta a quella davanti', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  await altre(app, page.url(), 40);
  const fila = await filaScesa(app, page);
  const scorsa = () => fila.evaluate(() => document.querySelector('#schede').scrollLeft);
  await fila.mouse.move(300, 25);
  await fila.mouse.wheel(0, 400);
  await expect.poll(scorsa, { timeout: 3000, message: 'la rotella non scorre le schede' }).toBeGreaterThan(100);
  await fila.waitForTimeout(400);
  const a = await scorsa();
  await page.evaluate(() => { document.title = 'Cambiata'; });
  await expect(fila.locator('.tab .title', { hasText: 'Cambiata' })).toHaveCount(1, { timeout: 4000 });
  expect(await scorsa(), 'la fila resta dove l\'utente l\'ha portata').toBe(a);
});

test('il clic centrale su una scheda della fila a schermo intero la chiude', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, pagina('Da chiudere'));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  const fila = await filaScesa(app, page);
  const n = await quante(app);
  await fila.locator('.tab', { hasText: 'Da chiudere' }).click({ button: 'middle' });
  await expect.poll(() => quante(app), { timeout: 4000 }).toBe(n - 1);
  await expect(fila.locator('.tab', { hasText: 'Da chiudere' })).toHaveCount(0);
  await expect(fila.locator('.tab.active .title')).toHaveText('Davanti');
});

test('una scheda bloccata ha il lucchetto anche a schermo intero, e il clic la sblocca senza chiuderla', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, pagina('Tenuta'));
  const bloccata = (metti) => app.evaluate(({ BrowserWindow }, metti) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    if (metti) tm.bloccaScheda(tm.activeId, true);
    return !!tm.tabs.find((t) => t.id === tm.activeId).bloccata;
  }, metti);
  expect(await bloccata(true)).toBe(true);
  const fila = await filaScesa(app, page);
  const n = await quante(app);
  await expect(fila.locator('.tab.active .close .chiuso svg')).toHaveCount(1);
  await fila.locator('.tab.active .close').dblclick();
  await expect.poll(() => bloccata(false), { timeout: 4000 }).toBe(false);
  await expect(fila.locator('.tab.active .close .chiuso')).toHaveCount(0);
  await fila.waitForTimeout(700);
  expect(await quante(app), 'il doppio clic sul lucchetto sblocca e basta').toBe(n);
  await fila.locator('.tab.active .close').click();
  await expect.poll(() => quante(app), { timeout: 4000 }).toBe(n - 1);
});

test('un titolo che cambia tocca solo la sua scheda: gli elementi restano e le icone ferme non si rimandano', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, pagina('Con icona', `<link rel="icon" href="${ICONA}">`));
  const page = await testServer.openReady(openTab, pagina('Davanti'));
  const fila = await filaScesa(app, page);
  const conIcona = fila.locator('.tab', { hasText: 'Con icona' });
  const disegno = () => conIcona.evaluate((el) => [...el.querySelectorAll('*')].map((x) => x.style.backgroundImage).find(Boolean) || '');
  await expect.poll(disegno, { timeout: 8000 }).toMatch(/^url\("data:image/);
  await fila.evaluate(() => document.querySelectorAll('.tab').forEach((el) => { el.__stesso = true; }));
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.filaSchermoIntero.vista.webContents;
    globalThis.__mandati = [];
    const manda = wc.send.bind(wc);
    wc.send = (canale, dati) => { if (canale === 'fila-schermo-intero:stato') globalThis.__mandati.push(JSON.stringify(dati)); return manda(canale, dati); };
  });
  await page.evaluate(() => { document.title = 'Cambiata'; });
  await expect(fila.locator('.tab.active .title')).toHaveText('Cambiata');
  expect(await fila.evaluate(() => [...document.querySelectorAll('.tab')].every((el) => el.__stesso)), 'nessuna scheda è stata ricreata').toBe(true);
  const mandati = await app.evaluate(() => globalThis.__mandati);
  expect(mandati.length).toBeGreaterThan(0);
  expect(mandati.filter((m) => m.includes('data:image')), 'l\'icona ferma è stata rimandata').toEqual([]);
  expect(await disegno(), 'e si vede ancora').toMatch(/^url\("data:image/);
});

test('nomi, icona di riserva, X e «+» sono quelli della fila di sempre, coi colori di Filo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab('filo://preferences/preferences.html');
  const page = await testServer.openReady(openTab, pagina('Senza icona'));
  await expect(shell.locator('.tab.active .title')).toHaveText('Senza icona');
  // Un suggerimento può stare in `title` o in `data-tip`: conta ciò che dice.
  const comeSono = (p) => p.evaluate(() => {
    const detto = (el) => el.dataset.tip || el.title || el.getAttribute('aria-label') || '';
    return {
      nomi: [...document.querySelectorAll('.tab .title')].map((e) => e.textContent),
      croci: [...document.querySelectorAll('.tab .close')].map(detto),
      nuova: detto(document.querySelector('.tab-new')),
      globo: document.querySelector('.tab.active svg')?.outerHTML || '',
      colori: [...document.querySelectorAll('.tab')].map((e) => getComputedStyle(e).backgroundColor),
      fondo: getComputedStyle(document.documentElement).getPropertyValue('--bg-deep').trim(),
    };
  });
  const sempre = await comeSono(shell);
  const fila = await filaScesa(app, page);
  const intero = await comeSono(fila);
  expect(sempre.nomi).toContain('Preferenze');
  expect(sempre.globo).not.toBe('');
  expect(intero).toEqual(sempre);
  const fondo = await fila.evaluate(() => {
    const s = document.createElement('i');
    s.style.color = 'var(--bg-deep)';
    document.body.append(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return [getComputedStyle(document.querySelector('.tab-row')).backgroundColor, c];
  });
  expect(fondo[0]).toBe(fondo[1]);
  await fila.screenshot({ path: join(SHOTS, 'fila-schermo-intero-nomi-2097.png') });
  await shell.screenshot({ path: join(SHOTS, 'fila-di-sempre-2097.png') });
});

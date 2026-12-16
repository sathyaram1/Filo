// #2555.3 — Nel tasto destro a icone della finestra ogni voce fa quello che dice la sua icona: il verbo dichiarato da
// un avviso del main arriva all'angolo e alla carta volata nella home, le icone della barra tengono il loro nome, e la
// cella ha la stessa misura del menu delle pagine anche dopo un riavvio con le Preferenze cambiate.
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from './helpers/barra.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta, schede, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Le celle del menu a comparsa in vista: nome accessibile, verbo, riga del nome, disegno e lato.
function celle(menu) {
  return menu.evaluate(() => [...document.querySelectorAll('.griglia .cella')].map((c) => ({
    label: c.getAttribute('aria-label'), verbo: c.dataset.verbo || '', nome: c.dataset.nome || '',
    svg: c.querySelector('svg') ? c.querySelector('svg').innerHTML : '', lato: Math.round(c.getBoundingClientRect().width),
    icona: c.querySelector('svg') ? Math.round(c.querySelector('svg').getBoundingClientRect().width) : 0,
  })));
}

// Un avviso mandato dal main come lo manda la segnalazione automatica: «Annulla» dichiara che annulla il compito.
function avvisoDalMain(app, testo) {
  return app.evaluate(({ BrowserWindow }, t) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('shell:toast', {
      text: t, opts: { durationSec: 0, tipo: 'segnalazione_automatica', actions: [{ label: 'Annulla', verbo: 'cancel', cancelAutoFeedback: 'prova-2555-3' }] },
    });
  }, testo);
}

async function homePage(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
  return page;
}

test('«Scheda bloccata»: nel tasto destro dell\'avviso «Sblocca e chiudi» ha la X e il nome della linguetta, e chiude la scheda', async ({ app, shell, avvisi, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Tenuta</title><p>tenuta'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  await scegli(app, 'Blocca');
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  const linguetta = (await celle(await menuAperto(app))).find((c) => c.label === 'Sblocca e chiudi');
  await (await menuAperto(app)).keyboard.press('Escape').catch(() => {});

  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'Scheda bloccata' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  let menu = await menuAperto(app);
  const tutte = await celle(menu);
  const avviso = tutte.find((c) => c.label === 'Sblocca e chiudi');
  expect(avviso.verbo).toBe('close');
  expect(avviso.nome).toBe('Sblocca e chiudi · C');
  expect(avviso.svg).toBe(linguetta.svg);
  // Due X uguali non dicono quale chiude cosa: «Chiudi» l'avviso sta nel menu dell'icona, come nella home.
  expect(new Set(tutte.map((c) => c.svg)).size).toBe(tutte.length);
  expect(tutte.map((c) => c.label)).not.toContain('Chiudi');
  await fotoDelMenu(app, 'tests/.shots/verbi-dichiarati-scheda-bloccata.png');
  await menu.locator('.cella[aria-label="Sblocca e chiudi"]').click({ button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Chiudi') && !v.some((x) => x.testo === 'Sblocca e chiudi'));
  await scegli(app, 'Chiudi');
  await expect(vista.locator('.shell-notif.show', { hasText: 'Scheda bloccata' })).toHaveCount(0, { timeout: 5_000 });
  expect((await schede(app)).ids).toContain(id);

  // Di nuovo l'avviso: il clic sull'icona sblocca e chiude la scheda.
  await shell.locator(`.tab[data-id="${id}"]`).click({ button: 'middle' });
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Sblocca e chiudi'));
  menu = await menuAperto(app);
  await menu.locator('.cella[aria-label="Sblocca e chiudi"]').click();
  await expect.poll(() => schede(app).then((s) => s.ids.includes(id)), { timeout: 8_000 }).toBe(false);
});

test('un avviso mandato dal main: il verbo che «Annulla» dichiara arriva al tasto destro dell\'angolo', async ({ app, avvisi, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>Un sito</h1>');
  await avvisoDalMain(app, 'L\'ho segnalato a chi sviluppa Filo');
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa' }).locator('.shell-notif-msg');
  await expect(carta).toBeVisible({ timeout: 8_000 });
  await carta.click({ button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Annulla'));
  const annulla = (await celle(await menuAperto(app))).find((c) => c.label === 'Annulla');
  // Senza il verbo sarebbe «annulla l'ultima azione», con la sua freccia indietro.
  expect(annulla.verbo).toBe('cancel');
  expect(annulla.nome).toBe('Annulla · X');
});

test('un avviso mandato dal main e volato nella home: il suo verbo arriva anche al tasto destro della carta', async ({ app }) => {
  const home = await homePage(app);
  await avvisoDalMain(app, 'L\'ho segnalato a chi sviluppa Filo');
  const carta = home.locator('#accade > .dash-carta[data-tipo="cornice"]', { hasText: 'segnalato a chi sviluppa' });
  await expect(carta).toHaveCount(1, { timeout: 10_000 });
  await expect(home.locator('.dash-carta-in-volo')).toHaveCount(0, { timeout: 3_000 });
  await carta.click({ button: 'right' });
  const menu = menuDi(home);
  await expect(menu.principale).toBeVisible();
  const annulla = menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label="Annulla"]');
  await expect(annulla).toHaveCount(1);
  await expect(annulla).toHaveAttribute('data-sn-verbo', 'cancel');
});

test('barra laterale: il tasto destro su «Salva per dopo» e «Nuova scheda» tiene il nome intero e il tasto del verbo', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<p>pagina</p>');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const riga = async (idIcona) => {
    await barra.locator(`#nav .ico[data-id="${idIcona}"]`).click({ button: 'right' });
    let menu = null;
    let prima = null;
    await expect.poll(async () => {
      menu = await menuAperto(app);
      prima = menu ? (await celle(menu))[0] : null;
      return prima && prima.nome;
    }, { timeout: 5_000 }).toBeTruthy();
    await menu.keyboard.press('Escape').catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    return prima;
  };
  const salva = await riga('saveForLater');
  expect([salva.label, salva.nome, salva.verbo]).toEqual(['Salva per dopo', 'Salva per dopo · D', 'saveForLater']);
  const nuova = await riga('newTab');
  expect([nuova.label, nuova.nome]).toEqual(['Nuova scheda', 'Nuova scheda · N']);
});

test('la cella del menu della linguetta è quella del tasto destro delle pagine, con le icone da 28 pixel', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { icona: 28, colonne: 3 } }));
  const page = await testServer.openReady(openTab, '<h1>Titolo da cliccare</h1><p>testo</p>');
  await page.locator('h1').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const pagina = await menu.locator('.sn-menu-griglia .sn-menu-row-btn').first().evaluate((b) => ({
    lato: Math.round(b.getBoundingClientRect().width), icona: Math.round(b.querySelector('svg').getBoundingClientRect().width) }));
  await page.keyboard.press('Escape');

  const id = (await schede(app)).activeId;
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const linguetta = (await celle(await menuAperto(app)))[0];
  expect({ lato: linguetta.lato, icona: linguetta.icona }).toEqual(pagina);
  expect(pagina).toEqual({ lato: 42, icona: 28 });
});

test('le Preferenze del tasto destro restano dopo un riavvio: il menu della linguetta parte con la grandezza scelta', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-menu-icone-');
  const avvia = async () => {
    const app = await electron.launch({
      args: [...argomentiScala, '.'], cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
    });
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(() => typeof globalThis.__filoHandlers?.applySettingsUpdate), { timeout: 15_000 }).toBe('function');
    return { app, shell };
  };
  const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<title>Uno</title><p>uno'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const indirizzo = `http://127.0.0.1:${server.address().port}/uno`;
  try {
    let { app } = await avvia();
    await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { icona: 28, colonne: 3 } }));
    await expect.poll(() => {
      try { return /"menuIcone":\s*\{\s*"icona":\s*28,\s*"colonne":\s*3\s*[,}]/.test(readFileSync(join(userData, 'storage.json'), 'utf8')); } catch (_) { return false; }
    }, { timeout: 10_000 }).toBe(true);
    await chiudiApp(app);

    let shell;
    ({ app, shell } = await avvia());
    const id = await apriEAspetta(app, indirizzo);
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
    const menu = await menuAperto(app);
    const m = await menu.evaluate(() => ({
      icona: Math.round(document.querySelector('.griglia .cella svg').getBoundingClientRect().width),
      colonne: getComputedStyle(document.querySelector('.griglia')).gridTemplateColumns.split(' ').length,
    }));
    expect(m).toEqual({ icona: 28, colonne: 3 });
    await chiudiApp(app);
  } finally {
    try { server.close(); } catch (_) {}
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// #3136 — le icone si muovono dove l'utente le vede: in corso finché la cosa dura, al clic, fra due stati, all'errore.
// Le dichiarazioni le prova tests/unit/iconeMoto.test.mjs; regole in src/styles/ICONS.md § Movimento.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, menuAperto, mettiNellaBarra, pannelloFermo } from './helpers/barra.mjs';
import { tastoDestro } from './helpers/menuLinguetta.mjs';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const estetica = async (app, token, valore) => {
  const r = await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x), { type: 'IMPOSTA_ESTETICA', token, valore });
  expect(r.executed, JSON.stringify(r)).toBe(true);
};
// Le animazioni vive dentro l'icona di `loc`, contate dal browser.
const animazioni = (loc) => loc.evaluate((b) => b.querySelector('svg[data-ic]').getAnimations({ subtree: true }).length);
const disegno = (loc) => loc.evaluate((b) => b.querySelector('svg[data-ic]').innerHTML);
// Segna ogni animazione che parte su un'icona della pagina: un gesto breve non si perde fra due letture.
const spia = (page) => page.evaluate(() => {
  window.__moti = [];
  const vera = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    const svg = this.closest('svg[data-ic]');
    if (svg) window.__moti.push({ icona: svg.getAttribute('data-ic'), ms: Number(a[1] && a[1].duration), id: (a[1] && a[1].id) || '' });
    return vera.apply(this, a);
  };
});
const visti = (page) => page.evaluate(() => window.__moti.splice(0));

// Una pagina che resta «in caricamento» finché la prova non la fa finire.
async function serverLento() {
  const aperte = new Set();
  const server = createServer((req, res) => {
    if (!req.url.startsWith('/immagine')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Lenta</title><p id="testo" style="margin:120px 80px;font:18px sans-serif">Una pagina che carica.</p><img src="/immagine">');
      return;
    }
    aperte.add(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    arriva: () => { for (const r of aperte) { r.writeHead(404); r.end(); } aperte.clear(); },
    chiudi: () => { server.closeAllConnections?.(); return new Promise((r) => server.close(r)); },
  };
}

async function barraAperta(app) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  return barra;
}

test('Ricarica gira finché la pagina carica, nella barra e nel menu, e poi si ferma', async ({ app, openTab }) => {
  const lento = await serverLento();
  try {
    await app.evaluate(() => globalThis.SN_LAYOUT_ICONE.posa({ id: 'reload', target: 'fila:pagina', beforeId: null }));
    const page = await openTab(lento.url);
    await page.locator('#testo').click({ button: 'right' });
    const menu = menuDi(page);
    const nelMenu = menu.locator('.sn-menu-griglia [data-sn-icon-id="reload"]');
    await expect(nelMenu).toHaveAttribute('data-moto', 'corso');
    expect(await animazioni(nelMenu)).toBeGreaterThan(0);
    await menu.principale.screenshot({ path: resolve(SHOTS, 'icone-moto-menu-in-corso.png') });

    lento.arriva();
    await expect(nelMenu, 'anche a menu aperto').not.toHaveAttribute('data-moto', 'corso');
    await menu.tastiera.press('Escape');

    await mettiNellaBarra(app, ['reload']);
    const barra = await barraAperta(app);
    const nellaBarra = barra.locator('#nav .ico[data-id="reload"]');
    await expect(nellaBarra).not.toHaveAttribute('data-moto', 'corso');
    const fermo = await disegno(nellaBarra);
    await nellaBarra.click();
    await expect(nellaBarra).toHaveAttribute('data-moto', 'corso');
    const giro = () => nellaBarra.evaluate((b) => getComputedStyle(b.querySelector('svg[data-ic] > *')).transform);
    const prima = await giro();
    await expect.poll(giro, { message: 'la freccia non gira davvero' }).not.toBe(prima);
    await barra.screenshot({ path: resolve(SHOTS, 'icone-moto-barra-in-corso.png') });
    lento.arriva();
    await expect(nellaBarra).not.toHaveAttribute('data-moto', 'corso');
    await expect.poll(() => animazioni(nellaBarra), { message: 'a carico finito completa il giro e si ferma' }).toBe(0);
    expect(await disegno(nellaBarra), 'finisce sul disegno fermo').toBe(fermo);
  } finally { await lento.chiudi(); }
});

test('il lucchetto della barra passa da uno stato all\'altro e finisce sul disegno dell\'altro', async ({ app }) => {
  const barra = await barraAperta(app);
  await spia(barra);
  const lucchetto = barra.locator('.lucchetto');
  const chiave = () => lucchetto.evaluate((b) => b.querySelector('svg').getAttribute('data-ic'));
  const atteso = (k) => barra.evaluate((x) => {
    const t = document.createElement('div');
    t.innerHTML = window.SN_ICONS[x](16);
    return t.firstChild.innerHTML;
  }, k);
  expect(await chiave()).toBe('lockOpen');

  await lucchetto.click();
  await expect.poll(chiave).toBe('lock');
  await expect(lucchetto).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await visti(barra)).filter((m) => m.icona === 'lock').length, { message: 'il passaggio non è partito' }).toBeGreaterThan(0);
  await expect.poll(() => animazioni(lucchetto)).toBe(0);
  expect(await disegno(lucchetto), 'niente resta del disegno di prima').toBe(await atteso('lock'));

  await lucchetto.click();
  await expect.poll(chiave).toBe('lockOpen');
  await expect.poll(() => animazioni(lucchetto)).toBe(0);
  expect(await disegno(lucchetto)).toBe(await atteso('lockOpen'));

  // «Altro…»: il tasto si rifà per intero, la freccia si capovolge lo stesso.
  await visti(barra);
  await barra.locator('#nav [data-altro]').click();
  const altro = barra.locator('#nav [data-altro]');
  await expect.poll(async () => (await visti(barra)).some((m) => m.icona === 'collapse')).toBe(true);
  await expect.poll(() => animazioni(altro)).toBe(0);
  expect(await altro.evaluate((b) => getComputedStyle(b.querySelector('svg')).transform), 'una rotazione sola').toBe('none');
});

test('col «riduci il movimento» del sistema, o spento da Preferenze, niente si muove e lo stato cambia lo stesso', async ({ app, openTab }) => {
  const lento = await serverLento();
  try {
    await mettiNellaBarra(app, ['reload']);
    const barra = await barraAperta(app);
    await spia(barra);
    const ricarica = barra.locator('#nav .ico[data-id="reload"]');
    const lucchetto = barra.locator('.lucchetto');
    const premi = async (atteso) => {
      await lucchetto.click();
      await expect.poll(() => lucchetto.evaluate((b) => b.querySelector('svg').getAttribute('data-ic'))).toBe(atteso);
    };
    await barra.emulateMedia({ reducedMotion: 'reduce' });
    await premi('lock');
    await openTab(lento.url);
    await expect(ricarica).toHaveAttribute('data-in-corso', '');
    await expect(ricarica).not.toHaveAttribute('data-moto', 'corso');
    expect(await visti(barra)).toEqual([]);

    // Acceso dall'utente, vince sul sistema; spento, sta fermo anche dove il sistema non chiede niente.
    await estetica(app, 'icone.movimento', 'acceso');
    await expect(ricarica).toHaveAttribute('data-moto', 'corso');
    await barra.emulateMedia({ reducedMotion: null });
    await estetica(app, 'icone.movimento', 'spento');
    await expect(ricarica).not.toHaveAttribute('data-moto', 'corso');
    await expect.poll(() => animazioni(ricarica)).toBe(0);
    await visti(barra);
    await premi('lockOpen');
    expect(await visti(barra)).toEqual([]);
    await estetica(app, 'icone.movimento', 'predefinito');
    await expect(ricarica).toHaveAttribute('data-moto', 'corso');
    await premi('lock');
    await expect.poll(async () => (await visti(barra)).length).toBeGreaterThan(0);
  } finally { await lento.chiudi(); }
});

test('l\'azione di un\'icona che si muove al clic parte nello stesso tempo con e senza movimento', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p>sito</p>');
  // Dal clic alla richiesta che lascia la finestra, letta nel processo principale.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__arrivi = [];
    const barra = w._filoTabs.barra;
    barra.esegui = (id) => { globalThis.__arrivi.push({ id, t: Date.now() }); };
  });
  const barra = await barraAperta(app);
  await spia(barra);
  const icona = barra.locator('#nav .ico[data-id="share"]');
  const prova = async (stato) => {
    await estetica(app, 'icone.movimento', stato);
    await visti(barra);
    await app.evaluate(() => { globalThis.__arrivi.length = 0; });
    await barra.evaluate(() => {
      window.__clic = [];
      if (window.__segno) return;
      window.__segno = true;
      window.addEventListener('click', () => window.__clic.push(performance.timeOrigin + performance.now()), true);
    });
    const N = 15;
    for (let i = 0; i < N; i++) {
      await icona.click();
      await expect.poll(() => app.evaluate(() => globalThis.__arrivi.length)).toBe(i + 1);
    }
    const clic = await barra.evaluate(() => window.__clic);
    const arrivi = await app.evaluate(() => globalThis.__arrivi.map((a) => a.t));
    const attese = arrivi.map((t, i) => t - clic[i]).sort((a, b) => a - b);
    return { mediana: attese[Math.floor(N / 2)], moti: (await visti(barra)).filter((m) => m.icona === 'share').length };
  };
  const senza = await prova('spento');
  const con = await prova('acceso');
  test.info().annotations.push({ type: 'misura', description: `dal clic all'azione, mediana: ${senza.mediana.toFixed(1)} ms senza movimento, ${con.mediana.toFixed(1)} ms con` });
  expect(senza.moti).toBe(0);
  expect(con.moti, 'ogni clic muove l\'icona').toBeGreaterThanOrEqual(15);
  expect(con.mediana - senza.mediana, `con ${con.mediana} ms, senza ${senza.mediana} ms`).toBeLessThan(16);
  expect(con.mediana).toBeLessThan(50);
});

test('Preferenze → Avanzate: la voce spegne il movimento e i tempi si regolano, con un valore fuori posto rifiutato a parole', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  const sezione = pref.locator('#sec-icone-movimento');
  const salvato = (t) => app.evaluate(async (_e, x) => (await globalThis.SN_STORAGE.getSettings()).themeTokens?.[x], t);
  const riga = (t) => sezione.locator(`.sn-token-row[data-token="${t}"]`);
  await pref.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; document.getElementById('sec-icone-movimento').scrollIntoView({ block: 'center' }); });
  await expect(riga('icone.movimento').locator('select')).toHaveValue('sistema');
  await expect(sezione.locator('.sn-token-row')).toHaveCount(4);
  await pref.screenshot({ path: resolve(SHOTS, 'icone-moto-preferenze.png') });

  await riga('icone.movimento').locator('.sn-select-button').click();
  await riga('icone.movimento').locator('.sn-select-option', { hasText: 'Spento' }).click();
  await expect.poll(() => salvato('icone.movimento')).toBe('spento');
  expect(await pref.evaluate(() => window.SN_MOTO.fattore('clic'))).toBe(0);
  await riga('icone.movimento').locator('.sn-token-reset').click();
  await expect.poll(() => salvato('icone.movimento')).toBeFalsy();

  const durata = riga('icone.clic.durata').locator('input');
  await durata.fill('2');
  await expect.poll(() => salvato('icone.clic.durata')).toBe('2');
  await expect.poll(() => pref.evaluate(() => window.SN_MOTO.fattore('clic'))).toBe(2);
  await durata.fill('99');
  await durata.blur();
  await expect(riga('icone.clic.durata').locator('[role="alert"]')).toHaveText(/\S/);
  expect(await salvato('icone.clic.durata')).toBe('2');
  const fondo = () => pref.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const chiaro = await fondo();
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await expect.poll(fondo).not.toBe(chiaro);
  await pref.screenshot({ path: resolve(SHOTS, 'icone-moto-preferenze-scuro.png') });
});

const RESTA = 200;
const chiusura = (app, v) => app.evaluate((_e, x) => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { chiusura: x } }), v);

test('in prova: il menu resta un attimo per la conferma, e l\'azione non lo aspetta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p style="margin:120px 80px;font:20px sans-serif"><span id="p">parola</span></p><input id="i">');
  const menu = menuDi(page);
  // Dal processo principale: quando l'azione parte per la pagina e quando il menu sparisce davvero.
  await app.evaluate(({ BrowserWindow }) => {
    const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.strato;
    globalThis.__passi = [];
    const segna = (nome, vera) => function (...a) {
      if (nome !== 'azione' || a[1]?.type === 'strato_menu_esegui') globalThis.__passi.push({ nome, t: performance.now() });
      return vera.apply(this, a);
    };
    s._alContent = segna('azione', s._alContent);
    s._spegni = segna('via', s._spegni);
  });
  const copia = async (prima) => {
    await app.evaluate(({ clipboard }) => { clipboard.writeText(''); globalThis.__passi.length = 0; });
    await page.locator('#p').dblclick();
    await page.locator('#p').click({ button: 'right' });
    await expect(menu.icona('copy')).toBeVisible();
    await spia(menu.superficie);
    if (prima) await prima();
    await menu.icona('copy').click();
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('parola');
    await expect.poll(() => app.evaluate(() => globalThis.__passi.some((x) => x.nome === 'via'))).toBe(true);
    await expect(menu.principale).toHaveCount(0);
    const passi = await app.evaluate(() => globalThis.__passi.slice());
    const t = (n) => passi.find((x) => x.nome === n).t;
    return { resta: t('via') - t('azione'), moti: (await visti(menu.superficie)).filter((m) => m.icona === 'copy').length };
  };

  const subito = await copia();
  expect(subito.resta, 'di partenza il menu sparisce prima dell\'azione').toBeLessThanOrEqual(0);

  await chiusura(app, 'conferma');
  const conferma = await copia();
  expect(conferma.moti, 'la conferma non si è vista').toBeGreaterThan(0);
  expect(conferma.resta).toBeGreaterThanOrEqual(RESTA - 20);
  expect(conferma.resta).toBeLessThan(RESTA + 250);
  // La tastiera è già della scheda: si scrive senza un clic in più.
  expect(await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return !tm.strato.aperto && !tm.strato.saluto && !tm.strato.menu;
  })).toBe(true);

  // Un secondo clic mentre il menu se ne va lo toglie, e non rifà l'azione.
  await app.evaluate(({ clipboard }) => { clipboard.writeText(''); globalThis.__passi.length = 0; });
  await page.locator('#p').click({ button: 'right' });
  await menu.icona('copy').dblclick();
  await expect(menu.principale).toHaveCount(0);
  expect(await app.evaluate(() => globalThis.__passi.filter((x) => x.nome === 'azione').length)).toBe(1);

  // Senza una conferma da mostrare non c'è motivo di restare: movimento spento, o un'icona che non ne ha una.
  await estetica(app, 'icone.movimento', 'spento');
  expect((await copia()).resta).toBeLessThanOrEqual(0);
  await estetica(app, 'icone.movimento', 'predefinito');
  await app.evaluate(() => { globalThis.SN_LAYOUT_ICONE.posa({ id: 'reload', target: 'fila:pagina', beforeId: null }); });
  await page.locator('#i').click();
  await page.mouse.click(600, 400, { button: 'right' });
  await app.evaluate(() => { globalThis.__passi.length = 0; });
  await menu.locator('.sn-menu-griglia [data-sn-icon-id="reload"]').click();
  await expect.poll(() => app.evaluate(() => globalThis.__passi.length)).toBeGreaterThan(1);
  expect(await app.evaluate(() => globalThis.__passi[0].nome)).toBe('via');
});

test('in prova: anche il menu della linguetta resta un attimo per la conferma', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Notizie</title><p>x</p>');
  const apri = async () => {
    const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Notizie/.test(t.textContent)).getAttribute('data-id'));
    await tastoDestro(shell, `.tab[data-id="${id}"]`);
    const m = await menuAperto(app);
    await expect(m.locator('.cella').first()).toBeVisible();
    return m;
  };
  const schede = () => shell.evaluate(() => document.querySelectorAll('.tab').length);
  // Quanto resta il disegno del menu dopo il clic, letto nella sua finestra.
  const premi = (m) => m.evaluate(() => new Promise((ok) => {
    const b = document.querySelector('.cella svg[data-ic="duplicate"]').closest('.cella');
    const t0 = performance.now();
    new MutationObserver((_x, o) => { if (!document.querySelector('.cella')) { o.disconnect(); ok(performance.now() - t0); } })
      .observe(document.documentElement, { childList: true, subtree: true });
    b.click();
  }));
  const n = await schede();
  expect(await premi(await apri())).toBeLessThan(RESTA - 40);
  await expect.poll(schede).toBe(n + 1);

  await chiusura(app, 'conferma');
  const m = await apri();
  await expect.poll(() => m.evaluate(() => !!window.SN_MOTO)).toBe(true);
  await spia(m);
  expect(await premi(m)).toBeGreaterThanOrEqual(RESTA - 20);
  await expect.poll(schede).toBe(n + 2);
  expect((await visti(m)).some((x) => x.icona === 'duplicate')).toBe(true);
});

test('un\'azione che non riesce scuote l\'icona premuta', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Sito</title><p>sito</p>');
  const barra = await barraAperta(app);
  await spia(barra);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra.esegui = () => {};
  });
  const rompi = () => shell.evaluate(() => window.filoShell.message({ type: 'contatori_evento', misura: 'avviso', chiave: 'accesso_non_riuscito' }));
  await rompi();
  await barra.locator('#nav .ico[data-id="qrCode"]').click();
  await rompi();
  await expect.poll(async () => (await visti(barra)).filter((m) => m.id === 'sn-moto-errore').map((m) => m.icona)).toEqual(['qrCode']);
});

// #3136 — le icone si muovono dove l'utente le vede: in corso finché la cosa dura, al clic, fra due stati, all'errore.
// Le dichiarazioni le prova tests/unit/iconeMoto.test.mjs; regole in src/styles/ICONS.md § Movimento.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, mettiNellaBarra, pannelloFermo } from './helpers/barra.mjs';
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

test('Ricarica gira finché la pagina carica, nella finestra, nella barra e nel menu, e poi si ferma', async ({ app, shell, openTab }) => {
  const lento = await serverLento();
  try {
    await app.evaluate(() => globalThis.SN_LAYOUT_ICONE.posa({ id: 'reload', target: 'fila:pagina', beforeId: null }));
    const page = await openTab(lento.url);
    const freccia = shell.locator('#nav-reload');
    await expect(freccia).toHaveAttribute('data-moto', 'corso');
    expect(await animazioni(freccia)).toBe(1);
    const fermo = await disegno(freccia);
    const giro = () => freccia.evaluate((b) => getComputedStyle(b.querySelector('svg[data-ic] > *')).transform);
    const prima = await giro();
    await expect.poll(giro, { message: 'la freccia non gira davvero' }).not.toBe(prima);

    await page.locator('#testo').click({ button: 'right' });
    const menu = menuDi(page);
    const nelMenu = menu.locator('.sn-menu-griglia [data-sn-icon-id="reload"]');
    await expect(nelMenu).toHaveAttribute('data-moto', 'corso');
    expect(await animazioni(nelMenu)).toBe(1);
    await menu.principale.screenshot({ path: resolve(SHOTS, 'icone-moto-menu-in-corso.png') });

    lento.arriva();
    await expect(freccia).not.toHaveAttribute('data-moto', 'corso');
    await expect.poll(() => animazioni(freccia), { message: 'a carico finito completa il giro e si ferma' }).toBe(0);
    expect(await disegno(freccia), 'finisce sul disegno fermo').toContain('d="');
    expect((await disegno(freccia)).replace(/ style="[^"]*"/g, '')).toBe(fermo.replace(/ style="[^"]*"/g, ''));
    await expect(nelMenu, 'anche a menu aperto').not.toHaveAttribute('data-moto', 'corso');
    await menu.tastiera.press('Escape');

    await mettiNellaBarra(app, ['reload']);
    const barra = await barraAperta(app);
    const nellaBarra = barra.locator('#nav .ico[data-id="reload"]');
    await expect(nellaBarra).not.toHaveAttribute('data-moto', 'corso');
    await freccia.click();
    await expect(nellaBarra).toHaveAttribute('data-moto', 'corso');
    expect(await animazioni(nellaBarra)).toBe(1);
    await barra.screenshot({ path: resolve(SHOTS, 'icone-moto-barra-in-corso.png') });
    lento.arriva();
    await expect(nellaBarra).not.toHaveAttribute('data-moto', 'corso');
    await expect.poll(() => animazioni(nellaBarra)).toBe(0);
  } finally { await lento.chiudi(); }
});

test('il lucchetto della barra passa da uno stato all\'altro e finisce sul disegno dell\'altro', async ({ app }) => {
  const barra = await barraAperta(app);
  await spia(barra);
  const lucchetto = barra.locator('#lucchetto');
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

test('col «riduci il movimento» del sistema, o spento da Preferenze, niente si muove e lo stato cambia lo stesso', async ({ app, shell, openTab }) => {
  const lento = await serverLento();
  try {
    const barra = await barraAperta(app);
    await spia(barra);
    await spia(shell);
    const lucchetto = barra.locator('#lucchetto');
    const premi = async (atteso) => {
      await lucchetto.click();
      await expect.poll(() => lucchetto.evaluate((b) => b.querySelector('svg').getAttribute('data-ic'))).toBe(atteso);
    };
    await barra.emulateMedia({ reducedMotion: 'reduce' });
    await shell.emulateMedia({ reducedMotion: 'reduce' });
    await premi('lock');
    await openTab(lento.url);
    await expect(shell.locator('#nav-reload')).toHaveAttribute('data-in-corso', '');
    await expect(shell.locator('#nav-reload')).not.toHaveAttribute('data-moto', 'corso');
    expect(await visti(barra)).toEqual([]);
    expect(await visti(shell)).toEqual([]);

    // Acceso dall'utente, vince sul sistema; spento, sta fermo anche dove il sistema non chiede niente.
    await estetica(app, 'icone.movimento', 'acceso');
    await expect(shell.locator('#nav-reload')).toHaveAttribute('data-moto', 'corso');
    await barra.emulateMedia({ reducedMotion: null });
    await shell.emulateMedia({ reducedMotion: null });
    await estetica(app, 'icone.movimento', 'spento');
    await expect(shell.locator('#nav-reload')).not.toHaveAttribute('data-moto', 'corso');
    await expect.poll(() => animazioni(shell.locator('#nav-reload'))).toBe(0);
    await visti(barra);
    await premi('lockOpen');
    expect(await visti(barra)).toEqual([]);
    await estetica(app, 'icone.movimento', 'predefinito');
    await expect(shell.locator('#nav-reload')).toHaveAttribute('data-moto', 'corso');
    await premi('lock');
    await expect.poll(async () => (await visti(barra)).length).toBeGreaterThan(0);
  } finally { await lento.chiudi(); }
});

test('l\'azione di un\'icona che si muove al clic parte nello stesso tempo con e senza movimento', async ({ app, shell }) => {
  await spia(shell);
  const home = shell.locator('#nav-home');
  const conMoto = shell.locator('#new-tab');
  void home;
  // Dal clic alla richiesta che lascia la finestra, letta nel processo principale.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__arrivi = [];
    const barra = w._filoTabs.barra;
    barra.esegui = (id) => { globalThis.__arrivi.push({ id, t: Date.now() }); };
  });
  void conMoto;
  const barra = await barraAperta(app);
  await spia(barra);
  const icona = barra.locator('#nav .ico[data-id="share"]');
  const misura = async (n) => {
    const tempi = [];
    for (let i = 0; i < n; i++) {
      const t0 = await barra.evaluate(() => new Promise((ok) => {
        const b = document.querySelector('#nav .ico[data-id="share"]');
        b.addEventListener('click', () => ok(performance.timeOrigin + performance.now()), { once: true, capture: true });
        window.__pronto = true;
      }).then((t) => t), null).catch(() => 0);
      tempi.push(t0);
    }
    return tempi;
  };
  void misura;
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

test('un\'azione che non riesce scuote l\'icona premuta, della barra e della pagina', async ({ app, shell }) => {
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

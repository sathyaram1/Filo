// Verifica #1551.3 giro 1: col testo Enorme l'avviso che resta vola dall'angolo alla sua carta della home partendo
// da dove stava, senza uscire dalla finestra, e atterra sulla carta vera senza scatto finale.
import { test, expect } from '../../fixtures/electron.mjs';

function avvisoCheResta(app, testo) {
  return app.evaluate(({ BrowserWindow }, t) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.webContents.send('shell:toast', { text: t, opts: { durationSec: 0 } });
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

// Le viste della finestra in punti dello schermo: home e angolo degli avvisi.
const viste = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const fuori = [];
  const giro = (v) => {
    for (const c of (v.children || [])) {
      try { fuori.push({ url: c.webContents ? c.webContents.getURL() : '', b: c.getBounds(), visibile: c.getVisible ? c.getVisible() : true }); } catch (_) {}
      giro(c);
    }
  };
  giro(w.contentView);
  return fuori;
});

async function voloCon(app, avvisi, scala, testo) {
  await app.evaluate((_e, s) => globalThis.__filoHandlers.applySettingsUpdate({ textScale: s }), scala);
  const home = await homePage(app);
  await expect.poll(() => home.evaluate(() => Number(getComputedStyle(document.documentElement).zoom) || 1), { timeout: 5_000 }).toBe(scala);
  await home.evaluate(() => {
    window.__voli = [];
    const giro = () => {
      const c = document.querySelector('.dash-carta-in-volo');
      if (c) { const r = c.getBoundingClientRect(); window.__voli.push({ x: r.left, y: r.top, w: r.width, h: r.height }); }
      requestAnimationFrame(giro);
    };
    requestAnimationFrame(giro);
  });
  await avvisoCheResta(app, testo);
  const vista = await avvisi();
  const angolo = vista.locator('.shell-notif.show', { hasText: testo });
  await expect(angolo).toBeVisible({ timeout: 8_000 });
  const rAngolo = await angolo.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const vv = await viste(app);
  const carta = home.locator('#accade > .dash-carta[data-tipo="cornice"]', { hasText: testo });
  await expect(carta).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(() => home.evaluate(() => window.__voli.length), { timeout: 10_000 }).toBeGreaterThan(3);
  await expect(home.locator('.dash-carta-in-volo')).toHaveCount(0, { timeout: 5_000 });
  const voli = await home.evaluate(() => window.__voli);
  const rCarta = await carta.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const fin = await home.evaluate(() => ({ w: innerWidth, h: innerHeight, vw: document.documentElement.clientWidth }));
  const vHome = vv.find((v) => v.url.startsWith('filo://newtab'));
  const vAvvisi = vv.find((v) => v.url.startsWith('filo://shell/avvisi'));
  // L'angolo in punti della home: le due viste stanno nella stessa finestra.
  const angoloInHome = vHome && vAvvisi ? { x: rAngolo.x + vAvvisi.b.x - vHome.b.x, y: rAngolo.y + vAvvisi.b.y - vHome.b.y, w: rAngolo.w, h: rAngolo.h } : null;
  return { voli, rCarta, fin, angoloInHome, vHome, vAvvisi, rAngolo };
}

for (const scala of [0.9, 1, 1.25, 1.5]) {
  test(`r1 testo al ${scala * 100}%: il volo parte dall'angolo dentro la finestra e atterra sulla carta`, async ({ app, avvisi }) => {
    test.setTimeout(90_000);
    const m = await voloCon(app, avvisi, scala, `Avviso che resta ${scala}`);
    const info = JSON.stringify({ primo: m.voli[0], ultimo: m.voli[m.voli.length - 1], carta: m.rCarta, angolo: m.angoloInHome, fin: m.fin, vHome: m.vHome, vAvvisi: m.vAvvisi, n: m.voli.length });
    console.log(info);
    const primo = m.voli[0];
    // Dentro la finestra della home.
    expect(primo.x, info).toBeGreaterThanOrEqual(-1);
    expect(primo.y, info).toBeGreaterThanOrEqual(-1);
    expect(primo.x + primo.w, info).toBeLessThanOrEqual(m.fin.w + 1);
    expect(primo.y + primo.h, info).toBeLessThanOrEqual(m.fin.h + 1);
    // Parte da dove l'avviso stava: il bordo destro e la larghezza dell'angolo.
    if (m.angoloInHome) {
      expect(Math.abs(primo.x + primo.w - (m.angoloInHome.x + m.angoloInHome.w)), info).toBeLessThanOrEqual(24);
    }
    // L'angolo non si ingrandisce col testo della home: il volo parte con la misura che ha al 100%.
    expect(primo.w, info).toBeLessThanOrEqual(362);
    expect(primo.h, info).toBeLessThanOrEqual(122);
    // Mai più grande di quel che è all'inizio o alla fine.
    const maxW = Math.max(...m.voli.map((v) => v.w));
    expect(maxW, info).toBeLessThanOrEqual(Math.max(primo.w, m.rCarta.w) + 2);
    // Atterra sulla carta: l'ultimo fotogramma è quasi lei, niente scatto.
    const ultimo = m.voli[m.voli.length - 1];
    expect(Math.abs(ultimo.x - m.rCarta.x), info).toBeLessThanOrEqual(6);
    expect(Math.abs(ultimo.y - m.rCarta.y), info).toBeLessThanOrEqual(6);
    expect(Math.abs(ultimo.w - m.rCarta.w), info).toBeLessThanOrEqual(6);
  });
}

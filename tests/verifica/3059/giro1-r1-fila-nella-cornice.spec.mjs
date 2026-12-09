// Verifica #3059 giro 1, rilievo 1: col clic che Windows dà alla cornice, nella fila si recupera solo il corpo della
// scheda. La fascia alta a finestra massimizzata, la crocetta e il «+» restano muti. Il messaggio del sistema si finge
// dal main, come nello spec della fila al bordo.

import { test, expect } from '../../fixtures/electron.mjs';

const aperte = (shell) => shell.evaluate(() => [...document.querySelectorAll('#tabs .tab')].map((el) => el.dataset.id));
const attiva = (shell) => shell.evaluate(() => document.querySelector('#tabs .tab.active')?.dataset.id || null);

async function treSchede(shell, testServer) {
  for (let i = 0; i < 3; i++) {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), testServer.html(`<title>Pagina ${i}</title><p>${i}</p>`));
  }
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('#tabs .tab .title')].filter((t) => /Pagina \d/.test(t.textContent)).length), { timeout: 15_000 }).toBe(3);
  const ids = await aperte(shell);
  await shell.evaluate((x) => window.filoShell.tabs.activate(x), ids.at(-1));
  await expect(shell.locator('#tabs .tab.active')).toHaveAttribute('data-id', ids.at(-1));
  return ids;
}

async function rettangoliPronti(app, shell) {
  const n = (await aperte(shell)).length;
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return (w._filoCornice?.rettangoli || []).length;
  }), { timeout: 5_000 }).toBe(n);
}

// Il clic sinistro che il sistema assegna alla cornice (HTCAPTION), nel punto CSS `p` della barra.
function clicNellaCornice(app, p) {
  return app.evaluate(({ BrowserWindow, screen }, q) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const b = w.getContentBounds();
    const s = (screen.getDisplayMatching(w.getBounds()) || {}).scaleFactor || 1;
    const z = w.webContents.getZoomFactor() || 1;
    const wp = Buffer.alloc(8); wp.writeUInt32LE(2, 0);
    const lp = Buffer.alloc(8);
    lp.writeInt16LE(Math.round((b.x + q.x * z) * s), 0);
    lp.writeInt16LE(Math.round((b.y + q.y * z) * s), 2);
    return w._filoCornice.clicNellaCornice(wp, lp);
  }, p);
}

test('r1 a finestra massimizzata il clic sul bordo alto sopra una scheda, dato alla cornice, la apre', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.isMaximized = () => true;
    w.emit('maximize');
  });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  await rettangoliPronti(app, shell);
  const p = await shell.evaluate((x) => {
    const r = document.querySelector(`#tabs .tab[data-id="${x}"]`).getBoundingClientRect();
    const px = Math.round(r.left + r.width / 2);
    const el = document.elementFromPoint(px, 1);
    return { x: px, y: 1, scheda: el?.closest?.('#tabs .tab')?.dataset.id || null };
  }, ids[0]);
  expect(p.scheda, 'il bordo alto sopra la scheda è della scheda').toBe(ids[0]);
  await clicNellaCornice(app, p);
  await expect.poll(() => attiva(shell), { timeout: 3_000 }).toBe(ids[0]);
});

test('r1 il clic sulla crocetta di una scheda, dato alla cornice, la chiude', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await rettangoliPronti(app, shell);
  const p = await shell.evaluate((x) => {
    const el = document.querySelector(`#tabs .tab[data-id="${x}"] .close`);
    el.style.visibility = 'visible';
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, ids[0]);
  await clicNellaCornice(app, p);
  await expect.poll(() => aperte(shell), { timeout: 3_000 }).not.toContain(ids[0]);
});

test('r1 il clic sul «+» della fila, dato alla cornice, apre una scheda nuova', async ({ app, shell, testServer }) => {
  await treSchede(shell, testServer);
  await rettangoliPronti(app, shell);
  const prima = (await aperte(shell)).length;
  const p = await shell.evaluate(() => {
    const r = document.getElementById('tab-new').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await clicNellaCornice(app, p);
  await expect.poll(async () => (await aperte(shell)).length, { timeout: 3_000 }).toBe(prima + 1);
});

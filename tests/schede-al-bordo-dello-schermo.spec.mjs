// Con la finestra massimizzata (o a schermo intero) la fila delle schede tocca il bordo alto dello schermo: il clic
// dato lassù sopra una scheda la prende, come in Chrome (#2382.1). A finestra normale la fascia resta la presa della
// finestra. Lo stato del sistema si finge dal main: sullo schermo virtuale senza gestore di finestre non si massimizza.
// In fondo il clic sulla fila che Windows dà alla cornice (#3059), col messaggio del sistema finto dal main.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { aspettaMenu, scegli } from './helpers/menuLinguetta.mjs';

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

// Il sistema dice «massimizzata» (o no): il main lo annuncia come farebbe al gesto vero.
function fingi(app, stato) {
  return app.evaluate(({ BrowserWindow }, s) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.isMaximized = () => s.massimizzata;
    w.emit(s.massimizzata ? 'maximize' : 'unmaximize');
  }, stato);
}

// Il punto sul primo pixel in alto sopra la scheda, e cosa c'è lì: l'elemento colpito e se la finestra lo prende come
// presa (la regione più vicina dichiarata, risalendo, è quella che conta in questa fila).
function cimaSopra(shell, id) {
  return shell.evaluate((x) => {
    const r = document.querySelector(`#tabs .tab[data-id="${x}"]`).getBoundingClientRect();
    const px = Math.round(r.left + r.width / 2);
    const py = 1;
    const el = document.elementFromPoint(px, py);
    let regione = 'none';
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const v = getComputedStyle(n).getPropertyValue('app-region') || getComputedStyle(n).getPropertyValue('-webkit-app-region');
      if (v === 'drag' || v === 'no-drag') { regione = v; break; }
    }
    const scheda = el && el.closest ? el.closest('#tabs .tab') : null;
    return { x: px, y: py, scheda: scheda ? scheda.dataset.id : null, regione };
  }, id);
}

test('a finestra massimizzata il clic sul bordo alto sopra una scheda la apre', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await fingi(app, { massimizzata: true });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  const p = await cimaSopra(shell, ids[0]);
  expect(p.scheda, 'sul bordo alto sopra la scheda deve esserci la scheda').toBe(ids[0]);
  expect(p.regione, 'il bordo alto sopra la scheda non deve spostare la finestra').toBe('no-drag');
  await shell.mouse.click(p.x, p.y);
  await expect.poll(() => attiva(shell), { timeout: 3_000 }).toBe(ids[0]);
});

test('a finestra massimizzata il tasto destro sul bordo alto apre il menu di quella scheda', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await fingi(app, { massimizzata: true });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  const p = await cimaSopra(shell, ids[1]);
  await shell.mouse.click(p.x, p.y, { button: 'right' });
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Chiudi'));
  // Il menu è quello della scheda sotto il bordo: «Chiudi» chiude lei.
  await scegli(app, 'Chiudi');
  await expect.poll(() => aperte(shell), { timeout: 3_000 }).not.toContain(ids[1]);
});

test('a schermo intero anche la fascia sopra le schede scese dal bordo è delle schede', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.isFullScreen = () => true;
    w.emit('enter-full-screen');
  });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  const p = await cimaSopra(shell, ids[0]);
  expect(p.scheda).toBe(ids[0]);
  expect(p.regione).toBe('no-drag');
});

test('a finestra normale la fascia sopra le schede resta la presa della finestra', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  await fingi(app, { massimizzata: true });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  await fingi(app, { massimizzata: false });
  await expect(shell.locator('html')).not.toHaveAttribute('data-schede-al-bordo', '');
  const p = await cimaSopra(shell, ids[0]);
  expect(p.scheda).toBe(null);
  expect(p.regione).toBe('drag');
});

test('una barra che si ricarica a finestra già massimizzata dà il bordo alto alle schede', async ({ app, shell, testServer }) => {
  await treSchede(shell, testServer);
  await fingi(app, { massimizzata: true });
  await shell.reload();
  await shell.waitForLoadState('domcontentloaded');
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '', { timeout: 10_000 });
  await expect.poll(async () => (await cimaSopra(shell, (await aperte(shell))[0])).scheda, { timeout: 10_000 }).not.toBe(null);
});

test('l\'aspetto della fila non cambia a finestra massimizzata', async ({ app, shell, testServer }) => {
  await treSchede(shell, testServer);
  const fila = shell.locator('.tab-row');
  const prima = await fila.boundingBox();
  const schedaPrima = await shell.locator('#tabs .tab').first().boundingBox();
  await fila.screenshot({ path: 'tests/.shots/2382.1-fila-normale.png' });
  await fingi(app, { massimizzata: true });
  await expect(shell.locator('html')).toHaveAttribute('data-schede-al-bordo', '');
  expect(await fila.boundingBox()).toEqual(prima);
  expect(await shell.locator('#tabs .tab').first().boundingBox()).toEqual(schedaPrima);
  await fila.screenshot({ path: 'tests/.shots/2382.1-fila-massimizzata.png' });
});

const regione = (shell, sel) => shell.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
  const cs = getComputedStyle(el);
  return cs.getPropertyValue('app-region') || cs.getPropertyValue('-webkit-app-region');
}), sel);

// Ogni volta che la fila smette di trascinare per rigenerare la mappa delle zone, se ne tiene il conto.
async function contaRigenerazioni(shell) {
  await expect.poll(() => shell.evaluate(() => document.querySelector('.tab-row').style.length), { timeout: 5_000 }).toBe(0);
  await shell.evaluate(() => {
    const fila = document.querySelector('.tab-row');
    window.__rigenerazioni = 0;
    new MutationObserver(() => {
      if (fila.style.getPropertyValue('-webkit-app-region') === 'no-drag' || fila.style.getPropertyValue('app-region') === 'no-drag') window.__rigenerazioni += 1;
    }).observe(fila, { attributes: true, attributeFilter: ['style'] });
  });
}
const rigenerazioni = (shell) => shell.evaluate(() => window.__rigenerazioni);

function emetti(app, eventi) {
  return app.evaluate(({ BrowserWindow }, evs) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    for (const e of evs) w.emit(e);
  }, eventi);
}

test('le schede e la loro striscia non trascinano la finestra, lo spazio libero della fila sì (#3059)', async ({ shell, testServer }) => {
  await treSchede(shell, testServer);
  const schede = await regione(shell, '#tabs .tab');
  expect(schede.length).toBeGreaterThanOrEqual(3);
  expect(new Set(schede)).toEqual(new Set(['no-drag']));
  expect(await regione(shell, '#tabs')).toEqual(['no-drag']);
  expect(await regione(shell, '.tab-row')).toEqual(['drag']);
});

test('a restore e a show la fila rigenera le sue zone una volta per raffica, e torna a trascinare (#3059)', async ({ app, shell, testServer }) => {
  await treSchede(shell, testServer);
  await contaRigenerazioni(shell);
  await emetti(app, ['restore', 'show', 'focus']);
  await expect.poll(() => rigenerazioni(shell), { timeout: 3_000 }).toBe(1);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
  await emetti(app, ['show']);
  await expect.poll(() => rigenerazioni(shell), { timeout: 3_000 }).toBe(2);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
});

test('una scheda in più rigenera le zone della fila (#3059)', async ({ shell, testServer }) => {
  await treSchede(shell, testServer);
  await contaRigenerazioni(shell);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), testServer.html('<title>Altra</title>'));
  await expect.poll(() => rigenerazioni(shell), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
});

test('un clic che il sistema dà alla cornice sopra una scheda la attiva e si conta (#3059)', async ({ app, shell, testServer }) => {
  const ids = await treSchede(shell, testServer);
  const r = await shell.evaluate((x) => {
    const q = document.querySelector(`#tabs .tab[data-id="${x}"]`).getBoundingClientRect();
    return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
  }, ids[0]);
  // Il main deve sapere dove sta la scheda prima che arrivi il clic.
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return (w._filoCornice?.rettangoli || []).some((q) => q.id === id);
  }, ids[0]), { timeout: 5_000 }).toBe(true);

  const clic = (ht) => app.evaluate(({ BrowserWindow, screen }, { p, ht: h }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const b = w.getContentBounds();
    const s = (screen.getDisplayMatching(w.getBounds()) || {}).scaleFactor || 1;
    const z = w.webContents.getZoomFactor() || 1;
    const wp = Buffer.alloc(8); wp.writeUInt32LE(h, 0);
    const lp = Buffer.alloc(8);
    lp.writeInt16LE(Math.round((b.x + p.x * z) * s), 0);
    lp.writeInt16LE(Math.round((b.y + p.y * z) * s), 2);
    return w._filoCornice.clicNellaCornice(wp, lp);
  }, { p: r, ht });

  // Un clic che il sistema non ha dato alla cornice (HTCLIENT) non è affare del soccorso.
  expect(await clic(1)).toBe(null);
  expect(await attiva(shell)).toBe(ids.at(-1));

  expect(String(await clic(2))).toBe(ids[0]);
  await expect.poll(() => attiva(shell), { timeout: 3_000 }).toBe(ids[0]);

  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const file = join(dati, 'diagnosi-cornice.json');
  await expect.poll(() => existsSync(file), { timeout: 3_000 }).toBe(true);
  const conto = JSON.parse(readFileSync(file, 'utf8'));
  expect(conto.clicSoccorsi).toBe(1);
  expect(typeof conto.ultimo).toBe('string');
});

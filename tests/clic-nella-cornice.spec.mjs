// Il clic sulla fila delle schede che Windows dà alla cornice (#3059): le schede non trascinano la finestra, la mappa
// delle zone si rigenera a show e restore e al cambio del numero di schede, e un clic arrivato alla cornice sopra una
// scheda la attiva e si conta. Il messaggio di Windows si finge dal main: qui il sistema non lo manda.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';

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

const regione = (shell, sel) => shell.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
  const cs = getComputedStyle(el);
  return cs.getPropertyValue('app-region') || cs.getPropertyValue('-webkit-app-region');
}), sel);

// Ogni volta che la fila smette di trascinare per rigenerare la mappa, se ne tiene il conto.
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

test('le schede e la loro striscia non trascinano la finestra, lo spazio libero della fila sì', async ({ shell, testServer }) => {
  await treSchede(shell, testServer);
  const schede = await regione(shell, '#tabs .tab');
  expect(schede.length).toBeGreaterThanOrEqual(3);
  expect(new Set(schede)).toEqual(new Set(['no-drag']));
  expect(await regione(shell, '#tabs')).toEqual(['no-drag']);
  expect(await regione(shell, '.tab-row')).toEqual(['drag']);
});

test('a restore e a show la fila rigenera le sue zone una volta per raffica, e torna a trascinare', async ({ app, shell, testServer }) => {
  await treSchede(shell, testServer);
  await contaRigenerazioni(shell);
  await emetti(app, ['restore', 'show', 'focus']);
  await expect.poll(() => rigenerazioni(shell), { timeout: 3_000 }).toBe(1);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
  await emetti(app, ['show']);
  await expect.poll(() => rigenerazioni(shell), { timeout: 3_000 }).toBe(2);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
});

test('una scheda in più rigenera le zone della fila', async ({ shell, testServer }) => {
  await treSchede(shell, testServer);
  await contaRigenerazioni(shell);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), testServer.html('<title>Altra</title>'));
  await expect.poll(() => rigenerazioni(shell), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(() => regione(shell, '.tab-row'), { timeout: 3_000 }).toEqual(['drag']);
});

test('un clic che il sistema dà alla cornice sopra una scheda la attiva e si conta', async ({ app, shell, testServer }) => {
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

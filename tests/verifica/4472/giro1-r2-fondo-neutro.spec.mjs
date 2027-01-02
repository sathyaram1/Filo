// #4472 giro 1, r2 — tema chiaro: la scheda di un sito senza colore (icona bianca o grigia) si scurisce perché l'icona si
// veda, e deve restare neutra: diventava ocra, il colore dei documenti di Filo.
import { test, expect } from '../../fixtures/electron.mjs';

const ICONA = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#fff"/></svg>';

test('r2 il fondo di un sito con l\'icona bianca resta neutro in tema chiaro', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'light' }));
  await shell.emulateMedia({ colorScheme: 'light' });
  const icona = testServer.asset(Buffer.from(ICONA), 'image/svg+xml');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), testServer.html(`<!doctype html><title>Bianca</title><link rel="icon" href="${icona}"><body style="background:#fff">x`));
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('#tabs .tab')].some((t) => t.querySelector('.title').textContent === 'Bianca'
    && t.querySelector('.favicon')?.style.backgroundImage)), { timeout: 15_000 }).toBe(true);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://quaderno/quaderno.html'));
  const letto = () => shell.evaluate(() => {
    const TC = window.SN_TAB_COLOR;
    const c = (el) => TC.resolveCssColor(document, getComputedStyle(el).backgroundColor);
    const t = [...document.querySelectorAll('#tabs .tab')].find((x) => x.querySelector('.title').textContent === 'Bianca');
    return { fondo: c(t), barra: TC.resolveCssColor(document, 'var(--tab-bg)') };
  });
  const colore = (c) => Math.max(...c) - Math.min(...c);
  // L'icona bianca si stacca…
  await expect.poll(async () => shell.evaluate((c) => window.SN_TAB_COLOR.contrastRatio(c, [255, 255, 255]), (await letto()).fondo), { timeout: 10_000 }).toBeGreaterThan(1.9);
  // …e il fondo non è più colorato della barra (con un po' di margine).
  const { fondo, barra } = await letto();
  expect(colore(fondo), `fondo ${fondo}, barra ${barra}`).toBeLessThanOrEqual(colore(barra) + 15);
});

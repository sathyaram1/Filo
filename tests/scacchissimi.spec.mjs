// #1378 — Scacchissimi, il gioco preinstallato: si apre dalla home e dal menu App, si gioca contro l'AI locale, la
// partita resta chiusa la scheda, e la sfida a un modello passa dal cancello di Filo o si spegne col motivo.
// Le foto vanno in tests/.shots/scacchissimi-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

async function finestraCon(app, prefisso) {
  let w = null;
  await expect.poll(() => {
    w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } }) || null;
    return Boolean(w);
  }, { message: `nessuna finestra su ${prefisso}`, timeout: 10_000, intervals: [100] }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

async function apriDalMenuApp(shell, app, voce) {
  await shell.evaluate(() => document.getElementById('nav-apps')?.click());
  const popup = await finestraCon(app, 'data:text/html');
  const item = popup.locator('.item', { hasText: voce });
  await expect(item).toBeVisible();
  await expect(item.locator('.ico svg')).toHaveCount(1);
  await item.click();
}

const mosse = (gioco) => gioco.locator('#moves-list').innerText();

// Una partita contro l'avversario scelto: fazioni scelte, poi il primo pezzo del Bianco piazzato col clic.
async function iniziaPartita(gioco, modello) {
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  await expect(gioco.locator('#llm-menu')).toBeVisible();
  await gioco.click(`#llm-menu [data-model="${modello}"]`);
  await gioco.locator('.family-picker__options button').first().click();
  await gioco.locator('.family-picker__confirm').click();
  await expect(gioco.locator('#piece-gallery .piece-option').first()).toBeVisible();
}

async function piazzaUnPezzo(gioco) {
  const prima = await mosse(gioco);
  await gioco.locator('#piece-gallery .piece-option:not([disabled])').first().click();
  for (const y of [9, 8, 7, 0, 1, 2]) {
    await gioco.locator(`#chessboard .square[data-x="3"][data-y="${y}"]`).click();
    if ((await mosse(gioco)) !== prima) return;
  }
  throw new Error('nessuna casella ha accettato il pezzo');
}

test('dalla home apro Scacchissimi, piazzo un pezzo contro l’AI locale, chiudo la scheda e dal menu App ritrovo la partita', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toBeVisible();
  await carta.screenshot({ path: join(SHOTS, 'scacchissimi-carta.png') });
  await expect(carta.locator('.dash-carta-tit')).toHaveText('Scacchissimi');
  await carta.locator('.dash-carta-az.principale', { hasText: 'Gioca' }).click();
  let gioco = await finestraCon(app, URL_GIOCO);
  const errori = [];
  gioco.on('pageerror', (e) => errori.push(String(e)));

  await iniziaPartita(gioco, 'AI');
  await piazzaUnPezzo(gioco);
  // L'AI locale risponde col suo pezzo: due righe nella cronologia.
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const partita = await mosse(gioco);
  await gioco.screenshot({ path: join(SHOTS, 'scacchissimi-partita.png') });

  // Chiusa come la chiude l'utente: la scheda di Filo, non solo la vista.
  await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      for (const t of tm ? tm.tabs.filter((x) => String(x.url).startsWith(u)) : []) tm.closeTab(t.id);
    }
  }, URL_GIOCO);
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(URL_GIOCO); } catch (_) { return false; } })).toBe(false);
  await apriDalMenuApp(shell, app, 'Scacchissimi');
  gioco = await finestraCon(app, URL_GIOCO);
  // La stessa partita: le mosse di prima ci sono tutte (l'AI, se toccava a lei, intanto continua il suo turno).
  await expect.poll(async () => (await mosse(gioco)).startsWith(partita), { timeout: 15_000 }).toBe(true);
  await expect(gioco.locator('#main-menu')).toBeHidden();
  expect(errori).toEqual([]);
});

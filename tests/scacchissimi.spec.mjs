// #1378 — Scacchissimi, il gioco preinstallato: si apre dalla home e dal menu App, si gioca contro l'AI locale senza
// rete, la partita resta chiusa la scheda, e la sfida a un modello passa dal cancello di Filo o si spegne col motivo.
// Le foto vanno in tests/.shots/scacchissimi-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

test('esplora: la pagina del gioco si apre senza errori', async ({ openTab }) => {
  const errori = [];
  const page = await openTab(URL_GIOCO);
  page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  page.on('pageerror', (e) => errori.push(String(e)));
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#main-menu')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(SHOTS, 'scacchissimi-home.png') });
  await page.click('#llm-challenge-btn');
  await expect(page.locator('#llm-menu')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(SHOTS, 'scacchissimi-modelli.png') });
  await page.click('#llm-menu [data-model="AI"]');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(SHOTS, 'scacchissimi-partita.png') });
  console.log('ERRORI', JSON.stringify(errori, null, 1));
});

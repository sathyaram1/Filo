// #1378 giro 1, rilievo 2 — con una partita in corso la carta della home lo dice, come le altre carte dicono i loro dati.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

const mosse = (gioco) => gioco.locator('#moves-list').innerText();

async function piazzaUnPezzo(gioco) {
  const prima = await mosse(gioco);
  if (!(await gioco.locator('#piece-gallery .piece-option.piece-selected').count())) {
    await gioco.locator('#piece-gallery .piece-option:not([disabled])').first().click();
  }
  for (const y of [9, 8, 7]) {
    for (let x = 0; x < 8; x++) {
      if (await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"] .token`).count()) continue;
      await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"]`).click();
      if ((await mosse(gioco)) !== prima) return;
    }
  }
  throw new Error('nessuna casella ha accettato il pezzo');
}

test('r2 con una partita lasciata a metà la carta Scacchissimi della home dice che c’è da riprenderla', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.click('#llm-challenge-btn');
  await gioco.click('#llm-menu [data-model="AI"]');
  await gioco.locator('.family-picker__options button').first().click();
  await gioco.locator('.family-picker__confirm').click();
  await piazzaUnPezzo(gioco);
  await expect.poll(async () => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await gioco.waitForTimeout(1000);

  const casa = await home(app, { scheda: true });
  await casa.reload();
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toBeVisible();
  await expect(carta).toContainText(/partita/i);
});

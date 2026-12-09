// #1378 giro 1, rilievo 1 — il video del tutorial del gioco si porta avanti e indietro come ogni video.

import { test, expect } from '../../fixtures/electron.mjs';

const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';

test('r1 nel tutorial di Scacchissimi salto al minuto 1 e il video riparte da lì', async ({ openTab }) => {
  test.setTimeout(60_000);
  const gioco = await openTab(URL_GIOCO);
  await expect(gioco.locator('#main-menu')).toBeVisible();
  await gioco.locator('#home-settings .home-settings__tutorial').click();
  await expect(gioco.locator('#tutorial-modal')).toBeVisible();
  const esito = await gioco.evaluate(async () => {
    const v = document.getElementById('tutorial-video');
    v.preload = 'auto';
    v.load();
    await new Promise((ok) => { v.oncanplaythrough = ok; setTimeout(ok, 15000); });
    v.currentTime = 60;
    await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 8000); });
    return { durata: v.duration, posizione: v.currentTime };
  });
  expect(esito.durata).toBeGreaterThan(60);
  expect(esito.posizione).toBeGreaterThanOrEqual(59);
});

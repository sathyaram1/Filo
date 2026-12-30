// #1664.2, giro 2 — un riquadro «Invia feedback» già chiuso non tocca i disegni di quello aperto in un'altra scheda.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

for (const strada of ['la scheda si chiude', 'passa il minuto a vuoto']) {
  test(`r1 il disegno sulla barra resta quando lo strato di un riquadro già chiuso se ne va: ${strada}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(150_000);
    const prima = await testServer.openReady(openTab, '<!doctype html><title>Uno</title><p>Uno.</p>');
    const urlPrima = prima.url();
    await nelMondoDiFilo(app, prima, () => { globalThis.SN_FEEDBACK_UI.open(); });
    const stratoPrima = await paginaDelloStrato(app, prima);
    await expect(stratoPrima.locator('.sn-fb-modal')).toBeVisible();
    await stratoPrima.locator('.sn-fb-text').press('Escape');
    await expect(stratoPrima.locator('.sn-fb-modal')).toHaveCount(0);
    await expect(shell.locator('#feedback-draw')).toBeHidden();

    const seconda = await testServer.openReady(openTab, '<!doctype html><title>Due</title><p>Due.</p>');
    await nelMondoDiFilo(app, seconda, () => { globalThis.SN_FEEDBACK_UI.open(); });
    const strato = await paginaDelloStrato(app, seconda);
    await expect(shell.locator('#feedback-draw')).toBeVisible({ timeout: 4_000 });
    await shell.mouse.move(160, 15);
    await shell.mouse.down();
    await shell.mouse.move(280, 17, { steps: 6 });
    await shell.mouse.move(360, 15, { steps: 6 });
    await shell.mouse.up();
    await expect(strato.locator('.sn-fb-clear')).toHaveText(/Cancella/, { timeout: 4_000 });

    if (strada === 'la scheda si chiude') {
      await app.evaluate(({ BrowserWindow }, u) => {
        const tm = BrowserWindow.getAllWindows().map((w) => w._filoTabs).find((t) => t && t.tabs.some((x) => x.url === u));
        tm.closeTab(tm.tabs.find((x) => x.url === u).id);
      }, urlPrima);
      await shell.waitForTimeout(3_000);
    } else await shell.waitForTimeout(66_000);

    await expect(strato.locator('.sn-fb-modal')).toBeVisible();
    await expect(shell.locator('#feedback-draw')).toBeVisible();
    await expect(strato.locator('.sn-fb-clear')).toHaveText(/Cancella/);
  });
}

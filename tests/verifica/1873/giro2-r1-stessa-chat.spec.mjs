// Verifica #1873 giro 2, rilievo 1: il gomitolo lasciato in un'altra scheda che mostra la stessa conversazione non deve
// entrarci (porterebbe la chat dentro sé stessa), come quando lo si lascia sulla sua scheda. Modello finto, nessuna rete.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

test('r1 il gomitolo lasciato in un\'altra scheda con la stessa conversazione non entra', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await configureModel(app);
  await copione(app, [{ strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] }, { testo: 'Fatto.' }]);
  await page.locator('#input').fill('leggi le impostazioni');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 30_000 });
  const preso = await page.evaluate(async () => {
    const dt = new DataTransfer();
    const h = document.querySelector('.dash-activity[data-phase="done"] > .dash-activity-head');
    h.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 300));
    const out = { gettone: dt.getData('application/x-filo-riferimento'), testo: dt.getData('text/plain') };
    h.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return out;
  });
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
  // L'altra scheda mostra la stessa conversazione: la risposta di prima è lì.
  await expect(altra.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 10_000 });
  await altra.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, preso);
  await altra.waitForTimeout(1500);
  await expect(altra.locator('#inputForm').getByText(/· \d+ messaggi · 1 azione/)).toHaveCount(0);
});

// Verifica #1873 giro 2: esplorazione, la stessa conversazione aperta in due schede.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione } from '../../helpers/copione.mjs';

const PASSI = [
  { strumenti: [{ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' }] },
  { testo: 'Fatto.' },
];

test('esplora: due schede, la stessa conversazione', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await expect(page.locator('#input')).toBeVisible();
  await configureModel(app);
  await copione(app, PASSI);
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
  const idA = await page.evaluate(() => { try { return chatId; } catch (_) { return '?'; } });
  const altra = await openTab('filo://newtab/');
  await expect(altra.locator('#input')).toBeVisible();
  await altra.waitForTimeout(1500);
  const idB = await altra.evaluate(() => { try { return chatId; } catch (_) { return '?'; } });
  const bolleB = await altra.locator('.dash-bubble-user').allTextContents();
  console.log('ESPLORA2 ids', idA, idB, JSON.stringify(bolleB));
  await altra.evaluate(({ gettone, testo }) => {
    const dt = new DataTransfer();
    dt.setData('application/x-filo-riferimento', gettone);
    dt.setData('text/plain', testo);
    document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, preso);
  await altra.waitForTimeout(1500);
  console.log('ESPLORA2 carte in B', await altra.locator('#inputForm .dash-rif').allTextContents());
  await altra.screenshot({ path: 'tests/.shots/v1873-g2-stessa-chat.png' });
});

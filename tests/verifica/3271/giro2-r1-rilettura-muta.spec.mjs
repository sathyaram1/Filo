// #3271, verifica: una rilettura del computer che non arriva non si dice fatta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';

test('r1 il computer non risponde alla rilettura: l\'attività non dice «Letto lo stato di adesso»', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'b', name: 'computer', arguments: JSON.stringify({ azione: 'stato', cosa: 'batteria' }) }] },
    { text: 'Prima era all\'80%.' },
  ]);
  await app.evaluate(async () => {
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    await S.usaLettore(async () => ({ batteria: { livello: 80, inCarica: false, collegata: false }, rete: { online: true, tipo: 'cavo' }, bluetooth: null }));
    await S.leggiOra();
    S.usaLettore(() => new Promise(() => {}));
    S.invecchia(5 * 60 * 1000);
  });
  await page.locator('#input').fill('quanta batteria ho?');
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima era' })).toBeVisible({ timeout: 25_000 });
  const chiamate = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls));
  expect(chiamate).toContain('La lettura nuova non è arrivata');
  await page.locator('.dash-activity .dash-activity-head').click();
  await expect(page.locator('.dash-activity')).toHaveAttribute('data-phase', 'done');
  await expect(page.locator('.dash-activity')).not.toContainText(/letto lo stato di adesso/i);
});

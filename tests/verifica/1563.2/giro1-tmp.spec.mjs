import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, fillConfirmInput, scrollConfirmToEnd, confirmText } from '../../helpers/confirm.mjs';
import { QUADERNO, semina, riga, sezione } from './semina.mjs';

test('per sempre a parole', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await semina(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'd1', name: 'memoria', arguments: JSON.stringify({ azione: 'dimentica', testo: 'Pepe', per_sempre: true }) }] }, { text: 'Via.' },
  ]);
  await chiedi(casa, 'dimentica per sempre di Pepe');
  await casa.locator('.dash-action-btn', { hasText: 'cancellare per sempre' }).click({ timeout: 15_000 });
  console.log('T1', await confirmText(casa));
  await fillConfirmInput(casa, 'conferma'); await scrollConfirmToEnd(casa); await clickConfirm(casa, 'danger');
  await expect.poll(() => sezione(app), { timeout: 10_000 }).not.toContain('Pepe');
  console.log('T1 resta', await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.carica()).nascoste.length));
  await ripristina(app);
});

test('tasti in fretta e tastiera, finestra stretta, Esc, trascino', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await semina(app);
  const page = await openTab(QUADERNO);
  const via = riga(page, 'Pepe').locator('.qd-tasto.qd-via');
  await expect(via).toHaveCount(1);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.qd-riga')].find((r) => r.textContent.includes('Pepe')).querySelector('.qd-via'); b.click(); b.click(); });
  await expect(page.locator('#esito')).toBeVisible();
  await page.waitForTimeout(600);
  console.log('T2 doppio clic:', await page.locator('#esito').innerText());
  const drag = await page.evaluate(() => { const r = [...document.querySelectorAll('.qd-riga')].find((x) => x.textContent.includes('relatore')); const d = new DataTransfer(); r.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: d })); return d.getData('text/plain'); });
  console.log('T2 trascino:', drag);
  await riga(page, 'relatore').locator('.qd-testo').dblclick();
  await page.locator('.qd-campo').fill('altro'); await page.locator('.qd-campo').press('Escape');
  console.log('T2 esc:', await sezione(app));
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (w._filoTabs) w.setContentSize(700, 700); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/v-diario-stretta.png' });
});

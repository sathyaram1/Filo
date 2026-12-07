// Verifica #2796.3, giro 1: il caso della segnalazione e poi l'OK sul pulsante. Il diario resta giusto anche dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, clickConfirm, aspettaConfermaPronta, scrollConfirmToEnd, fillConfirmInput } from '../../helpers/confirm.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const proposta = (id) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: false }) });
const leggi = (id) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: 'aggiornamenti' }) });
const automatici = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings())?.aggiornamenti?.automatici);

test.afterEach(async ({ app }) => { await ripristina(app); });

test('lettura e proposta ripetute con gli stessi id, poi OK: il diario non dice «Non partita» e l\'impostazione si spegne', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, [{ text: FRASE, toolCalls: [leggi('l1'), proposta('c1')] }]);
  await chiedi(page, 'non aggiornarti da solo');
  await expect(page.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  expect((await chiamateAlModello(app)).length).toBe(2);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await aspettaConfermaPronta(page);
  await scrollConfirmToEnd(page);
  await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, 'danger');
  await expect.poll(() => automatici(app), { timeout: 10_000 }).toBe(false);
  await page.waitForTimeout(1000);
  await expect(page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
  await expect(page.locator('.dash-activity-seg-label').nth(1)).toContainText('Lette le impostazioni');
  await page.screenshot({ path: 'tests/.shots/v2796-3-ok.png' });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await expect(page.locator('#bubbles .dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#bubbles')).not.toContainText('Non partita');
});

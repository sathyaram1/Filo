// Verifica #1908 giro 1, r10: la riga tecnica sta dietro «mostra il comando». Con la spiegazione dell'agente pulito arrivata, per
// un comando non riconosciuto il comando grezzo è invece già aperto e il rimando non c'è.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

test('r10 spiegato il comando, la riga grezza sta dietro «mostra il comando»', async ({ app }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'default');
  await app.evaluate(() => {
    globalThis.SN_SPIEGA_COMANDO._perProve.usaModelloFinto(async () => JSON.stringify({ fa: 'Lancia un programma che non conosco', tocca: 'non si capisce' }));
  });
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { text: 'Provo.', toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'frobnicate-1908 --tutto' }) }] },
      { text: 'Aspetto il tuo OK.' },
    ]);
    await chiedi(page, 'lancia frobnicate');
    const b = page.locator('.dash-action-btn-primary').last();
    await expect(b).toBeVisible({ timeout: 20_000 });
    await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await confirmState(page)).fatti[0], { timeout: 15_000 }).toContain('Cosa fa: Lancia un programma');
    const st = await confirmState(page);
    await page.screenshot({ path: 'tests/.shots/v1908/comando-spiegato.png' });
    await clickConfirm(page, 'cancel');
    expect(st.mostraComando).toBe('mostra il comando');
  } finally {
    await ripristina(app);
  }
});

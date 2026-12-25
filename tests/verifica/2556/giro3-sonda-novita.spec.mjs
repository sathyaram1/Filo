import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('sonda: quanto ci mette il menu di Novità ad avere le voci', async ({ app, openTab }) => {
  await app.evaluate(({ app }) => {
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push({ version: app.getVersion(), date: '2026-11-16', features: [{ testo: 'Il menu si apre al primo clic.', segnalazione: [4242, 4343, 4444] }], fixes: [] });
    globalThis.SN_SEGNALAZIONI_MIE.svuota();
    globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'fb-4343', testo: 'Il menu non si apre', creataIl: '2026-11-01T10:00:00Z', stato: 'inviata', num: '4343' });
  });
  const page = await openTab('filo://novita/novita.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8_000 });
  const r = page.locator('.nv-riga', { hasText: 'Il menu si apre al primo clic.' });
  await expect(r.locator('.nv-segn')).toHaveText(['#4343'], { timeout: 8_000 });
  for (let i = 0; i < 4; i++) {
    await r.click({ button: 'right' });
    const t = Date.now();
    const subito = await menuDi(page).voce('Apri la tua segnalazione').count();
    const tSubito = Date.now() - t;
    await expect.poll(() => menuDi(page).voce('Apri la tua segnalazione').count(), { intervals: [5], timeout: 5000 }).toBeGreaterThan(0);
    console.log(`SONDA ${i} subito=${subito} (${tSubito}ms) pronto=${Date.now() - t}ms nomi=${JSON.stringify(await menuDi(page).nomi())}`);
    await page.keyboard.press('Escape');
    await expect.poll(() => menuDi(page).voce('Apri la tua segnalazione').count()).toBe(0);
  }
});

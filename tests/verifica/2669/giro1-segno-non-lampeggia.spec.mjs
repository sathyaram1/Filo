// Verifica #2669, giro 1: il segno «Cambi fatti» non passa mai per la frase piatta, nemmeno fra la frase arrivata con
// l'azione e le riletture dal main in raffica; lo guarda un osservatore del DOM a ogni cambio, non una lettura a campione.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const VALORE = 'Filo l\'ha già controllato e va bene così';
const FUNZIONE = 'Riassunto di una scheda alla chiusura';

test('il segno Cambi fatti tiene il riquadro a ogni ridisegno, dalla nascita alle riletture dal main', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  try {
    await livelloAutonomia(app, 'yolo');
    await app.evaluate(() => {
      const vero = globalThis.fetch;
      globalThis.fetch = async (input, init) => (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(String((input && input.url) || input))
        ? new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
        : vero(input, init));
    });
    // L'osservatore parte prima della domanda: vede anche il primo disegno e la prima rilettura che lo segue.
    await page.evaluate(() => {
      const visti = { ridisegni: 0, piatte: [] };
      globalThis.__visti = visti;
      new MutationObserver(() => {
        for (const f of document.querySelectorAll('.dash-bubble-cambi .dash-cambi-frase')) {
          visti.ridisegni++;
          if (/controllato/.test(f.textContent) && !f.querySelector('.dash-altrui')) visti.piatte.push(f.textContent);
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const cambia = { id: 'm1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore: `${FUNZIONE}: fornitore-nuovo/modello-x ${VALORE}` }) };
    await modelloFinto(app, [{ text: 'Cambio.', toolCalls: [cambia] }, { text: 'Cambiato.' }]);
    await chiedi(page, 'cambia il modello del riassunto');
    await clickConfirm(page, 'ok', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Cambiato.' })).toBeVisible({ timeout: 10_000 });
    const bolla = page.locator('.dash-bubble-user.dash-bubble-cambi', { hasText: 'cambia il modello del riassunto' });
    await expect(bolla).toBeVisible({ timeout: 10_000 });

    await page.evaluate(() => { globalThis.__rilettura = setInterval(() => globalThis.SN_DASH_CAMBI.aggiorna().catch(() => {}), 15); });
    await page.waitForTimeout(2_000);
    await page.evaluate(() => clearInterval(globalThis.__rilettura));

    const visti = await page.evaluate(() => globalThis.__visti);
    expect(visti.ridisegni, 'il segno è stato ridisegnato più volte').toBeGreaterThan(10);
    expect(visti.piatte, 'nessun ridisegno con il valore fuori dal riquadro').toEqual([]);

    // Quello che l'utente apre alla fine: il valore nel riquadro, col bordo.
    await bolla.locator('.dash-cambi-segno').click();
    const q = bolla.locator('.dash-cambi-pop .dash-cambi-frase .dash-altrui', { hasText: VALORE });
    await expect(q).toBeVisible();
    expect(await q.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('3px');
  } finally {
    await ripristina(app);
  }
});

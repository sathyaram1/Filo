// Scrive una frase in chat nell'app vera col modello finto e torna se si apre il riquadro della segnalazione.
import { expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

export const QR_A_PAROLE = 'Il QR code della pagina lo trovi nella barra laterale: clicca l\'icona "QR code" '
  + 'e compare il codice da inquadrare col telefono per aprire la stessa pagina.';

export async function propone(app, frasi, segno = '') {
  const page = await home(app);
  const esiti = {};
  for (const frase of frasi) {
    // Una funzione si propone una volta per versione (#2371): qui ogni frase è la prima.
    await app.evaluate(() => globalThis.chrome.storage.local.set({ filo_auto_feedback_inviati: null }));
    await page.reload();
    await expect(page.locator('#input')).toBeVisible();
    await modelloFinto(app, [{ text: `${QR_A_PAROLE}${segno}` }]);
    await chiedi(page, frase);
    await expect(page.getByText(QR_A_PAROLE.slice(0, 25)).last()).toBeVisible({ timeout: 15_000 });
    const riquadro = page.locator(CONFIRM_HOST);
    esiti[frase] = await riquadro.waitFor({ state: 'visible', timeout: 2_000 }).then(() => true, () => false);
    if (esiti[frase]) { await aspettaConfermaPronta(page); await clickConfirm(page, 'cancel'); await expect(riquadro).toHaveCount(0); }
    await ripristina(app);
  }
  return esiti;
}

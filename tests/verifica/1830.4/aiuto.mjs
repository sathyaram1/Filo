// Scrive una frase in chat nell'app vera col modello finto e torna il titolo della proposta di segnalazione, o null se il
// riquadro non si apre.
import { expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

export const RIMEDI = 'Prova a ricaricare la pagina e controlla la connessione. Se non basta vai in Impostazioni di Windows, premi '
  + 'Risoluzione dei problemi e poi riprova.';

export async function proposte(app, coppie) {
  const page = await home(app);
  const esiti = {};
  for (const [domanda, risposta] of coppie) {
    // Una funzione si propone una volta per versione (#2371): qui ogni frase è la prima.
    await app.evaluate(() => globalThis.chrome.storage.local.set({ filo_auto_feedback_inviati: null }));
    await page.reload();
    await expect(page.locator('#input')).toBeVisible();
    await modelloFinto(app, [{ text: risposta }]);
    await chiedi(page, domanda);
    await expect(page.getByText(risposta.slice(0, 25)).last()).toBeVisible({ timeout: 15_000 });
    const riquadro = page.locator(CONFIRM_HOST);
    const aperto = await riquadro.waitFor({ state: 'visible', timeout: 2_000 }).then(() => true, () => false);
    esiti[domanda] = aperto ? (await confirmState(page)).citazioni[0] || 'aperto' : null;
    if (aperto) { await aspettaConfermaPronta(page); await clickConfirm(page, 'cancel'); await expect(riquadro).toHaveCount(0); }
    await ripristina(app);
  }
  return esiti;
}

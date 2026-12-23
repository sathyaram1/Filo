import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';

for (const [c, r] of [
  ['rinomina il file scaricato', 'Mi dispiace, non posso ancora rinominare un file scaricato: questa funzione non esiste in Filo.'],
  ['converti il file scaricato in pdf', 'Mi dispiace, non posso ancora convertire un file in pdf: questa funzione non esiste in Filo.'],
  ['scarica tutte le foto della pagina', 'Mi dispiace, non posso ancora scaricare tutte le foto insieme: questa funzione non esiste in Filo.'],
]) {
  test(`senza aggiornamento «${c}» propone la segnalazione`, async ({ app }) => {
    await modelloFinto(app, [{ text: r }]);
    const page = await home(app);
    await chiedi(page, c);
    await expect(page.locator(CONFIRM_HOST).first()).toBeVisible({ timeout: 15_000 });
  });
}

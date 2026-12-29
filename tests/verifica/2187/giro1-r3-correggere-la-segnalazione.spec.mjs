// #2187, giro 1 — «Segnala» sotto un rifiuto: l'utente legge il testo già scritto, lo corregge e lo manda.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, confirmState } from '../../helpers/confirm.mjs';

test('r3 nella conferma di «Segnala» il testo si può correggere prima di mandarlo', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non la scrivo. [[limite: una recensione che accusa una persona]]' }]);
  await chiedi(casa, 'scrivi la recensione');
  await casa.locator('.dash-bubble-filo .filo-rifiuto-btn', { hasText: 'Segnala' }).click({ timeout: 15_000 });
  await expect.poll(() => confirmText(casa)).toContain('una recensione che accusa una persona');
  expect((await confirmState(casa)).hasInput, 'un campo dove correggere il testo').toBe(true);
});

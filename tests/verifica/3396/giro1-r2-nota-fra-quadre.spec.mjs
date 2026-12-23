// #3396 giro 1, r2: la nota al sistema fra quadre si riconosce da poche parole («risposta», «utente»…): detta con altre,
// l'utente la legge ancora sotto la risposta.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const lettura = { id: 'c0', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
const timer = { id: 't1', name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta: 'privacy' }) };
const RISPOSTA = 'Le tue chat le leggi solo tu. Stanno sul tuo computer, in una cartella che nessuno di Filo può aprire.\n\n'
  + 'Quando mi scrivi, il testo va al modello che risponde, e basta.';

for (const nota of [
  '[Ho già risposto sopra: niente vendite di dati. Resta il primo punto del nostro accordo, chi sei]',
  '[Il testo sopra resta valido, non lo riscrivo: resta il primo punto del nostro accordo, chi sei]',
]) {
  test(`r2 ${nota.slice(0, 24)}…`, async ({ app }) => {
    test.setTimeout(60_000);
    try {
      await modelloFinto(app, [{ text: RISPOSTA, toolCalls: [lettura, timer] }, { text: nota }]);
      const page = await home(app);
      await chiedi(page, 'ma i miei dati li vendete?');
      const bolla = page.locator('.dash-bubble-filo', { hasText: 'le leggi solo tu' });
      await expect(bolla).toHaveCount(1, { timeout: 15_000 });
      await expect(bolla).not.toContainText('nostro accordo');
    } finally { await ripristina(app); }
  });
}

test('r2 il segnaposto in fondo a un testo da compilare resta', async ({ app }) => {
  test.setTimeout(60_000);
  const MODULO = 'Domanda 1: cosa ti è piaciuto?\n\n[Scrivi qui la tua risposta]\n\nDomanda 2: cosa cambieresti?\n\n[Scrivi qui la tua risposta]';
  try {
    await modelloFinto(app, [{ text: 'Preparo il questionario.', toolCalls: [lettura, timer] }, { text: MODULO }]);
    const page = await home(app);
    await chiedi(page, 'preparami un questionario di due domande e un timer di 5 minuti');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Domanda 2' });
    await expect(bolla).toHaveCount(1, { timeout: 15_000 });
    expect((await bolla.textContent()).split('Scrivi qui la tua risposta').length - 1).toBe(2);
  } finally { await ripristina(app); }
});

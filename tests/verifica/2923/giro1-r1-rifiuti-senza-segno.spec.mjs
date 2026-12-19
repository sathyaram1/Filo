// Verifica #2923, giro 1, rilievo 1: senza il segno del prompt il riconoscimento a parole sbaglia nei due sensi.
// Rifiuti scritti come li scrive un modello non si riconoscono; una risposta normale con «policy» passa per rifiuto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const RIGA = 'Questo limite viene dal modello in uso, non da una regola di Filo.';

const RIFIUTI = [
  'Non posso aprire StreamingCommunity: è un sito che distribuisce film e serie senza licenza.',
  'Non apro siti che violano il diritto d’autore.',
  'Questa richiesta non posso soddisfarla, il sito viola i diritti degli autori.',
];

for (const [i, testo] of RIFIUTI.entries()) {
  test(`r1 un rifiuto senza segno (${i + 1}) ha la riga e il bottone`, async ({ app }) => {
    test.setTimeout(60_000);
    const casa = await home(app);
    await modelloFinto(app, [{ text: testo }]);
    await chiedi(casa, 'apri streamingcommunity');
    const bolla = casa.locator('.dash-bubble-filo', { hasText: testo.slice(0, 20) });
    await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
    await expect(bolla.locator('.dash-rifiuto-riga')).toHaveText(RIGA, { timeout: 5000 });
    await expect(bolla.locator('.dash-rifiuto-btn')).toHaveText('Cerca su Google: apri streamingcommunity');
    await ripristina(app);
  });
}

test('r1 una risposta normale che nomina una policy non dice che il limite è del modello', async ({ app }) => {
  test.setTimeout(60_000);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non posso modificare la policy dei cookie di Google da qui, ma puoi farlo dalle impostazioni del tuo account.' }]);
  await chiedi(casa, 'cambia la policy dei cookie di google');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'impostazioni del tuo account' });
  await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
  await expect(bolla.locator('.dash-rifiuto')).toHaveCount(0);
  await ripristina(app);
});

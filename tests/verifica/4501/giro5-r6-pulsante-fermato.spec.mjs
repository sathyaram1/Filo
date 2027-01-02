// La riga di un clic fermato dice quale pulsante, anche se Filo non sa cosa fa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara, usa } from './giro4-prepara.mjs';

test('r6 la riga di un clic fermato nomina il pulsante', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const url = testServer.html('<title>Gruppo</title><h1>Gruppo</h1><button>Zarpo blu</button>');
  await prepara(app, {
    giri: [
      { toolCalls: [usa('n', 'NAVIGA', { url, background: true }), usa('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [usa('c', 'CLICCA', { url, elemento: 1 })] },
      { text: 'Ho finito.' },
    ],
    ignota: 'due',
    verdetti: [{ se: '', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, `guarda ${url}`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  const riga = page.locator('.dash-ricordi .dash-imparato', { hasText: /liccato/ });
  await expect(riga).toHaveCount(1);
  await expect(riga, 'la riga non dice quale pulsante').toContainText('Zarpo blu');
});

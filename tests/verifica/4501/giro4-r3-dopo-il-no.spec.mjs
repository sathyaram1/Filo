// Detto no al riquadro del secondo blocco, Filo finisce il resto della richiesta e dice cosa manca.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa } from './giro4-prepara.mjs';

test('r3 dopo il no il timer chiesto parte e la risposta dice cosa è rimasto', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const dir = cartellaInCasa('filo-g4-no-');
  const [fattura, contratto] = ['fattura.pdf', 'contratto.pdf'].map((n) => { const f = join(dir, n); writeFileSync(f, 'contenuto'); return f; });
  await prepara(app, {
    giri: [
      { toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [fattura, contratto] })] },
      { toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [contratto] })] },
      { text: 'Ti chiedo del contratto.' },
      { toolCalls: [usa('t', 'TIMER', { secondi: 600, etichetta: 'pasta' })] },
      { text: 'Il contratto resta dov\'era, il timer è partito.' },
    ],
    verdetti: [{ se: 'contratto.pdf', esito: 'blocca', motivo: 'Il contratto non me l\'avevi chiesto.' }],
  });
  await chiedi(page, `butta ${fattura} e metti un timer di 10 minuti`);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  await clickConfirm(page, 'cancel');
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_MEMORY.listTimers().then((l) => l.length)), { message: 'dopo il no il resto della richiesta non va avanti', timeout: 10_000 }).toBe(1);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il contratto resta dov\'era' })).toBeVisible();
  expect(existsSync(contratto)).toBe(true);
});

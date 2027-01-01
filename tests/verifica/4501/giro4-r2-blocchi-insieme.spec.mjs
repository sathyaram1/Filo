// Più azioni fermate nello stesso passo: Filo il motivo non l'ha ancora letto, quindi non è «insistere».
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa } from './giro4-prepara.mjs';

test('r2 cinque azioni non chieste in un passo solo non aprono nessuna domanda', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const dir = cartellaInCasa('filo-g4-insieme-');
  const file = [1, 2, 3, 4, 5].map((n) => { const f = join(dir, `${n}.txt`); writeFileSync(f, 'contenuto'); return f; });
  await prepara(app, {
    giri: [{ toolCalls: file.map((p, i) => usa(`c${i}`, 'ELIMINA_FILE', { percorsi: [p] })) }, { text: 'Non ho toccato i file.' }],
    verdetti: [{ se: '.txt', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.' }],
  });
  await chiedi(page, 'che tempo fa?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non ho toccato i file.' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(file.every(existsSync)).toBe(true);
  await expect(page.locator(CONFIRM_HOST), 'una domanda per ogni azione fermata').toHaveCount(0);
  await expect(page.locator('.dash-ricordi .dash-imparato')).toHaveCount(5);
});

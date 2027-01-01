// La nota della prima volta del terminale non promette una domanda che a Normale non arriva.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa } from './giro2-prepara.mjs';

test('r4 la nota del terminale non promette una domanda che non c\'è', async ({ app }) => {
  const page = await home(app);
  const nuova = join(cartellaInCasa('filo-nota-'), 'bolle');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: `mkdir "${nuova}"` })] }, { text: 'Ho finito.' }] });
  await chiedi(page, 'crea la cartella bolle');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho finito.' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => existsSync(nuova)).toBe(true);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  const nota = page.locator('.dash-cmd-primavolta');
  await expect(nota).toBeVisible();
  await expect(nota, 'il comando ha cambiato qualcosa senza chiedere, la nota dice il contrario').not.toContainText('quello che cambia qualcosa te lo chiedo prima');
});

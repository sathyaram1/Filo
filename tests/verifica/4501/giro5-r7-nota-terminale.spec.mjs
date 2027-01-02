// A Normale la nota del terminale non promette una domanda che non arriva.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa } from './giro4-prepara.mjs';

test('r7 la nota del terminale non dice «te lo chiedo prima» se il comando è partito da solo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const bolle = join(cartellaInCasa('filo-g5-nota-'), 'bolle');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: `mkdir "${bolle}"` })] }, { text: 'Cartella creata.' }] });
  await chiedi(page, 'crea la cartella bolle');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Cartella creata.' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => existsSync(bolle), { message: 'il comando parte da solo, col sì del guardiano' }).toBe(true);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(page.locator('.dash-cmd-primavolta')).toBeVisible();
  await expect(page.locator('.dash-cmd-primavolta')).not.toContainText('quello che cambia qualcosa te lo chiedo prima');
});

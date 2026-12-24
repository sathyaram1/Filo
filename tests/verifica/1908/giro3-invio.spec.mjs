// Verifica #1908 giro 3: nel riquadro forte Invio vale il bottone, solo con le parole giuste battute sulla tastiera vera.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, aspettaConfermaPronta } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

test('Invio con le parole sbagliate non fa niente, con quelle giuste cancella', async ({ app }) => {
  test.setTimeout(90_000);
  const file = join(cartellaInCasa('filo-ver1908-invio-'), 'Deck - Imoti.txt');
  writeFileSync(file, 'x');
  await livelloAutonomia(app, 'default');
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'e1', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi: [file], per_sempre: true }) }] },
      { text: 'Fatto.' },
    ]);
    await chiedi(page, 'cancella per sempre il mazzo');
    const bottone = page.locator('.dash-action-btn-primary').last();
    await expect(bottone).toBeVisible({ timeout: 20_000 });
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible();
    await aspettaConfermaPronta(page);
    await page.keyboard.type('conferma');
    await page.keyboard.press('Enter');
    expect((await confirmState(page))?.okDisabled, 'il riquadro è ancora lì, col bottone spento').toBe(true);
    expect(existsSync(file)).toBe(true);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('elimina imoti');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
  } finally {
    await ripristina(app);
  }
});

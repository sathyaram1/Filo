import { test, expect } from '@playwright/test';
import { conGestione, CONTA } from './_gestione.mjs';

test('r1 — cambiata a parole, l’app porta il nome di ciò che conta adesso', async () => {
  test.setTimeout(120_000);
  await conGestione([
    { nome: 'Arrivi per giorno', capito: 'Feedback arrivati, per giorno.', codice: CONTA },
    { nome: 'Arrivi per settimana', capito: 'Feedback arrivati, per settimana.', codice: CONTA },
  ], async ({ page, chiedi, cella }) => {
    const id = await chiedi('quanti feedback arrivano al giorno', 'Arrivi per giorno');
    await page.getByPlaceholder('Cambia…').fill('fammelo per settimana');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel-app')).toContainText('Feedback arrivati, per settimana.', { timeout: 20_000 });
    await expect(page.locator('#panel-app .ga-titolo')).toHaveText('Arrivi per settimana');
    await expect(cella(id)).toContainText('Arrivi per settimana');
  });
});

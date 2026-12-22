// #2372.2, giro 1 — una frase che comincia con «cerca nel filo» e chiede altro con un verbo fuori dall'elenco, o senza
// verbo, finisce ancora tutta nella ricerca («Niente nel filo per …») e va riscritta. Dal punto di vista di chi scrive:
// la frase resta in chat e Filo risponde.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const FRASI = [
  'cerca nel filo le orche con un riassunto',
  'cerca nel filo le spese e dividile per mese',
  'cerca nel filo le orche e descrivile',
  'cerca nel filo le orche e vedi se c’è una data',
  'cerca nel filo le orche e continua la conversazione',
  'cerca nel filo le orche e scopri quando ne parlavo',
  'cerca nel filo la mail di Marco e verifica se ha risposto',
  'cerca nel filo la ricetta e salva in un file',
];

for (const frase of FRASI) {
  test(`r1 «${frase}» riceve la risposta di Filo`, async ({ app }) => {
    await homeIntera(app);
    const page = await home(app);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [{ text: 'Ecco quello che ho trovato.' }]);
    await page.locator('#input').fill(frase);
    await page.keyboard.press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco quello che ho trovato.' })).toBeVisible({ timeout: 6_000 });
    await expect(page.locator('.dash-bubble-user', { hasText: frase })).toBeVisible();
  });
}

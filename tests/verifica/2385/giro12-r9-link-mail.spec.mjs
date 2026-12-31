// Verifica #2385 giro 12, rilievo 9: un indirizzo email cliccato in una pagina fa quello che fa cliccato in una risposta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { pagina, giri, aperte, visibile, clic } from '../../helpers/pagineBolle.mjs';

test('r9 un link mailto in una pagina apre il programma di posta, come in chat', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const fuori = () => app.evaluate(() => globalThis.__fuori2385);
  try {
    await app.evaluate(({ shell }) => { globalThis.__fuori2385 = []; shell.openExternal = async (u) => { globalThis.__fuori2385.push(u); }; });
    await modelloFinto(app, [{ text: 'Scrivi a [Mario](mailto:mario@esempio.it).' }]);
    await chiedi(page, 'il contatto');
    await page.locator('.dash-bubble-filo a', { hasText: 'Mario' }).click();
    await expect.poll(fuori, { message: 'in chat il link si apre' }).toEqual(['mailto:mario@esempio.it']);
    await expect(page.locator('#sendBtn')).toBeEnabled();
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body><a id="m" href="mailto:mario@esempio.it">Mario</a></body>')));
    await chiedi(page, 'una rubrica');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await clic(app, id, '#m');
    await expect.poll(async () => (await fuori()).length, { timeout: 5000, message: 'nella pagina il clic non fa niente e non dice niente' }).toBe(2);
  } finally {
    await app.evaluate(() => { delete globalThis.__fuori2385; });
    await ripristina(app);
  }
});

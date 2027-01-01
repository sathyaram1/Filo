// #4500, giro 1, rilievo 1 — nelle Opzioni la voce «Guardiano» non si spiega: né al passaggio, né col tasto destro.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function voce(app, openTab) {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, modelRegistry: globalThis.SN_TEST_MODELS.registry, models: globalThis.SN_TEST_MODELS.models,
  }));
  const page = await openTab('filo://options/options.html');
  const nome = page.locator('#modelsGrid label', { hasText: 'Guardiano' });
  await expect(nome).toBeVisible({ timeout: 15_000 });
  return { page, nome };
}

test('r1 — passando sulla voce «Guardiano» si legge cosa controlla e cosa non vede', async ({ app, openTab }) => {
  const { page, nome } = await voce(app, openTab);
  await nome.hover();
  // Il testo può stare in un riquadro comparso o nell'etichetta al passaggio di Filo.
  await expect.poll(() => page.evaluate(() => {
    const titoli = [...document.querySelectorAll('[title]')].map((e) => e.title).join('\n');
    return /non le pagine/.test(`${document.body.innerText}\n${titoli}`);
  }), { timeout: 5_000 }).toBe(true);
});

test('r1 — il tasto destro sulla voce «Guardiano» apre un riquadro che la riguarda', async ({ app, openTab }) => {
  const { page, nome } = await voce(app, openTab);
  await nome.click({ button: 'right' });
  await expect.poll(async () => {
    const scritte = await menuDi(page).scritte().catch(() => []);
    return `${[].concat(scritte).join('\n')}\n${await page.locator('body').innerText()}`;
  }, { timeout: 5_000 }).toMatch(/Haiku 5\.5|Torna al predefinito/);
});

// #3727 giro 1, r5 — le Novità dicono che una risposta a metà «resta dov'era» anche se si chiude il riquadro.
import { test, expect } from '../../fixtures/electron.mjs';
import { apreEScrive, quanti, riquadro, T, valore } from './_riquadro.mjs';

test.describe.configure({ mode: 'parallel' });
for (const campo of ['editor', 'textarea']) {
  test(`r5 ${campo}: chiuso il riquadro e riaperto senza ricaricare, il commento a metà c'è`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => {});`));
    await page.locator('#fuori').click();
    await page.waitForTimeout(2500);
    expect(await quanti(app)).toBe(1);
    await page.locator('#apri').click();
    await expect.poll(() => valore(page), { timeout: 9000 }).toBe(T);
  });
}

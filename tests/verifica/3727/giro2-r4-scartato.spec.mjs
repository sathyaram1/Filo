// #3727, giro 2 — un commento buttato col pulsante che lo dice («Elimina bozza») non si riscrive da sé alla riapertura.
import { test, expect } from '../../fixtures/electron.mjs';
import { apreEScrive, riquadro, valore } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });

for (const campo of ['editor', 'textarea']) {
  test(`r4 ${campo}: eliminata la bozza e riaperto il riquadro, la casella è vuota`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button><button id="x">Elimina bozza</button>', `su('x', chiudi);`));
    await page.locator('#x').click();
    await page.waitForTimeout(2500);
    await page.locator('#apri').click();
    await page.waitForTimeout(4500);
    expect(await valore(page)).toBe('');
  });
}

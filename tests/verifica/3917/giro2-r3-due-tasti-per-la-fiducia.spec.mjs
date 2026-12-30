// #3917 giro 2, r3: su un lavoro server che chiede la fiducia «💻 Lavoro server» e «🤝 Segna fidato» fanno la stessa cosa.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri, chiede } from './_gestione.mjs';

test('r3 su un lavoro server che chiede la fiducia c’è un tasto solo che la dà, anche nel tasto destro', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await apri(page, [chiede('srv', { statusReason: 'fidato', localOnly: { by: 'x', at: 1 } })]);
  await page.evaluate(() => window.__mgTest.openDetail('srv'));
  await expect(page.locator('#mgActionsRow')).toContainText('Lavoro server');
  await expect.soft(page.locator('#mgFiduciaBtn')).toBeHidden();
  await page.locator('.mg-item[data-id="srv"]').click({ button: 'right' });
  const voci = (await menuDi(page).vociScritte()).join('\n');
  expect(voci).toContain('Lavoro server');
  expect(voci).not.toContain('Segna fidato');
});

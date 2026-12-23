// #2134.1: con una password corta e comune la chat cerca e legge «sun shine»; «sunshine» attaccata resta ferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { giroDiRicerca } from './aiuto-chat.mjs';

test('con la password «sunshine» la chat cerca «walking on sun shine» e il modello legge la pagina intera', async ({ app }) => {
  test.setTimeout(60_000);
  const { ricerche, visti } = await giroDiRicerca(app, {
    proxy: 'http://mario:sunshine@gate.example.net:7000', cerca: 'walking on sun shine', pagina: 'Il testo dice sun shine, admin 123 volte.',
  });
  expect(ricerche).toEqual(['walking on sun shine']);
  expect(visti).toContain('Il testo dice sun shine, admin 123 volte.');
  expect(visti).not.toContain('segreto custodito');
});

test('la password «sunshine» attaccata non esce in una ricerca e non arriva al modello', async ({ app }) => {
  test.setTimeout(60_000);
  const { ricerche, visti, page } = await giroDiRicerca(app, {
    proxy: 'http://mario:sunshine@gate.example.net:7000', cerca: 'walking on sunshine', pagina: 'mai letta',
  });
  expect(ricerche).toEqual([]);
  // La sola richiesta del modello stesso la porta: gli torna oscurata.
  expect(visti).not.toContain('sunshine');
  await page.locator('.dash-activity-head').last().click();
  await expect(page.locator('.dash-activity-row', { hasText: 'Non ho fatto la ricerca' })).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/2134.1-fermata.png' });
});

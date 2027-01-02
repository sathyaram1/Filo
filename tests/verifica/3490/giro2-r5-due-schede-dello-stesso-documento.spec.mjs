import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { apri, davanti, lettoreDi, vaiPagina } from './aiuti.mjs';

test('r5 — col documento aperto in due schede, il numero di pagina nella chat muove quella che si ha davanti', async ({ app }) => {
  await home(app);
  const pagine = Array.from({ length: 6 }, (_, i) => ({ testi: [[60, 700, 14, i ? `Pagina ${i + 1}` : 'Vai al capitolo cinque']], link: i ? [] : [[55, 692, 220, 716, 5]] }));
  const prima = await apri(app, pagine);
  await prima.waitForTimeout(800);
  const uno = await davanti(app);
  await prima.locator('.page[data-page-number="1"] .linkAnnotation a').click({ modifiers: ['Control'] });
  await expect.poll(async () => (await davanti(app)).quante).toBe(uno.quante + 1);
  await app.evaluate(({ BrowserWindow }, id) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.id !== id && /prova\.pdf/.test(t.url)).id);
  }, uno.id);
  const due = await davanti(app);
  expect(due.id).not.toBe(uno.id);
  const p = await lettoreDi(app, 'prova.pdf');
  await vaiPagina(p, 6);
  await modelloFinto(app, [{ text: `Ne parla qui ([p. 3](${p.url().split('#')[0]}#p=3)).` }]);
  await p.locator('#domanda').fill('dove ne parla?');
  await p.keyboard.press('Enter');
  const chat = await chatAccanto(app);
  await chat.getByRole('link', { name: 'p. 3' }).click({ timeout: 15_000 });
  await p.waitForTimeout(800);
  expect((await davanti(app)).id, 'resta davanti la scheda che si leggeva').toBe(due.id);
  await expect(p.locator('#numero')).toHaveText('3 di 6');
});

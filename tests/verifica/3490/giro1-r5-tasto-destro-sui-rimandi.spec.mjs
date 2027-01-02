import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apri, davanti, lettoreDi } from './aiuti.mjs';

const pagine = () => [
  { testi: [[60, 700, 14, 'Vai al capitolo tre'], [60, 660, 14, 'Il ponte sta nella fig. 3 del testo']], link: [[55, 692, 200, 716, 3]] },
  { testi: [[60, 700, 14, 'Seconda pagina']] },
  { testi: [[60, 700, 14, 'Capitolo tre'], [60, 660, 12, 'Fig. 3. Il ponte']] },
];

test('r5 — «Apri in nuova tab» su un collegamento interno apre il documento a quella pagina', async ({ app }) => {
  await home(app);
  const p = await apri(app, pagine());
  await p.waitForTimeout(1000);
  const { quante } = await davanti(app);
  await p.locator('.page[data-page-number="1"] .linkAnnotation a').click({ button: 'right' });
  await menuDi(p).scegli('Apri in nuova tab');
  await expect.poll(async () => (await davanti(app)).quante, { timeout: 5000 }).toBe(quante + 1);
  await expect((await lettoreDi(app, 'prova.pdf')).locator('#numero')).toHaveText('3 di 3');
});

test('r5 — il tasto destro su «fig. 3» ha le voci di un collegamento', async ({ app }) => {
  await home(app);
  const p = await apri(app, pagine());
  await p.waitForTimeout(1200);
  const b = await p.locator('.textLayer span', { hasText: 'Il ponte sta' }).boundingBox();
  await p.mouse.click(b.x + b.width * 0.66, b.y + b.height / 2, { button: 'right' });
  await expect.poll(() => menuDi(p).nomi(), { timeout: 5000 }).toEqual(expect.arrayContaining([expect.stringMatching(/apri|vai/i)]));
});

// #4308, giro 1 — l'elenco di «Riavvia adesso» invecchia: ciò che si apre dopo viene chiuso senza dirlo e non torna.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, pc, giro, carta, dopo, fermoDaDueOre } from './finto.mjs';

const tasto = (casa, name) => carta(casa).getByRole('button', { name });
async function conExcel(app) {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = [g.f('Excel', 11, 'Conti.xlsx - Excel')]; g.recenti = ['C:\\L\\Conti.xlsx', 'C:\\L\\Lettera.docx']; });
  await giro(app);
  await tasto(casa, 'Riavvia adesso').click();
  await expect(tasto(casa, 'Chiudi e riavvia')).toBeVisible();
  return casa;
}
const apreWord = (app) => app.evaluate(() => { const g = globalThis.__pc; g.finestre = [...g.finestre, g.f('Word', 12, 'Lettera.docx - Word')]; g.scarto += 2 * 3600e3; });
// O Word è nell'elenco prima del sì, o non viene chiuso; e se viene chiuso torna.
async function wordNonSiPerde(app, casa, bottone) {
  const nellElenco = await carta(casa).locator('.dash-carta-voce', { hasText: 'Word' }).count();
  await tasto(casa, bottone).click();
  await casa.waitForTimeout(2500);
  const chiuse = await pc(app, 'chiuse');
  if (!chiuse.some((t) => /Word/.test(t))) return;
  await expect.poll(() => pc(app, 'riavvii')).toBe(1);
  await dopo(app);
  expect({ nellElenco, riaperti: (await pc(app, 'riaperti')).map((r) => r[0]).sort() }).toEqual({ nellElenco: 1, riaperti: ['Excel', 'Word'] });
}

test('r2 un programma aperto dopo l’elenco non viene chiuso di nascosto', async ({ app }) => {
  const casa = await conExcel(app);
  await apreWord(app);
  for (let i = 0; i < 2; i++) await giro(app);
  await wordNonSiPerde(app, casa, 'Chiudi e riavvia');
});

test('r2 «Continua» dopo una sosta: un programma aperto intanto non viene chiuso di nascosto', async ({ app }) => {
  const casa = await conExcel(app);
  await app.evaluate(() => {
    const g = globalThis.__pc;
    g.suChiudi = () => {
      g.finestre = [{ ...g.finestre[0], chiede: true }];
      g.suChiudi = () => { g.finestre = []; };
      setTimeout(() => { g.finestre = [{ ...g.finestre[0], chiede: false }]; }, 600);
    };
  });
  await tasto(casa, 'Chiudi e riavvia').click();
  await expect(carta(casa)).toContainText('è rimasto aperto', { timeout: 15000 });
  await apreWord(app);
  await wordNonSiPerde(app, casa, 'Continua');
});

test('r2 un elenco lasciato lì non spegne il riavvio da solo', async ({ app }) => {
  await conExcel(app);
  await app.evaluate(() => { const g = globalThis.__pc; g.finestre = []; g.scarto += 24 * 3600e3; });
  expect(await fermoDaDueOre(app)).toMatchObject({ riavvii: 1 });
});

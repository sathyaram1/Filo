import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { windowsFinto, giorni, chiedi, bolla } from './windowsFinto.mjs';

async function lascia(app, riga) {
  const casa = await home(app);
  await chiedi(app, {});
  const p = bolla(casa, 'proposta');
  await p.locator('.filo-spiega').click();
  await casa.locator('.filo-spiega-riquadro').last().locator('.dash-salute-riga', { hasText: riga }).click({ button: 'right' });
  await menuDi(casa).scegli('Lascia questo');
  await expect.poll(() => p.textContent()).not.toContain(riga === 'KB5040001' ? 'aggiornamento di Windows' : 'il driver');
  await giorni(app, 32);
}

test('r1 «Lascia questo» su un aggiornamento di Windows non esclude quelli del mese dopo', async ({ app }) => {
  await windowsFinto(app);
  await lascia(app, 'KB5040001');
  await app.evaluate(() => { const g = globalThis.__w; g.aggiornamenti = [g.agg('5050099')]; });
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla());
  expect((await chiedi(app, {})).voci).toContain('Aggiornamento KB5050099');
});

test('r1 «Lascia questo» sul driver della scheda video non esclude quello della rete', async ({ app }) => {
  await windowsFinto(app);
  await lascia(app, 'Driver della scheda video');
  await app.evaluate(() => { const g = globalThis.__w; g.pezzi = [g.driver('d-rete', 'Net', 'Realtek')]; });
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla());
  expect((await chiedi(app, {})).voci).toContain('Driver della rete Realtek');
});

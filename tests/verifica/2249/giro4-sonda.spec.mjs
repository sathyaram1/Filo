// #2249, giro 4 (riallineamento): «anzi sì» col modello finto che risponde anche prima del sì, e il costo nel riquadro.
import { test, expect } from '../../fixtures/electron.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const imposta = (chiave, valore, id = 'g1') => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave, valore }) }] });
let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => {
  s.azzera({
    'config/credits': { limiteSettimanaleUsd: 11 },
    'config/models': {
      modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
      models: { filo_chat: 'alfa', explain: 'alfa' },
    },
  });
});

test('il sì e l\'annullo', async ({ app, openTab, shell }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#utenti`);
  await expect(g.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 15_000 });
  await shell.locator('.tab').first().click();
  await modelloFinto(app, [imposta('limiteSettimanaleUsd', 15), { text: 'Aspetto il tuo OK.' }, { text: 'Ho portato il limite settimanale a 15 $.' }]);
  await chiedi(page, 'anzi sì, mettilo a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(g.locator('#knob-limiteSettimanaleUsd')).toHaveValue('15', { timeout: 10_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho portato il limite' })).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [{ toolCalls: [{ id: 'u1', name: 'filo', arguments: '{"azione":"annulla"}' }] }, { text: 'Rimesso a 11 $.' }]);
  await chiedi(page, 'annulla');
  await page.locator('.dash-action-btn', { hasText: 'Rimettere com\'era' }).click({ timeout: 15_000 });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(g.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 10_000 });
});

test('il costo nel riquadro del modello predefinito', async ({ app }) => {
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [imposta('modello.filo_chat', 'beta'), { text: 'Fatto.' }]);
  await chiedi(page, 'metti beta come modello predefinito della chat');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('→ beta');
  const testo = await confirmText(page);
  console.log(`[riquadro] ${testo}`);
  expect(testo).toMatch(/\d[^\n]*\$/);
});

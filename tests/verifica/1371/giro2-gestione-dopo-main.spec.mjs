// #1371 giro 2, dopo il riallineamento: main ha riscritto i Modelli predefiniti di Gestione (rilettura quando la chat
// cambia un valore). La riga degli host deve reggere lì, e la rilettura deve reggere con la riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const MISURATO = 'deepseek/deepseek-v4-pro';
const DOCS = {
  'config/automation': { enabled: false, routinesEnabled: true },
  'config/models': {
    modelRegistry: { alfa: { provider: 'openrouter', model: MISURATO }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
    models: { filo_chat: 'alfa', explain: 'alfa' },
  },
};
let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

test('in Gestione la riga degli host dà le misure, resta dopo un cambio dalla chat, e «Salva» scrive l\'ordine scelto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await app.evaluate(async (_e, model) => {
    const semina = (servedBy, prima, totale) => Promise.all(Array.from({ length: 6 }, () => globalThis.SN_HISTORY.append({
      action: globalThis.SN_CONST.ACTIONS.EXPLAIN, provider: 'openrouter', model, servedBy, input: 'x', output: 'y',
      usage: { completionTokens: 200, reasoningTokens: 0 }, timing: { firstTextMs: prima, totalMs: totale },
    })));
    await semina('Alfa', 3000, 4000);
    await semina('Beta', 400, 2400);
  }, MISURATO);

  const g = await openTab(`${GESTIONE}#predefiniti`);
  const catena = (azione) => g.locator(`#modelsGrid > div:has(.mg-leggera-scelta[data-action="${azione}"]) .sn-chain-input`).first();
  await expect(catena('filo_chat')).toHaveValue('alfa', { timeout: 15_000 });
  const host = g.locator('#modelRegistryList .sn-model-row-host:visible');
  await expect(host).toHaveCount(0);
  await g.locator('#providerSort').selectOption('throughput');
  // Nell'elenco ci sono anche i modelli di serie: il misurato può averci più soprannomi.
  const misurati = host.filter({ hasText: 'dalle tue misure' });
  await expect(misurati.first()).toHaveText('Host: Beta 2,4 s, Alfa 4,0 s, dalle tue misure', { timeout: 10_000 });
  await expect(host.filter({ hasText: 'li ordina OpenRouter per velocità' }).first()).toBeVisible();

  await shell.locator('.tab').first().click();
  await modelloFinto(app, [
    { toolCalls: [{ id: 'g1', name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave: 'modello.filo_chat', valore: 'beta' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'metti beta alla chat');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('→ beta');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(catena('filo_chat')).toHaveValue('beta', { timeout: 10_000 });
  await expect(g.locator('#providerSort'), 'la scelta a metà resta').toHaveValue('throughput');
  await expect(misurati.first()).toHaveText('Host: Beta 2,4 s, Alfa 4,0 s, dalle tue misure');

  await shell.locator('.tab').nth(1).click();
  await misurati.first().scrollIntoViewIfNeeded();
  await g.screenshot({ path: 'tests/.shots/1371-g2-gestione.png' });
  await g.locator('#saveBtn').click();
  await expect.poll(() => s.patch.filter((p) => p.doc === 'config/models' && 'providerSort' in p.valori).at(-1)?.valori.providerSort, { timeout: 10_000 }).toBe('throughput');
});

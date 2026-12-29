// Verifica #3435 giro 1, rilievo 2: il manutentore ha riscritto la voce del registro che la chat usa. La riga del recap
// manda l'owner al tasto destro sulla funzione, «Torna a prima»: da lì il cambio si deve vedere e annullare.
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

const ORA = Date.parse('2026-12-21T09:05:00Z');

test('r2 la voce usata dalla chat riscritta dal manutentore si vede e si riporta a prima dal tasto destro sulla funzione', async ({ openTab }) => {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ ora }) => {
    const voce = (model) => ({ provider: 'openrouter', model, reasoning: 'high' });
    const config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { opus: voce('anthropic/claude-opus-5.6') }, models: { filo_chat: 'opus' }, profiloLeggero: {}, excludedProviders: [],
    };
    const righe = [{ id: 'r1', campo: 'modelRegistry.opus', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: voce('anthropic/claude-opus-5.5'), dopo: voce('anthropic/claude-opus-5.6'), motivo: 'È uscita la versione dopo.', misura: null }];
    window.__sent = [];
    const vero = window.chrome?.runtime?.sendMessage?.bind(window.chrome.runtime);
    window.chrome.runtime.sendMessage = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'defaults_get') return { ok: true, config: JSON.parse(JSON.stringify(config)) };
      if (msg.type === 'modelli_cambi_get') return { ok: true, righe };
      if (msg.type === 'modelli_cambi_annulla') return { ok: true, campo: msg.campo, prima: righe[0].dopo, dopo: righe[0].prima };
      return vero ? vero(msg) : { ok: true };
    };
  }, { ora: ORA });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator('.mg-leggera-scelta[data-action="filo_chat"]') });
  await cella.locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/3435-v-voce.png' });
  await expect(menu).toContainText('Il manutentore l’ha cambiata');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'modelli_cambi_annulla').map((m) => m.campo))).toEqual(['modelRegistry.opus']);
});

// Verifica #3180, giro 1, rilievo 2: una funzione che prima non aveva un modello scritto usava quello di partenza;
// il tasto destro e «Torna a prima» in Gestione non devono dire «nessun modello».

import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

const ORA = Date.parse('2026-12-14T09:05:00Z');

async function apri(openTab) {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ ora }) => {
    const config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { nuovo: { provider: 'openrouter', model: 'acme/nuovo', weights: 'open' } },
      models: { filo_chat: 'nuovo' },
      profiloLeggero: {},
      excludedProviders: [],
    };
    let righe = [
      { id: 'r1', campo: 'models.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: null, dopo: 'nuovo', motivo: 'Funzione senza modello scritto: scelto sui suoi casi.', misura: null },
    ];
    const vero = window.chrome && window.chrome.runtime && window.chrome.runtime.sendMessage
      ? window.chrome.runtime.sendMessage.bind(window.chrome.runtime) : null;
    const stub = async (msg) => {
      if (msg.type === 'defaults_get') return { ok: true, config };
      if (msg.type === 'modelli_cambi_get') return { ok: true, righe };
      if (msg.type === 'modelli_cambi_annulla') {
        const riga = { id: 'a1', campo: msg.campo, tipo: 'annullo', chi: 'owner', atMs: ora + 60000, prima: 'nuovo', dopo: null, motivo: 'Torna a prima, da Gestione.', misura: null };
        righe = [riga, ...righe];
        return { ok: true, campo: msg.campo, prima: 'nuovo', dopo: null };
      }
      return vero ? vero(msg) : { ok: true };
    };
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, { ora: ORA });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

test('r2 il cambio di una funzione senza modello scritto: il menu e «Torna a prima» non dicono «nessun modello»', async ({ openTab }) => {
  const page = await apri(openTab);
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator('.mg-leggera-scelta[data-action="filo_chat"]') });
  await cella.locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Il manutentore l’ha cambiata', { timeout: 3000 });
  await expect(menu).not.toContainText('nessun modello');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect(page.locator('#saveStatus')).toContainText('Riportata a');
  await expect(page.locator('#saveStatus')).not.toContainText('nessun modello');
});

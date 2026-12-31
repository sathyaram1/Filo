// Gestione → Modelli predefiniti (#3180): il tasto destro su una funzione dice chi ha cambiato il suo modello, quando e
// perché, e «Torna a prima» la riporta al valore di prima, nel profilo normale e in quello leggero. Il server è finto:
// le regole del registro e dell'annullo le prova functions/test/modelli-cambi-3180.test.js di filo-security.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

const ORA = Date.parse('2026-12-14T09:05:00Z');

async function apri(openTab, { registroRotto = false, senzaModelloPrima = false } = {}) {
  const page = await openTab(GESTIONE);
  await page.addInitScript(({ ora, rotto, senzaPrima }) => {
    const config = {
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { vecchio: { provider: 'openrouter', model: 'acme/vecchio' }, nuovo: { provider: 'openrouter', model: 'acme/nuovo', weights: 'open' } },
      models: { filo_chat: 'nuovo' },
      profiloLeggero: { filo_chat: 'acme/nuovo' },
      excludedProviders: [],
    };
    let righe = [
      { id: 'r2', campo: 'models.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: ora, prima: 'vecchio', dopo: 'nuovo', motivo: 'Sui 13 casi della corsia agisce di più: qualità 62% → 85%.', misura: null },
      { id: 'r1', campo: 'profiloLeggero.filo_chat', tipo: 'cambio', chi: 'manutentore', atMs: ora - 60000, prima: 'anthropic/claude-haiku-4.5', dopo: 'acme/nuovo', motivo: 'Costa un terzo.', misura: null },
    ];
    if (senzaPrima) righe[0].prima = null;
    window.__sent = [];
    // Il server finto: il test cambia qui la config «altrove», come farebbe il manutentore.
    window.__config = config;
    // Il resto (il menu a icone si apre nello strato del main) va al main vero.
    const vero = window.chrome && window.chrome.runtime && window.chrome.runtime.sendMessage
      ? window.chrome.runtime.sendMessage.bind(window.chrome.runtime) : null;
    const stub = async (msg) => {
      window.__sent.push(msg);
      if (msg.type === 'defaults_get') return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
      if (msg.type === 'defaults_update') {
        window.__config = Object.assign({}, window.__config, JSON.parse(JSON.stringify(msg.config)));
        return { ok: true, config: JSON.parse(JSON.stringify(window.__config)) };
      }
      if (msg.type === 'modelli_cambi_get') return rotto ? { ok: false, error: 'Il server non risponde' } : { ok: true, righe };
      if (msg.type === 'modelli_cambi_annulla') {
        const ultima = righe.find((r) => r.campo === msg.campo);
        const riga = { id: `a${righe.length}`, campo: msg.campo, tipo: 'annullo', chi: 'owner', atMs: ora + 60000, prima: ultima.dopo, dopo: ultima.prima, motivo: 'Torna a prima, da Gestione.', misura: null };
        righe = [riga, ...righe];
        return { ok: true, campo: msg.campo, prima: riga.prima, dopo: riga.dopo };
      }
      return vero ? vero(msg) : { ok: true };
    };
    if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
    else window.chrome = { runtime: { sendMessage: stub } };
  }, { ora: ORA, rotto: registroRotto, senzaPrima: senzaModelloPrima });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  return page;
}

const cellaChat = (page) => page.locator('#modelsGrid > div').filter({ has: page.locator('.mg-leggera-scelta[data-action="filo_chat"]') });
const scatto = async (page, nome) => {
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: `tests/.shots/modelli-cambi-${nome}.png` });
};

test('tasto destro sulla funzione: chi l’ha cambiata, quando e perché; «Torna a prima» la riporta, per tutti', async ({ openTab }) => {
  const page = await apri(openTab);
  const cella = cellaChat(page);
  await expect(cella.locator('.sn-chain-input').first()).toHaveValue('nuovo');
  const prima = Date.now();
  await cella.locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Il manutentore l’ha cambiata', { timeout: 3000 });
  console.log(`[modelli-cambi] menu aperto in ${Date.now() - prima} ms`);
  await expect(menu).toContainText('da «vecchio» a «nuovo». Perché: Sui 13 casi della corsia agisce di più');
  await scatto(page, 'menu-normale');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'modelli_cambi_annulla'))).toEqual([{ type: 'modelli_cambi_annulla', campo: 'models.filo_chat' }]);
  await expect(page.locator('#saveStatus')).toHaveText('Riportata a «vecchio» per tutti.');
  // La riga mostra il valore tornato.
  await expect(cella.locator('.sn-chain-input').first()).toHaveValue('vecchio');
  // Riaperto, il menu dice anche l'annullo, dal registro riletto.
  await cella.locator('label').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Tu l’hai riportata a prima');
  await expect(page.locator('.mg-ctxmenu')).toContainText('Il manutentore l’ha cambiata');
});

test('nel profilo leggero lo stesso: chi, perché, e «Torna a prima» rimette il modello di prima nella tendina', async ({ openTab }) => {
  const page = await apri(openTab);
  const riga = cellaChat(page).locator('.mg-leggera');
  await riga.locator('.mg-leggera-nome').click({ button: 'right' });
  const lista = page.locator('.mg-ctxmenu');
  await expect(lista).toContainText('Il manutentore l’ha cambiata');
  await expect(lista).toContainText('Perché: Costa un terzo.');
  await scatto(page, 'menu-leggero');
  await lista.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect(riga.locator('.mg-leggera-scelta')).toHaveValue('anthropic/claude-haiku-4.5');
  expect(await page.evaluate(() => window.__sent.filter((m) => m.type === 'modelli_cambi_annulla').map((m) => m.campo))).toEqual(['profiloLeggero.filo_chat']);
});

test('una funzione mai cambiata lo dice, e un registro illeggibile non è muto', async ({ openTab }) => {
  const page = await apri(openTab, { registroRotto: true });
  await cellaChat(page).locator('label').click({ button: 'right' });
  await expect(page.locator('.mg-ctxmenu')).toContainText('Non riesco a leggere chi l’ha cambiata (Il server non risponde). Riapri il menu per riprovare.');
  await expect(page.locator('.mg-ctxmenu .sn-select-option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const page2 = await apri(openTab);
  const cellaAltra = page2.locator('#modelsGrid > div').filter({ hasNot: page2.locator('.mg-leggera-scelta[data-action="filo_chat"]') }).first();
  await cellaAltra.locator('label').click({ button: 'right' });
  await expect(page2.locator('.mg-ctxmenu')).toContainText('Nessun cambio registrato per questa funzione.');
});

test('una funzione che non aveva un modello scritto: il menu e «Torna a prima» dicono «modello di partenza»', async ({ openTab }) => {
  const page = await apri(openTab, { senzaModelloPrima: true });
  await cellaChat(page).locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('da «modello di partenza» a «nuovo»');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect(page.locator('#saveStatus')).toHaveText('Riportata a «modello di partenza» per tutti.');
});

test('salvare una pagina aperta da prima non riporta indietro il modello cambiato altrove: si scrive solo ciò che si è toccato', async ({ openTab }) => {
  const page = await apri(openTab);
  // Il manutentore, a pagina aperta: una voce nuova del registro e la chat su quella.
  await page.evaluate(() => {
    window.__config.modelRegistry = Object.assign({}, window.__config.modelRegistry, { altro: { provider: 'openrouter', model: 'acme/altro', weights: 'open' } });
    window.__config.models = Object.assign({}, window.__config.models, { filo_chat: 'altro' });
  });
  // L'owner cambia un'altra cosa e salva.
  await page.evaluate(() => {
    const s = document.getElementById('providerSort');
    s.value = [...s.options].map((o) => o.value).find((v) => v && v !== s.value) || s.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(1);
  const inviata = await page.evaluate(() => window.__sent.find((m) => m.type === 'defaults_update').config);
  expect(inviata.models.filo_chat).toBe('altro');
  expect(inviata.modelRegistry.altro).toMatchObject({ model: 'acme/altro' });
  // E la pagina mostra il modello di adesso.
  await expect(cellaChat(page).locator('.sn-chain-input').first()).toHaveValue('altro');
});

test('la voce del registro che la funzione usa, riscritta dal manutentore: si vede e si riporta a prima dal tasto destro sulla funzione', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate((ora) => {
    const voce = (model) => ({ provider: 'openrouter', model, reasoning: 'high', label: model });
    const vero = window.chrome.runtime.sendMessage;
    let righe = [{ id: 'v1', campo: 'modelRegistry.nuovo', tipo: 'cambio', chi: 'manutentore', atMs: ora + 1000, prima: voce('acme/nuovo-1'), dopo: voce('acme/nuovo-2'), motivo: 'È uscita la versione dopo.', misura: null }];
    window.chrome.runtime.sendMessage = async (msg) => {
      if (msg.type === 'modelli_cambi_get') { const r = await vero(msg); return { ...r, righe: [...righe, ...r.righe] }; }
      if (msg.type === 'modelli_cambi_annulla' && msg.campo.startsWith('modelRegistry.')) {
        window.__sent.push(msg);
        righe = [{ ...righe[0], id: 'v2', tipo: 'annullo', chi: 'owner', atMs: ora + 60000, prima: righe[0].dopo, dopo: righe[0].prima, motivo: 'Torna a prima, da Gestione.' }, ...righe];
        return { ok: true, campo: msg.campo, prima: righe[0].prima, dopo: righe[0].dopo };
      }
      return vero(msg);
    };
  }, ORA);
  const cella = cellaChat(page);
  await cella.locator('label').click({ button: 'right' });
  const menu = page.locator('.mg-ctxmenu');
  await expect(menu).toContainText('Il manutentore l’ha cambiata con la voce «nuovo»');
  // Il cambio della funzione, più vecchio, resta nella storia: si annulla l'ultimo.
  await expect(menu).toContainText('da «vecchio» a «nuovo»');
  await scatto(page, 'menu-voce');
  await menu.locator('.sn-select-option', { hasText: 'Torna a prima' }).click();
  await expect(page.locator('#saveStatus')).toHaveText('Riportata la voce «nuovo» a «acme/nuovo-1, ragionamento high», per tutto ciò che la usa.');
  expect(await page.evaluate(() => window.__sent.filter((m) => m.type === 'modelli_cambi_annulla').map((m) => m.campo))).toEqual(['modelRegistry.nuovo']);
  // La funzione usa ancora la voce, e la riga del registro mostra il modello tornato.
  await expect(cella.locator('.sn-chain-input').first()).toHaveValue('nuovo');
  const modelli = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#modelRegistryList .sn-model-row:not(.sn-model-row-head)')].map((r) => [r.querySelector('.sn-model-nick').value, r.querySelector('.sn-model-id').value])));
  expect((await modelli()).nuovo).toBe('acme/nuovo-1');
  // Salvare la pagina non riscrive la voce: è già sul server.
  await page.evaluate(() => { window.__config.modelRegistry.nuovo = { provider: 'openrouter', model: 'acme/altrove' }; });
  await page.locator('#saveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(1);
  expect(await page.evaluate(() => window.__config.modelRegistry.nuovo.model)).toBe('acme/altrove');
});

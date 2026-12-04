// Verifica #1698 giro 2, rilievo 1: nella riga di una funzione cambiata sopra i predefiniti un soprannome che non c'è
// (un errore di battitura) viene salvato e mostrato come scelto, mentre la funzione continua in silenzio col predefinito.
import { test, expect } from '../../fixtures/electron.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const KIMI = { label: 'Kimi K2', provider: 'openrouter', model: 'moonshotai/kimi-k2', inputs: ['text'], outputs: ['text'] };

const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const effettive = (app) => app.evaluate(async () => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  return (await req('./services/impostazioniEffettive').getEffectiveSettings()).models;
});

test('r1 un soprannome sbagliato nella riga della chat è respinto sotto la fila e non si salva', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async (_e, kimi) => {
    const T = globalThis.SN_TEST_MODELS;
    T.registry.kimi = kimi;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, apiKeys: { openrouter: 'k-test' }, modelliScelti: {} });
  }, KIMI);
  const page = await openTab(OPTIONS_URL);
  await expect(page.locator('#sceltePerFunzione')).toBeVisible({ timeout: 15_000 });
  await page.locator('#aggiungiScelta').selectOption('filo_chat');
  const riga = page.locator('.sn-scelta-row[data-action="filo_chat"]');
  const primo = riga.locator('.sn-chain-input').first();
  await primo.fill('kimmi');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1500);
  const salvato = (await impostazioni(app)).modelliScelti.filo_chat || '';
  const usa = (await effettive(app)).filo_chat;
  const msg = (await riga.locator('.sn-chain-msg').textContent().catch(() => '')) || '';
  expect(salvato, `salvato «${salvato}», la chat usa davvero «${usa}», avviso «${msg}»`).toBe('');
  await expect(riga.locator('.sn-chain-msg')).not.toHaveText('');
});

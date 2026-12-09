// #3013 — Ogni quante ore Filo aperto ricontrolla le versioni nuove: si sceglie in Preferenze, Impostazioni avanzate,
// Aggiornamenti, e vale subito. Il giro e il risveglio li prova tests/unit/aggiornamentoAFiloAperto.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots';
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

async function tema(page, t) {
  await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
  await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
}

test('Preferenze: «Cerca versioni nuove» è a 3 ore di serie, si cambia e la scelta resta', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  const sezione = pref.locator('#sec-advanced #sec-aggiornamenti');
  await expect(sezione).toContainText('Installa gli aggiornamenti da solo', { timeout: 8_000 });
  await sezione.scrollIntoViewIfNeeded();
  mkdirSync(SHOTS, { recursive: true });
  for (const t of ['light', 'dark']) {
    await tema(pref, t);
    await sezione.screenshot({ path: `${SHOTS}/aggiornamento-a-filo-aperto-${t}.png` });
  }
  await tema(pref, 'light');

  const scelta = sezione.locator('#aggiornamentiOgniOre');
  await expect(sezione.locator('label[for="aggiornamentiOgniOre"]')).toHaveText('Cerca versioni nuove');
  await expect(scelta).toHaveValue('3');
  await expect(scelta.locator('option')).toHaveText(['Ogni ora', 'Ogni 3 ore', 'Ogni 6 ore', 'Ogni 12 ore', 'Ogni 24 ore']);

  await scelta.selectOption('6');
  await expect.poll(async () => (await impostazioni(app)).aggiornamenti?.ogniOre).toBe(6);
  // Le altre scelte degli aggiornamenti restano com'erano.
  const salvate = (await impostazioni(app)).aggiornamenti;
  expect(salvate.automatici).toBe(true);
  expect(salvate.installa).toBe('avvio');

  await pref.reload();
  await expect(pref.locator('#aggiornamentiOgniOre')).toHaveValue('6', { timeout: 8_000 });

  // Cambiata altrove (in chat, o da un'altra finestra), la pagina aperta la segue.
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { aggiornamenti: { ogniOre: 24 } } }));
  await expect(pref.locator('#aggiornamentiOgniOre')).toHaveValue('24', { timeout: 8_000 });
});

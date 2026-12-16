// #1448.13 — la riga «Segnaposto» è uguale alle vicine: in Opzioni → Altro scritta in grassetto e cliccabile, in
// Preferenze → Correttore allineata alle righe sopra e sotto.

import { test, expect } from './fixtures/electron.mjs';

const impostazioni = async (shell) => (await shell.evaluate(() => window.filoShell.message({ type: 'get_settings' }))).settings;

test('Altro: un clic sulla scritta «Segnaposto» cambia l\'interruttore e l\'impostazione, peso come le vicine', async ({ shell, openTab }) => {
  const altro = await openTab('filo://options/altro.html');
  const scritta = altro.locator('#spellcheckSegnaposti-label');
  await expect(scritta).toHaveText(/\S/, { timeout: 8000 });
  const pesi = await altro.evaluate(() => ['spellcheckAutomatica', 'spellcheckSegnaposti']
    .map((id) => getComputedStyle(document.getElementById(`${id}-label`)).fontWeight));
  expect(pesi[1]).toBe(pesi[0]);
  const prima = await altro.locator('#spellcheckSegnaposti').isChecked();
  await scritta.click();
  await expect(altro.locator('#spellcheckSegnaposti')).toBeChecked({ checked: !prima });
  await expect.poll(async () => (await impostazioni(shell)).correttore?.segnaposti, { timeout: 4000 }).toBe(!prima);
  await altro.screenshot({ path: 'tests/.shots/segnaposto-altro.png' });
});

test('Preferenze → Correttore: la scritta «Segnaposto» parte dove partono le vicine e il clic la cambia', async ({ shell, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#correttoreSegnaposti');
  await casella.waitFor({ state: 'attached', timeout: 8000 });
  await casella.scrollIntoViewIfNeeded();
  const sinistra = await pref.evaluate(() => ['correttoreAutomatica', 'correttoreSegnaposti', 'correttoreSegnapostiWeb']
    .map((id) => Math.round(document.getElementById(id).closest('label').querySelector('span').getBoundingClientRect().left)));
  expect(sinistra[1]).toBe(sinistra[0]);
  expect(sinistra[1]).toBe(sinistra[2]);
  const struttura = await pref.evaluate(() => document.getElementById('correttoreSegnaposti').closest('label').parentElement.className);
  expect(struttura).toContain('sn-toggle-row');
  const prima = await casella.isChecked();
  await pref.locator('label:has(#correttoreSegnaposti) span').click();
  await expect(casella).toBeChecked({ checked: !prima });
  await expect.poll(async () => (await impostazioni(shell)).correttore?.segnaposti, { timeout: 4000 }).toBe(!prima);
  await pref.locator('#correttoreSegnaposti').evaluate((el) => el.closest('label').parentElement.parentElement.scrollIntoView());
  await pref.screenshot({ path: 'tests/.shots/segnaposto-preferenze.png' });
});

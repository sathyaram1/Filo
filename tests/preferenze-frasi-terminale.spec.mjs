// #892.6 — in Preferenze la Modalità terminale dice quando Filo chiede un OK e quando la parola «conferma»: le frasi
// sono quelle dei livelli di autonomia (tests/unit/terminaleFrasi.test.mjs le confronta con la tabella).

import { test, expect } from './fixtures/electron.mjs';

test('la Modalità terminale in Preferenze dice cosa chiede Filo, come lo fa davvero', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  const testo = page.locator('#sec-terminal p.sn-muted').first();
  await expect(testo).toContainText('prima di cambiare qualcosa ti chiede un OK. Se nella conversazione ha letto cose scritte da altri vuole invece la parola «conferma» per un comando rischioso, come uno che sovrascrive un file, cambia i permessi, avvia un programma o uno script o installa col gestore del sistema, e per uno che non riconosce.', { timeout: 10_000 });
  await expect(testo).toContainText('dopo aver letto cose scritte da altri Filo non lo lancia: lo scrivi tu nella home.');
  await expect(testo).toContainText('incollato o trascinato conta come scritto da altri, ma un comando che cancella senza cestino chiede la parola «conferma» invece di non partire.');
  await expect(testo).not.toContainText('vuole sempre la parola');
  await page.locator('#sec-terminal').scrollIntoViewIfNeeded();
  await page.locator('#sec-terminal').screenshot({ path: 'tests/.shots/892-6-preferenze-terminale.png' }).catch(() => {});
});

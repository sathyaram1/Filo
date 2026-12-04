// #1256.1 — dopo «Importa dati» la pagina dei mazzi e le Opzioni già aperte mostrano subito quello che il backup ha
// portato (un mazzo in più, la sua disposizione, la spesa del mese più alta), e la pagina dei mazzi, salvando la sua
// disposizione, parte dai dati nuovi invece di riscrivere quelli che aveva in memoria. Rosse senza il lavoro.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const { buildExportZip } = require('../src/main/services/exportData.js');

const leggi = (app, chiave) => app.evaluate(async (_e, k) => (await globalThis.chrome.storage.local.get(k))[k], chiave);

test('un backup con un mazzo, la sua disposizione e una spesa più alta: le pagine aperte li mostrano e non li riscrivono', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const mese = new Date().toISOString().slice(0, 7);

  // Un mazzo mio, nella pagina dei mazzi aperta sulla libreria.
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.click('#newDeck');
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await expect.poll(async () => ((await leggi(app, 'decks')) || []).length).toBe(1);
  const [mio] = await leggi(app, 'decks');
  await mazzi.evaluate(() => { location.hash = '#/'; });
  await expect(mazzi.locator('#screenLibrary .sn-card[data-deck-id]')).toHaveCount(1);

  const opzioni = await openTab('filo://options/options.html');
  await expect(opzioni.locator('#spentBox')).toHaveText('€0.0000', { timeout: 10_000 });

  const delBackup = { ...mio, id: 'mazzo-del-backup', nome: 'Mazzo del backup' };
  const dir = cartellaTemporanea('filo-imp-aperte-');
  const zip = join(dir, 'aperte.zip');
  writeFileSync(zip, buildExportZip({
    decks: [delBackup],
    decksUi: { leftW: 420, rightW: 300, module: 'default' },
    costs: { months: { [mese]: { totalEur: 20, chiaveEur: 12.5, byAction: {}, byProvider: {} } } },
  }));

  const sicurezza = await openTab('filo://security/security.html');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  await sicurezza.locator('#sec-import-btn').scrollIntoViewIfNeeded();
  await sicurezza.locator('#sec-import-btn').click();
  await expect.poll(() => confirmText(sicurezza), { timeout: 15_000 }).toContain('aperte.zip');
  const t0 = Date.now();
  await clickConfirm(sicurezza, 'ok');

  // Senza riaprire: la spesa unita e il mazzo del backup.
  await expect(opzioni.locator('#spentBox')).toHaveText('€12.5000', { timeout: 10_000 });
  await expect(mazzi.locator('#screenLibrary .sn-card[data-deck-id="mazzo-del-backup"]')).toHaveText(/Mazzo del backup/, { timeout: 10_000 });
  console.log(`[misura] importazione visibile nelle pagine aperte in ${Date.now() - t0} ms`);
  await mazzi.bringToFront();
  await mazzi.screenshot({ path: 'tests/.shots/import-pagine-aperte-mazzi.png' });

  // Il banco di lavoro usa la disposizione arrivata, e salvandola parte da lì: il lato destro del backup resta.
  await mazzi.locator(`#screenLibrary .sn-card[data-deck-id="${mio.id}"]`).click();
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await expect.poll(() => mazzi.evaluate(() => document.getElementById('builderGrid').style.gridTemplateColumns)).toMatch(/^420px/);
  const box = await mazzi.locator('#dividerLeft').boundingBox();
  await mazzi.mouse.move(box.x + box.width / 2, box.y + 40);
  await mazzi.mouse.down();
  await mazzi.mouse.move(box.x + box.width / 2 + 10, box.y + 40, { steps: 3 });
  await mazzi.mouse.up();
  await expect.poll(async () => (await leggi(app, 'decksUi'))?.leftW).toBeGreaterThan(420);
  expect((await leggi(app, 'decksUi')).rightW, 'la disposizione del backup non torna quella che la pagina aveva in memoria').toBe(300);
  expect(((await leggi(app, 'decks')) || []).map((d) => d.id).sort()).toEqual([mio.id, 'mazzo-del-backup'].sort());
});

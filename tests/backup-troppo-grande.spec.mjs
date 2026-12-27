// #1525.1 — un backup che non sta in uno .zip si dice con parole sue e non lascia un file: né dal pulsante della pagina
// Sicurezza, né chiedendolo a Filo, né importandone uno troppo grande. I 4 GB sono finti, la strada è quella vera.

import { test, expect } from './fixtures/electron.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SEC = 'filo://security/security.html';

test('oltre i 4 GB esporta e importa dicono cosa è successo e cosa fare, senza lasciare un archivio', async ({ app, openTab }, info) => {
  const dove = join(info.outputPath(), 'backup.zip');
  const finto = join(info.outputPath(), 'grande.zip');
  writeFileSync(finto, 'PK');
  await app.evaluate(({ dialog }, p) => {
    const X = process.mainModule.require(`${process.cwd()}/src/main/services/exportData.js`);
    process.mainModule.require(`${process.cwd()}/src/main/services/ilFilo.js`).esporta =async () => [{ length: 2 ** 32, toString: () => '' }];
    X.readExportZip = () => { throw new Error('zip64_unsupported'); };
    globalThis.__finestraSalva = 0;
    dialog.showSaveDialog = async () => { globalThis.__finestraSalva += 1; return { canceled: false, filePath: p.dove }; };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p.finto] });
  }, { dove, finto });

  const sec = await openTab(SEC);
  await sec.locator('#sec-export-btn').click();
  const esporta = sec.locator('#sec-export-hint');
  await expect(esporta).toContainText('non entrano in un file .zip');
  await expect(esporta).toContainText('non è stato salvato niente');
  await sec.screenshot({ path: 'tests/.shots/backup-troppo-grande.png' });
  // Due frasi non si leggono nei due secondi e mezzo di un «Dati esportati».
  await sec.waitForTimeout(4000);
  await expect(esporta).toHaveClass(/sn-show/);
  await expect(sec.locator('#sec-export-btn')).toBeEnabled();
  expect(await app.evaluate(() => globalThis.__finestraSalva), 'si sceglie dove salvare un archivio che non c\'è').toBe(0);
  expect(existsSync(dove)).toBe(false);

  await sec.locator('#sec-import-btn').click();
  await expect(sec.locator('#sec-import-hint')).toContainText('troppo grande');
  await expect(sec.locator('#sec-import-hint')).toContainText('Non è stato importato niente');
});

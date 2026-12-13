// Verifica #1435 giro 1: foto del menu dei documenti, della vista codice e della voce in Preferenze.
import { test } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('foto', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-ver-');
  const file = join(dir, 'somma.py');
  writeFileSync(file, 'import os\n\n# somma due numeri\ndef somma(a, b):\n    """Torna la somma."""\n    return a + b  # fine\n\nprint(somma(1, 2), "ciao", 3.5)\n');
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, [file]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/ver1435-menu-documenti.png' });
  if (!(await page.locator('#docApriFile').count())) return;
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/ver1435-codice-chiaro.png' });
  await page.evaluate(() => window.__filoCodice.pannello().apri('clic'));
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/ver1435-codice-pannello.png' });
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/.shots/ver1435-codice-scuro.png' });
  await page.click('#docSwitch');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/ver1435-codice-menu-scuro.png' });
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForTimeout(800);
  const voce = prefs.locator('#editorCodicePredefinito');
  if (await voce.count()) {
    await voce.scrollIntoViewIfNeeded().catch(() => {});
    await prefs.screenshot({ path: 'tests/.shots/ver1435-preferenze.png' });
  }
});

// Esplorazione: un clic su una pagina di Filo appena caricata vale come gesto per aprire un file del computer?
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const schedeFile = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
  .filter((t) => /^file:/.test(t.url || '')).length);

test('esplora: il collegamento a un file del computer cliccato sulla home appena aperta si apre', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('file-');
  const esiti = {};
  const page = await home(app);
  for (const quando of ['dopo cinque secondi', 'appena aperta']) {
    const file = join(dir, `nota-${quando.replace(/\s/g, '-')}.html`);
    writeFileSync(file, '<!doctype html><title>Nota</title><p>nota</p>');
    const prima = await schedeFile(app);
    await page.reload();
    await expect(page.locator('#input')).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(quando === 'appena aperta' ? 300 : 5000);
    await page.locator('#input').click();
    await page.evaluate((u) => chrome.runtime.sendMessage({ type: 'open_url', url: u }), pathToFileURL(file).href);
    await page.waitForTimeout(2500);
    esiti[quando] = (await schedeFile(app)) - prima;
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      for (const t of tm.tabs.filter((x) => /^file:/.test(x.url || ''))) tm.closeTab(t.id);
      tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
    });
  }
  console.log('ESPLORA', JSON.stringify(esiti));
  expect(esiti).toEqual({ 'dopo cinque secondi': 1, 'appena aperta': 1 });
});

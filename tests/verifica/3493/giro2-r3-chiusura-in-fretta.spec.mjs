// #3493 giro 2 — chi scrive e chiude subito la scheda non perde ciò che ha scritto.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

async function apri(app, file) {
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), `la scheda di ${file} non è nata`);
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista(), null, { timeout: 60_000 });
  return page;
}

for (const attesa of [0, 150]) {
  test(`r3 chiusa la scheda ${attesa} ms dopo l'ultima lettera, il file ha tutto`, async ({ app }) => {
    const file = join(cartellaTemporanea('filo-3493-'), 'f.txt');
    writeFileSync(file, 'uno\n');
    const page = await apri(app, file);
    await page.waitForTimeout(800);
    await page.evaluate(() => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.textarea.setSelectionRange(0, 0); });
    await page.keyboard.type('FRETTA');
    if (attesa) await page.waitForTimeout(attesa);
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
      tm.closeTab(tm.tabs.find((x) => x.view.webContents.getURL() === u).id, { via: 'ctrl_w' });
    }, page.url());
    await expect.poll(() => readFileSync(file, 'utf8'), { timeout: 4000 }).toBe('FRETTAuno\n');
  });
}

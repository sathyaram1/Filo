// Un apostrofo scritto in un testo o in un commento non rompe il file: Filo non deve dire «non è più valido».
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

for (const [nome, riga, nuova] of [['pagina.html', '<p>x</p>', '<p>l\'ora di oggi</p>'], ['config.yaml', 'titolo: x', 'titolo: dell\'anno'], ['script.py', 'x = 1', 'x = 1  # l\'ora di chiusura']]) {
  test(`r3 — un apostrofo scritto in ${nome} non fa dire che il file è rotto`, async ({ app }) => {
    const file = join(cartellaTemporanea('filo-g6-'), nome);
    writeFileSync(file, `${riga}\n`);
    await app.evaluate(async (_e, p) => {
      const rq = process.mainModule.require;
      const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
    }, file);
    const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
    await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
    await page.evaluate((n) => { const v = window.__filoCodice.vista(); v.textarea.focus(); v.seleziona(0, n); }, riga.length);
    await page.keyboard.type(nuova);
    await expect.poll(() => readFileSync(file, 'utf8')).toBe(`${nuova}\n`);
    // Il giudizio arriva quando chi scrive si ferma.
    await page.waitForTimeout(3000);
    await expect(page.locator('.cd-n').first()).toHaveAttribute('title', /Com'era/);
    await expect(page.locator('.cd-n').first()).not.toHaveAttribute('title', /non è più valido/);
  });
}

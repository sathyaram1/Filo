import { join, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { pdf, vaiPagina } from './aiuti.mjs';

const ROOT = resolve('.');
const lancia = (dati, piu = []) => electron.launch({ args: [...argomentiScala, '.', ...piu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' } });
const lettori = (app) => app.windows().filter((w) => w.url().startsWith('filo://pdf/'));

test('r15 — due schede sullo stesso PDF, a pagine diverse, tornano ognuna alla sua dopo l\'aggiornamento', async () => {
  test.setTimeout(120_000);
  const dati = cartellaTemporanea('verifica-3490-due-');
  const file = join(cartellaTemporanea('verifica-3490-'), 'libro.pdf');
  writeFileSync(file, pdf(Array.from({ length: 40 }, (_, i) => ({ testi: [[72, 700, 14, `Capitolo ${i + 1}`]] }))));
  let app = await lancia(dati);
  try {
    let shell = await primaFinestra(app);
    await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
    await expect.poll(() => lettori(app).length, { timeout: 15_000 }).toBe(1);
    const prima = lettori(app)[0];
    await expect(prima.locator('#numero')).toHaveText('1 di 40', { timeout: 15_000 });
    await vaiPagina(prima, 10);
    // Ciò che fa «Apri in nuova tab» su un rimando o su una voce dell'indice.
    await prima.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.PDF_A_PARTE, d: new URLSearchParams(location.search).get('d'), dove: '#p=30', sfondo: false }));
    await expect.poll(() => lettori(app).length, { timeout: 15_000 }).toBe(2);
    await expect(lettori(app).find((w) => w !== prima).locator('#numero')).toHaveText('30 di 40', { timeout: 15_000 });
    await shell.waitForTimeout(1500);
    expect(await app.evaluate((_e, x) => process.mainModule.require(x).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'))).toBe(true);
    await chiudiApp(app);

    app = await lancia(dati, ['--updated']);
    shell = await primaFinestra(app);
    await shell.waitForTimeout(3000);
    const ids = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.filter((t) => t.url.includes('libro.pdf')).map((t) => t.id));
    for (const id of ids) { await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id); await shell.waitForTimeout(1500); }
    await expect.poll(async () => (await Promise.all(lettori(app).map((w) => w.locator('#numero').innerText()))).sort(), { timeout: 10_000 }).toEqual(['10 di 40', '30 di 40']);
  } finally { await chiudiApp(app).catch(() => {}); }
});

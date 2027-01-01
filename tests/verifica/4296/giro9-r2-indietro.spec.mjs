// Dopo l'aggiornamento da solo «Indietro» porta ancora alla pagina da cui si veniva?
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r2 dopo l\'aggiornamento «Indietro» torna alla ricerca da cui si veniva', async ({ testServer }) => {
  const dati = cartellaTemporanea('filo-indietro-');
  const lancia = (inPiu = []) => electron.launch({ args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' } });
  const risultato = testServer.html('<title>Risultato</title><p>risultato</p>');
  const ricerca = testServer.html(`<title>Ricerca</title><a id="v" href="${risultato}">vai</a>`);
  const indietro = (app) => app.evaluate(({ BrowserWindow }, u) => {
    const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u);
    return s ? s.view.webContents.navigationHistory.canGoBack() : null;
  }, risultato);
  let app = await lancia();
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), ricerca);
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url() === ricerca) || null; return !!p; }).toBe(true);
    await p.locator('#v').click();
    await expect.poll(() => indietro(app)).toBe(true);
    await p.waitForTimeout(1500);
    expect(await app.evaluate((_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()), join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'))).toBe(true);
    await chiudiApp(app);
    app = await lancia(['--updated']);
    await primaFinestra(app);
    await expect.poll(() => indietro(app), { timeout: 15_000 }).toBe(true);
  } finally { await chiudiApp(app); }
});

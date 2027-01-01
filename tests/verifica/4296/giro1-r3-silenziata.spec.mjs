// #4296 giro 1: una scheda silenziata resta silenziata dopo l'aggiornamento da solo.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
});
const muta = (app, url) => app.evaluate(({ BrowserWindow }, x) => {
  const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)?._filoTabs.tabs.find((t) => t.url === x);
  return s ? !!s.muted : null;
}, url);
test.setTimeout(120_000);

test('r3: la scheda silenziata torna silenziata', async ({ testServer }) => {
  const dati = cartellaTemporanea('filo-4296-muta-');
  const url = testServer.html('<title>Radio</title><p>Una radio</p>');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), url);
    await expect.poll(() => muta(app, url)).toBe(false);
    await app.evaluate(({ BrowserWindow }, x) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.toggleMute(t.tabs.find((s) => s.url === x).id); }, url);
    await expect.poll(() => muta(app, url)).toBe(true);
    await shell.waitForTimeout(1500);
    await app.evaluate(async (_e, f) => {
      await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
      return process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
    }, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await expect.poll(async () => (await muta(app, url)) !== null, { timeout: 20_000 }).toBe(true);
    await expect.poll(() => muta(app, url), { timeout: 5_000 }).toBe(true);
  } finally { await chiudiApp(app); }
});

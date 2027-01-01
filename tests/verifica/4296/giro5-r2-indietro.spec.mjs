// Giro 5 di #4296: dopo l'aggiornamento da solo «Indietro» deve portare dove portava prima.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()),
  join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
const pag = async (app, u) => { let p = null; await expect.poll(() => { p = app.windows().find((w) => w.url() === u); return !!p; }, { timeout: 15_000 }).toBe(true); return p; };
const indietro = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return t.tabs.find((x) => x.id === t.activeId).view.webContents.navigationHistory.canGoBack();
});

test('r2 dopo l\'aggiornamento una scheda torna ancora indietro', async ({ testServer }) => {
  test.setTimeout(100_000);
  const dati = cartellaTemporanea('filo-g5d-');
  const due = testServer.html('<title>Risultato</title><p>due</p>');
  const uno = testServer.html(`<title>Ricerca</title><a id="a" href="${due}">vai</a>`);
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), uno);
    await (await pag(app, uno)).locator('#a').click();
    const p = await pag(app, due);
    await p.waitForTimeout(1000);
    expect(await indietro(app), 'prima').toBe(true);
    expect(await impedimento(app)).toBe(null);
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await pag(app, due);
    await expect.poll(() => indietro(app), { timeout: 8000, message: 'dopo' }).toBe(true);
  } finally { await chiudiApp(app); }
});

test('con la conservazione dei testi spenta un testo a metà ferma l\'aggiornamento', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ testoDeiCampi: { attivo: false } }));
  const c = await testServer.openReady(openTab, '<title>Campo</title><textarea id="x"></textarea>');
  await c.locator('#x').click(); await c.keyboard.type('un testo che Filo non tiene, abbastanza lungo');
  await expect.poll(() => impedimento(app), { timeout: 8000 }).toBe('testo');
});

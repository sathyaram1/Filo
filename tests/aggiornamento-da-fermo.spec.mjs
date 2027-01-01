// #4296 — Filo si chiude per aggiornarsi da solo e si riapre com'era. Due avvii veri con gli stessi dati: il primo passa
// dal motore vero fino alla chiusura (l'installatore è finto), il secondo parte con `--updated`, come lo riapre quello.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests', '.shots');

const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const com_e = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  const t = win._filoTabs;
  const { x, y, width, height } = win.getNormalBounds();
  return { finestra: { x, y, width, height }, schede: t.tabs.map((s) => s.url), mute: t.tabs.filter((s) => s.muted).map((s) => s.url), davanti: t.tabs.find((s) => s.id === t.activeId)?.url };
});
// Cosa fermerebbe Filo adesso, con la scheda da cui viene; fuori lo schermo, la batteria e i modelli di questa macchina.
const impedimento = (app) => app.evaluate(async ({ BrowserWindow }, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
  if (!r) return null;
  const t = r.scheda && BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).find((s) => s.id === r.scheda.id);
  return t ? `${r.codice} ${t.url}` : r.codice;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const chiudi = (app, url) => app.evaluate(({ BrowserWindow }, x) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  t.closeTab(t.tabs.find((s) => s.url === x).id);
}, url);
async function pagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 20_000 }).toBe(true);
  return p;
}

test('si chiude e si riapre com\'era: schede, silenzio, scheda davanti, scorrimento, finestra, testo; la riga nel filo lo dice', async ({ testServer }) => {
  const dati = cartellaTemporanea('filo-da-fermo-');
  const lunga = testServer.html('<title>Lunga</title><div style="height:6000px">alto</div><p id="fondo">fondo</p>');
  const altra = testServer.html('<title>Altra</title><p>altra</p>');
  const bozza = testServer.html('<title>Bozza</title><textarea id="t" style="width:300px;height:80px"></textarea>');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    // L'ordine non è quello in cui sono nate, e davanti non c'è né la prima né l'ultima.
    for (const u of [lunga, altra, bozza]) {
      await shell.evaluate((x) => window.filoShell.tabs.open(x), u);
      await pagina(app, u);
    }
    const pb = await pagina(app, bozza);
    await pb.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await pb.locator('#t').fill('una lettera lasciata a metà, con abbastanza parole');
    await app.evaluate(({ BrowserWindow }, { lunga, altra, bozza }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const t = win._filoTabs;
      const id = (u) => t.tabs.find((s) => s.url === u).id;
      t.moveTab(id(bozza), 0);
      t.activate(id(lunga));
      t.toggleMute(id(altra));
      win.setBounds({ x: 60, y: 40, width: 1000, height: 700 });
    }, { lunga, altra, bozza });
    const pl = await pagina(app, lunga);
    await pl.evaluate(() => window.scrollTo(0, 3000));
    await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((s) => s.url === u).scrollPct, lunga)).toBeGreaterThan(40);
    const prima = await com_e(app);

    const t0 = Date.now();
    const segnato = await app.evaluate(async (_e, f) => {
      // Fin qui girava la versione di prima.
      await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
      const ok = await process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
      return ok;
    }, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
    expect(segnato).toBe(true);
    await chiudiApp(app);

    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await expect.poll(async () => (await com_e(app)).davanti, { timeout: 20_000 }).toBe(lunga);
    const dopo = await com_e(app);
    console.log(`chiusura e riapertura, senza l'installazione: ${Date.now() - t0} ms`);
    expect(dopo).toEqual(prima);
    const rl = await pagina(app, lunga);
    await expect.poll(() => rl.evaluate(() => window.scrollY), { timeout: 15_000 }).toBeGreaterThan(2500);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isFocused())), 'ha rubato il fuoco').toBe(false);

    // Il testo a metà torna quando la scheda si riapre.
    await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      t.activate(t.tabs.find((s) => s.url === u).id);
    }, bozza);
    const rb = await pagina(app, bozza);
    await expect(rb.locator('#t')).toHaveValue('una lettera lasciata a metà, con abbastanza parole', { timeout: 15_000 });

    // Nel filo della home resta detto, con la porta alle novità.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab('filo://dashboard/dashboard.html'));
    let casa = null;
    await expect.poll(() => { casa = app.windows().filter((w) => w.url().startsWith('filo://dashboard/')).at(-1); return !!casa; }).toBe(true);
    const riga = casa.locator('.dash-aggiornato');
    await expect(riga).toContainText('si è aggiornato', { timeout: 15_000 });
    mkdirSync(SHOTS, { recursive: true });
    await casa.screenshot({ path: join(SHOTS, 'aggiornamento-da-fermo-filo.png') });
  } finally {
    await chiudiApp(app);
  }
});

test('un modulo a metà che Filo non saprebbe rimettere ferma l\'aggiornamento; un testo che rimette no', async ({ app, openTab, testServer }) => {
  const semplice = await testServer.openReady(openTab, '<title>Semplice</title><textarea id="t" style="width:300px;height:80px"></textarea>');
  await semplice.locator('#t').fill('un testo che Filo tiene da parte da solo');
  await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(null);
  const modulo = await testServer.openReady(openTab, `<title>Modulo PA</title><form><input id="nome" name="nome"><input id="pin" type="password" name="pin">
    <select id="comune"><option>Scegli</option><option>Roma</option></select><label><input type="radio" name="r" id="r1">Residente</label></form>`);
  await modulo.locator('#nome').fill('Maria');
  await modulo.locator('#comune').selectOption('Roma');
  await modulo.locator('#r1').check();
  await modulo.locator('#pin').fill('12345');
  await expect.poll(() => impedimento(app), { timeout: 10_000 }).toBe(modulo.url());
});

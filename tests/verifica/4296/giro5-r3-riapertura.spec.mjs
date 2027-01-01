// Giro 5 di #4296: riapertura coi file del computer, il riquadro delle novità, l'aspetto.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuAperto } from '../../helpers/barra.mjs';
import { unGiornoDopo } from '../../helpers/unGiornoDopo.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const dice = (...x) => console.log('ESITO |', ...x.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))));
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => {
  await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.ULTIMO_AGGIORNAMENTO, { versione: '0.0.1' });
  return process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion());
}, join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs;
  return { max: w.isMaximized(), davanti: t.tabs.find((s) => s.id === t.activeId)?.url, schede: t.tabs.map((s) => [s.url, s.title, s.groupId || s.gruppo || null]) };
});
const tema = (app, v) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: x }, { sender: null }), v);

test('r3 file del computer, scheda addormentata, riquadro novità', async ({ testServer }) => {
  test.setTimeout(200_000);
  const d = cartellaTemporanea('doc-g5-');
  for (const [f, c] of [['nota.txt', 'riga\n'.repeat(400)], ['legge.md', '# T\n\ntesto'], ['pagina.html', '<title>Locale</title><p>ciao</p>'], ['conti.csv', 'a,b\n1,2\n']]) writeFileSync(join(d, f), c);
  const dati = cartellaTemporanea('filo-g5b-');
  const testo = testServer.html('<title>Addormentata</title><textarea id="x"></textarea>');
  let app = await lancia(dati);
  try {
    const shell = await primaFinestra(app);
    await shell.evaluate((x) => window.filoShell.tabs.open(x), testo);
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url() === testo); return !!p; }).toBe(true);
    await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
    await p.locator('#x').click(); await p.keyboard.type('testo in una scheda addormentata');
    await p.waitForTimeout(1500);
    for (const f of ['nota.txt', 'legge.md', 'pagina.html', 'conti.csv']) {
      await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(join(d, f)).href);
      await new Promise((r) => setTimeout(r, 1500));
    }
    dice('sospesa', await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const s = t.tabs.find((x) => x.url === u);
      const nomi = Object.getOwnPropertyNames(Object.getPrototypeOf(t)).filter((n) => /sospend|suspend/i.test(n));
      return [nomi];
    }, testo));
    await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs[0].id); });
    await app.evaluate(async () => { await globalThis.SN_STORAGE.setRaw(globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION, '0.0.1'); });
    dice('prima', await stato(app), 'impedimento', await impedimento(app));
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    const h = await home(app);
    await h.waitForTimeout(4000);
    dice('dopo', await stato(app));
    dice('riquadro novità sulla home già davanti', await h.locator('#recapOverlay').isVisible().catch(() => false));
    await h.screenshot({ path: join(SHOTS, 'g5-home-dopo.png') });
    for (const u of (await stato(app)).schede.map((s) => s[0]).filter((u) => u.startsWith('file:'))) {
      await app.evaluate(({ BrowserWindow }, x) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs.find((s) => s.url === x).id); }, u);
      await new Promise((r) => setTimeout(r, 2000));
      const q = app.windows().find((w) => w.url() === u);
      dice('file riaperto', u.slice(-12), q ? (await q.evaluate(() => document.body.innerText.slice(0, 60))) : 'nessuna pagina');
    }
    const riga = h.locator('.dash-aggiornato');
    await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs[0].id); });
    await h.waitForTimeout(800);
    dice('riga', await riga.count(), await riga.first().innerText().catch(() => null), await riga.first().evaluate((n) => n.outerHTML.slice(0, 500)).catch(() => null));
    if (await h.locator('#recapOverlay').isVisible().catch(() => false)) { await h.keyboard.press('Escape'); await h.waitForTimeout(500); }
    await riga.first().click({ button: 'right' }).catch((e) => dice('destro', e.message.slice(0, 100)));
    await h.waitForTimeout(700);
    await h.screenshot({ path: join(SHOTS, 'g5-riga-destro.png') });
    await h.keyboard.press('Escape');
    await riga.first().click().catch((e) => dice('clic', e.message.slice(0, 100)));
    await h.waitForTimeout(1500);
    dice('dopo il clic', (await stato(app)).davanti);
  } finally { await chiudiApp(app); }
});

test('r3 aspetto: menu, carta, preferenze', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(200_000);
  mkdirSync(SHOTS, { recursive: true });
  const cartella = cartellaTemporanea('filo-carta-');
  const cache = join(cartella, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  writeFileSync(file, 'MZ');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ').digest('base64'), isAdminRightsRequired: false }));
  const casa = await home(app);
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c }); }, cartella);
  const url = testServer.html('<title>Modulo della scuola</title>ciao');
  await openTab(url);
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: f }); }, file);
  await app.evaluate(({ BrowserWindow }, x) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const r = globalThis.__prova.registro;
    r.impedimento = { codice: 'testo', frase: 'in una scheda c\'è qualcosa che potresti perdere', scheda: { id: t.tabs.find((s) => s.url === x).id, titolo: 'Modulo della scuola' } };
    r.fermoDa = 3e6;
    t.activate(t.tabs[0].id);
    return r.giro();
  }, url);
  await casa.waitForTimeout(1500);
  dice('prima di 24 ore: carte', await casa.locator('#accade .dash-carta').allInnerTexts(), 'avvisi', await app.evaluate(() => globalThis.__prova.registro.avvisi));
  await unGiornoDopo(app);
  const carta = casa.locator('#accade .dash-carta', { hasText: '0.2.234' });
  await expect(carta).toBeVisible({ timeout: 8000 });
  for (const t of ['chiaro', 'scuro']) {
    await tema(app, t);
    await casa.waitForTimeout(700);
    await casa.screenshot({ path: join(SHOTS, `g5-carta-${t}.png`) });
    await shell.evaluate(() => document.getElementById('nav-settings').click());
    const m = await menuAperto(app);
    await m.waitForTimeout(400);
    await m.screenshot({ path: join(SHOTS, `g5-menu-${t}.png`) });
    await m.keyboard.press('Escape');
    await casa.waitForTimeout(400);
  }
  dice('carta', await carta.innerText(), await carta.evaluate((n) => n.innerHTML.slice(0, 900)));
  const pref = await openTab('filo://preferences/preferences.html#sec-aggiornamenti');
  await pref.waitForTimeout(1000);
  await pref.locator('#sec-aggiornamenti').screenshot({ path: join(SHOTS, 'g5-pref.png') });
});

test('r3 due schede sulla stessa pagina; menu della riga', async ({ testServer }) => {
  test.setTimeout(100_000);
  const dati = cartellaTemporanea('filo-g5c-');
  const u = testServer.html('<title>Doppia</title><textarea id="x"></textarea>');
  const pagine = (app) => app.windows().filter((w) => w.url() === u);
  let app = await lancia(dati);
  try {
    await primaFinestra(app);
    for (let i = 0; i < 2; i++) {
      await app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(x, { allowDuplicate: true, apriComunque: true }); }, u);
      await expect.poll(() => pagine(app).length).toBe(i + 1);
      await new Promise((r) => setTimeout(r, 1500));
    }
    const [a, b] = pagine(app);
    await a.locator('#x').click(); await a.keyboard.type('testo della prima scheda, lungo'); await a.waitForTimeout(1500);
    dice('una sola scritta', await impedimento(app));
    await b.locator('#x').click(); await b.keyboard.type('testo della seconda scheda, diverso'); await b.waitForTimeout(1500);
    dice('due schede', await a.locator('#x').inputValue(), await b.locator('#x').inputValue(), 'impedimento', await impedimento(app));
    expect(await chiudiBene(app)).toBe(true);
    await chiudiApp(app);
    app = await lancia(dati, ['--updated']);
    await primaFinestra(app);
    await new Promise((r) => setTimeout(r, 2500));
    const ids = await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.filter((s) => s.url === x).map((s) => s.id), u);
    for (const id of ids) { await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(x), id); await new Promise((r) => setTimeout(r, 3000)); }
    for (const p of pagine(app)) dice('dopo', await p.locator('#x').inputValue());
  } finally { await chiudiApp(app); }
});

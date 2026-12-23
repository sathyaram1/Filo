// #1258 — gli appunti copiati e la cache delle risposte escono da storage.json e vanno in file loro: dopo l'aggiornamento
// ci sono ancora, un'impostazione cambiata non riscrive le immagini copiate, ed esporta → importa su un Filo vuoto li
// riporta nel menu Incolla e nella pagina Sicurezza. Regole: src/main/services/cronologiaAppunti.js, aiCache.js.

import { test, expect, argomentiScala } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { apriCronologia } from './helpers/cronologiaAppunti.mjs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { readExportZip } = require('../src/main/services/exportData.js');
const SHOTS = join(APP_ROOT, 'tests', '.shots');

// Un PNG 1×1 vero, con dietro 200 KB che il decodificatore ignora: pesa come una schermata copiata.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const immagine = (i) => `data:image/png;base64,${Buffer.concat([PNG, Buffer.alloc(200_000, i)]).toString('base64')}`;
const APPUNTI = Array.from({ length: 50 }, (_, i) => (i % 10 === 3
  ? { type: 'image', dataUrl: immagine(i), description: `schermata ${i}`, ts: 1_800_000_000_000 - i * 1000 }
  : { type: 'text', text: `appunto numero ${i}`, ts: 1_800_000_000_000 - i * 1000 }));

const CHIESTA = { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash', messages: [{ role: 'user', content: 'Spiega «ossimoro»' }] };
const chiaveDi = (q) => createHash('sha256').update(JSON.stringify({ provider: q.provider, model: q.model, messages: q.messages })).digest('hex');
const RISPOSTA = 'Un ossimoro accosta due parole di senso opposto.';
const CACHE = { [chiaveDi(CHIESTA)]: { text: RISPOSTA, usage: {}, provider: CHIESTA.provider, model: CHIESTA.model, action: 'explain', ts: Date.now(), lastUsed: Date.now() } };

const leggiJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (_) { return null; } };
const appuntiSuDisco = (dir) => leggiJson(join(dir, 'appunti.json'))?.voci || [];
const storageSuDisco = (dir) => leggiJson(join(dir, 'storage.json')) || {};

async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return { app, shell };
}

async function scheda(app, shell, url) {
  const host = new URL(url).hostname;
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return new URL(w.url()).hostname === host; } catch (_) { return false; } }) || null;
    return !!p;
  }, { timeout: 15000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}

const dallaCache = (app) => app.evaluate(async (_e, q) => (await globalThis.SN_AI_CACHE.get({ ...q, action: 'explain' }))?.text || null, CHIESTA);

test('dopo l\'aggiornamento appunti e cache ci sono ancora, fuori da storage.json, e un\'impostazione cambiata non riscrive le immagini', async () => {
  const userData = cartellaTemporanea('filo-1258-agg-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ settings: { theme: 'light' }, clipboardHistory: APPUNTI, aiCache: CACHE }), 'utf8');
  const { app, shell } = await avvia(userData);
  try {
    // La migrazione parte da sola dopo l'avvio: appunti.json prende le 50 voci, storage.json le perde.
    await expect.poll(() => appuntiSuDisco(userData).length, { timeout: 20000 }).toBe(50);
    await expect.poll(() => {
      const s = storageSuDisco(userData);
      return ['clipboardHistory' in s, 'aiCache' in s];
    }, { timeout: 20000 }).toEqual([false, false]);
    expect(appuntiSuDisco(userData)).toEqual(APPUNTI);
    expect(await dallaCache(app)).toBe(RISPOSTA);
    expect(readFileSync(join(userData, 'cache-risposte.jsonl'), 'utf8')).toContain(RISPOSTA);

    const sicurezza = await scheda(app, shell, 'filo://security/security.html');
    await expect(sicurezza.locator('#sec-clip-list .sn-clip-item')).toHaveCount(50, { timeout: 15000 });
    await expect(sicurezza.locator('#sec-clip-list')).toContainText('appunto numero 0');

    // Un'impostazione cambiata riscrive storage.json, piccolo, e non tocca appunti.json.
    const primaAppunti = statSync(join(userData, 'appunti.json')).mtimeMs;
    await sicurezza.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
    await expect.poll(() => storageSuDisco(userData).settings?.theme, { timeout: 10000 }).toBe('dark');
    expect(statSync(join(userData, 'appunti.json')).mtimeMs).toBe(primaAppunti);
    const peso = statSync(join(userData, 'storage.json')).size;
    expect(peso, `storage.json pesa ${peso} byte`).toBeLessThan(200_000);
    expect(readFileSync(join(userData, 'storage.json'), 'utf8')).not.toContain('appunto numero');
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('esportati e reimportati su un Filo vuoto, gli appunti tornano nel menu Incolla e nella pagina Sicurezza, e la cache risponde', async ({ testServer }) => {
  const origine = cartellaTemporanea('filo-1258-exp-');
  const destino = cartellaTemporanea('filo-1258-imp-');
  const zip = join(origine, 'backup.zip');
  writeFileSync(join(origine, 'storage.json'), JSON.stringify({ settings: { theme: 'light' }, clipboardHistory: APPUNTI, aiCache: CACHE }), 'utf8');
  let { app, shell } = await avvia(origine);
  try {
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, zip);
    const sicurezza = await scheda(app, shell, 'filo://security/security.html');
    await expect(sicurezza.locator('#sec-clip-list .sn-clip-item')).toHaveCount(50, { timeout: 15000 });
    await sicurezza.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip), { timeout: 15000 }).toBe(true);
    const dati = readExportZip(readFileSync(zip)).data;
    expect(dati.clipboardHistory).toEqual(APPUNTI);
    expect(dati.aiCache[chiaveDi(CHIESTA)].text).toBe(RISPOSTA);
    await app.close();

    ({ app, shell } = await avvia(destino));
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
    expect(await dallaCache(app)).toBeNull();
    const vuota = await scheda(app, shell, 'filo://security/security.html');
    await vuota.locator('#sec-import-btn').scrollIntoViewIfNeeded();
    await vuota.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(vuota), { timeout: 15000 }).toContain('backup.zip');
    await clickConfirm(vuota, 'ok');

    // La pagina già aperta si ridisegna da sé: 50 appunti, immagini comprese.
    await expect(vuota.locator('#sec-clip-list .sn-clip-item')).toHaveCount(50, { timeout: 15000 });
    await expect(vuota.locator('#sec-clip-list')).toContainText('appunto numero 49');
    mkdirSync(SHOTS, { recursive: true });
    await vuota.locator('#sec-clip-list').scrollIntoViewIfNeeded();
    await vuota.screenshot({ path: join(SHOTS, 'appunti-dopo-importazione.png') });
    await expect.poll(() => appuntiSuDisco(destino).length, { timeout: 10000 }).toBe(50);
    expect(await dallaCache(app)).toBe(RISPOSTA);

    const sito = await scheda(app, shell, testServer.html('<!doctype html><html><body style="padding:40px"><textarea id="ta" rows="5" cols="60"></textarea></body></html>'));
    await sito.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    const menu = await apriCronologia(app, sito, '#ta');
    expect(menu.voci.map((v) => v.testo)).toContain('appunto numero 0');
    await sito.screenshot({ path: join(SHOTS, 'incolla-dopo-importazione.png') });
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(origine, { recursive: true, force: true });
    rmSync(destino, { recursive: true, force: true });
  }
});

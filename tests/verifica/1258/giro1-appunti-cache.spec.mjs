// Verifica #1258, giro 1: appunti e cache delle risposte fuori dal file dei dati, provati dal lato dell'utente.

import { test, expect, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const immagine = (i) => `data:image/png;base64,${Buffer.concat([PNG, Buffer.alloc(300_000, i)]).toString('base64')}`;
const APPUNTI = Array.from({ length: 50 }, (_, i) => (i % 7 === 2
  ? { type: 'image', dataUrl: immagine(i), description: `ritaglio ${i}`, ts: 1_800_000_000_000 - i * 1000 }
  : { type: 'text', text: `voce copiata ${i} — «àèì» 🙂 <b>x</b>`, ts: 1_800_000_000_000 - i * 1000 }));

const leggiJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (_) { return null; } };
const dimensione = (p) => { try { return statSync(p).size; } catch (_) { return -1; } };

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

async function sicurezza(app, shell) {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://security/'));
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return new URL(w.url()).hostname === 'security'; } catch (_) { return false; } }) || null;
    return !!p;
  }, { timeout: 15000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}

test('un\'impostazione cambiata dopo l\'aggiornamento non riscrive le immagini copiate', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-v1258a-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ settings: { theme: 'light' }, clipboardHistory: APPUNTI }), 'utf8');
  const { app } = await avvia(userData);
  try {
    await expect.poll(() => (leggiJson(join(userData, 'storage.json')) || {}).clipboardHistory === undefined, { timeout: 20000 }).toBe(true);
    await expect.poll(() => (leggiJson(join(userData, 'appunti.json'))?.voci || []).length, { timeout: 10000 }).toBe(50);
    const prima = statSync(join(userData, 'appunti.json')).mtimeMs;
    for (const theme of ['dark', 'light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), theme);
    }
    await expect.poll(() => (leggiJson(join(userData, 'storage.json')) || {}).settings?.theme, { timeout: 10000 }).toBe('dark');
    const testo = readFileSync(join(userData, 'storage.json'), 'utf8');
    expect(testo).not.toContain('data:image');
    expect(testo.length).toBeLessThan(200_000);
    expect(statSync(join(userData, 'appunti.json')).mtimeMs).toBe(prima);
    const voci = await app.evaluate(() => globalThis.__filoAppunti.leggi());
    expect(voci.length).toBe(50);
    expect(voci[2].dataUrl).toBe(APPUNTI[2].dataUrl);
    expect(voci[0].text).toBe(APPUNTI[0].text);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('esporta, svuota, reimporta nello stesso Filo: appunti e risposte tornano, la pagina Sicurezza li mostra', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-v1258b-');
  const zip = join(userData, 'copia.zip');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ clipboardHistory: APPUNTI.slice(0, 12) }), 'utf8');
  const { app, shell } = await avvia(userData);
  try {
    const q = { provider: 'openrouter', model: 'x/y', messages: [{ role: 'user', content: 'ciao' }], action: 'explain' };
    await app.evaluate(async (_e, q) => { await globalThis.SN_AI_CACHE.set({ ...q, text: 'risposta salvata' }); await globalThis.SN_AI_CACHE.scritto(); }, q);
    await app.evaluate(({ dialog }, p) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    }, zip);
    const page = await sicurezza(app, shell);
    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item').count(), { timeout: 15000 }).toBe(12);
    await page.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip) && statSync(zip).size > 0, { timeout: 15000 }).toBe(true);

    await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.CLEAR_CLIPBOARD_HISTORY }));
    await app.evaluate(() => globalThis.SN_AI_CACHE.clear());
    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item:visible').count(), { timeout: 10000 }).toBe(0);
    expect(await app.evaluate(async (_e, q) => (await globalThis.SN_AI_CACHE.get(q)), q)).toBeNull();

    await page.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(page), { timeout: 10000 }).toContain('copia.zip');
    await clickConfirm(page, 'ok');

    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item:visible').count(), { timeout: 15000 }).toBe(12);
    const voci = await app.evaluate(() => globalThis.__filoAppunti.leggi());
    expect(voci.map((v) => v.text || v.description)).toEqual(APPUNTI.slice(0, 12).map((v) => v.text || v.description));
    expect(voci.find((v) => v.type === 'image').dataUrl).toBe(APPUNTI[2].dataUrl);
    expect((await app.evaluate(async (_e, q) => (await globalThis.SN_AI_CACHE.get(q)), q))?.text).toBe('risposta salvata');
    expect(readFileSync(join(userData, 'storage.json'), 'utf8')).not.toContain('data:image');
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('dopo l\'aggiornamento le risposte di chi scriveva la memoria non restano in nessun file, le altre sì', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-v1258d-');
  const RIGA = 'Allergico alle noci';
  const ora = Date.now();
  const voce = (action, text) => ({ text, action, usage: {}, provider: 'openrouter', model: 'm', ts: ora, lastUsed: ora });
  const chiave = (c) => c.repeat(64);
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ aiCache: {
    [chiave('a')]: voce('filo_compact', `PROFILO:\n- ${RIGA}`), [chiave('b')]: voce('filo_lesson', `LEZIONE: ${RIGA}`), [chiave('c')]: voce('filo_chat', 'Ciao Marta'),
  } }), 'utf8');
  const { app } = await avvia(userData);
  try {
    const tutti = () => ['storage.json', 'cache-risposte.jsonl'].map((n) => { try { return readFileSync(join(userData, n), 'utf8'); } catch (_) { return ''; } }).join('\n');
    await expect.poll(() => !tutti().includes(RIGA) && tutti().includes('Ciao Marta'), { timeout: 20_000 }).toBe(true);
    const esp = await app.evaluate(() => globalThis.SN_AI_CACHE.esporta());
    expect(Object.values(esp).map((e) => e.action)).toEqual(['filo_chat']);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('riempita oltre il tetto, la cache resta sotto il tetto e tiene le risposte recenti e quella appena riletta', async () => {
  test.setTimeout(240_000);
  const userData = cartellaTemporanea('filo-v1258c-');
  const { app } = await avvia(userData);
  try {
    const N = 1500;
    const primo = await app.evaluate(async (_e, N) => {
      const C = globalThis.SN_AI_CACHE;
      const testo = (i) => `r${i} `.padEnd(40_000, 'x');
      const q = (i) => ({ provider: 'p', model: 'm', messages: [{ role: 'user', content: `domanda ${i}` }], action: `funzione${i % 12}` });
      globalThis.__v1258q = q;
      for (let i = 0; i < N; i++) {
        await C.set({ ...q(i), text: testo(i) });
        if (i % 50 === 0) await C.get(q(3));
        if (i % 100 === 0) await C.scritto();
      }
      await C.scritto();
      return { tetto: globalThis.SN_CONST.AI_CACHE_MAX_BYTES, file: C.file() };
    }, N);
    const dopo = dimensione(primo.file);
    const esito = await app.evaluate(async (_e, N) => {
      const C = globalThis.SN_AI_CACHE;
      const q = globalThis.__v1258q;
      const recenti = [];
      for (let i = N - 100; i < N; i++) recenti.push(!!(await C.get(q(i))));
      const riletta = !!(await C.get(q(3)));
      const prima = !!(await C.get(q(10)));
      await C.set({ ...q(N), text: 'ultima' });
      await C.riapri();
      const recentiDopo = [];
      for (let i = N - 100; i < N; i++) recentiDopo.push(!!(await C.get(q(i))));
      await C.scritto();
      return {
        recenti: recenti.filter(Boolean).length, recentiDopo: recentiDopo.filter(Boolean).length,
        riletta, prima, rilettaDopo: !!(await C.get(q(3))), ultima: (await C.get(q(N)))?.text,
      };
    }, N);
    expect(dopo).toBeGreaterThan(primo.tetto / 2);
    expect(dopo).toBeLessThanOrEqual(primo.tetto);
    expect(dimensione(primo.file)).toBeLessThanOrEqual(primo.tetto);
    expect(esito.recenti).toBe(100);
    expect(esito.recentiDopo).toBe(100);
    expect(esito.prima).toBe(false);
    expect(esito.riletta).toBe(true);
    expect(esito.rilettaDopo).toBe(true);
    expect(esito.ultima).toBe('ultima');
    expect((leggiJson(join(userData, 'storage.json')) || {}).aiCache).toBeUndefined();
    expect(dimensione(join(userData, 'storage.json'))).toBeLessThan(200_000);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

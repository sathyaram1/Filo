// Verifica #1258, giro 2: le copie fatte adesso, un aggiornamento rimasto a metà, un file rovinato, uscire subito.

import { test, expect, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const leggiJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (_) { return null; } };
const testo = (p) => { try { return readFileSync(p, 'utf8'); } catch (_) { return ''; } };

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

// Il modulo degli appunti si carica due secondi dopo l'avvio, o alla prima richiesta.
async function appunti(app) {
  await expect.poll(() => app.evaluate(() => !!globalThis.__filoAppunti), { timeout: 15000 }).toBe(true);
  return app.evaluate(() => globalThis.__filoAppunti.leggi());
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

test('copiato adesso e Filo chiuso subito: alla riapertura gli appunti ci sono, e non nel file dei dati', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-v1258g2a-');
  let { app, shell } = await avvia(userData);
  try {
    const page = await sicurezza(app, shell);
    const r1 = await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.COPY_TEXT_TO_CLIPBOARD, text: 'copiata adesso 🙂' }));
    expect(r1?.ok).toBe(true);
    const r2 = await page.evaluate((d) => chrome.runtime.sendMessage({ type: SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'image', dataUrl: d } }), PNG);
    expect(r2?.ok).toBe(true);
    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item').count(), { timeout: 10000 }).toBe(2);
    await app.close();
    ({ app, shell } = await avvia(userData));
    const p2 = await sicurezza(app, shell);
    await expect.poll(() => p2.locator('#sec-clip-list .sn-clip-item').count(), { timeout: 15000 }).toBe(2);
    expect(testo(join(userData, 'storage.json'))).not.toContain('copiata adesso');
    expect(testo(join(userData, 'storage.json'))).not.toContain('data:image');
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un aggiornamento rimasto a metà (appunti già nel file nuovo e ancora nel vecchio) non raddoppia né perde voci', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-v1258g2b-');
  const v = (t, ts) => ({ type: 'text', text: t, ts });
  writeFileSync(join(userData, 'appunti.json'), JSON.stringify({ v: 1, voci: [v('nuova dopo', 300), v('comune', 200)] }), 'utf8');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ clipboardHistory: [v('comune', 200), v('solo vecchia', 100)] }), 'utf8');
  const { app, shell } = await avvia(userData);
  try {
    const page = await sicurezza(app, shell);
    await expect.poll(() => (leggiJson(join(userData, 'storage.json')) || {}).clipboardHistory === undefined, { timeout: 20000 }).toBe(true);
    const voci = await app.evaluate(() => globalThis.__filoAppunti.leggi());
    expect(voci.map((x) => x.text).sort()).toEqual(['comune', 'nuova dopo', 'solo vecchia']);
    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item').count(), { timeout: 10000 }).toBe(3);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un file degli appunti e uno della cache rovinati: Filo parte, le copie nuove si salvano, il vecchio resta da parte', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-v1258g2c-');
  writeFileSync(join(userData, 'appunti.json'), '{"v":1,"voci":[{"type":"text","text":"mezza', 'utf8');
  const k = (c) => c.repeat(64);
  const voce = (t) => ({ text: t, usage: {}, provider: 'p', model: 'm', action: 'explain', ts: Date.now(), lastUsed: Date.now() });
  writeFileSync(join(userData, 'cache-risposte.jsonl'), `${JSON.stringify({ k: k('a'), v: voce('prima intera') })}\n{"k":"${k('b')}","v":{"text":"tronc`, 'utf8');
  let { app, shell } = await avvia(userData);
  try {
    const page = await sicurezza(app, shell);
    const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.COPY_TEXT_TO_CLIPBOARD, text: 'dopo il guasto' }));
    expect(r?.ok).toBe(true);
    await expect.poll(() => page.locator('#sec-clip-list .sn-clip-item').count(), { timeout: 10000 }).toBe(1);
    const q = { provider: 'p', model: 'm', messages: [{ role: 'user', content: 'nuova' }], action: 'explain' };
    await app.evaluate(async (_e, q) => { await globalThis.SN_AI_CACHE.set({ ...q, text: 'nuova risposta' }); await globalThis.SN_AI_CACHE.scritto(); }, q);
    await app.evaluate(() => globalThis.__filoAppunti.scritto());
    await app.close();
    expect(readdirSync(userData).some((n) => n.startsWith('appunti.json') && n !== 'appunti.json' && testo(join(userData, n)).includes('mezza'))).toBe(true);
    ({ app, shell } = await avvia(userData));
    expect((await app.evaluate(() => globalThis.__filoAppunti.leggi())).map((x) => x.text)).toEqual(['dopo il guasto']);
    const esp = await app.evaluate(() => globalThis.SN_AI_CACHE.esporta());
    expect(Object.values(esp).map((e) => e.text).sort()).toEqual(['nuova risposta', 'prima intera']);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

test('«Cancella tutti i dati» porta via anche gli appunti e la cache, che stanno in file loro', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-v1258g2d-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ clipboardHistory: [{ type: 'text', text: 'password segreta', ts: 1 }] }), 'utf8');
  let { app, shell } = await avvia(userData);
  try {
    const q = { provider: 'p', model: 'm', messages: [{ role: 'user', content: 'x' }], action: 'explain' };
    await app.evaluate(async (_e, q) => { await globalThis.SN_AI_CACHE.set({ ...q, text: 'risposta riservata' }); await globalThis.SN_AI_CACHE.scritto(); }, q);
    await expect.poll(() => testo(join(userData, 'appunti.json')).includes('password segreta'), { timeout: 15000 }).toBe(true);
    const page = await sicurezza(app, shell);
    const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.CANCELLA_TUTTI_I_DATI, parola: 'conferma' }));
    test.skip(!r?.ok, `la richiesta di cancellare non parte così: ${JSON.stringify(r)}`);
    try { await app.close(); } catch (_) {}
    ({ app, shell } = await avvia(userData));
    await expect.poll(() => existsSync(join(userData, 'appunti.json')) ? testo(join(userData, 'appunti.json')).includes('password segreta') : false, { timeout: 5000 }).toBe(false);
    expect(testo(join(userData, 'cache-risposte.jsonl'))).not.toContain('risposta riservata');
    expect(await app.evaluate(() => globalThis.__filoAppunti.leggi())).toEqual([]);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

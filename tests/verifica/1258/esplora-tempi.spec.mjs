// Esplorazione, da cancellare: quanto costa la prima lettura di appunti e cache pieni subito dopo l'avvio.
import { test, expect, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('tempi', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-v1258t-');
  const voci = Array.from({ length: 50 }, (_, i) => ({ type: 'image', dataUrl: `data:image/png;base64,${Buffer.concat([PNG, Buffer.alloc(600_000, i)]).toString('base64')}`, ts: 1e12 - i }));
  writeFileSync(join(userData, 'appunti.json'), JSON.stringify({ v: 1, voci }), 'utf8');
  const righe = [];
  const ora = Date.now();
  for (let i = 0; i < 9000; i++) righe.push(JSON.stringify({ k: i.toString(16).padStart(64, '0'), v: { text: 'x'.repeat(2500), usage: {}, provider: 'p', model: 'm', action: `f${i % 45}`, ts: ora, lastUsed: ora } }));
  writeFileSync(join(userData, 'cache-risposte.jsonl'), `${righe.join('\n')}\n`, 'utf8');
  const t0 = Date.now();
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  const avvio = Date.now() - t0;
  try {
    const t = await app.evaluate(async () => {
      const a = Date.now();
      const req = typeof require === 'function' ? require : process.mainModule.require;
      const v = await req('/tmp/filo-lavori/1/src/main/services/cronologiaAppunti.js').leggi();
      const b = Date.now();
      await globalThis.SN_AI_CACHE.get({ provider: 'p', model: 'm', messages: [], action: 'f1' });
      const c = Date.now();
      await globalThis.SN_AI_CACHE.get({ provider: 'p', model: 'm', messages: [{ role: 'user', content: 'y' }], action: 'f1' });
      const d = Date.now();
      await globalThis.SN_AI_CACHE.set({ provider: 'p', model: 'm', messages: [{ role: 'user', content: 'z' }], action: 'f1', text: 'nuova' });
      const e = Date.now();
      return { appunti: b - a, n: v.length, primaGet: c - b, secondaGet: d - c, set: e - d };
    });
    console.log('TEMPI', JSON.stringify({ avvio, ...t }));
    expect(t.n).toBe(50);
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

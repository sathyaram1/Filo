// #1541, #1872 — le risposte che le versioni di prima hanno messo in cache per chi scrive la memoria se ne vanno
// all'apertura di Filo, senza aspettare un «dimentica». La cache sta in storage.json, scritta prima di avviare.

import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RIGA = 'È vegetariano';

test('all’apertura la cache perde le risposte di chi scriveva la memoria, e tiene le altre', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-cache-memoria-');
  const ora = Date.now();
  const voce = (action, text) => ({ text, action, usage: {}, provider: 'openrouter', model: 'm', ts: ora, lastUsed: ora });
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ aiCache: {
    a: voce('filo_compact', `PROFILO:\n- ${RIGA}`), b: voce('filo_lesson', `LEZIONE: ${RIGA}`), c: voce('filo_chat', 'Ciao Marta'),
  } }), 'utf8');
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  try {
    // Nessuno chiede niente: la pulizia parte da sola all'avvio, e la riga sparisce dal file.
    await expect.poll(() => {
      try { return readFileSync(join(userData, 'storage.json'), 'utf8').includes(RIGA); } catch (_) { return true; }
    }, { timeout: 20_000 }).toBe(false);
    const cache = JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8')).aiCache || {};
    expect(Object.values(cache).map((e) => e.action)).toEqual(['filo_chat']);
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

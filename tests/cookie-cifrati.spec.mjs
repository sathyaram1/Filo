// #1067 — Col fusibile dei cookie cifrati acceso nel pacchetto, chi aggiorna da una versione senza resta collegato ai
// suoi siti: i cookie scritti in chiaro si rileggono, quelli nuovi finiscono cifrati sul disco. Si prova sul motore di
// Electron di questa versione, una copia col solo fusibile dei cookie girato, e un'app minima che usa la sessione.

import { test, expect } from '@playwright/test';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { argomentiScala } from './helpers/scala.mjs';

const require = createRequire(import.meta.url);
const APP = join(import.meta.dirname, 'fixtures', 'profilo-cookie', 'main.js');
const SITO = 'https://posta.esempio.it';

// Il motore delle prove e una sua copia col fusibile dei cookie come nella fila del pacchetto.
async function motori(dir) {
  const { FILA } = require('../src/shared/fusibiliDelPacchetto.js');
  const bin = require('electron');
  const relativo = readFileSync(join(dirname(require.resolve('electron/package.json')), 'path.txt'), 'utf8').trim();
  const dist = bin.slice(0, bin.length - relativo.length);
  const copia = join(dir, 'motore');
  cpSync(dist, copia, { recursive: true, verbatimSymlinks: true });
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');
  const cifrato = join(copia, relativo);
  await flipFuses(cifrato, {
    version: FuseVersion.V1,
    [FuseV1Options.EnableCookieEncryption]: FILA.EnableCookieEncryption,
    resetAdHocDarwinSignature: process.platform === 'darwin',
  });
  return { chiaro: bin, cifrato };
}

// L'app minima non parla con nessun servizio; NODE_ENV e i servizi chiusi valgono come per ogni lancio delle prove.
async function conSessione(eseguibile, profilo, fn) {
  const app = await electron.launch({
    executablePath: eseguibile,
    args: [...argomentiScala, APP],
    env: { ...process.env, NODE_ENV: 'test', FILO_SERVIZI_CHIUSI: '1', PROFILO_COOKIE: profilo },
  });
  try { return await fn(app); } finally { await app.close(); }
}

// Le righe della tabella dei cookie sul disco: valore in chiaro e inizio del valore cifrato.
async function righeSulDisco(profilo) {
  let sqlite;
  try { sqlite = await import('node:sqlite'); } catch (_) { return null; }
  const file = [join(profilo, 'Network', 'Cookies'), join(profilo, 'Cookies')].find((f) => existsSync(f));
  if (!file) return [];
  const db = new sqlite.DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare("SELECT name, value, length(encrypted_value) AS lunghezza, substr(CAST(encrypted_value AS TEXT), 1, 3) AS prefisso FROM cookies").all();
  } finally { db.close(); }
}

test('un profilo con siti collegati da una versione senza cifratura resta collegato, e i cookie nuovi si cifrano', async () => {
  test.setTimeout(180_000);
  const dir = cartellaTemporanea('cookie-cifrati-');
  try {
    const { chiaro, cifrato } = await motori(dir);
    const profilo = join(dir, 'profilo');
    const scadenza = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;

    await conSessione(chiaro, profilo, (app) => app.evaluate(async ({ session }, [url, exp]) => {
      await session.defaultSession.cookies.set({ url, name: 'accesso', value: 'sessione-di-prima', expirationDate: exp, secure: true });
      await session.defaultSession.cookies.flushStore();
    }, [SITO, scadenza]));
    const prima = await righeSulDisco(profilo);
    if (prima) expect(prima.find((r) => r.name === 'accesso')?.value, 'senza il fusibile il cookie sta in chiaro').toBe('sessione-di-prima');

    const letti = await conSessione(cifrato, profilo, (app) => app.evaluate(async ({ session }, [url, exp]) => {
      const vecchi = await session.defaultSession.cookies.get({ url, name: 'accesso' });
      await session.defaultSession.cookies.set({ url, name: 'nuovo', value: 'sessione-di-dopo', expirationDate: exp, secure: true });
      await session.defaultSession.cookies.flushStore();
      return vecchi.map((c) => c.value);
    }, [SITO, scadenza]));
    expect(letti, 'dopo l\'aggiornamento il sito collegato non riconosce più l\'utente').toEqual(['sessione-di-prima']);

    const dopo = await righeSulDisco(profilo);
    test.skip(dopo === null, 'node:sqlite manca in questo Node: il disco non si legge');
    const nuovo = dopo.find((r) => r.name === 'nuovo');
    expect(nuovo, 'il cookie nuovo non è arrivato sul disco').toBeTruthy();
    expect(nuovo.value, 'col fusibile acceso un cookie nuovo finisce in chiaro sul disco').toBe('');
    expect(nuovo.lunghezza).toBeGreaterThan(3);
    expect(nuovo.prefisso).toMatch(/^v1\d$/);
  } finally { togliCartella(dir); }
});

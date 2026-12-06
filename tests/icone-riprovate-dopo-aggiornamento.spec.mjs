// #1273.2 — un'icona che non è arrivata per un guasto passeggero torna da sola quando il sito risponde: anche quella che la
// 0.3.0 aveva già segnato «senza icona», e quella chiesta da un Wi-Fi col portale d'accesso. I siti sono un server locale.
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOMI = ['tornato.test', 'dietro-portale.test', 'login.portale.test'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');

async function sito() {
  const stato = { portale: true, richieste: [] };
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    stato.richieste.push(`${host}${req.url}`);
    const porta = server.address().port;
    if (host === 'login.portale.test') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>Accedi al Wi-Fi</title><h1>Accedi per navigare</h1>');
    } else if (host === 'dietro-portale.test' && stato.portale) {
      res.writeHead(302, { location: `http://login.portale.test:${porta}/accedi` });
      res.end();
    } else if (req.url === '/favicon.ico') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(PNG);
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { stato, porta: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=${NOMI.map((n) => `MAP ${n} 127.0.0.1`).join(', ')}`, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return app;
}

const iconaDi = (app, id) => app.evaluate(async (_, i) => ((await globalThis.SN_SAVED_PAGES.list()).find((p) => p.id === i) || {}).favicon || '', id);

test('una pagina salvata che la versione già uscita ha segnato senza icona dopo un guasto passeggero riprende l\'icona quando il sito risponde', async () => {
  test.setTimeout(90_000);
  const s = await sito();
  const userData = cartellaTemporanea('filo-v1273-2-r1-');
  mkdirSync(userData, { recursive: true });
  // Com'è sul disco di chi ha la versione uscita: al suo unico tentativo il sito rispondeva 503, e la voce è rimasta segnata.
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    savedPages: [{ id: 'p1', url: `http://tornato.test:${s.porta}/articolo`, title: 'Il sito era giù un momento', favicon: '', iconaMancante: true, savedAt: '2026-10-25T10:00:00.000Z' }],
  }), 'utf8');
  let app = null;
  try {
    app = await avvia(userData);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    await expect.poll(() => iconaDi(app, 'p1'), { timeout: 20_000, message: 'l\'icona non è tornata: la carta resta col globo' }).toMatch(/^filo:\/\/icone\//);
  } finally {
    if (app) await chiudiApp(app);
    await s.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un link salvato mentre il Wi-Fi porta al portale d\'accesso riprende l\'icona quando la rete esce davvero', async () => {
  test.setTimeout(90_000);
  const s = await sito();
  const userData = cartellaTemporanea('filo-v1273-2-r2-');
  mkdirSync(userData, { recursive: true });
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    savedPages: [{ id: 'p2', url: `http://dietro-portale.test:${s.porta}/ricetta`, title: 'Salvato dal treno', favicon: '', savedAt: '2026-12-01T10:00:00.000Z' }],
  }), 'utf8');
  let app = null;
  try {
    app = await avvia(userData);
    await app.evaluate(() => globalThis.__filoIconeVecchie.completa());
    console.log('SONDA', JSON.stringify(await app.evaluate(async ({ session }, u) => { const r = await session.defaultSession.fetch(u, { credentials: 'omit', redirect: 'manual' }); return { red: r.redirected, url: r.url, st: r.status, type: r.type, loc: r.headers.get('location') }; }, `http://dietro-portale.test:${s.porta}/favicon.ico`)),
      JSON.stringify(await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).find((p) => p.id === 'p2'))));
    expect(s.stato.richieste.some((r) => r.startsWith('login.portale.test')), 'la richiesta dell\'icona doveva finire sul portale').toBe(true);
    // Il portale sparisce, e passa più di una settimana: il tetto dei riprovi.
    s.stato.portale = false;
    await app.evaluate(() => globalThis.__filoIconeVecchie.crea({ adesso: () => Date.now() + 8 * 24 * 60 * 60 * 1000 }).completa());
    await expect.poll(() => iconaDi(app, 'p2'), { timeout: 20_000, message: 'la pagina del portale è stata presa per «il sito non ha icona»' }).toMatch(/^filo:\/\/icone\//);
  } finally {
    if (app) await chiudiApp(app);
    await s.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

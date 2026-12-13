// #3166 giro 1: il numero e l'attesa che il server manda oltre un tetto devono arrivare a chi lancia il comando del
// canale, non fermarsi nella risposta. Server finto in locale, come nei test del canale.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DETTAGLIO = 'oltre 6 biglietti al minuto per questa routine: riprova fra 10 s';

async function conServerCheFrena(fn) {
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, reason: 'rate_limited', detail: DETTAGLIO, riprovaFraMs: 10000 }));
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try { return await fn(`http://127.0.0.1:${srv.address().port}`); } finally { srv.close(); }
}

function lancia(base, args) {
  const env = { ...process.env, FILO_ROUTINE_API: base };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((ok) => {
    execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...args], { cwd: REPO, env, timeout: 60000 },
      (err, stdout, stderr) => ok({ code: err ? err.code : 0, testo: `${stdout}\n${stderr}` }));
  });
}

test('r1 chi chiede un biglietto oltre il tetto della routine legge il numero e fra quanto riprovare', async () => {
  const r = await conServerCheFrena((base) => lancia(base, ['ticket', 'parola-finta', '--json']));
  expect(r.testo, r.testo).toContain('riprova fra 10 s');
});

test('r1 chi segna sporco il biglietto oltre il tetto legge il numero e fra quanto riprovare', async () => {
  const r = await conServerCheFrena((base) => lancia(base, ['sporca', '--ticket', 'bigliettoFintoDelGiro3166abc', 'letto il web']));
  expect(r.code, r.testo).toBe(4);
  expect(r.testo).toContain('riprova fra 10 s');
});

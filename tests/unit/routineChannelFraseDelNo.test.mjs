// #3166: il numero e l'attesa che il server mette accanto al motivo di un no (un tetto di frequenza) arrivano a chi
// lancia il comando del canale, non si fermano nella risposta. Server finto in locale per la riga di comando.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { work, immagine, heartbeat, release, motivoDetto } = await import('../../scripts/routine-channel.mjs');

const DETTAGLIO = 'oltre 6 biglietti al minuto per questa routine: riprova fra 10 s';
const TETTO = { ok: false, reason: 'rate_limited', detail: DETTAGLIO, riprovaFraMs: 10000 };
const frena = async () => ({ status: 429, ok: false, text: async () => JSON.stringify(TETTO) });
const quiet = { sleep: async () => {}, fetchImpl: frena };

async function conServerCheFrena(fn, no = TETTO) {
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => { res.writeHead(429, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(no)); });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try { return await fn(`http://127.0.0.1:${srv.address().port}`); } finally { srv.close(); }
}

function lancia(base, args) {
  // Un biglietto dato scriverebbe nelle impostazioni utente: le sue restano quelle della prova.
  const env = { ...process.env, FILO_ROUTINE_API: base, CLAUDE_CONFIG_DIR: cartellaTemporanea('frase-del-no-') };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((ok) => {
    execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...args], { cwd: REPO, env, timeout: TETTO_ATTESA_MS },
      (err, stdout, stderr) => ok({ code: err ? err.code : 0, testo: `${stdout}\n${stderr}` }));
  });
}

test('un biglietto rifiutato da un tetto che non si aspetta stampa il motivo del server, ed esce come guasto', async () => {
  const totale = { ok: false, reason: 'rate_limited', detail: 'oltre 6 biglietti in tutto: aspettare non le rinnova' };
  const r = await conServerCheFrena((base) => lancia(base, ['ticket', 'parola-finta', '--json']), totale);
  assert.equal(r.code, 3, r.testo);
  assert.match(r.testo, /rate_limited: oltre 6 biglietti in tutto: aspettare non le rinnova/, r.testo);
});

test('chi segna sporco il biglietto oltre il tetto legge il numero e fra quanto riprovare', async () => {
  const r = await conServerCheFrena((base) => lancia(base, ['sporca', '--ticket', 'bigliettoFintoDelGiro3166abc', 'letto il web']));
  assert.equal(r.code, 4, r.testo);
  assert.match(r.testo, /RIFIUTATO dal server: rate_limited: .*riprova fra 10 s/, r.testo);
});

test('ritiro del lavoro, immagine, battito e rilascio portano la frase del server fino alla riga stampata', async () => {
  for (const [nome, r] of [
    ['lavoro', await work('tkt', quiet)],
    ['immagine', await immagine('tkt', 's1', quiet)],
    ['battito', await heartbeat('tkt', quiet)],
    ['rilascio', await release('tkt', '', quiet)],
  ]) {
    assert.equal(motivoDetto(r), `rate_limited: ${DETTAGLIO}`, nome);
  }
});

test('senza frase del server resta il solo motivo', () => {
  assert.equal(motivoDetto({ reason: 'dead_ticket' }), 'dead_ticket');
  assert.equal(motivoDetto({ reason: 'dead_ticket', body: {} }), 'dead_ticket');
});

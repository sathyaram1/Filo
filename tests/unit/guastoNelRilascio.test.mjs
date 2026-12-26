// #1790 (#1781): un guasto dell'ambiente non è una domanda. Ogni ruolo che lavora lo dichiara nel rilascio col gruppo
// fisso e il messaggio esatto, e il lavoro resta fermo finché il manutentore non lo sblocca (#1959.1: niente fermo
// globale); nessun modello di domanda di guasto resta nei testi, e
// il canale rifiuta la vecchia fermata `design` + `guasto` prima del server. Canale finto su HTTP locale.

import '../helpers/senzaSessione.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const RUOLI = join(ROOT, 'routines', 'roles');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

const SEZIONE = "## Un guasto dell'ambiente si dichiara nel rilascio";
const BIGLIETTO = 'g'.repeat(43);
const CARTELLA = cartellaTemporanea('filo-guasto-rilascio-');
const piatto = (s) => s.replace(/\s+/g, ' ');

// #1959.1: dal 31/10 un guasto ferma solo il suo lavoro, finché il manutentore non lo sblocca.
test('i messaggi del canale descrivono il fermo del solo lavoro, non del giro', async () => {
  const VECCHIO = /smette di dare lavoro|periodo di\s+rispetto|àncora giornaliera|il lavoro torna in coda da sé|dichiarano al canale\s+nel rilascio\)|torna in coda sul suo ramo\./;
  const canale = readFileSync(join(ROOT, 'scripts', 'routine-channel.mjs'), 'utf8');
  assert.doesNotMatch(canale, VECCHIO);
  assert.doesNotMatch(canale.replace(/\/\/|\*/g, ' ').replace(/\s+/g, ' '), /il giro si deve fermare|questo giro non può lavorare/);
  const { fermataSenzaDomanda } = await import('../../scripts/routine-channel.mjs');
  assert.match(fermataSenzaDomanda('status', { status: 'design', reason: 'guasto' }), /arriva al manutentore, che sblocca il lavoro quando la causa è passata/);
});

let server;
let base = '';
let arrivate = [];

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      arrivate.push({ path: req.url, body: JSON.parse(raw || '{}') });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, num: '#1790', reply: { outcome: 'stop', status: 'design', domanda: 'D-12' } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await new Promise((r) => server.close(r)); });

function canale(args) {
  return new Promise((resolve) => {
    const env = { ...process.env, FILO_ROUTINE_API: base, FILO_ROUTINE_TICKET: '', FILO_ADMIN_REFRESH_TOKEN: '' };
    execFile(process.execPath, [join(ROOT, 'scripts', 'routine-channel.mjs'), ...args], { env, encoding: 'utf8', timeout: TETTO_ATTESA_MS },
      (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }));
  });
}

test('la vecchia fermata del guasto si ferma prima del server, con o senza domanda, e dice di dichiararlo nel rilascio', async () => {
  const file = join(CARTELLA, 'guasto.json');
  writeFileSync(file, JSON.stringify({
    titolo: 'Il clone del server viene respinto', priorita: 'bloccante', gruppo: 'guasto: filo-security',
    opzioni: [
      { testo: 'Riprendere dopo', pro: 'Niente perso.', contro: 'Aspetta.', azione: { tipo: 'riprendi', feedbackId: 'f1' } },
      { testo: 'Archiviare', pro: 'Coda libera.', contro: 'Si perde.', azione: { tipo: 'archivia', feedbackId: 'f1' } },
    ],
    consiglio: { opzione: 0, perche: 'Il guasto passa.' },
  }), 'utf8');
  for (const coda of [[], ['--domanda', file]]) {
    arrivate = [];
    const r = await canale(['deliver', BIGLIETTO, 'status', '--status', 'design', '--reason', 'guasto', '--notes', 'Guasto: guasto: filo-security.', ...coda]);
    assert.equal(r.code, 1, r.stdout);
    assert.match(r.stderr, /Un guasto non è una fermata e non è una domanda/);
    assert.match(r.stderr, /release <biglietto> --role <il tuo ruolo> --guasto "<gruppo>: <il messaggio esatto>"/);
    assert.equal(arrivate.length, 0, 'il canale non è stato chiamato');
  }
});

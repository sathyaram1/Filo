// Dentro una prova il canale delle routine non chiama il server vero (#2855): le prove di dispatch mandavano verdetto e
// controllo di sicurezza con un biglietto finto, e il registro del server contava centinaia di 401 bad_ticket al giorno.
// Un server finto passato con FILO_ROUTINE_API resta raggiungibile.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const DISPATCH = fileURLToPath(new URL('../../scripts/dispatch.mjs', import.meta.url));
const PRODUZIONE = /cloudfunctions\.net/;

test('call: col server vero e dentro una prova non parte nessuna richiesta, e l\'esito dice che non è mai partita', async () => {
  const prima = globalThis.fetch;
  const viste = [];
  // Si chiama «fetch» come quello di Node, e non è passato a call(): per il canale è il fetch vero di una sessione.
  globalThis.fetch = async function fetch(url) { viste.push(String(url)); return new Response('{"ok":false,"reason":"bad_ticket"}', { status: 401 }); };
  try {
    assert.ok(process.env.NODE_TEST_CONTEXT, 'il file gira sotto node --test');
    const { call } = await import('../../scripts/routine-channel.mjs');
    const r = await call('routineDeliver', { ticket: 'biglietto-finto', intent: 'verdict' }, { sleep: async () => {} });
    assert.deepEqual(viste, [], 'nessuna richiesta verso il server vero');
    assert.equal(r.status, 0);
    assert.equal(r.forseArrivata, false, 'una richiesta mai partita non lascia l\'esito ignoto');
    assert.equal(r.body.detail, 'niente server vero dentro una prova');
  } finally {
    globalThis.fetch = prima;
  }
});

test('dispatch --record-verifier e --record-secaudit dentro una prova: niente arriva al server vero', () => {
  const sandbox = cartellaTemporanea('filo-2855-repo-');
  const fuori = cartellaTemporanea('filo-2855-fuori-');
  try {
    const g = (args) => spawnSync('git', args, { cwd: sandbox, encoding: 'utf8' });
    g(['init', '-q', '--initial-branch=main']);
    g(['config', 'user.email', 't@t']); g(['config', 'user.name', 't']);
    writeFileSync(resolve(sandbox, 'base.txt'), 'base\n', 'utf8');
    g(['add', '-A']); g(['commit', '-qm', 'base']);
    const NOTA = resolve(fuori, 'nota.md');
    writeFileSync(NOTA, 'Letto il diff riga per riga: solo CSS e un test. Niente di sospetto.', 'utf8');
    // Il gancio registra ogni richiesta che il processo figlio manda, e risponde come il server vero a un biglietto finto.
    // Si chiama «fetch» come quello di Node: per dispatch è il fetch della sessione.
    const LOG = resolve(fuori, 'richieste.log');
    const GANCIO = resolve(fuori, 'gancio.mjs');
    writeFileSync(GANCIO, [
      "import { appendFileSync } from 'node:fs';",
      'globalThis.fetch = async function fetch(url) {',
      `  appendFileSync(${JSON.stringify(LOG)}, String(url) + '\\n');`,
      "  return new Response('{\"ok\":false,\"reason\":\"bad_ticket\"}', { status: 401, headers: { 'content-type': 'application/json' } });",
      '};',
    ].join('\n'), 'utf8');
    const env = {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import ${pathToFileURL(GANCIO).href}`.trim(),
      FILO_REPO_ROOT: sandbox,
      FILO_TOOLS_ROOT: sandbox,
      FILO_DISPATCH_STATE_DIR: resolve(fuori, 'stato'),
      FILO_NO_BEAT: '1',
      FILO_ROUTINE_TICKET: 'biglietto-finto',
    };
    delete env.FILO_ROUTINE_API;
    const lancia = (args) => spawnSync(process.execPath, [DISPATCH, ...args], { env, cwd: sandbox, encoding: 'utf8' });

    const verdetto = lancia(['--record-verifier', 'ID1',
      'Provato ad aprire la pagina e a salvare con il titolo vuoto: funziona tutto, non ho trovato niente da segnalare.']);
    assert.notEqual(verdetto.status, 1, `la critica passa i controlli locali: ${verdetto.stderr}`);
    const sicurezza = lancia(['--record-secaudit', 'ID1', 'pass', '--nota', NOTA]);
    assert.notEqual(sicurezza.status, 1, `il pass con la nota passa i controlli locali: ${sicurezza.stderr}`);

    const richieste = existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : [];
    assert.deepEqual(richieste.filter((u) => PRODUZIONE.test(u)), [], 'nessuna consegna verso il server vero');
  } finally {
    togliCartella(sandbox);
    togliCartella(fuori);
  }
});

test('un server finto dato con FILO_ROUTINE_API riceve la consegna anche dentro una prova', async () => {
  const corpi = [];
  const server = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      corpi.push({ url: req.url, body: JSON.parse(b || '{}') });
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end('{"ok":false,"reason":"bad_ticket"}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const { port } = server.address();
    const figlio = spawn(process.execPath, ['--input-type=module', '-e',
      `import { call } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../../scripts/routine-channel.mjs', import.meta.url))).href)};
       const r = await call('routineDeliver', { ticket: 'biglietto-finto', intent: 'verdict' }, { attempts: 1 });
       process.stdout.write(JSON.stringify(r));`,
    ], { env: { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}` } });
    let out = '';
    figlio.stdout.on('data', (c) => { out += c; });
    const codice = await new Promise((ok) => figlio.on('close', ok));
    assert.equal(codice, 0);
    assert.equal(JSON.parse(out).status, 401);
    assert.deepEqual(corpi.map((c) => [c.url, c.body.intent]), [['/routineDeliver', 'verdict']]);
  } finally {
    server.close();
  }
});

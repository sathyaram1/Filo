// Verifica #2997.2, giro 2: esplorazione del lanciatore degli unit col margine abbassato a 3 secondi.
import { test, expect } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

function corsa(file) {
  const dir = cartellaTemporanea('filo-2997-2-g2-');
  try {
    for (const [nome, corpo] of Object.entries(file)) writeFileSync(join(dir, `${nome}.test.mjs`), corpo);
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '60000', FILO_UNIT_MARGINE_FINITE_MS: String(MARGINE), FILO_UNIT_MARGINE_LAVORO_MS: String(4 * MARGINE) };
    delete env.NODE_TEST_CONTEXT;
    const t0 = Date.now();
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs', '--test-concurrency=8'], { cwd: ROOT, env, encoding: 'utf8', timeout: 4 * 60_000 });
    return { out: `${r.stdout}\n${r.stderr}`, ms: Date.now() - t0 };
  } finally {
    togliCartella(dir);
  }
}

test('esplora', async () => {
  const { out, ms } = corsa({
    // Connessione TCP dimenticata da una prova: avanzo, margine breve atteso.
    'a-tcp-dimenticata': "import { test } from 'node:test';\nimport net from 'node:net';\n"
      + "test('apre e dimentica', () => new Promise((ok) => { const s = net.createServer(() => {}).listen(0, '127.0.0.1', () => { net.connect(s.address().port, '127.0.0.1', ok); s.unref(); }); }));\n",
    // Programma dimenticato da una prova: avanzo, margine breve (riferimento).
    'b-programma-dimenticato': "import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\n"
      + "test('lascia un programma', () => { spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); });\n",
    // Programma avviato da un timer in cima al file: lavoro del file.
    'c-programma-da-timer': "import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\n"
      + "test('prima', () => {});\n"
      + `setTimeout(() => spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', () => test('dopo il programma dal timer', () => {})), 100);\n`,
    // Programma avviato in cima al file da una promessa che una prova risolve.
    'd-programma-da-promessa': "import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\n"
      + "let via; const p = new Promise((ok) => { via = ok; });\n"
      + "test('sblocca', () => { via(); });\n"
      + "await p;\n"
      + `spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', () => test('dopo il programma dalla promessa', () => {}));\n`,
    // fetch in cima al file dopo una prova che ha usato la stessa connessione tenuta viva.
    'e-fetch-riusa': "import { test } from 'node:test';\nimport http from 'node:http';\n"
      + "const s = http.createServer((q, r) => setTimeout(() => r.end('ok'), q.url === '/lento' ? " + (2 * MARGINE) + " : 0)).listen(0, '127.0.0.1');\n"
      + "await new Promise((ok) => s.once('listening', ok));\nconst u = `http://127.0.0.1:${s.address().port}`;\n"
      + "test('prima', async () => { await (await fetch(u + '/')).text(); });\n"
      + "await new Promise((ok) => setTimeout(ok, 500));\n"
      + "fetch(u + '/lento').then((r) => r.text()).then((t) => { s.close(); s.closeAllConnections(); test('dopo la risposta lenta ' + t, () => {}); });\n",
  });
  console.log(`DURATA ${ms}\n${out.split('\n').filter((r) => /ROSSO|^ok|^not ok|dopo/.test(r)).join('\n')}`);
  expect(out).toMatch(/^ok \d+ - dopo il programma dal timer$/m);
  expect(out).toMatch(/^ok \d+ - dopo il programma dalla promessa$/m);
  expect(out).toMatch(/^ok \d+ - dopo la risposta lenta ok$/m);
  expect(out).toMatch(/b-programma-dimenticato\.test\.mjs ha dato l'esito di tutte le sue prove ma per 3 secondi/);
  expect(out).toMatch(/a-tcp-dimenticata\.test\.mjs ha dato l'esito di tutte le sue prove ma per 3 secondi/);
});

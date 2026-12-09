// Verifica #2997.2, giro 1: un file che registra una prova quando finisce un'attesa da fuori (programma, rete) non si
// chiude come «ha dato l'esito di tutte le sue prove» mentre aspetta. Margine abbassato a 3 secondi.
import { test, expect } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

function corsa(nome, corpo) {
  const dir = cartellaTemporanea('filo-2997-2-g1-');
  try {
    writeFileSync(join(dir, `${nome}.test.mjs`), corpo);
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '60000', FILO_UNIT_MARGINE_FINITE_MS: String(MARGINE), FILO_UNIT_MARGINE_LAVORO_MS: String(4 * MARGINE) };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 4 * 60_000 });
    return `${r.stdout}\n${r.stderr}`;
  } finally {
    togliCartella(dir);
  }
}

test('programma avviato in cima al file, senza attesa: la prova alla sua fine gira', () => {
  const out = corsa('a-programma', "import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\n"
    + "test('subito', () => {});\n"
    + `spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', () => test('dopo il programma', () => {}));\n`);
  expect(out).toMatch(/^ok \d+ - dopo il programma$/m);
  expect(out).not.toMatch(/a-programma\.test\.mjs ha dato l'esito/);
});

test('programma avviato in cima al file mentre una prova gira: la prova alla sua fine gira', () => {
  const out = corsa('b-programma-durante', "import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\n"
    + "test('lunga', () => new Promise((ok) => setTimeout(ok, 2000)));\n"
    + "await new Promise((ok) => setTimeout(ok, 500));\n"
    + `spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', () => test('dopo il programma', () => {}));\n`);
  expect(out).toMatch(/^ok \d+ - dopo il programma$/m);
  expect(out).not.toMatch(/b-programma-durante\.test\.mjs ha dato l'esito/);
});

test('risposta UDP chiesta in cima al file: la prova all\'arrivo gira', async () => {
  const eco = spawn(process.execPath, ['-e', "const s = require('node:dgram').createSocket('udp4');"
    + `s.on('message', (m, r) => setTimeout(() => s.send(m, r.port, r.address), ${2 * MARGINE}));`
    + "s.bind(0, '127.0.0.1', () => console.log('PORTA=' + s.address().port));"], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const porta = await new Promise((ok, no) => {
      let buf = '';
      eco.stdout.on('data', (d) => { buf += d; const m = /PORTA=(\d+)/.exec(buf); if (m) ok(Number(m[1])); });
      eco.once('exit', no);
    });
    expect(porta).toBeGreaterThan(0);
    const out = corsa('c-udp', "import { test } from 'node:test';\nimport dgram from 'node:dgram';\n"
      + "test('subito', () => {});\n"
      + "const s = dgram.createSocket('udp4');\n"
      + "s.on('message', (m) => { s.close(); test('dopo la risposta ' + m, () => {}); });\n"
      + `s.send('eco', ${porta}, '127.0.0.1');\n`);
    expect(out).toMatch(/^ok \d+ - dopo la risposta eco$/m);
    expect(out).not.toMatch(/c-udp\.test\.mjs ha dato l'esito/);
  } finally {
    eco.kill('SIGKILL');
  }
});

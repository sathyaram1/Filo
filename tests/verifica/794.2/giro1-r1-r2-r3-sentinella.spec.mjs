// Verifica #794.2 giro 1: la sentinella delle frasi e dei titoli, sulle forme che la segnalazione chiede di prendere.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STESSO_SENSO, COMMENTO_A_CAPO, TITOLI_CHE_ANNUNCIANO } from './frasi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const formule = () => import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href);

test('r1 le frasi con lo stesso senso di quelle già prese si accendono', async () => {
  const { svela } = await formule();
  expect(STESSO_SENSO.filter((f) => !svela(f).length)).toEqual([]);
});

test('r2 una frase andata a capo in un commento di un file di prova viene nominata dalla camminata', async () => {
  const cartella = join(QUI, 'sonda-a-capo');
  const nome = 'giro1-sonda-a-capo.spec.mjs';
  mkdirSync(cartella, { recursive: true });
  try {
    writeFileSync(join(cartella, nome), `${COMMENTO_A_CAPO}\nexport {};\n`);
    const r = spawnSync(process.execPath, ['--test', '--test-name-pattern=file di prova', 'tests/unit/dispatch.test.mjs'], { cwd: ROOT, encoding: 'utf8' });
    expect(r.stdout + r.stderr).toContain(nome);
  } finally {
    rmSync(cartella, { recursive: true, force: true });
  }
});

test('r3 i titoli che dicono il resto del giro con altre parole sono presi', async () => {
  const { TITOLI } = await formule();
  expect(TITOLI_CHE_ANNUNCIANO.filter((t) => !TITOLI.some((r) => r.test(t)))).toEqual([]);
});

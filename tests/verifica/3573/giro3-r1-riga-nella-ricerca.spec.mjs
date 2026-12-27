// Verifica #3573, giro 3: la prova sta in GiroTreTest.kt. Qui si copia nell'area e Gradle la lancia.
// Prima serve `npm run android:prepara`.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const QUI = join(ROOT, 'tests', 'verifica', '3573', 'GiroTreTest.kt');
const LA = join(ROOT, 'android', 'app', 'src', 'test', 'kotlin', 'red', 'filo', 'app', 'aree', 'ascolto', 'GiroTreTest.kt');
const ESITI = join(ROOT, 'android', 'app', 'build', 'test-results', 'testDebugUnitTest', 'TEST-red.filo.app.aree.ascolto.GiroTreTest.xml');

test.describe.configure({ timeout: 900_000 });

test('r1 la riga del giorno trovata dalla ricerca non offre di copiarla, condividerla o darla a Filo', () => {
  rmSync(ESITI, { force: true });
  copyFileSync(QUI, LA);
  let uscita = '';
  try {
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*GiroTreTest*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    uscita = (r.stdout + r.stderr).slice(-3000);
  } finally { rmSync(LA, { force: true }); }
  expect(existsSync(ESITI), `Gradle non ha provato niente:\n${uscita}`).toBe(true);
  const caso = readFileSync(ESITI, 'utf8').match(/<testcase name="r1_[^"]*"[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/);
  expect(caso, 'la prova non è partita').not.toBeNull();
  expect(caso[1]?.match(/message="([^"]*)"/)?.[1] ?? '').toBe('');
});

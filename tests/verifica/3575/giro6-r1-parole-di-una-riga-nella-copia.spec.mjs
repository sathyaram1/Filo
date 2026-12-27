// L'incontro fra la copia dei dati e le parole di una riga arrivate da main. La prova vera è Giro6Test.kt, qui accanto: gira
// sulla JVM insieme alle prove dell'app, dove entra solo per il tempo della corsa. Prima serve `npm run android:prepara`.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '../../..');
const DENTRO = join(ROOT, 'android/app/src/test/kotlin/red/filo/app/aree/dati/Giro6Test.kt');
const ESITI = join(ROOT, 'android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.dati.Giro6Test.xml');

test('r1 il tocco su una proposta arrivata dalla copia non toglie la frase in attesa di un\'altra domanda', () => {
  test.setTimeout(20 * 60_000);
  rmSync(ESITI, { force: true });
  copyFileSync(join(QUI, 'Giro6Test.kt'), DENTRO);
  let uscita = '';
  try {
    const r = spawnSync('node', [join(ROOT, 'scripts/android.mjs'), 'test', '--tests', '*Giro6Test*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    uscita = `${r.stdout}\n${r.stderr}`.slice(-6000);
  } finally {
    rmSync(DENTRO, { force: true });
  }
  expect(existsSync(ESITI), `la prova sul telefono non è partita:\n${uscita}`).toBe(true);
  const casi = [...readFileSync(ESITI, 'utf8').matchAll(/<testcase name="([^"]*)"[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/g)];
  expect(casi.length).toBe(2);
  for (const [, nome, dentro] of casi) expect.soft(/<failure message="([^"]*)"/.exec(dentro || '')?.[1] ?? null, nome).toBeNull();
});

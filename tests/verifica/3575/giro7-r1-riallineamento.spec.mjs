// Le prove dei giri 5, 6 e 7 in una corsa sola di Gradle: Kotlin sulla JVM, copiate fra le prove dell'app per il tempo della
// corsa. Prima serve `npm run android:prepara`.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '../../..');
const classi = ['Giro5Test', 'Giro6Test', 'Giro7Test'].filter((c) => existsSync(join(QUI, `${c}.kt`)));
const dentro = (c) => join(ROOT, `android/app/src/test/kotlin/red/filo/app/aree/dati/${c}.kt`);
const esiti = (c) => join(ROOT, `android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.dati.${c}.xml`);

test('r1 dati, casa di riserva, proposte e argomenti condivisi insieme', () => {
  test.setTimeout(25 * 60_000);
  let uscita = '';
  for (const c of classi) { rmSync(esiti(c), { force: true }); copyFileSync(join(QUI, `${c}.kt`), dentro(c)); }
  try {
    const r = spawnSync('node', [join(ROOT, 'scripts/android.mjs'), 'test', ...classi.flatMap((c) => ['--tests', `*${c}*`])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    uscita = `${r.stdout}\n${r.stderr}`.slice(-6000);
  } finally {
    for (const c of classi) rmSync(dentro(c), { force: true });
  }
  for (const c of classi) {
    expect(existsSync(esiti(c)), `${c} non è partita:\n${uscita}`).toBe(true);
    for (const [, nome, corpo] of readFileSync(esiti(c), 'utf8').matchAll(/<testcase name="([^"]*)"[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const errore = /<failure message="([^"]*)"/.exec(corpo || '')?.[1] ?? null;
      console.log(errore ? 'ROSSO' : 'verde', c, nome, errore ?? '');
      expect.soft(errore, nome).toBeNull();
    }
  }
});

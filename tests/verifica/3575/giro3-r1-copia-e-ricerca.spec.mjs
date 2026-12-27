// I rilievi del giro 3 sull'app Android. La prova vera è Giro3Test.kt, qui accanto: gira sulla JVM insieme alle prove
// dell'app, dove entra solo per il tempo della corsa. Prima serve `npm run android:prepara`.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '../../..');
const DENTRO = join(ROOT, 'android/app/src/test/kotlin/red/filo/app/aree/dati/Giro3Test.kt');
const ESITI = join(ROOT, 'android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.dati.Giro3Test.xml');

test.describe.configure({ mode: 'default', retries: 0 });

let casi = new Map();
let uscita = '';

test.beforeAll(() => {
  test.setTimeout(15 * 60_000);
  // Dopo un caso rosso Playwright cambia processo e ripassa di qui: la corsa di Gradle resta una.
  const fatta = `${ESITI}.${process.ppid}`;
  if (!existsSync(fatta)) {
    rmSync(ESITI, { force: true });
    copyFileSync(join(QUI, 'Giro3Test.kt'), DENTRO);
    try {
      const r = spawnSync('node', [join(ROOT, 'scripts/android.mjs'), 'test', '--tests', '*Giro3Test*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
      uscita = `${r.stdout}\n${r.stderr}`.slice(-3000);
    } finally {
      rmSync(DENTRO, { force: true });
    }
    if (existsSync(ESITI)) writeFileSync(fatta, '');
  }
  if (!existsSync(ESITI)) return;
  const testo = readFileSync(ESITI, 'utf8');
  casi = new Map([...testo.matchAll(/<testcase name="([^"]*)"[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/g)].map(([, nome, dentro]) => [nome, /<failure message="([^"]*)"/.exec(dentro || '')?.[1] ?? null]));
});

for (const [n, cosa] of [
  [1, 'una copia detta riletta si rimette anche con una riga del filo storta'],
  [2, 'le parole di tutti i giorni trovano «Cancella tutto»'],
]) {
  test(`r${n} ${cosa}`, () => {
    const miei = [...casi].filter(([nome]) => nome.startsWith(`r${n}`));
    expect(miei.length, `la prova sul telefono non è partita:\n${uscita}`).toBeGreaterThan(0);
    for (const [nome, errore] of miei) expect.soft(errore, nome).toBeNull();
  });
}

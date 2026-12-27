// L'incontro fra «Cancella tutto» e la casa di riserva di main. La prova vera è Giro5Test.kt, qui accanto: gira sulla JVM
// insieme alle prove dell'app, dove entra solo per il tempo della corsa. Prima serve `npm run android:prepara`.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '../../..');
const DENTRO = join(ROOT, 'android/app/src/test/kotlin/red/filo/app/aree/dati/Giro5Test.kt');
const ESITI = join(ROOT, 'android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.dati.Giro5Test.xml');

test.describe.configure({ mode: 'default', retries: 0 });

let casi = new Map();
let uscita = '';

test.beforeAll(() => {
  test.setTimeout(20 * 60_000);
  // Dopo un caso rosso Playwright cambia processo e ripassa di qui: la corsa di Gradle resta una.
  const fatta = `${ESITI}.${process.ppid}`;
  if (!existsSync(fatta)) {
    rmSync(ESITI, { force: true });
    copyFileSync(join(QUI, 'Giro5Test.kt'), DENTRO);
    try {
      const r = spawnSync('node', [join(ROOT, 'scripts/android.mjs'), 'test', '--tests', '*Giro5Test*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
      uscita = `${r.stdout}\n${r.stderr}`.slice(-6000);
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
  ['r1', 'la schermata finale di «Cancella tutto» si vede anche se è Android a riaprire Filo come casa'],
  ['r2', 'i blocchi di mesi prima non tornano dopo «Cancella tutto»'],
  ['ok', 'avvisi, casa di riserva e pagina di Filo stanno insieme'],
]) {
  test(`${n} ${cosa}`, () => {
    const miei = [...casi].filter(([nome]) => nome.startsWith(n));
    expect(miei.length, `la prova sul telefono non è partita:\n${uscita}`).toBeGreaterThan(0);
    for (const [nome, errore] of miei) expect.soft(errore, nome).toBeNull();
  });
}

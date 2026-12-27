// I rilievi del giro 1 sull'app Android. La prova vera è Giro1Test.kt, qui accanto: gira sulla JVM insieme alle prove
// dell'app, dove entra solo per il tempo della corsa. Prima serve `npm run android:prepara`.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '../../..');
const DENTRO = join(ROOT, 'android/app/src/test/kotlin/red/filo/app/aree/dati/Giro1Test.kt');
const ESITI = join(ROOT, 'android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.dati.Giro1Test.xml');

test.describe.configure({ mode: 'default', retries: 0 });

let casi = new Map();
let uscita = '';

test.beforeAll(() => {
  test.setTimeout(15 * 60_000);
  // Dopo un caso rosso Playwright cambia processo e ripassa di qui: la corsa di Gradle resta una.
  const fatta = `${ESITI}.${process.ppid}`;
  if (!existsSync(fatta)) {
    rmSync(ESITI, { force: true });
    copyFileSync(join(QUI, 'Giro1Test.kt'), DENTRO);
    try {
      const r = spawnSync('node', [join(ROOT, 'scripts/android.mjs'), 'test', '--tests', '*Giro1Test*'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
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
  [1, 'senza più la copia, «Cancella tutto» propone di salvare'],
  [2, 'un salvataggio finito mentre si era via non si mette davanti a quello dopo'],
  [3, 'un salvataggio chiesto mentre si rimette non si perde in silenzio'],
  [4, 'dopo una rimessa l’ultima notifica di una chat resta quella di adesso'],
  [5, 'una frase in attesa con dentro una chiave non raddoppia'],
  [6, 'se dice che i dati sono come prima, sono come prima'],
]) {
  test(`r${n} ${cosa}`, () => {
    const miei = [...casi].filter(([nome]) => nome.startsWith(`r${n} `));
    expect(miei.length, `la prova sul telefono non è partita:\n${uscita}`).toBeGreaterThan(0);
    for (const [nome, errore] of miei) expect.soft(errore, nome).toBeNull();
  });
}

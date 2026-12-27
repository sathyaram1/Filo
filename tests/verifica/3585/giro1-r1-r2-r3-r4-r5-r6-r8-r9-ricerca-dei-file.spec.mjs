// Verifica di #3585, giro 1. L'app è Kotlin: lo spec copia la prova fra quelle di Android, la lancia una volta e ne legge gli esiti.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const qui = (p) => fileURLToPath(new URL(p, import.meta.url));
const RADICE = qui('../../../');
const COPIA = qui('../../../android/app/src/test/kotlin/red/filo/app/aree/file/Giro1Test.kt');
const ESITI = qui('../../../android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.file.Giro1Test.xml');

test.describe.configure({ mode: 'default' });
let esiti = '';

test.beforeAll(() => {
  test.setTimeout(25 * 60_000);
  // Dopo un rosso Playwright apre un processo nuovo e ripassa di qui: gli esiti di questa corsa ci sono già.
  const corsa = `${ESITI}.${process.ppid}`;
  if (existsSync(corsa)) { esiti = readFileSync(corsa, 'utf8'); return; }
  rmSync(ESITI, { force: true });
  copyFileSync(qui('./Giro1Test.kt'), COPIA);
  try {
    const giro = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*Giro1Test'], { cwd: RADICE, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (!existsSync(ESITI)) throw new Error(`Le prove Android non sono partite:\n${(giro.stdout + giro.stderr).slice(-4000)}`);
    esiti = readFileSync(ESITI, 'utf8');
    writeFileSync(corsa, esiti);
  } finally {
    rmSync(COPIA, { force: true });
  }
});

const CASI = {
  r1: 'le parole di contorno non nascondono file giusti',
  r2: 'le date dette in modo comune si capiscono',
  r3: 'un cognome o una via non diventano un giorno',
  r4: 'il numero di una cifra nel nome conta',
  r5: '«foto da WhatsApp» trova anche quelle di WhatsApp Business',
  r6: 'word, docx ed excel sono tipi di file',
  r8: 'una pagina scritta male non ferma la lettura',
  r9: 'dopo Annulla il documento si ritrova dal suo testo',
};
for (const [caso, cosa] of Object.entries(CASI)) {
  test(`${caso} ${cosa}`, () => {
    const suo = esiti.match(new RegExp(`<testcase name="${caso}"[^>]*?(/>|>[\\s\\S]*?</testcase>)`))?.[0];
    expect(suo, 'la prova è girata').toBeTruthy();
    expect(suo.match(/<failure message="([\s\S]*?)" type/)?.[1] ?? (suo.includes('<failure') ? suo.slice(0, 600) : '')).toBe('');
  });
}

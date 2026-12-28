// Verifica di #3585, giro 2. L'app è Kotlin: lo spec copia la prova fra quelle di Android, la lancia una volta e ne legge gli esiti.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const qui = (p) => fileURLToPath(new URL(p, import.meta.url));
const RADICE = qui('../../../');
const COPIA = qui('../../../android/app/src/test/kotlin/red/filo/app/aree/file/Giro2Test.kt');
const ESITI = qui('../../../android/app/build/test-results/testDebugUnitTest/TEST-red.filo.app.aree.file.Giro2Test.xml');

test.describe.configure({ mode: 'default' });
let esiti = '';

test.beforeAll(() => {
  test.setTimeout(25 * 60_000);
  // Dopo un rosso Playwright apre un processo nuovo e ripassa di qui: gli esiti di questa corsa ci sono già.
  const corsa = `${ESITI}.${process.ppid}`;
  if (existsSync(corsa)) { esiti = readFileSync(corsa, 'utf8'); return; }
  rmSync(ESITI, { force: true });
  copyFileSync(qui('./Giro2Test.kt'), COPIA);
  try {
    const giro = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*Giro2Test'], { cwd: RADICE, encoding: 'utf8', maxBuffer: 1 << 28 });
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
  r3: 'una via che si chiama Verdi non diventa venerdì',
  r4: 'il numero di una cifra nel nome conta',
  r5: '«foto da WhatsApp» trova anche quelle di WhatsApp Business',
  r6: 'word, docx ed excel sono tipi di file',
  r7: 'un PDF bloccato solo contro la modifica si legge',
  r8: 'dopo Annulla il documento si ritrova dal suo testo',
  r9: 'un documento modificato si trova con le parole nuove e non con le vecchie',
  r10: 'chiesto a parole senza permesso, Filo non dice che il file non c’è',
  r11: '«ultime foto» non ne accende una sola',
  r12: '«scaricati» senza permesso propone l’accesso ai documenti',
};
for (const [caso, cosa] of Object.entries(CASI)) {
  test(`${caso} ${cosa}`, () => {
    const suo = esiti.match(new RegExp(`<testcase name="${caso}"[^>]*?(/>|>[\\s\\S]*?</testcase>)`))?.[0];
    expect(suo, 'la prova è girata').toBeTruthy();
    expect(suo.match(/<failure message="([\s\S]*?)" type/)?.[1] ?? (suo.includes('<failure') ? suo.slice(0, 600) : '')).toBe('');
  });
}

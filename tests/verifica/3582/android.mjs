// Le prove in Kotlin di #3582 (giro5.kt): qui si mettono in una copia di android/, si corrono una volta sola con
// android:test e si legge l'esito di ogni caso. Vuole `npm run android:prepara` già fatto.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const AREA = 'android/app/src/test/kotlin/red/filo/app/aree/browser';

function corri() {
  const casa = cartellaTemporanea('verifica-3582-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    cpSync(join(QUI, 'giro5.kt'), join(casa, AREA, 'VerificaGiro5.kt'));
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*.VerificaGiro*', '-x', 'updateDebugScreenshotTest'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const esiti = {};
    const xml = join(casa, 'android/app/build/test-results/testDebugUnitTest');
    for (const f of existsSync(xml) ? readdirSync(xml).filter((n) => n.endsWith('.xml')) : []) {
      for (const [, attributi, corpo = ''] of readFileSync(join(xml, f), 'utf8').matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
        esiti[attributi.match(/(?:^| )name="([^"]*)"/)[1]] = corpo.includes('<failure') ? corpo.match(/<failure message="([^"]{0,300})/)?.[1] || 'rosso' : '';
      }
    }
    return { esiti, uscita: `${r.stdout}${r.stderr}`.slice(-6000) };
  } finally { togliCartella(casa); }
}

/** I casi Kotlin di un rilievo, in un caso solo di Playwright. */
export function casi(titolo, ...nomi) {
  test.describe.configure({ retries: 0 });
  test(titolo, () => {
    test.setTimeout(20 * 60_000);
    const { esiti, uscita } = corri();
    const rossi = nomi.filter((n) => esiti[n] !== '').map((n) => (n in esiti ? `${n}: ${esiti[n]}` : `«${n}» non è girato: ${uscita.slice(-1500)}`));
    if (rossi.length) throw new Error(rossi.join('\n'));
  });
}

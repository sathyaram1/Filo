import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { cartellaGradle } from '../../../scripts/lib/android.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');

test.skip(!existsSync(join(cartellaGradle(), 'filo-android', 'deposito')), 'manca il deposito di android:prepara');

// La prova è in Kotlin: gira in una copia di android/, per non lasciarla fra quelle dell'app.
test('r1 con la casa di riserva accesa «Condividi» non chiude Filo e la cosa non si perde', () => {
  test.setTimeout(1_200_000);
  const casa = cartellaTemporanea('verifica-3574-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    cpSync(join(QUI, 'giro5-r1-condividi-con-la-riserva.kt'), join(casa, 'android/app/src/test/kotlin/red/filo/app/aree/condividere/Giro5RiservaTest.kt'));
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*Giro5*'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const xml = join(casa, 'android/app/build/test-results/testDebugUnitTest');
    const esito = (existsSync(xml) ? readdirSync(xml) : []).filter((n) => n.includes('Giro5')).map((n) => readFileSync(join(xml, n), 'utf8')).join('');
    expect(esito, `non è girata:\n${`${r.stdout}${r.stderr}`.slice(-3000)}`).toContain('<testcase');
    expect([...esito.matchAll(/<failure message="([^"]{0,600})/g)].map((m) => m[1])).toEqual([]);
  } finally { togliCartella(casa); }
});

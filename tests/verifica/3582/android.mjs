// Le prove in Kotlin di #3582 (giro7.kt): qui si mettono in una copia di android/, si corrono con android:test e si legge
// l'esito di ogni caso. Vuole `npm run android:prepara` già fatto.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const AREA = 'android/app/src/test/kotlin/red/filo/app/aree/browser';

function corri(filtro) {
  const casa = cartellaTemporanea('verifica-3582-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    cpSync(join(QUI, 'giro7.kt'), join(casa, AREA, 'VerificaGiro7.kt'));
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', filtro], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const esiti = {};
    const xml = join(casa, 'android/app/build/test-results');
    for (const f of existsSync(xml) ? readdirSync(xml, { recursive: true }).map(String).filter((n) => n.endsWith('.xml')) : []) {
      for (const [, attributi, corpo = ''] of readFileSync(join(xml, f), 'utf8').matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
        esiti[attributi.match(/(?:^| )name="([^"]*)"/)[1]] = corpo.includes('<failure') ? corpo.match(/<failure message="([^"]{0,500})/)?.[1] || 'rosso' : '';
      }
    }
    return { esiti, uscita: `${r.stdout}${r.stderr}`.slice(-6000) };
  } finally { togliCartella(casa); }
}

/** I casi Kotlin di un rilievo, in un caso solo di Playwright. */
export function casi(titolo, filtro, ...nomi) {
  test.describe.configure({ retries: 0 });
  test(titolo, () => {
    test.setTimeout(30 * 60_000);
    const { esiti, uscita } = corri(filtro);
    const rossi = nomi.filter((n) => esiti[n] !== '').map((n) => (n in esiti ? `${n}: ${esiti[n]}` : `«${n}» non è girato: ${uscita.slice(-1500)}`));
    if (rossi.length) throw new Error(rossi.join('\n'));
  });
}

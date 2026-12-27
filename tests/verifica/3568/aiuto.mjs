// Le prove di #3568 sono in Kotlin (giro4.kt): qui si mettono in una copia di android/, si corrono una volta sola con
// android:test e si legge l'esito di ogni caso. Vuole `npm run android:prepara` già fatto.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@playwright/test';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const AREA = 'android/app/src/test/kotlin/red/filo/app/aree/filo';

const sorgenti = () => readdirSync(QUI).filter((n) => n.endsWith('.kt')).sort();
const delProgetto = () => readdirSync(join(ROOT, 'android/app/src'), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name)).sort();

function corri(dove) {
  const casa = cartellaTemporanea('verifica-3568-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    for (const n of sorgenti()) cpSync(join(QUI, n), join(casa, AREA, `Verifica_${n}`));
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', '*.VerificaGiro*'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const esiti = {};
    const xml = join(casa, 'android/app/build/test-results/testDebugUnitTest');
    for (const f of existsSync(xml) ? readdirSync(xml).filter((n) => n.endsWith('.xml')) : []) {
      for (const [, attributi, corpo = ''] of readFileSync(join(xml, f), 'utf8').matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
        const nome = attributi.match(/(?:^| )name="([^"]*)"/)[1].replaceAll('&apos;', '\'').replaceAll('&#39;', '\'');
        esiti[nome] = corpo.includes('<failure') ? corpo.match(/<failure message="([^"]{0,300})/)?.[1] || 'rosso' : '';
      }
    }
    writeFileSync(dove, JSON.stringify({ esiti, uscita: `${r.stdout}${r.stderr}`.slice(-6000) }));
  } finally { togliCartella(casa); }
}

function esito() {
  const h = createHash('sha256');
  for (const f of [...delProgetto(), ...sorgenti().map((n) => join(QUI, n))]) h.update(f).update(readFileSync(f));
  const dove = join(tmpdir(), `verifica-3568-${h.digest('hex').slice(0, 16)}.json`);
  if (!existsSync(dove)) corri(dove);
  const letto = JSON.parse(readFileSync(dove, 'utf8'));
  if (!Object.keys(letto.esiti).length) throw new Error(`Le prove Android non sono partite:\n${letto.uscita}`);
  return letto;
}

function controlla(nomi) {
  test.setTimeout(20 * 60_000);
  const { esiti, uscita } = esito();
  const rossi = nomi.filter((n) => esiti[n] !== '').map((n) => (n in esiti ? `${n}: ${esiti[n]}` : `«${n}» non è girato: ${uscita.slice(-1500)}`));
  if (rossi.length) throw new Error(rossi.join('\n'));
}

// I casi Kotlin di un rilievo, in un caso solo di Playwright. Lo registra per conto della spec che lo chiama: scritto
// come istruzione a sé, proveDeiGiri.test.mjs prenderebbe questo aiuto per una prova che nessuno raccoglie.
export const casi = (titolo, ...nomi) => test(titolo, () => controlla(nomi));

// Le prove di #3571 sono in Kotlin, accanto a questo file: qui si mettono in una copia di android/, fra quelle dell'area
// (ne usano il banco e il server finto), si lancia android:test una volta sola per tutte e si legge l'esito di ogni caso.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaGradle } from '../../../scripts/lib/android.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const AREA = 'android/app/src/test/kotlin/red/filo/app/aree/chiedi';

export const pronto = () => existsSync(join(cartellaGradle(), 'filo-android', 'deposito'));

const sorgenti = () => readdirSync(QUI).filter((n) => n.endsWith('.kt')).sort();
const sottoSrc = () => readdirSync(join(ROOT, 'android/app/src'), { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name)).sort();

function corri(dove) {
  const casa = cartellaTemporanea('verifica-3571-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    mkdirSync(join(casa, AREA), { recursive: true });
    for (const n of sorgenti()) writeFileSync(join(casa, AREA, n.replace(/\W+/g, '_').replace(/_kt$/, '.kt')), readFileSync(join(QUI, n), 'utf8'));
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', 'red.filo.app.aree.chiedi.*'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const esiti = {};
    const xml = join(casa, 'android/app/build/test-results/testDebugUnitTest');
    for (const f of existsSync(xml) ? readdirSync(xml).filter((n) => n.endsWith('.xml')) : []) {
      for (const [, attributi, corpo = ''] of readFileSync(join(xml, f), 'utf8').matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
        const nome = attributi.match(/(?:^| )name="([^"]*)"/)[1].replaceAll('&apos;', '\'').replaceAll('&#39;', '\'');
        esiti[nome] = corpo.match(/<failure message="([^"]{0,600})/)?.[1] ?? (corpo.includes('<failure') ? 'rosso' : '');
      }
    }
    writeFileSync(dove, JSON.stringify({ esiti, uscita: `${r.stdout}${r.stderr}`.slice(-6000) }));
  } finally { togliCartella(casa); }
}

/** → { esiti: {caso: '' se verde}, uscita }. Lo stesso codice non si rilancia. */
export function esito() {
  const h = createHash('sha256');
  for (const f of [...sottoSrc(), ...sorgenti().map((n) => join(QUI, n))]) h.update(f).update(readFileSync(f));
  const dove = join(tmpdir(), `verifica-3571-${h.digest('hex').slice(0, 16)}.json`);
  if (!existsSync(dove)) corri(dove);
  const letto = JSON.parse(readFileSync(dove, 'utf8'));
  if (!Object.keys(letto.esiti).length) throw new Error(`Le prove Android non sono partite:\n${letto.uscita}`);
  return letto;
}

/** Il caso `nome` di una prova Kotlin è verde. */
export function verde(nome) {
  const { esiti, uscita } = esito();
  if (!(nome in esiti)) throw new Error(`Il caso «${nome}» non è girato:\n${uscita}`);
  if (esiti[nome]) throw new Error(esiti[nome]);
}

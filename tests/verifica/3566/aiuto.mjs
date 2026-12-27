// Le prove di #3566 sono in Kotlin, accanto a questo file: qui si mettono in una copia di android/, si lancia android:test
// una volta sola per tutte e si legge l'esito di ogni caso. `*.immagine.kt` è una vista, `*.area.kt` sostituisce un'area.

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
const KOTLIN = 'kotlin/red/filo/app';

export const pronto = () => existsSync(join(cartellaGradle(), 'filo-android', 'deposito'));
export const manifesto = () => readFileSync(join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');

const sorgenti = () => readdirSync(QUI).filter((n) => n.endsWith('.kt')).sort();
const sottoSrc = () => readdirSync(join(ROOT, 'android/app/src'), { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => join(d.parentPath, d.name)).sort();

function corri(dove) {
  const casa = cartellaTemporanea('verifica-3566-');
  try {
    const fuori = /[\\/](build|\.gradle|\.kotlin)$/;
    for (const d of ['android', 'scripts', 'package.json']) cpSync(join(ROOT, d), join(casa, d), { recursive: true, filter: (f) => !fuori.test(f) });
    for (const n of sorgenti()) {
      const testo = readFileSync(join(QUI, n), 'utf8');
      const pacchetto = testo.match(/^package red\.filo\.app\.?(.*)$/m)[1].replaceAll('.', '/');
      const oggetto = testo.match(/^object (\w+) : Area/m)?.[1];
      const base = n.endsWith('.area.kt') ? 'main' : n.endsWith('.immagine.kt') ? 'screenshotTest' : 'test';
      const dir = join(casa, 'android/app/src', base, KOTLIN, pacchetto);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, oggetto ? `${oggetto}.kt` : n.replace(/\W+/g, '_').replace(/_kt$/, '.kt')), testo);
    }
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test'], { cwd: casa, encoding: 'utf8', maxBuffer: 1 << 28 });
    const esiti = {};
    const xml = join(casa, 'android/app/build/test-results/testDebugUnitTest');
    for (const f of existsSync(xml) ? readdirSync(xml).filter((n) => n.endsWith('.xml')) : []) {
      for (const [, attributi, corpo = ''] of readFileSync(join(xml, f), 'utf8').matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
        const nome = attributi.match(/(?:^| )name="([^"]*)"/)[1].replaceAll('&apos;', '\'').replaceAll('&#39;', '\'');
        const classe = attributi.match(/classname="([^"]*)"/)[1].split('.').pop();
        esiti[`${classe}: ${nome}`] = corpo.match(/<failure message="([^"]{0,300})/)?.[1] ?? (corpo.includes('<failure') ? 'rosso' : '');
      }
    }
    const immagini = {};
    const png = join(casa, 'android/app/build/immagini');
    for (const f of existsSync(png) ? readdirSync(png, { recursive: true }).filter((n) => n.endsWith('.png')) : []) {
      const b = readFileSync(join(png, f));
      immagini[f.split(/[\\/]/).pop()] = { largo: b.readUInt32BE(16), alto: b.readUInt32BE(20), impronta: createHash('sha256').update(b).digest('hex') };
    }
    writeFileSync(dove, JSON.stringify({ esiti, immagini, uscita: `${r.stdout}${r.stderr}`.slice(-6000) }));
  } finally { togliCartella(casa); }
}

/** → { esiti: {'Classe: caso': '' se verde}, immagini: {file: {largo, alto, impronta}}, uscita }. Lo stesso codice non si rilancia. */
export function esito() {
  const h = createHash('sha256');
  for (const f of [...sottoSrc(), ...sorgenti().map((n) => join(QUI, n))]) h.update(f).update(readFileSync(f));
  const dove = join(tmpdir(), `verifica-3566-${h.digest('hex').slice(0, 16)}.json`);
  if (!existsSync(dove)) corri(dove);
  const letto = JSON.parse(readFileSync(dove, 'utf8'));
  if (!Object.keys(letto.esiti).length) throw new Error(`Le prove Android non sono partite:\n${letto.uscita}`);
  return letto;
}

/** Il caso `nome` di una prova Kotlin è verde. */
export function verde(nome) {
  const { esiti, uscita } = esito();
  const chiave = Object.keys(esiti).find((k) => k.endsWith(`: ${nome}`));
  if (!chiave) throw new Error(`Il caso «${nome}» non è girato:\n${uscita}`);
  if (esiti[chiave]) throw new Error(`${chiave}: ${esiti[chiave]}`);
}

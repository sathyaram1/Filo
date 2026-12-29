// Le prove di questo giro sono in Kotlin: si copiano fra quelle dell'app, si lancia solo il caso chiesto, e si tolgono.
import { spawnSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(QUI, '..', '..', '..');
const DOVE = join(ROOT, 'android/app/src/test/kotlin/red/filo/app/aree/voce');

/** `casi`: la classe, o la classe e l'inizio del nome dei casi (`VerificaVoceTest.r1*`). Serve `npm run android:prepara`. */
export function lancia(casi) {
  const file = `${casi.split('.')[0]}.kt`;
  copyFileSync(join(QUI, file), join(DOVE, file));
  try {
    const r = spawnSync(process.execPath, ['scripts/android.mjs', 'test', '--tests', `red.filo.app.aree.voce.${casi}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    return { ok: r.status === 0, uscita: `${r.stdout}\n${r.stderr}` };
  } finally {
    rmSync(join(DOVE, file), { force: true });
  }
}

if (process.argv[2]) {
  const r = lancia(process.argv[2]);
  console.log(r.uscita);
  process.exitCode = r.ok ? 0 : 1;
}

// La lettura del diff che la verifica piena fa prima di registrare la critica (#1363), per le prove che registrano una
// critica senza essere prove della lettura. Le sue regole: tests/unit/letturaDiff.test.mjs.

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'lettura-diff.mjs');

// La lettura scrive anche il suo verdetto sul manutentore (#3251, `verdetto`): una lettura senza non sblocca la critica.
export function faiLaLettura(root, { base = 'main', env = process.env, verdetto = 'no' } = {}) {
  const pulito = Object.fromEntries(Object.entries(env).filter(([k]) => k !== 'FILO_TOOLS_ROOT'));
  const lancia = (argv) => spawnSync(process.execPath, [SCRIPT, ...argv], { cwd: root, env: { ...pulito, FILO_REPO_ROOT: root }, encoding: 'utf8' });
  const r = lancia(['--base', base]);
  if (r.status !== 0 || !verdetto) return r;
  const v = lancia(['--verdetto', verdetto]);
  return v.status === 0 ? r : v;
}

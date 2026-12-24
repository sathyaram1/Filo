// I moduli di src/shared nell'ordine del loader, per gli unit che vogliono i registri come li vede il main.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function caricaCondivisi() {
  globalThis.self = globalThis;
  globalThis.window = globalThis;
  const loader = readFileSync(join(ROOT, 'src/main/services/loader.js'), 'utf8');
  for (const m of loader.matchAll(/require\(path\.join\(SHARED, '([^']+)'\)\)/g)) {
    try { require(join(ROOT, 'src/shared', m[1])); } catch (_) { /* un modulo che vuole il main: non serve qui */ }
  }
}

// Una copia di chrome.storage.local in memoria: quello che resta in `disco` è ciò che finirebbe nel file.
export function discoFinto(disco = {}) {
  const copia = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  globalThis.chrome = { storage: { local: {
    get: async (k) => (typeof k === 'string' ? (k in disco ? { [k]: copia(disco[k]) } : {}) : copia(disco)),
    set: async (o) => { Object.assign(disco, copia(o)); },
  } } };
  return disco;
}

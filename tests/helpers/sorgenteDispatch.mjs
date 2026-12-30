// Il sorgente intero di dispatch, per le prove che lo leggono: scripts/dispatch.mjs e i pezzi che riesporta da scripts/lib.
// Un nome spostato da un pezzo all'altro non fa diventare rossa una prova che cerca il cablaggio (#2491).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** I file di dispatch sotto `radice`, la riga di comando per prima e poi i pezzi nell'ordine dei suoi `export *`. */
export function fileDispatch(radice) {
  const principale = join(radice, 'scripts', 'dispatch.mjs');
  const pezzi = [...readFileSync(principale, 'utf8').matchAll(/^export \* from '\.\/(lib\/dispatch-[\w-]+\.mjs)';$/gm)]
    .map((m) => join(radice, 'scripts', m[1]));
  return [principale, ...pezzi];
}

export function sorgenteDispatch(radice) {
  return fileDispatch(radice).map((f) => readFileSync(f, 'utf8')).join('\n');
}

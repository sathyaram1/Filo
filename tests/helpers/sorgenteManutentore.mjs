// Il sorgente intero del manutentore, per le prove che lo leggono: scripts/manutentore.mjs e i pezzi che riesporta da
// scripts/lib. Un nome spostato da un pezzo all'altro non fa diventare rossa una prova che cerca il cablaggio (#2492).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** I file del manutentore sotto `radice`, la riga di comando per prima e poi i pezzi nell'ordine dei suoi `export *`. */
export function fileManutentore(radice) {
  const principale = join(radice, 'scripts', 'manutentore.mjs');
  const pezzi = [...readFileSync(principale, 'utf8').matchAll(/^export \* from '\.\/(lib\/manutentore-[\w-]+\.mjs)';$/gm)]
    .map((m) => join(radice, 'scripts', m[1]));
  return [principale, ...pezzi];
}

export function sorgenteManutentore(radice) {
  return fileManutentore(radice).map((f) => readFileSync(f, 'utf8')).join('\n');
}

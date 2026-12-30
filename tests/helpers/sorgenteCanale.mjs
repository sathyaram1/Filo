// Il sorgente intero del canale, per le prove che lo leggono: scripts/routine-channel.mjs, i pezzi che riesporta da
// scripts/lib e i comandi di scripts/lib/canale-cli. Uno spostamento fra i pezzi non fa rossa una prova (#2495).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** I file del canale sotto `radice`: l'entrata, i pezzi nell'ordine dei suoi `export *`, poi i comandi. */
export function fileCanale(radice) {
  const scripts = join(radice, 'scripts');
  const principale = join(scripts, 'routine-channel.mjs');
  const pezzi = [...readFileSync(principale, 'utf8').matchAll(/^export \* from '\.\/(lib\/canale-[\w-]+\.mjs)';$/gm)]
    .map((m) => join(scripts, m[1]));
  const comandi = readdirSync(join(scripts, 'lib', 'canale-cli')).filter((f) => f.endsWith('.mjs')).sort()
    .map((f) => join(scripts, 'lib', 'canale-cli', f));
  return [principale, ...pezzi, ...comandi];
}

export function sorgenteCanale(radice) {
  return fileCanale(radice).map((f) => readFileSync(f, 'utf8')).join('\n');
}

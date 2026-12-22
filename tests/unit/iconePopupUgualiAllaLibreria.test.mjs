// Le icone dei menu a elenco (ICON_PATHS in src/main/popup-menu.js) sono una copia di src/shared/icons.js: cambiare un
// disegno nella libreria e non nella copia lascia la stessa cosa disegnata in due modi (#3131;
// patterns/icone-il-popup-della-shell-ha-un-registro-suo-cambiare-icons.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'icons.js'));

// Copie che già prima di #3131 disegnavano altro: da allineare in un lavoro loro, non da allargare.
const DIVERSE_DA_PRIMA = new Set(['feedback', 'options', 'duplicate', 'board']);

function copieDelPopup() {
  const src = readFileSync(join(ROOT, 'src', 'main', 'popup-menu.js'), 'utf8');
  const inizio = src.indexOf('const ICON_PATHS = {');
  assert.ok(inizio >= 0, 'ICON_PATHS non trovato in popup-menu.js');
  const corpo = src.slice(inizio + 'const ICON_PATHS = '.length, src.indexOf('\n};', inizio) + 2);
  return new Function(`return ${corpo}`)();
}

test('ogni icona copiata nel popup disegna come la libreria', () => {
  const interno = (s) => String(s).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const diverse = Object.entries(copieDelPopup())
    .filter(([k, v]) => !DIVERSE_DA_PRIMA.has(k) && (!globalThis.SN_ICONS[k] || interno(globalThis.SN_ICONS[k](20)) !== v))
    .map(([k]) => k);
  assert.deepEqual(diverse, [], 'copia del popup diversa dalla libreria: allineala a src/shared/icons.js');
});

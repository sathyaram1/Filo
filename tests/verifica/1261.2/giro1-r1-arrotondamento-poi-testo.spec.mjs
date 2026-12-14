// Verifica #1261.2 giro 1: un parseFloat/Number del toFixed che diventa testo DOPO la parentesi («… ) + ' MB'») è un
// numero mostrato, e il controllo dei numeri scritti a mano deve vederlo; l'arrotondamento che resta numero passa.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SENTINELLA = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'unit', 'numeriAMano.test.mjs')).href;

// In un processo a parte: importare la sentinella fa partire anche i suoi casi di node:test.
function visti(righe) {
  const codice = `const { scrittiAMano } = await import(${JSON.stringify(SENTINELLA)});
    process.stdout.write('@@' + JSON.stringify(${JSON.stringify(righe)}.map((r) => scrittiAMano(r).length)) + '@@\\n');`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8' });
  const m = /@@(.*)@@/.exec(r.stdout || '');
  if (!m) throw new Error(`sentinella non leggibile: ${r.stderr}`);
  return JSON.parse(m[1]);
}

test('il toFixed arrotondato che diventa testo dopo la parentesi si vede', () => {
  const righe = [
    "return parseFloat((b / 1048576).toFixed(1)) + ' MB';",
    "const s = parseFloat((b / 1048576).toFixed(1)) + ' MB';",
    "toast(parseFloat(mb.toFixed(1)) + ' MB');",
    "const s = Number(c.toFixed(4)) + ' €';",
    "const s = n > 0 ? parseFloat(mb.toFixed(1)) + \" MB\" : '-';",
    "avviso('Peso', parseFloat(mb.toFixed(1)) + ' MB', 3000);",
    "const s = Math.round(parseFloat(mb.toFixed(1))) + 'MB';",
  ];
  expect(visti(righe)).toEqual(righe.map(() => 1));
  const numeri = [
    'const mb = parseFloat((b / 1048576).toFixed(1));',
    'const x = Math.max(0, parseFloat(v.toFixed(2)));',
    'return parseFloat(v.toFixed(2)) + base;',
    'const t = Math.min(parseFloat(v.toFixed(2)), 100) * 2;',
  ];
  expect(visti(numeri)).toEqual(numeri.map(() => 0));
});

test('r1 il testo dopo un Math o un raggruppamento si vede anche se l\'arrotondamento non ne è l\'ultimo pezzo', () => {
  const righe = [
    "const p = Math.min(parseFloat(x.toFixed(1)), 100) + '%';",
    "const s = (parseFloat(x.toFixed(1)) || 0) + ' MB';",
  ];
  expect(visti(righe)).toEqual([1, 1]);
});

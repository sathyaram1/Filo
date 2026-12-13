// Verifica #1261.1 giro 1: un parseFloat/Number del toFixed che diventa testo DOPO la parentesi («… ) + ' MB'») è un
// numero mostrato, e il controllo dei numeri scritti a mano deve vederlo come vede quello scritto dentro un template.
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

test('r1 il toFixed arrotondato che diventa testo dopo la parentesi si vede', () => {
  const righe = [
    "return parseFloat((b / 1048576).toFixed(1)) + ' MB';",
    "const s = parseFloat((b / 1048576).toFixed(1)) + ' MB';",
    "const s = Number(c.toFixed(4)) + ' €';",
    "toast(parseFloat(mb.toFixed(1)) + ' MB');",
  ];
  expect(visti(righe)).toEqual([1, 1, 1, 1]);
  // L'arrotondamento che resta numero continua a passare.
  expect(visti(['const mb = parseFloat((b / 1048576).toFixed(1));', 'const x = Math.max(0, parseFloat(v.toFixed(2)));'])).toEqual([0, 0]);
});

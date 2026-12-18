// Sentinella (#3094): i punti del pannello della cronologia degli appunti (`.rimuovi`, `.incolla`, `.svuota`, `.cerca.centro`) stanno
// nei px dello strato del menu, e una prova li clicca solo con `cliccaNellaCronologia` di
// tests/helpers/cronologiaAppunti.mjs. Un clic dato alla scheda non arriva allo strato e la prova resta rossa per finta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TESTS = join(ROOT, 'tests');
const AIUTO = join(TESTS, 'helpers', 'cronologiaAppunti.mjs');
const PUNTO_A_MANO = /\.(?:rimuovi|incolla|svuota|cerca\.centro)\.[xy]\b/;

function prove(dir, out = []) {
  for (const nome of readdirSync(dir)) {
    if (nome.startsWith('.') || nome === 'node_modules') continue;
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) {
      if (p === join(TESTS, 'unit') || p === join(TESTS, 'verifica')) continue;
      prove(p, out);
    } else if (/\.(m?js|cjs)$/.test(nome) && p !== AIUTO) out.push(p);
  }
  return out;
}

export function puntiCliccatiAMano(testo) {
  return testo.split('\n').map((riga, i) => ({ riga: i + 1, testo: riga.trim() })).filter((r) => PUNTO_A_MANO.test(r.testo));
}

test('i punti della cronologia degli appunti si cliccano solo con cliccaNellaCronologia', () => {
  const fuori = [];
  for (const f of prove(TESTS)) {
    for (const r of puntiCliccatiAMano(readFileSync(f, 'utf8'))) fuori.push(`${relative(ROOT, f).split(sep).join('/')}:${r.riga}  ${r.testo}`);
  }
  assert.deepEqual(fuori, [], 'coordinate della cronologia usate a mano: passale a cliccaNellaCronologia(page, punto)');
});

test('la sentinella vede un clic a mano sulla scheda, e lascia passare quello dato all\'aiuto', () => {
  assert.equal(puntiCliccatiAMano('await page.mouse.click(v.rimuovi.x, v.rimuovi.y);').length, 1);
  assert.equal(puntiCliccatiAMano('await web.mouse.click(stato.svuota.x, stato.svuota.y);').length, 1);
  assert.equal(puntiCliccatiAMano('await page.mouse.click(stato.cerca.centro.x, stato.cerca.centro.y);').length, 1);
  assert.equal(puntiCliccatiAMano('await cliccaNellaCronologia(page, v.rimuovi);').length, 0);
});

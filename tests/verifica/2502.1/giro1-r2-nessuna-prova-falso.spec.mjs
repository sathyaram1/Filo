// #2502.1 r2: «nessuna prova li carica» detto di una prova che lo strumento ha già scelto, o di un file che gli spec aprono.
import { test, expect } from '@playwright/test';
import { sceltaConLaMappa } from '../../../scripts/lib/spec-che-usano.mjs';

const MAPPA = {
  commit: '',
  prove: [{ spec: 'tests/compattazione.spec.mjs', ms: 1 }],
  insiemi: [[0]],
  file: { 'src/shared/filoContesto.js': { carico: 0, funzioni: [[1, 9000, 0], [120, 130, 0]] } },
};
const diff = (file, riga) => `diff --git a/${file} b/${file}\nindex 1111111..2222222 100644\n--- a/${file}\n+++ b/${file}\n@@ -${riga} +${riga} @@\n-a\n+b\n`;

test('r2 il codice e la sua prova cambiati insieme: la prova scelta non è fra quelle che nessuno carica', () => {
  const s = sceltaConLaMappa({ mappa: MAPPA, diff: diff('src/shared/filoContesto.js', 125) + diff('tests/compattazione.spec.mjs', 125) });
  expect(s.prove.map((p) => p.spec)).toContain('tests/compattazione.spec.mjs');
  expect(s.senzaProve).toEqual([]);
});

test('r2 un documento di prova che tre spec aprono per nome li nomina', () => {
  const s = sceltaConLaMappa({ mappa: MAPPA, interi: ['tests/fixtures/documenti/documento-con-testo.pdf'] });
  expect(s.senzaProve).toEqual([]);
  expect(s.prove.map((p) => p.spec)).toContain('tests/lettura-documenti.spec.mjs');
});

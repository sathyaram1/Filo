// #1317 giro 2: l'esportazione coi separatori di una volta, record divisi dal separatore di record e un a capo in fondo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const D = require('../../../src/main/services/documentRead.js');

const movimenti = Array.from({ length: 120 }, (_, i) => `2025-03-${String((i % 28) + 1).padStart(2, '0')}\u001fMovimento ${i + 1}\u001f${(i * 3.5).toFixed(2)}`);

for (const [cosa, file] of [
  ['con un a capo in fondo', `${movimenti.join('\u001e')}\r\n`],
  ['con la riga d\'intestazione', `Data\u001fCausale\u001fImporto\n${movimenti.join('\u001e')}`],
]) {
  test(`r2 ${cosa}, ogni movimento resta su una riga sua`, () => {
    const r = D.testoDiUnFile(Buffer.from(file, 'utf8'));
    expect(r.ok).toBe(true);
    const righe = r.text.split(/\r?\n/).filter((x) => x.startsWith('2025-'));
    expect(righe.length, r.text.slice(0, 200)).toBe(120);
  });
}

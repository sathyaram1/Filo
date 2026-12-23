// Giro 5, r1: una libreria rovinata nel deposito (spegnimento durante la copia, disco difettoso). Le prove si fermano su
// di lei, e android:prepara deve riportarla: oggi guarda solo che il file ci sia, dice «già pronto» e non la richiede.

import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

test('r1 una libreria rovinata sul disco: la preparazione la riporta com\'era', () => {
  test.skip(process.platform === 'win32', 'i programmi finti sono script di sh');
  const f = androidFinto();
  try {
    expect(f.prepara().codice).toBe(0);
    const jar = join(f.deposito, 'org/ow2/asm/asm-tree/9.9/asm-tree-9.9.jar');
    const buono = readFileSync(jar, 'utf8');
    writeFileSync(jar, '');
    const r = f.prepara();
    expect(readFileSync(jar, 'utf8'), r.uscita).toBe(buono);
    expect(r.codice, r.uscita).toBe(0);
  } finally {
    togliCartella(f.casa);
  }
});

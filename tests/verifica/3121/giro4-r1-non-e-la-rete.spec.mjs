// Giro 4, rilievo 1: mentre porta le librerie, android:prepara prende per rifiuto della rete anche ciò che la rete non è
// (disco pieno, certificati di questa macchina illeggibili): insiste fino a 60 giri e non dice la causa. Le righe di curl sono
// quelle vere di curl 8.5.0, prese il 23/12. Gli altri programmi finti: tests/helpers/androidFinto.mjs.

import { test, expect } from '@playwright/test';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

test.skip(process.platform === 'win32', 'i programmi finti sono script di sh');

/** Ogni file chiesto cade allo stesso modo, a ogni giro. */
function cadeSempre(uscita, codice, riga) {
  const f = androidFinto({ tetto: 3 });
  try {
    const curl = join(f.casa, 'bin', 'curl');
    writeFileSync(curl, `#!/bin/sh
case "$*" in *--version*) echo "curl 8.5.0 (finto)"; exit 0;; esac
n=$(grep -c '^url = ')
i=0
while [ $i -lt $n ]; do printf '%s\\t${codice}\\t\\t${riga}\\n' $i; i=$((i+1)); done
exit ${uscita}
`);
    chmodSync(curl, 0o755);
    return f.prepara();
  } finally {
    togliCartella(f.casa);
  }
}

for (const [nome, uscita, codice, riga, causa] of [
  ['il disco pieno', 23, '200', 'Failure writing output to destination', /spazio|disco|scriv|writing/i],
  ['un certificato che non si legge', 77, '000', 'error setting certificate file: /x/ca.crt', /certificat/i],
]) {
  test(`r1 ${nome} ferma al primo giro e si dice, non è la rete che rifiuta`, () => {
    const r = cadeSempre(uscita, codice, riga);
    expect(r.codice).toBe(1);
    expect(r.uscita).toMatch(causa);
    expect(r.uscita).not.toContain('riprovo fra');
    expect(r.uscita).not.toContain('la rete rifiuta');
  });
}

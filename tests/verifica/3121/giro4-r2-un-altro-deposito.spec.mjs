// Giro 4, rilievo 2: un file che Maven Central rifiuta sempre (l'archivio di Android per Robolectric, 249 MB: 57 rifiuti su
// 58 il 23/12) tiene ferma la preparazione. Una copia di Central fatta da Google lo dà subito, e l'impronta garantisce che
// sia lui. Qui repo.maven.apache.org rifiuta per sempre un jar, ogni altra copia ce l'ha: deve finire pronto.

import { test, expect } from '@playwright/test';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { togliCartella } from '../../helpers/percorsi.mjs';
import { androidFinto } from '../../helpers/androidFinto.mjs';

test.skip(process.platform === 'win32', 'i programmi finti sono script di sh');

test('r2 un file che Maven Central rifiuta sempre arriva da un\'altra copia di Central, con la sua impronta', () => {
  const f = androidFinto({ tetto: 6 });
  try {
    const finto = join(f.casa, 'curl.cjs');
    writeFileSync(finto, `
const fs = require('fs');
if (process.argv.includes('--version')) { console.log('curl 8.5.0 (finto)'); process.exit(0); }
const pubblicati = ${JSON.stringify(f.lib.map((l) => [l.deposito, l.via, l.contenuto]))};
let i = 0, uscita = '';
for (const [, url, qui] of fs.readFileSync(0, 'utf8').matchAll(/^url = "(.*)"\\noutput = "(.*)"$/gm)) {
  const central = url.startsWith('https://repo.maven.apache.org/');
  const l = pubblicati.find(([deposito, via]) => url.endsWith('/' + via) && (url.startsWith(deposito) || !/repo\\.maven\\.apache\\.org|dl\\.google\\.com/.test(url)));
  if (central && url.endsWith('/asm-tree-9.9.jar')) uscita += i + '\\t429\\t59626\\t\\n';
  else if (l) { fs.writeFileSync(qui, l[2]); uscita += i + '\\t200\\t\\t\\n'; }
  else uscita += i + '\\t404\\t\\t\\n';
  i += 1;
}
process.stdout.write(uscita);
`);
    const curl = join(f.casa, 'bin', 'curl');
    writeFileSync(curl, `#!/bin/sh\nexec "${process.execPath}" "${finto}" "$@"\n`);
    chmodSync(curl, 0o755);
    const r = f.prepara();
    expect(r.uscita).toContain('✓ Android è pronto');
    expect(r.codice).toBe(0);
    const l = f.lib.find((x) => x.via.endsWith('/asm-tree-9.9.jar'));
    expect(readFileSync(join(f.deposito, l.via), 'utf8')).toBe(l.contenuto);
  } finally {
    togliCartella(f.casa);
  }
});

// I file di stato che servono al riavvio si scrivono solo con scritturaAtomica.js (#1087, #1087.2): una scrittura sul
// posto, interrotta da un arresto o dal disco pieno, li lascia troncati. Il comportamento dell'aiuto sta in
// scritturaAtomica.test.mjs; qui si controlla che questi moduli ci passino.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Il registro dei segreti letti, la data di nascita e le tolte delle segnalazioni, il codice del dispositivo e il segno
// delle schede chiuse del filo, il segno dell'accesso dell'owner caduto, i mesi riscritti del deposito a sole aggiunte.
const MODULI = [
  'src/main/services/segretiLetti.js',
  'src/main/services/segnalazioniMie.js',
  'src/main/services/ilFilo.js',
  'src/main/auth/google-auth.js',
  'src/main/services/depositoAggiunte.js',
];

// Una scrittura per percorso: `fs.writeFileSync(`, `fsp.writeFile(`, `fs.promises.writeFile(`, `require('node:fs').writeFileSync(`.
// Quella su un file già aperto (`fh.writeFile`, dentro un temporaneo) non è sul file finale.
const SCRITTURA_SUL_POSTO = /(?:\bfsp?|\bpromises|\))\s*\.\s*writeFile(?:Sync)?\s*\(/g;

test('i file di stato di questi moduli non si scrivono sul posto', () => {
  const trovati = [];
  for (const rel of MODULI) {
    const righe = readFileSync(join(ROOT, rel), 'utf8').split('\n');
    righe.forEach((r, i) => {
      if (r.trim().startsWith('//')) return;
      if (SCRITTURA_SUL_POSTO.test(r)) trovati.push(`${rel}:${i + 1}: ${r.trim()}`);
      SCRITTURA_SUL_POSTO.lastIndex = 0;
    });
  }
  assert.deepEqual(trovati, [], `scritture sul posto: passino da scritturaAtomica.scriviSync / scrivi\n${trovati.join('\n')}`);
});

test('ognuno di questi moduli usa la scrittura atomica', () => {
  for (const rel of MODULI) {
    const src = readFileSync(join(ROOT, rel), 'utf8');
    assert.match(src, /require\((['"])(?:\.\/|\.\.\/services\/)scritturaAtomica\1\)/, `${rel} non usa scritturaAtomica`);
  }
});

test('la sentinella riconosce le forme di scrittura sul posto e lascia quella su un file aperto', () => {
  const vede = (r) => { SCRITTURA_SUL_POSTO.lastIndex = 0; return SCRITTURA_SUL_POSTO.test(r); };
  assert.ok(vede("fs.writeFileSync(file(), dati, { mode: 0o600 });"));
  assert.ok(vede("await fsp.writeFile(f, id + '\\n', 'utf8');"));
  assert.ok(vede('await fs.promises.writeFile(file, testo);'));
  assert.ok(vede("require('node:fs').writeFileSync(f, String(Date.now()));"));
  assert.ok(!vede("await scriviIntero((fh) => fh.writeFile(String(testo || ''), 'utf8'));"));
});

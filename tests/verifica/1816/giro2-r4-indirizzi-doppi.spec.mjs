// Verifica #1816 giro 2, rilievo 4 (era il sesto del giro 1, ancora aperto): indirizzi dei marchi scritti due volte, e
// siti nazionali che l'elenco dei più visitati copre già aggiunti a mano ai marchi.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..', '..');
const { BRANDS } = require(join(ROOT, 'src/main/services/safebrowse/brands.js'));
const { piuVisitato } = require(join(ROOT, 'src/main/services/safebrowse/piuVisitati.js'));

test('r4 nessun indirizzo scritto due volte per lo stesso marchio', () => {
  const doppi = [];
  for (const b of BRANDS) {
    const visti = new Set();
    for (const d of b.domains) { if (visti.has(d)) doppi.push(`${b.token}:${d}`); visti.add(d); }
  }
  expect(doppi).toEqual([]);
});

test('r4 i siti nazionali che l\'elenco dei più visitati copre non sono aggiunti a mano', () => {
  const ESEMPI = ['amazon.com.mx', 'amazon.com.tr', 'amazon.sa', 'amazon.eg', 'google.com.mx', 'google.com.tr',
    'google.co.za', 'apple.news', 'revolut.me', 'aboutamazon.com', 'protonvpn.com'];
  const aMano = new Set(BRANDS.flatMap((b) => b.domains));
  const doppi = ESEMPI.filter((d) => piuVisitato(d) && aMano.has(d));
  expect(doppi).toEqual([]);
});
